// Copyright (c) 2026 Fesal
// SPDX-License-Identifier: LicenseRef-SAM-1.0

/// NAVI lending adapter. Lives in its own package because NAVI and Suilend pin incompatible Switchboard
/// oracle versions and so cannot share a Move package's linkage; the deposit/withdraw/rebalance flow is
/// composed across packages at the PTB level.
///
/// NAVI tracks deposits internally in `Storage` keyed by the `AccountCap`'s address, so the adapter owns
/// the vault's position by owning the cap and tracks the deposited principal in `coin_in` so harvests
/// pull only the growth above it. The SUI reserve liquid-stakes idle deposits, so its withdrawals go
/// through the unstake flow (`withdraw_with_account_cap_v2` + `SuiSystemState`); deposits and reads are
/// identical for staked and non-staked reserves. Reward emissions are claimed with admin-configured
/// selectors, buffered per coin, and swapped to `CoinIn` through admin-pinned Cetus pools once they
/// cross the redeem floor.
module sam_navi_adapter::navi_adapter;

use cetus_clmm::{config::GlobalConfig, pool::Pool as CetusPool};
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
use sam_adapter_common::{cetus_swap, reward_buffer, table_util};
use sam_apr::{apr::{Self, AprState}, reward_apr::{Self, RewardAprState}};
use std::{ascii::String, type_name::{Self, TypeName}};
use sui::{balance::{Self, Balance}, clock::Clock, coin::Coin, table::{Self, Table}};
use sui_system::sui_system::SuiSystemState;

// === Constants ===

/// NAVI supply/borrow indexes are RAY-scaled (1e27).
const RAY: u256 = 1_000_000_000_000_000_000_000_000_000;

/// Default floor (overridable per adapter via `set_min_reward_redeem`): reward emissions are accumulated
/// in a per-coin buffer and only redeemed + swapped once they cross this amount. Below it a swap would
/// round its output to zero, so the reward is kept buffered to compound into the next harvest.
const DEFAULT_MIN_REWARD_REDEEM: u64 = 1_000_000;

// === Errors ===

/// A Cetus pool passed to a reward harvest does not match the adapter's admin-configured pool id.
const EWrongPool: u64 = 0;

/// `set_min_reward_redeem` was given 0, which would disable the sub-floor swap guard and let a no-emission
/// harvest attempt a zero-value Cetus swap (which aborts the whole approve cycle).
const EZeroFloor: u64 = 1;

// === Structs ===

public struct NaviWitness<phantom SamCoin>() has drop;

public struct NaviAdapter<phantom CoinIn, phantom SamCoin> has key, store {
    id: UID,
    /// Tracked principal in underlying units; harvests pull only the growth above it.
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
    // Base lending APR learned from the supply index, and reward-emission APR learned from realized
    // harvest flow. Routing weights only, never valuation; folded together at `end_approve`.
    apr: AprState,
    reward: RewardAprState,
}

/// A hot-potato accumulator for one approve cycle. `begin_approve` opens it (learning the APR, harvesting
/// the base growth, and snapshotting liquidity); `harvest_reward*` fold in any number of rewards, so a
/// reserve paying several reward tokens is handled by N calls rather than a fixed-arity variant;
/// `end_approve` reports the combined earnings and records the routing point. It has no abilities, so an
/// opened approval cannot be dropped without being finalized.
public struct RewardHarvest<phantom CoinIn, phantom SamCoin> {
    earnings: Balance<CoinIn>,
    available: Fixed18,
    apr: Fixed18,
    depth: Fixed18,
}

// === Setup & Admin Functions ===

/// Create and share the adapter for one NAVI reserve, opening a fresh NAVI account for the vault.
/// Reward coins are configured afterwards via `set_reward_config`.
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
        apr: apr::new(),
        reward: reward_apr::new(),
    })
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
    table_util::upsert(&mut self.reward_pool_table, key, reward_pool);
    table_util::upsert(&mut self.reward_asset_table, key, asset_coin_types);
    table_util::upsert(&mut self.reward_rule_table, key, rule_ids);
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
    assert!(value > 0, EZeroFloor);
    self.min_reward_redeem = value;
}

/// Admin: seed the learned APR (routing weight only; the on-chain learning keeps running on top).
public fun update_apr<CoinIn, SamCoin>(
    self: &mut NaviAdapter<CoinIn, SamCoin>,
    apr: u256,
    _: &AdminWitness<SAM>,
) {
    self.apr.set(apr);
}

/// Admin: seed the reward buffer for `RewardCoin`. The next `harvest_reward` for this coin swaps the
/// whole accumulated buffer once it crosses the floor, so this lets the reward swap path be exercised on
/// demand without waiting for protocol emissions to accrue.
public fun inject_reward<CoinIn, SamCoin, RewardCoin>(
    self: &mut NaviAdapter<CoinIn, SamCoin>,
    reward: Coin<RewardCoin>,
    _: &AdminWitness<SAM>,
) {
    reward_buffer::add<RewardCoin>(&mut self.id, reward.into_balance());
}

// === Approve Cycle ===

/// Open an approval for a non-staked reserve: learn the realized APR on-chain from NAVI's supply index,
/// harvest the accrued base growth, and snapshot the reserve's available liquidity + depth. Fold in any
/// rewards with `harvest_reward*`, then finalize with `end_approve`.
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
    let earnings = self.redeem_growth(clock, oracle, storage, pool, incentive_v2, incentive_v3);
    self.snapshot(state, storage, pool, earnings)
}

