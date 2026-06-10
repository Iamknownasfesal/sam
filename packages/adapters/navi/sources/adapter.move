// Copyright (c) 2026 Fesal
// SPDX-License-Identifier: LicenseRef-SAM-1.0

/// NAVI lending adapter. Lives in its own package because NAVI and Suilend pin incompatible Switchboard
/// oracle versions and so cannot share a Move package's linkage; the deposit/withdraw/rebalance flow is
/// composed across packages at the PTB level.
module sam_navi_adapter::navi_adapter;

use cetus_clmm::{config::GlobalConfig, pool::{Self as cetus_pool, Pool as CetusPool}, tick_math};
use interest_math::fixed18::{Self, Fixed18};
use lending_core::{
    account::{Self, AccountCap},
    incentive_v2::Incentive as IncentiveV2,
    incentive_v3::{Self, Incentive, RewardFund},
    lending,
    pool::{Self, Pool},
    storage::{Self, Storage}
};
use oracle::oracle::PriceOracle;
use sam::{
    acl::AdminWitness,
    ptr::ProtocolRequest,
    rbr::RebalanceRequest,
    sam::SAM,
    sam_allowed_versions::AllowedVersions,
    state::SAMState,
    wdr::WithdrawRequest
};
use sam_apr::apr;
use std::{ascii::String, type_name::{Self, TypeName}};
use sui::{balance::{Self, Balance}, clock::Clock, coin::Coin, dynamic_field as df, table::{Self, Table}};
use sui_system::sui_system::SuiSystemState;

/// NAVI supply/borrow indexes are RAY-scaled (1e27).
const RAY: u256 = 1_000_000_000_000_000_000_000_000_000;

/// Default floor (overridable per adapter via `set_min_reward_redeem`): reward emissions are accumulated
/// in a per-coin buffer and only redeemed + swapped once they cross this amount. Below it a swap would
/// round its output to zero, so the reward is kept buffered to compound into the next harvest.
const DEFAULT_MIN_REWARD_REDEEM: u64 = 1_000_000;

/// A Cetus pool passed to a reward harvest does not match the adapter's admin-configured pool id.
const EWrongPool: u64 = 0;

/// Dynamic-field key for the accumulated reward buffer. One `Balance<T>` per reward/intermediate coin
/// type; a heterogeneous, type-keyed map is the one thing a plain field can't hold, so it stays a df.
public struct RewardBufferKey has copy, drop, store { coin: TypeName }

public struct NaviWitness<phantom SamCoin>() has drop;

/// Holds the vault's NAVI position. NAVI tracks deposits internally in `Storage` keyed by the
/// `AccountCap`'s address, so the adapter owns the position by owning the cap. `coin_in` is the tracked
/// principal in underlying units (harvests pull only the growth above it, mirroring the other adapters).
public struct NaviAdapter<phantom CoinIn, phantom SamCoin> has key, store {
    id: UID,
    coin_in: u64,
    // Withdraw over-delivery dust, held as raw `CoinIn` until the next harvest folds it into earnings.
    // Re-depositing it into NAVI instead would risk a minimum-deposit abort on the withdrawal path
    // (NAVI's sources are closed, so dust tolerance cannot be verified).
    dust: Balance<CoinIn>,
    account_cap: AccountCap,
    /// NAVI reserve asset id (native USDC = 10, SUI = 0).
    asset: u8,
    // Reward harvesting config, keyed by RewardCoin type: `reward_pool_table` is its Cetus `RewardCoin/Mid`
    // pool id; `reward_asset_table` / `reward_rule_table` are the parallel NAVI claim selectors (supplied
    // asset coin types and reward rule ids). `mid_pool` is the canonical `CoinIn/Mid` pool id. A harvest
    // passing any other Cetus pool aborts, so funds cannot be routed through an attacker's pool.
    reward_pool_table: Table<TypeName, ID>,
    reward_asset_table: Table<TypeName, vector<String>>,
    reward_rule_table: Table<TypeName, vector<address>>,
    mid_pool: ID,
    min_reward_redeem: u64,
    // Base lending APR learned from the supply index (routing weight only, never valuation), with the
    // index value + sync time the learning is measured against.
    apr: u256,
    apr_ratio: u256,
    apr_sync_ms: u64,
    // Reward-emission APR accounting: `reward_flow` accumulates the realized value (swapped to CoinIn) of
    // rewards harvested since `reward_sync_ms`; `reward_apr` is the last value annualized from it. Folded
    // into `apr` at `end_approve` so routing reflects total APY (base + rewards).
    reward_flow: u64,
    reward_apr: u256,
    reward_sync_ms: u64,
}

