// Copyright (c) 2026 Fesal
// SPDX-License-Identifier: LicenseRef-SAM-1.0

module sam_suilend::suilend_adapter;

use cetus_clmm::{config::GlobalConfig, pool::{Self, Pool as CetusPool}, tick_math};
use interest_math::{fixed18::{Self, Fixed18}, u64};
use sam::{
    acl::AdminWitness,
    ptr::ProtocolRequest,
    rbr::RebalanceRequest,
    sam::SAM,
    sam_allowed_versions::AllowedVersions,
    state::SAMState,
    wdr::WithdrawRequest
};
use liquid_staking::liquid_staking::{Self, LiquidStakingInfo};
use sam_apr::apr;
use std::type_name::{Self, TypeName};
use sui::{balance::{Self, Balance}, clock::Clock, coin::Coin, dynamic_field as df, sui::SUI, table::{Self, Table}};
use sui_system::sui_system::SuiSystemState;
use suilend::{decimal, lending_market::{ObligationOwnerCap, LendingMarket, RateLimiterExemption}};

/// Default floor (overridable per adapter via `set_min_reward_redeem`): reward emissions are accumulated
/// in a per-coin buffer and only redeemed + swapped once they cross this amount. Below it a swap would
/// round its output to zero, so the reward is kept in the protocol to compound into the next harvest.
const DEFAULT_MIN_REWARD_REDEEM: u64 = 1_000_000;

/// A Cetus pool passed to a reward harvest does not match the adapter's admin-configured pool id.
const EWrongPool: u64 = 0;

/// Dynamic-field key for the accumulated reward buffer. One `Balance<T>` per reward/intermediate coin
/// type; a heterogeneous, type-keyed map is the one thing a plain field can't hold, so it stays a df.
public struct RewardBufferKey has copy, drop, store { coin: TypeName }

public struct SuilendWitness<phantom Pool, phantom SamCoin>() has drop;