/// Open an approval for the staked SUI reserve: learns the realized APR on-chain and harvests the accrued
/// growth through the unstake flow. Fold in any reserve rewards with `harvest_reward*`, then `end_approve`.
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
    let earnings = self.redeem_growth_sui(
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
    self.reward.record(swapped.value());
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
    self.assert_reward_pool<CoinIn, SamCoin, RewardCoin>(object::id(reward_pool));

    let claimed = self.claim_rewards<CoinIn, SamCoin, RewardCoin>(
        clock,
        storage,
        incentive_v3,
        reward_fund,
    );
    // Single hop: RewardCoin (B of the pool) -> CoinIn (A), buffered below the floor.
    let swapped = cetus_swap::buffered_swap_b_to_a<CoinIn, RewardCoin>(
        &mut self.id,
        claimed,
        self.min_reward_redeem,
        global_config,
        reward_pool,
        clock,
    );
    self.reward.record(swapped.value());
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
    self.assert_reward_pool<CoinIn, SamCoin, RewardCoin>(object::id(reward_pool));

    let claimed = self.claim_rewards<CoinIn, SamCoin, RewardCoin>(
        clock,
        storage,
        incentive_v3,
        reward_fund,
    );
    // Single hop: RewardCoin (A of the pool) -> CoinIn (B), buffered below the floor.
    let swapped = cetus_swap::buffered_swap_a_to_b<RewardCoin, CoinIn>(
        &mut self.id,
        claimed,
        self.min_reward_redeem,
        global_config,
        reward_pool,
        clock,
    );
    self.reward.record(swapped.value());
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
    self.reward.accrue(self.coin_in, clock.timestamp_ms());

    let total_apr = apr.add(fixed18::from_raw_u256(self.reward.value()));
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

// === Allocation (deposit side) ===

/// Consume a rebalance request bound for NAVI and deposit its funds into the vault's account.
/// Deposits are identical for staked and non-staked reserves.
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

// === Withdrawal Fills ===

/// Fill a user withdraw request from a non-staked reserve (e.g. USDC).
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

/// Staked-reserve variant of `withdraw_wdr` for SUI: withdraws through the unstake flow.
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

// === View Functions ===

/// The witness type this adapter approves and consumes requests with.
public fun witness_type<SamCoin>(): TypeName {
    type_name::with_defining_ids<NaviWitness<SamCoin>>()
}

/// The configured minimum reward buffer required before redeeming + swapping.
public fun min_reward_redeem<CoinIn, SamCoin>(self: &NaviAdapter<CoinIn, SamCoin>): u64 {
    self.min_reward_redeem
}

// === Internal: Growth & Redemption ===

/// Learn the realized APR on-chain from NAVI's supply index (RAY-scaled, rises with yield) and return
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

    self.apr.observe_ratio(supply_index, clock.timestamp_ms());

    if (current_value <= self.coin_in) 0 else current_value - self.coin_in
}

/// Learn the APR and harvest the accrued growth of a non-staked position, folding in any buffered
/// withdraw over-delivery dust.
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

/// Staked-SUI variant of `redeem_growth`: harvests the growth through the unstake flow.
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

/// Withdraw exactly `amount` from the NAVI reserve, untrack it from `coin_in`, and cap the delivery at
/// `amount` (any over-delivery is buffered as dust). Shared by both non-staked request fills.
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

/// Build a `RewardHarvest` carrying `earnings`, snapshotting the reserve's available liquidity, depth, and
/// the learned APR. The `harvest_reward*` calls fold rewards into it before `end_approve`.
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
        apr: fixed18::from_raw_u256(self.apr.value()),
    }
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

// === Internal: Reward Claiming & Routing ===

/// Abort unless `pool_id` is the admin-pinned Cetus pool for `RewardCoin`.
fun assert_reward_pool<CoinIn, SamCoin, RewardCoin>(
    self: &NaviAdapter<CoinIn, SamCoin>,
    pool_id: ID,
) {
    assert!(
        pool_id == *self.reward_pool_table.borrow(type_name::with_defining_ids<RewardCoin>()),
        EWrongPool,
    );
}

/// Claim this reserve's reward emissions of `RewardCoin` and swap them to `CoinIn` via a 2-hop Cetus
/// route: RewardCoin (A of `reward_pool`) -> Mid (B) -> CoinIn (A of `mid_pool`). Each leg is buffered
/// below the swap floor (a sub-floor 2-hop swap rounds its output to zero and Cetus aborts), so dust is
/// kept in the protocol to compound into the next harvest, never paid to the caller.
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
    self.assert_reward_pool<CoinIn, SamCoin, RewardCoin>(object::id(reward_pool));
    assert!(object::id(mid_pool) == self.mid_pool, EWrongPool);

    let claimed = self.claim_rewards<CoinIn, SamCoin, RewardCoin>(
        clock,
        storage,
        incentive_v3,
        reward_fund,
    );
    let min_swap = self.min_reward_redeem;

    // hop 1: RewardCoin -> Mid; hop 2: Mid -> CoinIn. Each hop swaps its whole buffer once it crosses
    // the floor and re-buffers what the exact-in swap did not consume.
    let mid = cetus_swap::buffered_swap_a_to_b<RewardCoin, Mid>(
        &mut self.id,
        claimed,
        min_swap,
        global_config,
        reward_pool,
        clock,
    );
    cetus_swap::buffered_swap_b_to_a<CoinIn, Mid>(
        &mut self.id,
        mid,
        min_swap,
        global_config,
        mid_pool,
        clock,
    )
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