/// A hot-potato accumulator for one approve cycle. `begin_approve` opens it (learning the APR, harvesting
/// the base growth, and snapshotting liquidity); `harvest_reward` folds in any number of rewards, so a
/// reserve paying several reward tokens is handled by N calls rather than a fixed-arity variant;
/// `end_approve` reports the combined earnings and records the routing point. It has no abilities, so an
/// opened approval cannot be dropped without being finalized.
public struct RewardHarvest<phantom CoinIn, phantom SamCoin> {
    earnings: Balance<CoinIn>,
    available: Fixed18,
    apr: Fixed18,
    depth: Fixed18,
}

public fun new<CoinIn, SamCoin>(
    asset: u8,
    mid_pool: ID,
    _: &AdminWitness<SAM>,
    ctx: &mut TxContext,
) {
    transfer::public_share_object(NaviAdapter<CoinIn, SamCoin> {
        id: object::new(ctx),
        coin_in: 0,
        dust: balance::zero(),
        account_cap: lending::create_account(ctx),
        asset,
        reward_pool_table: table::new(ctx),
        reward_asset_table: table::new(ctx),
        reward_rule_table: table::new(ctx),
        mid_pool,
        min_reward_redeem: DEFAULT_MIN_REWARD_REDEEM,
        apr: 0,
        apr_ratio: 0,
        apr_sync_ms: 0,
        reward_flow: 0,
        reward_apr: 0,
        reward_sync_ms: 0,
    })
}

public fun update_apr<CoinIn, SamCoin>(
    self: &mut NaviAdapter<CoinIn, SamCoin>,
    apr: u256,
    _: &AdminWitness<SAM>,
) {
    self.apr = apr;
}

/// Configure one reward coin: its Cetus `RewardCoin/Mid` pool id and the NAVI claim selectors
/// (`asset_coin_types` paired with `rule_ids`). Re-calling overwrites the prior config for `RewardCoin`.
public fun set_reward_config<CoinIn, SamCoin, RewardCoin>(
    self: &mut NaviAdapter<CoinIn, SamCoin>,
    reward_pool: ID,
    asset_coin_types: vector<String>,
    rule_ids: vector<address>,
    _: &AdminWitness<SAM>,
) {
    let key = type_name::with_defining_ids<RewardCoin>();
    upsert(&mut self.reward_pool_table, key, reward_pool);
    upsert(&mut self.reward_asset_table, key, asset_coin_types);
    upsert(&mut self.reward_rule_table, key, rule_ids);
}

/// Remove a reward coin's config so it can no longer be harvested.
public fun drop_reward_config<CoinIn, SamCoin, RewardCoin>(
    self: &mut NaviAdapter<CoinIn, SamCoin>,
    _: &AdminWitness<SAM>,
) {
    let key = type_name::with_defining_ids<RewardCoin>();
    self.reward_pool_table.remove(key);
    self.reward_asset_table.remove(key);
    self.reward_rule_table.remove(key);
}

/// Set the canonical `CoinIn/Mid` Cetus pool id used as the second hop of every reward swap.
public fun set_mid_pool<CoinIn, SamCoin>(
    self: &mut NaviAdapter<CoinIn, SamCoin>,
    mid_pool: ID,
    _: &AdminWitness<SAM>,
) {
    self.mid_pool = mid_pool;
}

/// Admin: set the minimum accumulated reward required before redeeming + swapping.
public fun set_min_reward_redeem<CoinIn, SamCoin>(
    self: &mut NaviAdapter<CoinIn, SamCoin>,
    value: u64,
    _: &AdminWitness<SAM>,
) {
    self.min_reward_redeem = value;
}

/// The configured minimum reward buffer required before redeeming + swapping.
public fun min_reward_redeem<CoinIn, SamCoin>(self: &NaviAdapter<CoinIn, SamCoin>): u64 {
    self.min_reward_redeem
}

/// Admin: seed the reward buffer for `RewardCoin`. The next `harvest_reward` for this coin swaps the
/// whole accumulated buffer once it crosses the floor, so this lets the reward swap path be exercised on
/// demand without waiting for protocol emissions to accrue.
public fun inject_reward<CoinIn, SamCoin, RewardCoin>(
    self: &mut NaviAdapter<CoinIn, SamCoin>,
    reward: Coin<RewardCoin>,
    _: &AdminWitness<SAM>,
) {
    buffer_add<RewardCoin>(&mut self.id, reward.into_balance());
}

public fun allocate_to_protocol<CoinIn, SamCoin>(
    self: &mut NaviAdapter<CoinIn, SamCoin>,
    state: &mut SAMState<CoinIn, SamCoin>,
    clock: &Clock,
    storage: &mut Storage,
    pool: &mut Pool<CoinIn>,
    incentive_v2: &mut IncentiveV2,
    incentive_v3: &mut Incentive,
    rebalance_request: RebalanceRequest<CoinIn, SamCoin>,
    av: &AllowedVersions,
    ctx: &mut TxContext,
) {
    let coin_in = state.allocate_to_protocol(
        rebalance_request,
        NaviWitness<SamCoin>(),
        av,
        ctx,
    );

    self.coin_in = self.coin_in + coin_in.value();

    incentive_v3::deposit_with_account_cap(
        clock,
        storage,
        pool,
        self.asset,
        coin_in.into_coin(ctx),
        incentive_v2,
        incentive_v3,
        &self.account_cap,
    );
}