public struct SuilendAdapter<phantom Pool, phantom CoinIn, phantom SamCoin> has key, store {
    id: UID,
    coin_in: u64,
    obligation_owner_cap: ObligationOwnerCap<Pool>,
    reserve_array_index: u64,
    reward_index_table: Table<TypeName, u64>,
    // Reward harvesting only accepts these admin-set Cetus pools: `reward_pool_table` maps each
    // RewardCoin to its `RewardCoin/Mid` pool id, and `mid_pool` is the canonical `CoinIn/Mid` pool id.
    // A harvest passing any other pool aborts, so funds cannot be routed through an attacker's pool.
    reward_pool_table: Table<TypeName, ID>,
    mid_pool: ID,
    min_reward_redeem: u64,
    // Base lending APR learned from the cToken ratio (routing weight only, never valuation), with the
    // ratio value + sync time the learning is measured against.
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
/// the base growth, and snapshotting liquidity); `harvest_reward` / `harvest_reward_lst` fold in any
/// number of rewards, so a reserve paying several reward tokens is handled by N calls rather than a
/// fixed-arity variant; `end_approve` reports the combined earnings and records the routing point. It has
/// no abilities, so an opened approval cannot be dropped without being finalized.
public struct RewardHarvest<phantom Pool, phantom CoinIn> {
    earnings: Balance<CoinIn>,
    available: Fixed18,
    apr: Fixed18,
    depth: Fixed18,
}

public fun new<Pool, CoinIn, SamCoin>(
    lending_market: &mut LendingMarket<Pool>,
    reserve_array_index: u64,
    mid_pool: ID,
    reward_index_table_keys: vector<TypeName>,
    reward_index_table_values: vector<u64>,
    reward_pool_table_values: vector<ID>,
    _: &AdminWitness<SAM>,
    ctx: &mut TxContext,
) {
    let mut reward_index_table = table::new(ctx);
    let mut reward_pool_table = table::new(ctx);

    reward_index_table_keys.zip_do!(reward_index_table_values, |key, value| {
        reward_index_table.add(key, value);
    });
    reward_index_table_keys.zip_do!(reward_pool_table_values, |key, value| {
        reward_pool_table.add(key, value);
    });

    transfer::public_share_object(SuilendAdapter<Pool, CoinIn, SamCoin> {
        id: object::new(ctx),
        coin_in: 0,
        obligation_owner_cap: lending_market.create_obligation(ctx),
        reserve_array_index,
        reward_index_table,
        reward_pool_table,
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

/// Replace the reward config: drop `old_type_names_to_drop`, then for each `reward_index_table_keys[i]`
/// set its emission slot index (`reward_index_table_values[i]`) and its canonical `RewardCoin/Mid` Cetus
/// pool id (`reward_pool_table_values[i]`).
public fun set_reward_index_table<Pool, CoinIn, SamCoin>(
    self: &mut SuilendAdapter<Pool, CoinIn, SamCoin>,
    old_type_names_to_drop: vector<TypeName>,
    reward_index_table_keys: vector<TypeName>,
    reward_index_table_values: vector<u64>,
    reward_pool_table_values: vector<ID>,
    _: &AdminWitness<SAM>,
) {
    old_type_names_to_drop.do!(|key| {
        self.reward_index_table.remove(key);
        self.reward_pool_table.remove(key);
    });

    reward_index_table_keys.zip_do!(reward_index_table_values, |key, value| {
        self.reward_index_table.add(key, value);
    });
    reward_index_table_keys.zip_do!(reward_pool_table_values, |key, value| {
        self.reward_pool_table.add(key, value);
    });
}

/// Set the canonical `CoinIn/Mid` Cetus pool id used as the second hop of every reward swap.
public fun set_mid_pool<Pool, CoinIn, SamCoin>(
    self: &mut SuilendAdapter<Pool, CoinIn, SamCoin>,
    mid_pool: ID,
    _: &AdminWitness<SAM>,
) {
    self.mid_pool = mid_pool;
}

public fun update_apr<Pool, CoinIn, SamCoin>(
    self: &mut SuilendAdapter<Pool, CoinIn, SamCoin>,
    apr: u256,
    _: &AdminWitness<SAM>,
) {
    self.apr = apr;
}

public fun withdraw_wdr<Pool, CoinIn, SamCoin>(
    self: &mut SuilendAdapter<Pool, CoinIn, SamCoin>,
    state: &mut SAMState<CoinIn, SamCoin>,
    lending_market: &mut LendingMarket<Pool>,
    withdraw_request: &mut WithdrawRequest<CoinIn, SamCoin>,
    clock: &Clock,
    rate_limiter_exemption: Option<RateLimiterExemption<Pool, CoinIn>>,
    av: &AllowedVersions,
    ctx: &mut TxContext,
) {
    let amount = withdraw_request.get_coin_amount();

    self.coin_in = self.coin_in - amount;

    state.fill_withdraw_request(
        withdraw_request,
        withdraw_sui_amount(
            self,
            lending_market,
            clock,
            rate_limiter_exemption,
            amount,
            ctx,
        ),
        SuilendWitness<Pool, SamCoin>(),
        av,
        ctx,
    )
}

public fun withdraw_rbr<Pool, CoinIn, SamCoin>(
    self: &mut SuilendAdapter<Pool, CoinIn, SamCoin>,
    state: &mut SAMState<CoinIn, SamCoin>,
    lending_market: &mut LendingMarket<Pool>,
    rebalance_request: &mut RebalanceRequest<CoinIn, SamCoin>,
    clock: &Clock,
    rate_limiter_exemption: Option<RateLimiterExemption<Pool, CoinIn>>,
    av: &AllowedVersions,
    ctx: &mut TxContext,
) {
    let amount = rebalance_request.amount();

    self.coin_in = self.coin_in - amount;

    state.fill_rebalance_request(
        rebalance_request,
        withdraw_sui_amount(
            self,
            lending_market,
            clock,
            rate_limiter_exemption,
            amount,
            ctx,
        ),
        SuilendWitness<Pool, SamCoin>(),
        av,
        ctx,
    )
}

/// Staked-reserve variant of `withdraw_rbr` for SUI: pulls funds out of the Suilend SUI reserve through
/// the unstake flow, so protocol->protocol (and protocol->idle) rebalances work for the staked reserve.
public fun withdraw_rbr_sui<Pool, SamCoin>(
    self: &mut SuilendAdapter<Pool, SUI, SamCoin>,
    state: &mut SAMState<SUI, SamCoin>,
    lending_market: &mut LendingMarket<Pool>,
    rebalance_request: &mut RebalanceRequest<SUI, SamCoin>,
    clock: &Clock,
    rate_limiter_exemption: Option<RateLimiterExemption<Pool, SUI>>,
    system_state: &mut SuiSystemState,
    av: &AllowedVersions,
    ctx: &mut TxContext,
) {
    let amount = rebalance_request.amount();

    self.coin_in = self.coin_in - amount;

    let redeemed = withdraw_staked_sui_amount(
        self,
        lending_market,
        clock,
        rate_limiter_exemption,
        system_state,
        amount,
        ctx,
    );

    let redeemed = restake_excess(self, lending_market, clock, redeemed, amount, ctx);

    state.fill_rebalance_request(
        rebalance_request,
        redeemed,
        SuilendWitness<Pool, SamCoin>(),
        av,
        ctx,
    )
}

public fun allocate_to_protocol<Pool, CoinIn, SamCoin>(
    self: &mut SuilendAdapter<Pool, CoinIn, SamCoin>,
    state: &mut SAMState<CoinIn, SamCoin>,
    lending_market: &mut LendingMarket<Pool>,
    rebalance_request: RebalanceRequest<CoinIn, SamCoin>,
    clock: &Clock,
    av: &AllowedVersions,
    ctx: &mut TxContext,
) {
    let coin_in = state.allocate_to_protocol(
        rebalance_request,
        SuilendWitness<Pool, SamCoin>(),
        av,
        ctx,
    );

    self.coin_in = self.coin_in + coin_in.value();

    let cTokens = lending_market.deposit_liquidity_and_mint_ctokens(
        self.reserve_array_index,
        clock,
        coin_in.into_coin(ctx),
        ctx,
    );

    lending_market.deposit_ctokens_into_obligation(
        self.reserve_array_index,
        &self.obligation_owner_cap,
        clock,
        cTokens,
        ctx,
    )
}

/// Learn the realized APR on-chain from Suilend's cToken ratio, which rises with yield independently of
/// our deposits/withdrawals/harvests. Shared head of the non-staked, APR-learning approve paths.
fun learn_apr_from_ratio<Pool, CoinIn, SamCoin>(
    self: &mut SuilendAdapter<Pool, CoinIn, SamCoin>,
    lending_market: &LendingMarket<Pool>,
    clock: &Clock,
) {
    let ctoken_ratio = lending_market.reserve<Pool, CoinIn>().ctoken_ratio();
    let (apr, apr_ratio, apr_sync_ms) = apr::update_apr_from_ratio(
        self.apr,
        self.apr_ratio,
        self.apr_sync_ms,
        decimal::to_scaled_val(ctoken_ratio),
        clock.timestamp_ms(),
    );
    self.apr = apr;
    self.apr_ratio = apr_ratio;
    self.apr_sync_ms = apr_sync_ms;
}

/// Open an approval for a non-staked reserve: learn the realized APR on-chain from the cToken ratio,
/// harvest the accrued base growth, and snapshot the reserve's available liquidity + depth. Fold in
/// rewards with `harvest_reward*`, then finalize with `end_approve`.
public fun begin_approve<Pool, CoinIn, SamCoin>(
    self: &mut SuilendAdapter<Pool, CoinIn, SamCoin>,
    state: &SAMState<CoinIn, SamCoin>,
    lending_market: &mut LendingMarket<Pool>,
    clock: &Clock,
    rate_limiter_exemption: Option<RateLimiterExemption<Pool, CoinIn>>,
    ctx: &mut TxContext,
): RewardHarvest<Pool, CoinIn> {
    self.learn_apr_from_ratio(lending_market, clock);
    let earnings = self.redeem_growth(lending_market, clock, rate_limiter_exemption, ctx);
    self.snapshot(state, lending_market, earnings)
}

/// Build a `RewardHarvest` carrying `earnings`, snapshotting the reserve's available liquidity, depth, and
/// the learned APR. The `harvest_reward*` functions fold rewards into it before `end_approve`.
fun snapshot<Pool, CoinIn, SamCoin>(
    self: &SuilendAdapter<Pool, CoinIn, SamCoin>,
    state: &SAMState<CoinIn, SamCoin>,
    lending_market: &LendingMarket<Pool>,
    earnings: Balance<CoinIn>,
): RewardHarvest<Pool, CoinIn> {
    let decimals = state.decimals();
    RewardHarvest {
        earnings,
        available: self.get_available_liquidity(lending_market, decimals),
        depth: fixed18::u64_to_fixed18(
            lending_market.reserve<Pool, CoinIn>().available_amount(),
            decimals,
        ),
        apr: self.get_apr(),
    }
}

/// Fold one liquidity-mining reward into the harvest, swapped to `CoinIn` via the 2-hop Cetus route
/// `RewardCoin -> Mid -> CoinIn`. `reward_pool` is the `RewardCoin/Mid` pool and `mid_pool` the
/// `CoinIn/Mid` pool. Call once per reward token the reserve emits.
public fun harvest_reward<Pool, CoinIn, SamCoin, RewardCoin, Mid>(
    self: &mut SuilendAdapter<Pool, CoinIn, SamCoin>,
    harvest: &mut RewardHarvest<Pool, CoinIn>,
    lending_market: &mut LendingMarket<Pool>,
    global_config: &GlobalConfig,
    reward_pool: &mut CetusPool<RewardCoin, Mid>,
    mid_pool: &mut CetusPool<CoinIn, Mid>,
    clock: &Clock,
    ctx: &mut TxContext,
) {
    let swapped = self.swap_rewards_route<Pool, CoinIn, SamCoin, RewardCoin, Mid>(
        lending_market,
        global_config,
        reward_pool,
        mid_pool,
        clock,
        ctx,
    );
    self.reward_flow = self.reward_flow + swapped.value();
    harvest.earnings.join(swapped);
}

/// Fold one liquidity-mining reward that is paired directly with `CoinIn` on Cetus into the harvest,
/// swapped in a single hop on the admin-pinned `CoinIn/RewardCoin` pool (e.g. a raw SUI emission on a
/// USDC vault, where the canonical pool is `CoinIn/SUI` and the two-hop route would need an impossible
/// `Mid/Mid` pool). Buffered below the redeem floor like the two-hop route.
public fun harvest_reward_direct<Pool, CoinIn, SamCoin, RewardCoin>(
    self: &mut SuilendAdapter<Pool, CoinIn, SamCoin>,
    harvest: &mut RewardHarvest<Pool, CoinIn>,
    lending_market: &mut LendingMarket<Pool>,
    global_config: &GlobalConfig,
    reward_pool: &mut CetusPool<CoinIn, RewardCoin>,
    clock: &Clock,
    ctx: &mut TxContext,
) {
    assert!(
        object::id(reward_pool) == *self.reward_pool_table.borrow(type_name::with_defining_ids<RewardCoin>()),
        EWrongPool,
    );

    let claimed = self.claim_rewards<Pool, CoinIn, SamCoin, RewardCoin>(lending_market, clock, ctx);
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

/// Finalize the approval: fold this cycle's realized reward emissions into the base ratio APR, report the
/// reserve's available liquidity + accumulated earnings onto the shared request, and record the (apr,
/// depth) routing point so `rebalance_optimal` weights this reserve by its total APY (base + rewards).
public fun end_approve<Pool, CoinIn, SamCoin>(
    self: &mut SuilendAdapter<Pool, CoinIn, SamCoin>,
    state: &mut SAMState<CoinIn, SamCoin>,
    protocol_request: &mut ProtocolRequest<CoinIn>,
    harvest: RewardHarvest<Pool, CoinIn>,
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
        SuilendWitness<Pool, SamCoin>(),
        av,
        ctx,
    );
}

/// Exact-in swap of the whole of `input` from A to B on `pool` (a2b). Returns the B output; any A not
/// consumed by the swap is joined back into `input` for the caller to handle.
fun swap_a_to_b<A, B>(
    global_config: &GlobalConfig,
    pool: &mut CetusPool<A, B>,
    input: &mut Balance<A>,
    clock: &Clock,
): Balance<B> {
    let (recv_a, recv_b, receipt) = pool::flash_swap<A, B>(
        global_config,
        pool,
        true,
        true,
        input.value(),
        tick_math::min_sqrt_price(),
        clock,
    );
    pool::repay_flash_swap<A, B>(
        global_config,
        pool,
        input.split(pool::swap_pay_amount(&receipt)),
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
    let (recv_a, recv_b, receipt) = pool::flash_swap<A, B>(
        global_config,
        pool,
        false,
        true,
        input.value(),
        tick_math::max_sqrt_price(),
        clock,
    );
    pool::repay_flash_swap<A, B>(
        global_config,
        pool,
        balance::zero<A>(),
        input.split(pool::swap_pay_amount(&receipt)),
        receipt,
    );
    input.join(recv_b);
    recv_a
}

/// Claim this reserve's reward emissions and swap them to `CoinIn` via a 2-hop Cetus route:
/// RewardCoin (A of `reward_pool`) -> Mid (B) -> CoinIn (A of `mid_pool`). Returns the swapped CoinIn;
/// reward/Mid dust below the swap floor is kept in the protocol's buffer (never paid to the caller).
fun swap_rewards_route<Pool, CoinIn, SamCoin, RewardCoin, Mid>(
    self: &mut SuilendAdapter<Pool, CoinIn, SamCoin>,
    lending_market: &mut LendingMarket<Pool>,
    global_config: &GlobalConfig,
    reward_pool: &mut CetusPool<RewardCoin, Mid>,
    mid_pool: &mut CetusPool<CoinIn, Mid>,
    clock: &Clock,
    ctx: &mut TxContext,
): Balance<CoinIn> {
    assert!(
        object::id(reward_pool) == *self.reward_pool_table.borrow(type_name::with_defining_ids<RewardCoin>()),
        EWrongPool,
    );
    assert!(object::id(mid_pool) == self.mid_pool, EWrongPool);

    let claimed = self.claim_rewards<Pool, CoinIn, SamCoin, RewardCoin>(lending_market, clock, ctx);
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

/// Fold an LST reward into the harvest via the redeem route: claim `RewardCoin` (a SUI liquid-staking
/// token), accumulate it in the per-coin buffer, and once the buffer crosses the floor redeem it back to
/// SUI (1:1 unstake, no thin-pool dependency or dust abort) and swap SUI -> CoinIn via Cetus. Below the
/// floor it stays buffered to compound into the next harvest. `lst_info` is the liquid-staking object for
/// `RewardCoin`; `mid_pool` is the CoinIn/SUI pool.
public fun harvest_reward_lst<Pool, CoinIn, SamCoin, RewardCoin: drop>(
    self: &mut SuilendAdapter<Pool, CoinIn, SamCoin>,
    harvest: &mut RewardHarvest<Pool, CoinIn>,
    lending_market: &mut LendingMarket<Pool>,
    global_config: &GlobalConfig,
    lst_info: &mut LiquidStakingInfo<RewardCoin>,
    system_state: &mut SuiSystemState,
    mid_pool: &mut CetusPool<CoinIn, SUI>,
    clock: &Clock,
    ctx: &mut TxContext,
) {
    let swapped = self.redeem_rewards_route<Pool, CoinIn, SamCoin, RewardCoin>(
        lending_market,
        global_config,
        lst_info,
        system_state,
        mid_pool,
        clock,
        ctx,
    );
    self.reward_flow = self.reward_flow + swapped.value();
    harvest.earnings.join(swapped);
}

/// Staked-SUI variant of `harvest_reward_lst`: claim the LST reward (e.g. sSUI) on the staked SUI reserve,
/// redeem it back to SUI (1:1 unstake) and fold it directly, since the vault coin is already SUI so no Cetus
/// swap is needed. Buffered below the floor to compound into the next harvest. This captures the samSUI
/// Suilend reserve's sSUI emission, which the plain staked approve leaves unharvested.
public fun harvest_reward_lst_native<Pool, SamCoin, RewardCoin: drop>(
    self: &mut SuilendAdapter<Pool, SUI, SamCoin>,
    harvest: &mut RewardHarvest<Pool, SUI>,
    lending_market: &mut LendingMarket<Pool>,
    lst_info: &mut LiquidStakingInfo<RewardCoin>,
    system_state: &mut SuiSystemState,
    clock: &Clock,
    ctx: &mut TxContext,
) {
    let claimed = self.claim_rewards<Pool, SUI, SamCoin, RewardCoin>(lending_market, clock, ctx);
    let min_redeem = self.min_reward_redeem;

    // Below the floor, keep accumulating in the protocol (do not pay out to the keeper).
    if (buffer_add<RewardCoin>(&mut self.id, claimed) < min_redeem) {
        return
    };
    let reward = buffer_take<RewardCoin>(&mut self.id);

    // Redeem the LST back to SUI (1:1 unstake; works for any amount) and fold; CoinIn is SUI, no swap.
    let sui = liquid_staking::redeem<RewardCoin>(lst_info, reward.into_coin(ctx), system_state, ctx)
        .into_balance();
    self.reward_flow = self.reward_flow + sui.value();
    harvest.earnings.join(sui);
}

/// Claim + buffer the LST reward; redeem and swap to CoinIn once the buffer is large enough.
fun redeem_rewards_route<Pool, CoinIn, SamCoin, RewardCoin: drop>(
    self: &mut SuilendAdapter<Pool, CoinIn, SamCoin>,
    lending_market: &mut LendingMarket<Pool>,
    global_config: &GlobalConfig,
    lst_info: &mut LiquidStakingInfo<RewardCoin>,
    system_state: &mut SuiSystemState,
    mid_pool: &mut CetusPool<CoinIn, SUI>,
    clock: &Clock,
    ctx: &mut TxContext,
): Balance<CoinIn> {
    assert!(object::id(mid_pool) == self.mid_pool, EWrongPool);

    let claimed = self.claim_rewards<Pool, CoinIn, SamCoin, RewardCoin>(lending_market, clock, ctx);
    let min_redeem = self.min_reward_redeem;

    // Below the floor, keep accumulating in the protocol (do not pay out to the keeper).
    if (buffer_add<RewardCoin>(&mut self.id, claimed) < min_redeem) {
        return balance::zero<CoinIn>()
    };
    let reward = buffer_take<RewardCoin>(&mut self.id);

    // hop 1: redeem the LST back to SUI (1:1 unstake; works for any amount).
    let mut sui = liquid_staking::redeem<RewardCoin>(lst_info, reward.into_coin(ctx), system_state, ctx)
        .into_balance();

    // hop 2: SUI -> CoinIn on the CoinIn/SUI pool; any SUI left over from the exact-in swap is buffered.
    let coin_in = swap_b_to_a<CoinIn, SUI>(global_config, mid_pool, &mut sui, clock);
    buffer_add<SUI>(&mut self.id, sui);

    coin_in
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

/// Admin: set the minimum accumulated reward required before redeeming + swapping (LST route).
public fun set_min_reward_redeem<Pool, CoinIn, SamCoin>(
    self: &mut SuilendAdapter<Pool, CoinIn, SamCoin>,
    value: u64,
    _: &AdminWitness<SAM>,
) {
    self.min_reward_redeem = value;
}

/// Admin: seed the reward buffer for `RewardCoin`. The next `harvest_reward*` for this coin swaps the
/// whole accumulated buffer once it crosses the floor, so this lets the reward swap path be exercised on
/// demand without waiting for protocol emissions to accrue.
public fun inject_reward<Pool, CoinIn, SamCoin, RewardCoin>(
    self: &mut SuilendAdapter<Pool, CoinIn, SamCoin>,
    reward: Coin<RewardCoin>,
    _: &AdminWitness<SAM>,
) {
    buffer_add<RewardCoin>(&mut self.id, reward.into_balance());
}

/// The configured minimum reward buffer required before redeeming + swapping.
public fun min_reward_redeem<Pool, CoinIn, SamCoin>(self: &SuilendAdapter<Pool, CoinIn, SamCoin>): u64 {
    self.min_reward_redeem
}

/// Open an approval for the staked SUI reserve: learns the realized APR on-chain and harvests the accrued
/// growth through the unstake flow. Fold in any reserve rewards with `harvest_reward*`, then `end_approve`
/// (the staked reserve has no admin oracle and its base yield needs no swap).
public fun begin_approve_sui<Pool, SamCoin>(
    self: &mut SuilendAdapter<Pool, SUI, SamCoin>,
    state: &SAMState<SUI, SamCoin>,
    lending_market: &mut LendingMarket<Pool>,
    clock: &Clock,
    rate_limiter_exemption: Option<RateLimiterExemption<Pool, SUI>>,
    system_state: &mut SuiSystemState,
    ctx: &mut TxContext,
): RewardHarvest<Pool, SUI> {
    let earnings = redeem_growth_sui(self, lending_market, clock, rate_limiter_exemption, system_state, ctx);
    self.snapshot(state, lending_market, earnings)
}

/// Learns the realized APR on-chain (current cToken value vs tracked principal over elapsed time)
/// and harvests the accrued growth from the staked SUI reserve. Returns the harvested balance.
fun redeem_growth_sui<Pool, SamCoin>(
    self: &mut SuilendAdapter<Pool, SUI, SamCoin>,
    lending_market: &mut LendingMarket<Pool>,
    clock: &Clock,
    rate_limiter_exemption: Option<RateLimiterExemption<Pool, SUI>>,
    system_state: &mut SuiSystemState,
    ctx: &mut TxContext,
): Balance<SUI> {
    let c_token_amount = lending_market
        .obligation(self.obligation_owner_cap.obligation_id())
        .deposited_ctoken_amount<Pool, SUI>();

    let ctoken_ratio = lending_market.reserve<Pool, SUI>().ctoken_ratio();
    let current_value = ctoken_ratio.mul(decimal::from(c_token_amount)).saturating_floor();

    // Learn the realized APR on-chain from Suilend's cToken ratio, which rises with yield independently
    // of our deposits/withdrawals/harvests. The ratio's own (WAD) scale cancels in the growth fraction.
    let now = clock.timestamp_ms();
    let (apr, apr_ratio, apr_sync_ms) = apr::update_apr_from_ratio(
        self.apr,
        self.apr_ratio,
        self.apr_sync_ms,
        decimal::to_scaled_val(ctoken_ratio),
        now,
    );
    self.apr = apr;
    self.apr_ratio = apr_ratio;
    self.apr_sync_ms = apr_sync_ms;

    if (current_value <= self.coin_in) {
        return balance::zero<SUI>()
    };

    let growth = current_value - self.coin_in;

    withdraw_staked_sui_amount(
        self,
        lending_market,
        clock,
        rate_limiter_exemption,
        system_state,
        growth,
        ctx,
    )
}

public fun witness_type<Pool, SamCoin>(): TypeName {
    type_name::with_defining_ids<SuilendWitness<Pool, SamCoin>>()
}

// === Staked SUI reserve withdraw ===
// The Suilend SUI reserve liquid-stakes its deposits, so its plain liquidity balance is zero.
// Withdrawing requires the request -> unstake_sui_from_staker -> fulfill flow with the SuiSystemState.

public fun withdraw_wdr_sui<Pool, SamCoin>(
    self: &mut SuilendAdapter<Pool, SUI, SamCoin>,
    state: &mut SAMState<SUI, SamCoin>,
    lending_market: &mut LendingMarket<Pool>,
    withdraw_request: &mut WithdrawRequest<SUI, SamCoin>,
    clock: &Clock,
    rate_limiter_exemption: Option<RateLimiterExemption<Pool, SUI>>,
    system_state: &mut SuiSystemState,
    av: &AllowedVersions,
    ctx: &mut TxContext,
) {
    let amount = withdraw_request.get_coin_amount();

    self.coin_in = self.coin_in - amount;

    let redeemed = withdraw_staked_sui_amount(
        self,
        lending_market,
        clock,
        rate_limiter_exemption,
        system_state,
        amount,
        ctx,
    );

    let redeemed = restake_excess(self, lending_market, clock, redeemed, amount, ctx);

    state.fill_withdraw_request(
        withdraw_request,
        redeemed,
        SuilendWitness<Pool, SamCoin>(),
        av,
        ctx,
    )
}

fun withdraw_staked_sui_amount<Pool, SamCoin>(
    self: &SuilendAdapter<Pool, SUI, SamCoin>,
    lending_market: &mut LendingMarket<Pool>,
    clock: &Clock,
    rate_limiter_exemption: Option<RateLimiterExemption<Pool, SUI>>,
    system_state: &mut SuiSystemState,
    sui_amount: u64,
    ctx: &mut TxContext,
): Balance<SUI> {
    let ctoken_ratio = lending_market.reserve<Pool, SUI>().ctoken_ratio();

    // floor(sui_amount / ctoken_ratio) so the redeemed underlying is always <= sui_amount
    let c_token_amount = decimal::from(sui_amount).div(ctoken_ratio).floor();

    // Clamp to the obligation's actual cToken balance so accumulated sub-cToken deposit dust can never make
    // a full drain redeem more cTokens than are held (which would abort). The dust stays as protocol yield.
    let deposited = lending_market
        .obligation(self.obligation_owner_cap.obligation_id())
        .deposited_ctoken_amount<Pool, SUI>();
    let c_token_amount = if (c_token_amount > deposited) deposited else c_token_amount;

    if (c_token_amount == 0) {
        return balance::zero<SUI>()
    };

    let cTokens = lending_market.withdraw_ctokens<Pool, SUI>(
        self.reserve_array_index,
        &self.obligation_owner_cap,
        clock,
        c_token_amount,
        ctx,
    );

    let liquidity_request = lending_market.redeem_ctokens_and_withdraw_liquidity_request<Pool, SUI>(
        self.reserve_array_index,
        clock,
        cTokens,
        rate_limiter_exemption,
        ctx,
    );

    lending_market.unstake_sui_from_staker<Pool>(
        self.reserve_array_index,
        &liquidity_request,
        system_state,
        ctx,
    );

    lending_market
        .fulfill_liquidity_request<Pool, SUI>(
            self.reserve_array_index,
            liquidity_request,
            ctx,
        )
        .into_balance()
}

/// Caps `redeemed` to exactly `amount` for the request fill. Unstaking returns principal plus accrued
/// staking rewards, so `redeemed` can exceed `amount`. The excess is re-staked into the obligation (it
/// stays as vault yield). Sub-cToken dust (1 MIST when ctoken_ratio > 1) cannot mint a cToken, so it is
/// returned to the caller rather than aborting the whole withdrawal.
fun restake_excess<Pool, SamCoin>(
    self: &mut SuilendAdapter<Pool, SUI, SamCoin>,
    lending_market: &mut LendingMarket<Pool>,
    clock: &Clock,
    mut redeemed: Balance<SUI>,
    amount: u64,
    ctx: &mut TxContext,
): Balance<SUI> {
    if (redeemed.value() <= amount) {
        return redeemed
    };

    let excess_value = redeemed.value() - amount;
    let excess = redeemed.split(excess_value);

    let ctoken_ratio = lending_market.reserve<Pool, SUI>().ctoken_ratio();
    let mint_amount = decimal::from(excess_value).div(ctoken_ratio).floor();

    if (mint_amount == 0) {
        buffer_add<SUI>(&mut self.id, excess);
        return redeemed
    };

    let cTokens = lending_market.deposit_liquidity_and_mint_ctokens<Pool, SUI>(
        self.reserve_array_index,
        clock,
        excess.into_coin(ctx),
        ctx,
    );

    lending_market.deposit_ctokens_into_obligation<Pool, SUI>(
        self.reserve_array_index,
        &self.obligation_owner_cap,
        clock,
        cTokens,
        ctx,
    );

    redeemed
}

fun get_available_liquidity<Pool, CoinIn, SamCoin>(
    self: &SuilendAdapter<Pool, CoinIn, SamCoin>,
    lending_market: &LendingMarket<Pool>,
    decimals: u8,
): Fixed18 {
    let available_liquidity = lending_market.reserve<Pool, CoinIn>().available_amount();

    // Return the minimum of coin_in and available_liquidity
    // This ensures we don't try to withdraw more than what's available in the reserve
    let amount = if (available_liquidity < self.coin_in) available_liquidity else self.coin_in;

    fixed18::u64_to_fixed18(amount, decimals)
}

fun get_apr<Pool, CoinIn, SamCoin>(self: &SuilendAdapter<Pool, CoinIn, SamCoin>): Fixed18 {
    fixed18::from_raw_u256(self.apr)
}

/// Claim every currently-claimable emission slot paying `RewardCoin` on this reserve. Suilend rotates
/// reward slots and reuses freed indices, so a fixed index drifts out of date and a claim on it aborts
/// (option::borrow_mut on a now-None slot); resolve the live slots at call time instead. Returns zero
/// when there is nothing to claim.
fun claim_rewards<Pool, CoinIn, SamCoin, RewardCoin>(
    self: &SuilendAdapter<Pool, CoinIn, SamCoin>,
    lending_market: &mut LendingMarket<Pool>,
    clock: &Clock,
    ctx: &mut TxContext,
): Balance<RewardCoin> {
    // Claiming on an obligation with no deposit in this reserve aborts, so skip when the position is
    // empty (e.g. the very first approve, before any deposit has been allocated to this market).
    let deposited = lending_market
        .obligation(self.obligation_owner_cap.obligation_id())
        .deposited_ctoken_amount<Pool, CoinIn>();
    if (deposited == 0) {
        return balance::zero<RewardCoin>()
    };

    let indices = self.claimable_reward_indices<Pool, CoinIn, SamCoin, RewardCoin>(
        lending_market,
        clock.timestamp_ms(),
    );

    let mut claimed = balance::zero<RewardCoin>();
    indices.do!(|index| {
        claimed.join(
            lending_market
                .claim_rewards<Pool, RewardCoin>(
                    &self.obligation_owner_cap,
                    clock,
                    self.reserve_array_index,
                    index,
                    true,
                    ctx,
                )
                .into_balance(),
        );
    });
    claimed
}

/// The reward-slot indices on this reserve's deposit reward manager that pay `RewardCoin` and can be
/// claimed without aborting: a live emission (window not yet ended) or one this obligation already holds a
/// user reward for. Live slots are included even with no user reward yet, because the claim populates the
/// user slot before reading it; a stale slot whose user reward was already cleared is left out.
fun claimable_reward_indices<Pool, CoinIn, SamCoin, RewardCoin>(
    self: &SuilendAdapter<Pool, CoinIn, SamCoin>,
    lending_market: &LendingMarket<Pool>,
    now_ms: u64,
): vector<u64> {
    let reward_key = type_name::with_defining_ids<RewardCoin>();
    let manager = lending_market.reserve<Pool, CoinIn>().deposits_pool_reward_manager();
    let manager_id = object::id(manager);
    let pool_rewards = manager.pool_rewards();

    // Locate this reserve's user reward manager (present once the obligation has a deposit here). Without
    // it there is nothing to claim against.
    let urms = lending_market
        .obligation(self.obligation_owner_cap.obligation_id())
        .user_reward_managers();
    let mut found = false;
    let mut urm_idx = 0;
    let mut u = 0;
    while (u < urms.length()) {
        if (urms.borrow(u).pool_reward_manager_id() == manager_id) {
            found = true;
            urm_idx = u;
            break
        };
        u = u + 1;
    };
    if (!found) return vector[];
    let user_rewards = urms.borrow(urm_idx).rewards();
    let ulen = user_rewards.length();

    let mut indices = vector[];
    let mut i = 0;
    while (i < pool_rewards.length()) {
        let slot = pool_rewards.borrow(i);
        if (slot.is_some()) {
            let pr = slot.borrow();
            if (pr.coin_type() == reward_key) {
                let active = pr.end_time_ms() >= now_ms;
                let user_some = i < ulen && user_rewards.borrow(i).is_some();
                if (active || user_some) indices.push_back(i);
            };
        };
        i = i + 1;
    };
    indices
}

fun redeem_growth<Pool, CoinIn, SamCoin>(
    self: &SuilendAdapter<Pool, CoinIn, SamCoin>,
    lending_market: &mut LendingMarket<Pool>,
    clock: &Clock,
    rate_limiter_exemption: Option<RateLimiterExemption<Pool, CoinIn>>,
    ctx: &mut TxContext,
): Balance<CoinIn> {
    let c_token_amount = lending_market
        .obligation(self.obligation_owner_cap.obligation_id())
        .deposited_ctoken_amount<Pool, CoinIn>();

    let ctoken_ratio = lending_market.reserve<Pool, CoinIn>().ctoken_ratio();

    let current_value = ctoken_ratio.mul(decimal::from(c_token_amount)).saturating_floor();

    // If current value is less than tracked coin_in (shouldn't happen with positive APR),
    // don't try to redeem anything
    if (current_value <= self.coin_in) {
        return balance::zero<CoinIn>()
    };

    // Calculate the growth amount (current_value - self.coin_in)
    let growth = current_value - self.coin_in;

    // c_tokens worth `growth` of underlying, scoped to this obligation's own deposit:
    // growth * c_token_amount / current_value == growth / ctoken_ratio
    let ctokens_to_redeem = u64::mul_div_down(growth, c_token_amount, current_value);

    if (ctokens_to_redeem == 0) {
        return balance::zero<CoinIn>()
    };

    withdraw_inner(
        self,
        lending_market,
        clock,
        rate_limiter_exemption,
        ctokens_to_redeem,
        ctx,
    )
}

fun withdraw_sui_amount<Pool, CoinIn, SamCoin>(
    self: &SuilendAdapter<Pool, CoinIn, SamCoin>,
    lending_market: &mut LendingMarket<Pool>,
    clock: &Clock,
    rate_limiter_exemption: Option<RateLimiterExemption<Pool, CoinIn>>,
    sui_amount: u64,
    ctx: &mut TxContext,
): Balance<CoinIn> {
    let ctoken_ratio = lending_market.reserve<Pool, CoinIn>().ctoken_ratio();

    // floor(amount / ctoken_ratio) so the redeemed cTokens never exceed the requested underlying.
    let c_token_amount = decimal::from(sui_amount).div(ctoken_ratio).floor();

    // Clamp to the obligation's actual cToken balance. Each deposit mints floor(liquidity / ratio) cTokens
    // while crediting the full liquidity to coin_in, so accumulated sub-cToken dust makes coin_in exceed
    // the cToken-backed value; a full drain would otherwise redeem more cTokens than are held and abort.
    // The unredeemable dust remains as protocol yield.
    let deposited = lending_market
        .obligation(self.obligation_owner_cap.obligation_id())
        .deposited_ctoken_amount<Pool, CoinIn>();
    let c_token_amount = if (c_token_amount > deposited) deposited else c_token_amount;

    // A request below one cToken's value floors to zero; Suilend's `withdraw_ctokens` aborts on zero, so
    // deliver nothing and let the under-fill be absorbed, mirroring the staked path.
    if (c_token_amount == 0) {
        return balance::zero<CoinIn>()
    };

    withdraw_inner(
        self,
        lending_market,
        clock,
        rate_limiter_exemption,
        c_token_amount,
        ctx,
    )
}

fun withdraw_inner<Pool, CoinIn, SamCoin>(
    self: &SuilendAdapter<Pool, CoinIn, SamCoin>,
    lending_market: &mut LendingMarket<Pool>,
    clock: &Clock,
    rate_limiter_exemption: Option<RateLimiterExemption<Pool, CoinIn>>,
    amount: u64,
    ctx: &mut TxContext,
): Balance<CoinIn> {
    let cTokens = lending_market.withdraw_ctokens<Pool, CoinIn>(
        self.reserve_array_index,
        &self.obligation_owner_cap,
        clock,
        amount,
        ctx,
    );

    let mainToken = lending_market.redeem_ctokens_and_withdraw_liquidity(
        self.reserve_array_index,
        clock,
        cTokens,
        rate_limiter_exemption,
        ctx,
    );

    mainToken.into_balance()
}