// === Non-staked (e.g. USDC) ===

public fun withdraw_wdr<CoinIn, SamCoin>(
    self: &mut NaviAdapter<CoinIn, SamCoin>,
    state: &mut SAMState<CoinIn, SamCoin>,
    clock: &Clock,
    oracle: &PriceOracle,
    storage: &mut Storage,
    pool: &mut Pool<CoinIn>,
    incentive_v2: &mut IncentiveV2,
    incentive_v3: &mut Incentive,
    withdraw_request: &mut WithdrawRequest<CoinIn, SamCoin>,
    av: &AllowedVersions,
    ctx: &mut TxContext,
) {
    let amount = withdraw_request.get_coin_amount();
    let redeemed = self.redeem_exact(
        amount,
        clock,
        oracle,
        storage,
        pool,
        incentive_v2,
        incentive_v3,
    );

    state.fill_withdraw_request(
        withdraw_request,
        redeemed,
        NaviWitness<SamCoin>(),
        av,
        ctx,
    )
}

/// Withdraw the requested amount from the NAVI reserve to fill a rebalance request, so funds can be moved
/// from NAVI to another protocol (protocol->protocol and protocol->idle rebalances). Mirrors `withdraw_wdr`
/// but settles a `RebalanceRequest`.
public fun withdraw_rbr<CoinIn, SamCoin>(
    self: &mut NaviAdapter<CoinIn, SamCoin>,
    state: &mut SAMState<CoinIn, SamCoin>,
    clock: &Clock,
    oracle: &PriceOracle,
    storage: &mut Storage,
    pool: &mut Pool<CoinIn>,
    incentive_v2: &mut IncentiveV2,
    incentive_v3: &mut Incentive,
    rebalance_request: &mut RebalanceRequest<CoinIn, SamCoin>,
    av: &AllowedVersions,
    ctx: &mut TxContext,
) {
    let amount = rebalance_request.amount();
    let redeemed = self.redeem_exact(
        amount,
        clock,
        oracle,
        storage,
        pool,
        incentive_v2,
        incentive_v3,
    );

    state.fill_rebalance_request(
        rebalance_request,
        redeemed,
        NaviWitness<SamCoin>(),
        av,
        ctx,
    )
}

/// Withdraw exactly `amount` from the NAVI reserve, untrack it from `coin_in`, and cap the delivery at
/// `amount` (any unstake over-delivery is re-deposited). Shared by both non-staked request fills.
fun redeem_exact<CoinIn, SamCoin>(
    self: &mut NaviAdapter<CoinIn, SamCoin>,
    amount: u64,
    clock: &Clock,
    oracle: &PriceOracle,
    storage: &mut Storage,
    pool: &mut Pool<CoinIn>,
    incentive_v2: &mut IncentiveV2,
    incentive_v3: &mut Incentive,
): Balance<CoinIn> {
    self.coin_in = self.coin_in - amount;

    let redeemed = incentive_v3::withdraw_with_account_cap(
        clock,
        oracle,
        storage,
        pool,
        self.asset,
        amount,
        incentive_v2,
        incentive_v3,
        &self.account_cap,
    );

    self.buffer_excess(redeemed, amount)
}

/// Open an approval for a non-staked reserve: learn the realized APR on-chain from NAVI's supply index,
/// harvest the accrued base growth, and snapshot the reserve's available liquidity + depth. Fold in any
/// rewards with `harvest_reward`, then finalize with `end_approve`.
public fun begin_approve<CoinIn, SamCoin>(
    self: &mut NaviAdapter<CoinIn, SamCoin>,
    state: &SAMState<CoinIn, SamCoin>,
    clock: &Clock,
    oracle: &PriceOracle,
    storage: &mut Storage,
    pool: &mut Pool<CoinIn>,
    incentive_v2: &mut IncentiveV2,
    incentive_v3: &mut Incentive,
): RewardHarvest<CoinIn, SamCoin> {
    let earnings = redeem_growth(self, clock, oracle, storage, pool, incentive_v2, incentive_v3);
    self.snapshot(state, storage, pool, earnings)
}

// === Staked pool (SUI) variants ===
// NAVI's SUI reserve liquid-stakes idle deposits, so withdrawals must go through the unstake flow
// (`withdraw_with_account_cap_v2` + `SuiSystemState`). Deposits and reads are identical to USDC.

public fun withdraw_wdr_sui<CoinIn, SamCoin>(
    self: &mut NaviAdapter<CoinIn, SamCoin>,
    state: &mut SAMState<CoinIn, SamCoin>,
    clock: &Clock,
    oracle: &PriceOracle,
    storage: &mut Storage,
    pool: &mut Pool<CoinIn>,
    incentive_v2: &mut IncentiveV2,
    incentive_v3: &mut Incentive,
    system_state: &mut SuiSystemState,
    withdraw_request: &mut WithdrawRequest<CoinIn, SamCoin>,
    av: &AllowedVersions,
    ctx: &mut TxContext,
) {
    let amount = withdraw_request.get_coin_amount();
    let redeemed = self.redeem_exact_sui(
        amount,
        clock,
        oracle,
        storage,
        pool,
        incentive_v2,
        incentive_v3,
        system_state,
        ctx,
    );

    state.fill_withdraw_request(
        withdraw_request,
        redeemed,
        NaviWitness<SamCoin>(),
        av,
        ctx,
    )
}

/// Staked-reserve variant of `withdraw_rbr` for SUI: withdraws through the unstake flow so NAVI's staked
/// SUI reserve can also be rebalanced to another protocol or to idle. Mirrors `withdraw_wdr_sui` but
/// settles a `RebalanceRequest`.
public fun withdraw_rbr_sui<CoinIn, SamCoin>(
    self: &mut NaviAdapter<CoinIn, SamCoin>,
    state: &mut SAMState<CoinIn, SamCoin>,
    clock: &Clock,
    oracle: &PriceOracle,
    storage: &mut Storage,
    pool: &mut Pool<CoinIn>,
    incentive_v2: &mut IncentiveV2,
    incentive_v3: &mut Incentive,
    system_state: &mut SuiSystemState,
    rebalance_request: &mut RebalanceRequest<CoinIn, SamCoin>,
    av: &AllowedVersions,
    ctx: &mut TxContext,
) {
    let amount = rebalance_request.amount();
    let redeemed = self.redeem_exact_sui(
        amount,
        clock,
        oracle,
        storage,
        pool,
        incentive_v2,
        incentive_v3,
        system_state,
        ctx,
    );

    state.fill_rebalance_request(
        rebalance_request,
        redeemed,
        NaviWitness<SamCoin>(),
        av,
        ctx,
    )
}

/// Staked-reserve (SUI) variant of `redeem_exact`: withdraws through the unstake flow. Shared by both
/// staked request fills.
fun redeem_exact_sui<CoinIn, SamCoin>(
    self: &mut NaviAdapter<CoinIn, SamCoin>,
    amount: u64,
    clock: &Clock,
    oracle: &PriceOracle,
    storage: &mut Storage,
    pool: &mut Pool<CoinIn>,
    incentive_v2: &mut IncentiveV2,
    incentive_v3: &mut Incentive,
    system_state: &mut SuiSystemState,
    ctx: &mut TxContext,
): Balance<CoinIn> {
    self.coin_in = self.coin_in - amount;

    let redeemed = incentive_v3::withdraw_with_account_cap_v2(
        clock,
        oracle,
        storage,
        pool,
        self.asset,
        amount,
        incentive_v2,
        incentive_v3,
        &self.account_cap,
        system_state,
        ctx,
    );

    self.buffer_excess(redeemed, amount)
}

/// Open an approval for the staked SUI reserve: learns the realized APR on-chain and harvests the accrued
/// growth through the unstake flow. Fold in any reserve rewards with `harvest_reward`, then `end_approve`.
public fun begin_approve_sui<CoinIn, SamCoin>(
    self: &mut NaviAdapter<CoinIn, SamCoin>,
    state: &SAMState<CoinIn, SamCoin>,
    clock: &Clock,
    oracle: &PriceOracle,
    storage: &mut Storage,
    pool: &mut Pool<CoinIn>,
    incentive_v2: &mut IncentiveV2,
    incentive_v3: &mut Incentive,
    system_state: &mut SuiSystemState,
    ctx: &mut TxContext,
): RewardHarvest<CoinIn, SamCoin> {
    let earnings = redeem_growth_sui(
        self,
        clock,
        oracle,
        storage,
        pool,
        incentive_v2,
        incentive_v3,
        system_state,
        ctx,
    );
    self.snapshot(state, storage, pool, earnings)
}

// === Reward harvesting ===

/// Fold one liquidity-mining reward into the harvest, swapped to `CoinIn` via the 2-hop Cetus route
/// `RewardCoin -> Mid -> CoinIn`. `reward_pool` is the `RewardCoin/Mid` pool, `mid_pool` the `CoinIn/Mid`
/// pool, and `reward_fund` the NAVI fund paying `RewardCoin`. Call once per reward token the reserve emits.
public fun harvest_reward<CoinIn, SamCoin, RewardCoin, Mid>(
    self: &mut NaviAdapter<CoinIn, SamCoin>,
    harvest: &mut RewardHarvest<CoinIn, SamCoin>,
    clock: &Clock,
    storage: &mut Storage,
    incentive_v3: &mut Incentive,
    reward_fund: &mut RewardFund<RewardCoin>,
    global_config: &GlobalConfig,
    reward_pool: &mut CetusPool<RewardCoin, Mid>,
    mid_pool: &mut CetusPool<CoinIn, Mid>,
) {
    let swapped = self.swap_rewards_route<CoinIn, SamCoin, RewardCoin, Mid>(
        clock,
        storage,
        incentive_v3,
        reward_fund,
        global_config,
        reward_pool,
        mid_pool,
    );
    self.reward_flow = self.reward_flow + swapped.value();
    harvest.earnings.join(swapped);
}

/// Fold one liquidity-mining reward that is paired directly with `CoinIn` on Cetus into the harvest,
/// swapped in a single hop on the admin-pinned `CoinIn/RewardCoin` pool (e.g. a raw SUI emission on a
/// USDC vault, where the canonical pool is `CoinIn/SUI` and the two-hop route would need an impossible
/// `Mid/Mid` pool). Buffered below the redeem floor like the two-hop route.
public fun harvest_reward_direct<CoinIn, SamCoin, RewardCoin>(
    self: &mut NaviAdapter<CoinIn, SamCoin>,
    harvest: &mut RewardHarvest<CoinIn, SamCoin>,
    clock: &Clock,
    storage: &mut Storage,
    incentive_v3: &mut Incentive,
    reward_fund: &mut RewardFund<RewardCoin>,
    global_config: &GlobalConfig,
    reward_pool: &mut CetusPool<CoinIn, RewardCoin>,
) {
    let reward_key = type_name::with_defining_ids<RewardCoin>();
    assert!(object::id(reward_pool) == *self.reward_pool_table.borrow(reward_key), EWrongPool);

    let claimed = self.claim_rewards<CoinIn, SamCoin, RewardCoin>(clock, storage, incentive_v3, reward_fund);
    let min_swap = self.min_reward_redeem;
    if (buffer_add<RewardCoin>(&mut self.id, claimed) < min_swap) {
        return
    };
    let mut reward = buffer_take<RewardCoin>(&mut self.id);

    // Single hop: RewardCoin (B of the pool) -> CoinIn (A); any RewardCoin the exact-in swap did not
    // consume stays in its buffer.
    let swapped = swap_b_to_a<CoinIn, RewardCoin>(global_config, reward_pool, &mut reward, clock);
    buffer_add<RewardCoin>(&mut self.id, reward);

    self.reward_flow = self.reward_flow + swapped.value();
    harvest.earnings.join(swapped);
}

/// Like `harvest_reward_direct` but for a reward that is coin A of the pinned `RewardCoin/CoinIn` pool
/// (e.g. a vSUI emission on a SUI vault, where the canonical pool is `vSUI/SUI`, so the reward is A and
/// CoinIn is B). Single hop A -> B; buffered below the redeem floor like the other routes.
public fun harvest_reward_direct_a<CoinIn, SamCoin, RewardCoin>(
    self: &mut NaviAdapter<CoinIn, SamCoin>,
    harvest: &mut RewardHarvest<CoinIn, SamCoin>,
    clock: &Clock,
    storage: &mut Storage,
    incentive_v3: &mut Incentive,
    reward_fund: &mut RewardFund<RewardCoin>,
    global_config: &GlobalConfig,
    reward_pool: &mut CetusPool<RewardCoin, CoinIn>,
) {
    let reward_key = type_name::with_defining_ids<RewardCoin>();
    assert!(object::id(reward_pool) == *self.reward_pool_table.borrow(reward_key), EWrongPool);

    let claimed = self.claim_rewards<CoinIn, SamCoin, RewardCoin>(clock, storage, incentive_v3, reward_fund);
    let min_swap = self.min_reward_redeem;
    if (buffer_add<RewardCoin>(&mut self.id, claimed) < min_swap) {
        return
    };
    let mut reward = buffer_take<RewardCoin>(&mut self.id);

    // Single hop: RewardCoin (A of the pool) -> CoinIn (B); any RewardCoin the exact-in swap did not
    // consume stays in its buffer.
    let swapped = swap_a_to_b<RewardCoin, CoinIn>(global_config, reward_pool, &mut reward, clock);
    buffer_add<RewardCoin>(&mut self.id, reward);

    self.reward_flow = self.reward_flow + swapped.value();
    harvest.earnings.join(swapped);
}

/// Finalize the approval: fold this cycle's realized reward emissions into the base APR, report the
/// reserve's available liquidity + accumulated earnings onto the shared request, and record the (apr,
/// depth) routing point so `rebalance_optimal` weights this reserve by its total APY (base + rewards).
public fun end_approve<CoinIn, SamCoin>(
    self: &mut NaviAdapter<CoinIn, SamCoin>,
    state: &mut SAMState<CoinIn, SamCoin>,
    protocol_request: &mut ProtocolRequest<CoinIn>,
    harvest: RewardHarvest<CoinIn, SamCoin>,
    clock: &Clock,
    av: &AllowedVersions,
    ctx: &mut TxContext,
) {
    let RewardHarvest { earnings, available, apr, depth } = harvest;
    let (reward_apr, flow, sync_ms) = apr::accrue_reward(
        self.reward_apr,
        self.reward_flow,
        self.coin_in,
        self.reward_sync_ms,
        clock.timestamp_ms(),
    );
    self.reward_apr = reward_apr;
    self.reward_flow = flow;
    self.reward_sync_ms = sync_ms;

    let total_apr = apr.add(fixed18::from_raw_u256(reward_apr));
    state.approve_protocol_request(
        protocol_request,
        available,
        depth,
        total_apr,
        earnings,
        NaviWitness<SamCoin>(),
        av,
        ctx,
    );
}

public fun witness_type<SamCoin>(): TypeName {
    type_name::with_defining_ids<NaviWitness<SamCoin>>()
}

// === internals ===

/// Build a `RewardHarvest` carrying `earnings`, snapshotting the reserve's available liquidity, depth, and
/// the learned APR. The `harvest_reward` calls fold rewards into it before `end_approve`.
fun snapshot<CoinIn, SamCoin>(
    self: &NaviAdapter<CoinIn, SamCoin>,
    state: &SAMState<CoinIn, SamCoin>,
    storage: &mut Storage,
    pool: &Pool<CoinIn>,
    earnings: Balance<CoinIn>,
): RewardHarvest<CoinIn, SamCoin> {
    let decimals = state.decimals();
    // The reserve's withdrawable cash (supplied - borrowed). `available` is our position capped by it, so
    // a withdraw is never sized beyond what NAVI can return; `depth` is the cash itself, the cap basis.
    let cash = self.reserve_cash(storage, pool);
    let available = if (self.coin_in < cash) self.coin_in else cash;
    RewardHarvest {
        earnings,
        available: fixed18::u64_to_fixed18(available, decimals),
        depth: fixed18::u64_to_fixed18(cash, decimals),
        apr: self.get_apr(),
    }
}

fun redeem_growth<CoinIn, SamCoin>(
    self: &mut NaviAdapter<CoinIn, SamCoin>,
    clock: &Clock,
    oracle: &PriceOracle,
    storage: &mut Storage,
    pool: &mut Pool<CoinIn>,
    incentive_v2: &mut IncentiveV2,
    incentive_v3: &mut Incentive,
): Balance<CoinIn> {
    let growth = self.learn_and_growth(storage, pool, clock);

    // Any withdraw over-delivery dust buffered since the last harvest is folded into this one.
    let mut earnings = self.dust.withdraw_all();
    if (growth > 0) {
        earnings.join(incentive_v3::withdraw_with_account_cap(
            clock,
            oracle,
            storage,
            pool,
            self.asset,
            growth,
            incentive_v2,
            incentive_v3,
            &self.account_cap,
        ));
    };
    earnings
}

fun redeem_growth_sui<CoinIn, SamCoin>(
    self: &mut NaviAdapter<CoinIn, SamCoin>,
    clock: &Clock,
    oracle: &PriceOracle,
    storage: &mut Storage,
    pool: &mut Pool<CoinIn>,
    incentive_v2: &mut IncentiveV2,
    incentive_v3: &mut Incentive,
    system_state: &mut SuiSystemState,
    ctx: &mut TxContext,
): Balance<CoinIn> {
    let growth = self.learn_and_growth(storage, pool, clock);

    // Any withdraw over-delivery dust buffered since the last harvest is folded into this one.
    let mut earnings = self.dust.withdraw_all();
    if (growth > 0) {
        earnings.join(incentive_v3::withdraw_with_account_cap_v2(
            clock,
            oracle,
            storage,
            pool,
            self.asset,
            growth,
            incentive_v2,
            incentive_v3,
            &self.account_cap,
            system_state,
            ctx,
        ));
    };
    earnings
}

/// Claim this reserve's reward emissions of `RewardCoin` and swap them to `CoinIn` via a 2-hop Cetus
/// route: RewardCoin (A of `reward_pool`) -> Mid (B) -> CoinIn (A of `mid_pool`). Returns the swapped
/// CoinIn; reward/Mid dust below the swap floor is kept in the buffer (never paid to the caller).
fun swap_rewards_route<CoinIn, SamCoin, RewardCoin, Mid>(
    self: &mut NaviAdapter<CoinIn, SamCoin>,
    clock: &Clock,
    storage: &mut Storage,
    incentive_v3: &mut Incentive,
    reward_fund: &mut RewardFund<RewardCoin>,
    global_config: &GlobalConfig,
    reward_pool: &mut CetusPool<RewardCoin, Mid>,
    mid_pool: &mut CetusPool<CoinIn, Mid>,
): Balance<CoinIn> {
    let reward_key = type_name::with_defining_ids<RewardCoin>();
    assert!(object::id(reward_pool) == *self.reward_pool_table.borrow(reward_key), EWrongPool);
    assert!(object::id(mid_pool) == self.mid_pool, EWrongPool);

    let claimed = self.claim_rewards<CoinIn, SamCoin, RewardCoin>(clock, storage, incentive_v3, reward_fund);
    let min_swap = self.min_reward_redeem;
    // Accumulate the newly claimed reward into the per-coin buffer (joined in place) and swap the WHOLE
    // buffer once it crosses the floor. Below it a 2-hop swap rounds its output to zero (Cetus aborts),
    // so it stays buffered to compound into the next harvest rather than being lost.
    if (buffer_add<RewardCoin>(&mut self.id, claimed) < min_swap) {
        return balance::zero<CoinIn>()
    };
    let mut reward = buffer_take<RewardCoin>(&mut self.id);

    // hop 1: RewardCoin -> Mid; any RewardCoin not consumed stays in its buffer.
    let mid = swap_a_to_b<RewardCoin, Mid>(global_config, reward_pool, &mut reward, clock);
    buffer_add<RewardCoin>(&mut self.id, reward);

    // Accumulate the Mid leg the same way; swap to CoinIn only once it crosses the floor.
    if (buffer_add<Mid>(&mut self.id, mid) < min_swap) {
        return balance::zero<CoinIn>()
    };
    let mut mid_total = buffer_take<Mid>(&mut self.id);

    // hop 2: Mid -> CoinIn; any Mid not consumed stays in its buffer.
    let coin_in = swap_b_to_a<CoinIn, Mid>(global_config, mid_pool, &mut mid_total, clock);
    buffer_add<Mid>(&mut self.id, mid_total);

    coin_in
}

/// Claim the accrued `RewardCoin` emissions for this adapter's NAVI account using the admin-configured
/// (asset coin types, rule ids) selectors.
fun claim_rewards<CoinIn, SamCoin, RewardCoin>(
    self: &NaviAdapter<CoinIn, SamCoin>,
    clock: &Clock,
    storage: &mut Storage,
    incentive_v3: &mut Incentive,
    reward_fund: &mut RewardFund<RewardCoin>,
): Balance<RewardCoin> {
    // Claiming for an account with no supply position aborts, so skip when the position is empty
    // (e.g. the very first approve, before any deposit has been allocated to NAVI).
    if (self.coin_in == 0) {
        return balance::zero<RewardCoin>()
    };

    let key = type_name::with_defining_ids<RewardCoin>();
    incentive_v3::claim_reward_with_account_cap<RewardCoin>(
        clock,
        incentive_v3,
        storage,
        reward_fund,
        *self.reward_asset_table.borrow(key),
        *self.reward_rule_table.borrow(key),
        &self.account_cap,
    )
}

/// Exact-in swap of the whole of `input` from A to B on `pool` (a2b). Returns the B output; any A not
/// consumed by the swap is joined back into `input` for the caller to handle.
fun swap_a_to_b<A, B>(
    global_config: &GlobalConfig,
    pool: &mut CetusPool<A, B>,
    input: &mut Balance<A>,
    clock: &Clock,
): Balance<B> {
    let (recv_a, recv_b, receipt) = cetus_pool::flash_swap<A, B>(
        global_config,
        pool,
        true,
        true,
        input.value(),
        tick_math::min_sqrt_price(),
        clock,
    );
    cetus_pool::repay_flash_swap<A, B>(
        global_config,
        pool,
        input.split(cetus_pool::swap_pay_amount(&receipt)),
        balance::zero<B>(),
        receipt,
    );
    input.join(recv_a);
    recv_b
}

/// Exact-in swap of the whole of `input` from B to A on `pool` (b2a). Returns the A output; any B not
/// consumed by the swap is joined back into `input` for the caller to handle.
fun swap_b_to_a<A, B>(
    global_config: &GlobalConfig,
    pool: &mut CetusPool<A, B>,
    input: &mut Balance<B>,
    clock: &Clock,
): Balance<A> {
    let (recv_a, recv_b, receipt) = cetus_pool::flash_swap<A, B>(
        global_config,
        pool,
        false,
        true,
        input.value(),
        tick_math::max_sqrt_price(),
        clock,
    );
    cetus_pool::repay_flash_swap<A, B>(
        global_config,
        pool,
        balance::zero<A>(),
        input.split(cetus_pool::swap_pay_amount(&receipt)),
        receipt,
    );
    input.join(recv_b);
    recv_a
}

/// Join `incoming` into the accumulated buffer for `T` in place (creating the field only when there is
/// something to hold) and return the buffered total.
fun buffer_add<T>(id: &mut UID, incoming: Balance<T>): u64 {
    let key = RewardBufferKey { coin: type_name::with_defining_ids<T>() };
    if (df::exists(id, key)) {
        let buf = df::borrow_mut<RewardBufferKey, Balance<T>>(id, key);
        buf.join(incoming);
        buf.value()
    } else if (incoming.value() == 0) {
        incoming.destroy_zero();
        0
    } else {
        let total = incoming.value();
        df::add(id, key, incoming);
        total
    }
}

/// Remove and return the whole accumulated buffer for `T` (zero if none).
fun buffer_take<T>(id: &mut UID): Balance<T> {
    let key = RewardBufferKey { coin: type_name::with_defining_ids<T>() };
    if (df::exists(id, key)) {
        df::remove<RewardBufferKey, Balance<T>>(id, key)
    } else {
        balance::zero<T>()
    }
}

/// Cap `redeemed` to exactly `amount` for the request fill. NAVI's amount-denominated withdraw should
/// return at most `amount`, but an unstake can in principle return more; the excess is buffered on the
/// adapter and folded into the next harvest's earnings, so an over-delivery can never trip the
/// `<= amount` fill assert and brick withdrawals from the reserve. (Re-depositing it into NAVI would
/// risk a minimum-deposit abort instead.)
fun buffer_excess<CoinIn, SamCoin>(
    self: &mut NaviAdapter<CoinIn, SamCoin>,
    mut redeemed: Balance<CoinIn>,
    amount: u64,
): Balance<CoinIn> {
    if (redeemed.value() <= amount) return redeemed;

    let excess_value = redeemed.value() - amount;
    self.dust.join(redeemed.split(excess_value));
    redeemed
}

/// `table::add` aborts on a duplicate key, so replace any existing entry before inserting.
fun upsert<V: store + drop>(t: &mut Table<TypeName, V>, key: TypeName, value: V) {
    if (t.contains(key)) {
        t.remove(key);
    };
    t.add(key, value);
}

/// Learns the realized APR on-chain from NAVI's supply index (RAY-scaled, rises with yield) and returns
/// the yield earned above the tracked principal.
fun learn_and_growth<CoinIn, SamCoin>(
    self: &mut NaviAdapter<CoinIn, SamCoin>,
    storage: &mut Storage,
    pool: &Pool<CoinIn>,
    clock: &Clock,
): u64 {
    let owner = account::account_owner(&self.account_cap);
    let (scaled_supply, _) = storage::get_user_balance(storage, self.asset, owner);
    let (supply_index, _) = storage::get_index(storage, self.asset);
    // NAVI keeps scaled balances in normalized (9-decimal) units; convert back to the coin's native
    // units before comparing to `coin_in`, otherwise growth is mis-scaled for non-9-decimal assets.
    let current_value = pool::unnormal_amount(pool, ray_mul(scaled_supply, supply_index) as u64);

    let now = clock.timestamp_ms();
    let (apr, apr_ratio, apr_sync_ms) = apr::update_apr_from_ratio(
        self.apr,
        self.apr_ratio,
        self.apr_sync_ms,
        supply_index,
        now,
    );
    self.apr = apr;
    self.apr_ratio = apr_ratio;
    self.apr_sync_ms = apr_sync_ms;

    if (current_value <= self.coin_in) 0 else current_value - self.coin_in
}

fun get_apr<CoinIn, SamCoin>(self: &NaviAdapter<CoinIn, SamCoin>): Fixed18 {
    fixed18::from_raw_u256(self.apr)
}

/// The reserve's currently-withdrawable cash for this asset, in the coin's native units: total supplied
/// minus total borrowed. This bounds both what a withdraw can pull (so it never aborts) and how large a
/// share of the market a rebalance may target.
fun reserve_cash<CoinIn, SamCoin>(
    self: &NaviAdapter<CoinIn, SamCoin>,
    storage: &mut Storage,
    pool: &Pool<CoinIn>,
): u64 {
    let (supply_scaled, borrow_scaled) = storage::get_total_supply(storage, self.asset);
    let (supply_index, borrow_index) = storage::get_index(storage, self.asset);
    let supplied = ray_mul(supply_scaled, supply_index) as u64;
    let borrowed = ray_mul(borrow_scaled, borrow_index) as u64;
    let cash = if (supplied > borrowed) supplied - borrowed else 0;
    pool::unnormal_amount(pool, cash)
}

/// NAVI's `ray_mul`: round-half-up fixed-point multiply at RAY (1e27) scale.
fun ray_mul(a: u256, b: u256): u256 {
    (a * b + RAY / 2) / RAY
}
