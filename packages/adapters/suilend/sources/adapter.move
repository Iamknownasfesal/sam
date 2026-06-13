// Copyright (c) 2026 Fesal
// SPDX-License-Identifier: LicenseRef-SAM-1.0

/// Suilend lending adapter. One shared `SuilendAdapter<Pool, CoinIn, SamCoin>` exists per Suilend
/// market a vault uses (the main reserve plus isolated markets); it owns the vault's position there
/// through its `ObligationOwnerCap` and tracks the deposited principal in `coin_in` so harvests pull
/// only the growth above it.
///
/// The adapter has two withdrawal shapes: the plain cToken redeem for ordinary reserves, and the
/// unstake flow (`SuiSystemState`) for the staked SUI reserve, whose deposits are liquid-staked and so
/// hold no plain liquidity. Reward emissions are claimed against the live reward slots (Suilend rotates
/// and reuses slot indices, so nothing is pinned statically), buffered per coin, and swapped to `CoinIn`
/// through admin-pinned Cetus pools once they cross the redeem floor.
module sam_suilend::suilend_adapter;

use cetus_clmm::{config::GlobalConfig, pool::Pool as CetusPool};
use interest_math::{fixed18::{Self, Fixed18}, u64};
use liquid_staking::liquid_staking::{Self, LiquidStakingInfo};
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
use std::type_name::{Self, TypeName};
use sui::{balance::{Self, Balance}, clock::Clock, coin::Coin, sui::SUI, table::{Self, Table}};
use sui_system::sui_system::SuiSystemState;
use suilend::{decimal, lending_market::{ObligationOwnerCap, LendingMarket, RateLimiterExemption}};

// === Constants ===

/// Default floor (overridable per adapter via `set_min_reward_redeem`): reward emissions are accumulated
/// in a per-coin buffer and only redeemed + swapped once they cross this amount. Below it a swap would
/// round its output to zero, so the reward is kept in the protocol to compound into the next harvest.
const DEFAULT_MIN_REWARD_REDEEM: u64 = 1_000_000;

// === Errors ===

/// A Cetus pool passed to a reward harvest does not match the adapter's admin-configured pool id.
const EWrongPool: u64 = 0;

/// `set_min_reward_redeem` was given 0, which would disable the sub-floor swap guard and let a no-emission
/// harvest attempt a zero-value Cetus swap (which aborts the whole approve cycle).
const EZeroFloor: u64 = 1;

// === Structs ===

public struct SuilendWitness<phantom Pool, phantom SamCoin>() has drop;

public struct SuilendAdapter<phantom Pool, phantom CoinIn, phantom SamCoin> has key, store {
    id: UID,
    /// Tracked principal in underlying units; harvests pull only the growth above it.
    coin_in: u64,
    obligation_owner_cap: ObligationOwnerCap<Pool>,
    reserve_array_index: u64,
    // Reward harvesting only swaps through these admin-pinned Cetus pools: `reward_pool_table` maps each
    // RewardCoin to its `RewardCoin/Mid` pool id, and `mid_pool` is the canonical `CoinIn/Mid` pool id.
    // A harvest passing any other pool aborts, so funds cannot be routed through an attacker's pool.
    reward_pool_table: Table<TypeName, ID>,
    mid_pool: ID,
    min_reward_redeem: u64,
    // Base lending APR learned from the cToken ratio, and reward-emission APR learned from realized
    // harvest flow. Routing weights only, never valuation; folded together at `end_approve`.
    apr: AprState,
    reward: RewardAprState,
}

/// A hot-potato accumulator for one approve cycle. `begin_approve` opens it (learning the APR, harvesting
/// the base growth, and snapshotting liquidity); `harvest_reward*` fold in any number of rewards, so a
/// reserve paying several reward tokens is handled by N calls rather than a fixed-arity variant;
/// `end_approve` reports the combined earnings and records the routing point. It has no abilities, so an
/// opened approval cannot be dropped without being finalized.
public struct RewardHarvest<phantom Pool, phantom CoinIn, phantom SamCoin> {
    earnings: Balance<CoinIn>,
    available: Fixed18,
    apr: Fixed18,
    depth: Fixed18,
}

// === Setup & Admin Functions ===

/// Create and share the adapter for one Suilend market, opening a fresh obligation for the vault.
/// Reward coins are configured afterwards via `set_reward_pool`.
public fun new<Pool, CoinIn, SamCoin>(
    lending_market: &mut LendingMarket<Pool>,
    reserve_array_index: u64,
    mid_pool: ID,
    _: &AdminWitness<SAM>,
    ctx: &mut TxContext,
) {
    transfer::public_share_object(SuilendAdapter<Pool, CoinIn, SamCoin> {
        id: object::new(ctx),
        coin_in: 0,
        obligation_owner_cap: lending_market.create_obligation(ctx),
        reserve_array_index,
        reward_pool_table: table::new(ctx),
        mid_pool,
        min_reward_redeem: DEFAULT_MIN_REWARD_REDEEM,
        apr: apr::new(),
        reward: reward_apr::new(),
    })
}

/// Pin the canonical `RewardCoin/Mid` Cetus pool for one reward coin (insert-or-replace). A harvest
/// passing any other pool aborts, so funds cannot be routed through an attacker's pool.
public fun set_reward_pool<Pool, CoinIn, SamCoin, RewardCoin>(
    self: &mut SuilendAdapter<Pool, CoinIn, SamCoin>,
    reward_pool: ID,
    _: &AdminWitness<SAM>,
) {
    table_util::upsert(
        &mut self.reward_pool_table,
        type_name::with_defining_ids<RewardCoin>(),
        reward_pool,
    );
}

/// Remove a reward coin's pinned pool so it can no longer be harvested.
public fun drop_reward_pool<Pool, CoinIn, SamCoin, RewardCoin>(
    self: &mut SuilendAdapter<Pool, CoinIn, SamCoin>,
    _: &AdminWitness<SAM>,
) {
    self.reward_pool_table.remove(type_name::with_defining_ids<RewardCoin>());
}

/// Set the canonical `CoinIn/Mid` Cetus pool id used as the second hop of every reward swap.
public fun set_mid_pool<Pool, CoinIn, SamCoin>(
    self: &mut SuilendAdapter<Pool, CoinIn, SamCoin>,
    mid_pool: ID,
    _: &AdminWitness<SAM>,
) {
    self.mid_pool = mid_pool;
}

/// Admin: set the minimum accumulated reward required before redeeming + swapping.
public fun set_min_reward_redeem<Pool, CoinIn, SamCoin>(
    self: &mut SuilendAdapter<Pool, CoinIn, SamCoin>,
    value: u64,
    _: &AdminWitness<SAM>,
) {
    assert!(value > 0, EZeroFloor);
    self.min_reward_redeem = value;
}

/// Admin: seed the learned APR (routing weight only; the on-chain learning keeps running on top).
public fun update_apr<Pool, CoinIn, SamCoin>(
    self: &mut SuilendAdapter<Pool, CoinIn, SamCoin>,
    apr: u256,
    _: &AdminWitness<SAM>,
) {
    self.apr.set(apr);
}

/// Admin: seed the reward buffer for `RewardCoin`. The next `harvest_reward*` for this coin swaps the
/// whole accumulated buffer once it crosses the floor, so this lets the reward swap path be exercised on
/// demand without waiting for protocol emissions to accrue.
public fun inject_reward<Pool, CoinIn, SamCoin, RewardCoin>(
    self: &mut SuilendAdapter<Pool, CoinIn, SamCoin>,
    reward: Coin<RewardCoin>,
    _: &AdminWitness<SAM>,
) {
    reward_buffer::add<RewardCoin>(&mut self.id, reward.into_balance());
}

// === Approve Cycle ===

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
): RewardHarvest<Pool, CoinIn, SamCoin> {
    let earnings = self.redeem_growth(lending_market, clock, rate_limiter_exemption, ctx);
    self.snapshot(state, lending_market, earnings)
}

/// Open an approval for the staked SUI reserve: learns the realized APR on-chain and harvests the accrued
/// growth through the unstake flow. Fold in any reserve rewards with `harvest_reward*`, then `end_approve`
/// (the staked reserve's base yield needs no swap).
public fun begin_approve_sui<Pool, SamCoin>(
    self: &mut SuilendAdapter<Pool, SUI, SamCoin>,
    state: &SAMState<SUI, SamCoin>,
    lending_market: &mut LendingMarket<Pool>,
    clock: &Clock,
    rate_limiter_exemption: Option<RateLimiterExemption<Pool, SUI>>,
    system_state: &mut SuiSystemState,
    ctx: &mut TxContext,
): RewardHarvest<Pool, SUI, SamCoin> {
    let earnings = self.redeem_growth_sui(
        lending_market,
        clock,
        rate_limiter_exemption,
        system_state,
        ctx,
    );
    self.snapshot(state, lending_market, earnings)
}

/// Fold one liquidity-mining reward into the harvest, swapped to `CoinIn` via the 2-hop Cetus route
/// `RewardCoin -> Mid -> CoinIn`. `reward_pool` is the `RewardCoin/Mid` pool and `mid_pool` the
/// `CoinIn/Mid` pool. Call once per reward token the reserve emits.
public fun harvest_reward<Pool, CoinIn, SamCoin, RewardCoin, Mid>(
    self: &mut SuilendAdapter<Pool, CoinIn, SamCoin>,
    harvest: &mut RewardHarvest<Pool, CoinIn, SamCoin>,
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
    self.reward.record(swapped.value());
    harvest.earnings.join(swapped);
}

/// Fold one liquidity-mining reward that is paired directly with `CoinIn` on Cetus into the harvest,
/// swapped in a single hop on the admin-pinned `CoinIn/RewardCoin` pool (e.g. a raw SUI emission on a
/// USDC vault, where the canonical pool is `CoinIn/SUI` and the two-hop route would need an impossible
/// `Mid/Mid` pool). Buffered below the redeem floor like the two-hop route.
public fun harvest_reward_direct<Pool, CoinIn, SamCoin, RewardCoin>(
    self: &mut SuilendAdapter<Pool, CoinIn, SamCoin>,
    harvest: &mut RewardHarvest<Pool, CoinIn, SamCoin>,
    lending_market: &mut LendingMarket<Pool>,
    global_config: &GlobalConfig,
    reward_pool: &mut CetusPool<CoinIn, RewardCoin>,
    clock: &Clock,
    ctx: &mut TxContext,
) {
    self.assert_reward_pool<Pool, CoinIn, SamCoin, RewardCoin>(object::id(reward_pool));

    let claimed = self.claim_rewards<Pool, CoinIn, SamCoin, RewardCoin>(lending_market, clock, ctx);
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

/// Fold an LST reward into the harvest via the redeem route: claim `RewardCoin` (a SUI liquid-staking
/// token), accumulate it in the per-coin buffer, and once the buffer crosses the floor redeem it back to
/// SUI (1:1 unstake, no thin-pool dependency or dust abort) and swap SUI -> CoinIn via Cetus. Below the
/// floor it stays buffered to compound into the next harvest. `lst_info` is the liquid-staking object for
/// `RewardCoin`; `mid_pool` is the CoinIn/SUI pool.
public fun harvest_reward_lst<Pool, CoinIn, SamCoin, RewardCoin: drop>(
    self: &mut SuilendAdapter<Pool, CoinIn, SamCoin>,
    harvest: &mut RewardHarvest<Pool, CoinIn, SamCoin>,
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
    self.reward.record(swapped.value());
    harvest.earnings.join(swapped);
}

/// Staked-SUI variant of `harvest_reward_lst`: claim the LST reward (e.g. sSUI) on the staked SUI reserve,
/// redeem it back to SUI (1:1 unstake) and fold it directly, since the vault coin is already SUI so no Cetus
/// swap is needed. Buffered below the floor to compound into the next harvest. This captures the samSUI
/// Suilend reserve's sSUI emission, which the plain staked approve leaves unharvested.
public fun harvest_reward_lst_native<Pool, SamCoin, RewardCoin: drop>(
    self: &mut SuilendAdapter<Pool, SUI, SamCoin>,
    harvest: &mut RewardHarvest<Pool, SUI, SamCoin>,
    lending_market: &mut LendingMarket<Pool>,
    lst_info: &mut LiquidStakingInfo<RewardCoin>,
    system_state: &mut SuiSystemState,
    clock: &Clock,
    ctx: &mut TxContext,
) {
    let claimed = self.claim_rewards<Pool, SUI, SamCoin, RewardCoin>(lending_market, clock, ctx);

    // Below the floor, keep accumulating in the protocol (do not pay out to the keeper).
    if (reward_buffer::add<RewardCoin>(&mut self.id, claimed) < self.min_reward_redeem) {
        return
    };
    let reward = reward_buffer::take<RewardCoin>(&mut self.id);

    // Redeem the LST back to SUI (1:1 unstake; works for any amount) and fold; CoinIn is SUI, no swap.
    let sui = liquid_staking::redeem<RewardCoin>(lst_info, reward.into_coin(ctx), system_state, ctx)
        .into_balance();
    self.reward.record(sui.value());
    harvest.earnings.join(sui);
}

/// Finalize the approval: fold this cycle's realized reward emissions into the base ratio APR, report the
/// reserve's available liquidity + accumulated earnings onto the shared request, and record the (apr,
/// depth) routing point so `rebalance_optimal` weights this reserve by its total APY (base + rewards).
public fun end_approve<Pool, CoinIn, SamCoin>(
    self: &mut SuilendAdapter<Pool, CoinIn, SamCoin>,
    state: &mut SAMState<CoinIn, SamCoin>,
    protocol_request: &mut ProtocolRequest<CoinIn>,
    harvest: RewardHarvest<Pool, CoinIn, SamCoin>,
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
        SuilendWitness<Pool, SamCoin>(),
        av,
        ctx,
    );
}

// === Allocation (deposit side) ===

/// Consume a rebalance request bound for this market and deposit its funds into the vault's obligation.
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

    let ctokens = lending_market.deposit_liquidity_and_mint_ctokens(
        self.reserve_array_index,
        clock,
        coin_in.into_coin(ctx),
        ctx,
    );

    lending_market.deposit_ctokens_into_obligation(
        self.reserve_array_index,
        &self.obligation_owner_cap,
        clock,
        ctokens,
        ctx,
    )
}

// === Withdrawal Fills ===

/// Fill a user withdraw request from a non-staked reserve.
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
        self.redeem_underlying(lending_market, clock, rate_limiter_exemption, amount, ctx),
        SuilendWitness<Pool, SamCoin>(),
        av,
        ctx,
    )
}

/// Fill the from-side of a rebalance request from a non-staked reserve, so funds can be moved from this
/// market to another protocol or back to idle.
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
        self.redeem_underlying(lending_market, clock, rate_limiter_exemption, amount, ctx),
        SuilendWitness<Pool, SamCoin>(),
        av,
        ctx,
    )
}

/// Staked-reserve variant of `withdraw_wdr` for SUI. The Suilend SUI reserve liquid-stakes its deposits,
/// so its plain liquidity balance is zero; withdrawing goes through the request -> unstake -> fulfill
/// flow with the `SuiSystemState`.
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

    let redeemed = self.unstake_underlying(
        lending_market,
        clock,
        rate_limiter_exemption,
        system_state,
        amount,
        ctx,
    );

    let redeemed = self.restake_excess(lending_market, clock, redeemed, amount, ctx);

    state.fill_withdraw_request(
        withdraw_request,
        redeemed,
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

    let redeemed = self.unstake_underlying(
        lending_market,
        clock,
        rate_limiter_exemption,
        system_state,
        amount,
        ctx,
    );

    let redeemed = self.restake_excess(lending_market, clock, redeemed, amount, ctx);

    state.fill_rebalance_request(
        rebalance_request,
        redeemed,
        SuilendWitness<Pool, SamCoin>(),
        av,
        ctx,
    )
}

// === View Functions ===

/// The witness type this adapter approves and consumes requests with.
public fun witness_type<Pool, SamCoin>(): TypeName {
    type_name::with_defining_ids<SuilendWitness<Pool, SamCoin>>()
}

/// The configured minimum reward buffer required before redeeming + swapping.
public fun min_reward_redeem<Pool, CoinIn, SamCoin>(
    self: &SuilendAdapter<Pool, CoinIn, SamCoin>,
): u64 {
    self.min_reward_redeem
}

// === Internal: Growth & Redemption ===

/// Read the obligation's cToken position and the reserve's cToken ratio once, learn the realized APR
/// on-chain from the ratio (it rises with yield independently of our deposits/withdrawals/harvests; its
/// own WAD scale cancels in the growth fraction), and return `(growth, c_token_amount, current_value)`
/// where `growth` is the position value above the tracked principal.
fun learn_and_growth<Pool, CoinIn, SamCoin>(
    self: &mut SuilendAdapter<Pool, CoinIn, SamCoin>,
    lending_market: &LendingMarket<Pool>,
    clock: &Clock,
): (u64, u64, u64) {
    let c_token_amount = lending_market
        .obligation(self.obligation_owner_cap.obligation_id())
        .deposited_ctoken_amount<Pool, CoinIn>();

    let ctoken_ratio = lending_market.reserve<Pool, CoinIn>().ctoken_ratio();
    let current_value = ctoken_ratio.mul(decimal::from(c_token_amount)).saturating_floor();

    self.apr.observe_ratio(decimal::to_scaled_val(ctoken_ratio), clock.timestamp_ms());

    let growth = if (current_value <= self.coin_in) 0 else current_value - self.coin_in;
    (growth, c_token_amount, current_value)
}

/// Learn the APR and harvest the accrued growth of a non-staked position. Returns the harvested balance
/// (zero when nothing has accrued).
fun redeem_growth<Pool, CoinIn, SamCoin>(
    self: &mut SuilendAdapter<Pool, CoinIn, SamCoin>,
    lending_market: &mut LendingMarket<Pool>,
    clock: &Clock,
    rate_limiter_exemption: Option<RateLimiterExemption<Pool, CoinIn>>,
    ctx: &mut TxContext,
): Balance<CoinIn> {
    let (growth, c_token_amount, current_value) = self.learn_and_growth(lending_market, clock);
    if (growth == 0) {
        return balance::zero<CoinIn>()
    };

    // cTokens worth `growth` of underlying, scoped to this obligation's own deposit:
    // growth * c_token_amount / current_value == growth / ctoken_ratio
    let ctokens_to_redeem = u64::mul_div_down(growth, c_token_amount, current_value);
    if (ctokens_to_redeem == 0) {
        return balance::zero<CoinIn>()
    };

    self.redeem_ctokens(lending_market, clock, rate_limiter_exemption, ctokens_to_redeem, ctx)
}

/// Staked-SUI variant of `redeem_growth`: harvests the accrued growth through the unstake flow.
fun redeem_growth_sui<Pool, SamCoin>(
    self: &mut SuilendAdapter<Pool, SUI, SamCoin>,
    lending_market: &mut LendingMarket<Pool>,
    clock: &Clock,
    rate_limiter_exemption: Option<RateLimiterExemption<Pool, SUI>>,
    system_state: &mut SuiSystemState,
    ctx: &mut TxContext,
): Balance<SUI> {
    let (growth, _, _) = self.learn_and_growth(lending_market, clock);

    // Fold back any sub-cToken unstake dust `restake_excess` buffered under the SUI key: it could not mint a
    // cToken to restake, so it accumulates here and (lacking a SUI reward route on a SUI vault) would
    // otherwise strand forever. Crediting it as realized growth is the same treatment NAVI gives its `dust`.
    let mut harvested = reward_buffer::take<SUI>(&mut self.id);
    if (growth == 0) {
        return harvested
    };

    harvested.join(
        self.unstake_underlying(
            lending_market,
            clock,
            rate_limiter_exemption,
            system_state,
            growth,
            ctx,
        ),
    );
    harvested
}

/// Redeem up to `amount` of underlying from a non-staked reserve (never more; sub-cToken remainders
/// under-deliver within the requests' dust tolerance).
fun redeem_underlying<Pool, CoinIn, SamCoin>(
    self: &SuilendAdapter<Pool, CoinIn, SamCoin>,
    lending_market: &mut LendingMarket<Pool>,
    clock: &Clock,
    rate_limiter_exemption: Option<RateLimiterExemption<Pool, CoinIn>>,
    amount: u64,
    ctx: &mut TxContext,
): Balance<CoinIn> {
    let ctoken_ratio = lending_market.reserve<Pool, CoinIn>().ctoken_ratio();

    // floor(amount / ctoken_ratio) so the redeemed cTokens never exceed the requested underlying.
    let c_token_amount = decimal::from(amount).div(ctoken_ratio).floor();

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

    self.redeem_ctokens(lending_market, clock, rate_limiter_exemption, c_token_amount, ctx)
}

/// Redeem up to `sui_amount` of underlying from the staked SUI reserve through the unstake flow.
/// Unstaking pays out principal plus accrued staking rewards, so the result can EXCEED `sui_amount`;
/// request fills cap it with `restake_excess`, the growth harvest folds all of it.
fun unstake_underlying<Pool, SamCoin>(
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

    let ctokens = lending_market.withdraw_ctokens<Pool, SUI>(
        self.reserve_array_index,
        &self.obligation_owner_cap,
        clock,
        c_token_amount,
        ctx,
    );

    let liquidity_request = lending_market.redeem_ctokens_and_withdraw_liquidity_request<Pool, SUI>(
        self.reserve_array_index,
        clock,
        ctokens,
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

/// Withdraw `c_token_amount` cTokens from the obligation and redeem them for underlying liquidity.
fun redeem_ctokens<Pool, CoinIn, SamCoin>(
    self: &SuilendAdapter<Pool, CoinIn, SamCoin>,
    lending_market: &mut LendingMarket<Pool>,
    clock: &Clock,
    rate_limiter_exemption: Option<RateLimiterExemption<Pool, CoinIn>>,
    c_token_amount: u64,
    ctx: &mut TxContext,
): Balance<CoinIn> {
    let ctokens = lending_market.withdraw_ctokens<Pool, CoinIn>(
        self.reserve_array_index,
        &self.obligation_owner_cap,
        clock,
        c_token_amount,
        ctx,
    );

    lending_market
        .redeem_ctokens_and_withdraw_liquidity(
            self.reserve_array_index,
            clock,
            ctokens,
            rate_limiter_exemption,
            ctx,
        )
        .into_balance()
}

/// Caps `redeemed` to exactly `amount` for the request fill. Unstaking returns principal plus accrued
/// staking rewards, so `redeemed` can exceed `amount`. The excess is re-staked into the obligation (it
/// stays as vault yield). Sub-cToken dust (1 MIST when ctoken_ratio > 1) cannot mint a cToken, so it is
/// buffered rather than aborting the whole withdrawal.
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
        reward_buffer::add<SUI>(&mut self.id, excess);
        return redeemed
    };

    let ctokens = lending_market.deposit_liquidity_and_mint_ctokens<Pool, SUI>(
        self.reserve_array_index,
        clock,
        excess.into_coin(ctx),
        ctx,
    );

    lending_market.deposit_ctokens_into_obligation<Pool, SUI>(
        self.reserve_array_index,
        &self.obligation_owner_cap,
        clock,
        ctokens,
        ctx,
    );

    redeemed
}

/// Build a `RewardHarvest` carrying `earnings`, snapshotting the reserve's available liquidity, depth, and
/// the learned APR. The `harvest_reward*` functions fold rewards into it before `end_approve`.
fun snapshot<Pool, CoinIn, SamCoin>(
    self: &SuilendAdapter<Pool, CoinIn, SamCoin>,
    state: &SAMState<CoinIn, SamCoin>,
    lending_market: &LendingMarket<Pool>,
    earnings: Balance<CoinIn>,
): RewardHarvest<Pool, CoinIn, SamCoin> {
    let decimals = state.decimals();
    // `reserve<P,T>()` linearly scans every reserve in the market (TypeName equality per element), so read
    // its withdrawable `available_amount` once and derive both fields: `available` is our position capped
    // by it (so a withdraw is never sized beyond what the reserve can return), `depth` is the cash itself.
    let available_amount = lending_market.reserve<Pool, CoinIn>().available_amount();
    let available = if (available_amount < self.coin_in) available_amount else self.coin_in;
    RewardHarvest {
        earnings,
        available: fixed18::u64_to_fixed18(available, decimals),
        depth: fixed18::u64_to_fixed18(available_amount, decimals),
        apr: fixed18::from_raw_u256(self.apr.value()),
    }
}

// === Internal: Reward Claiming & Routing ===

/// Abort unless `pool_id` is the admin-pinned `RewardCoin/Mid` Cetus pool for `RewardCoin`.
fun assert_reward_pool<Pool, CoinIn, SamCoin, RewardCoin>(
    self: &SuilendAdapter<Pool, CoinIn, SamCoin>,
    pool_id: ID,
) {
    assert!(
        pool_id == *self.reward_pool_table.borrow(type_name::with_defining_ids<RewardCoin>()),
        EWrongPool,
    );
}

/// Claim this reserve's reward emissions and swap them to `CoinIn` via a 2-hop Cetus route:
/// RewardCoin (A of `reward_pool`) -> Mid (B) -> CoinIn (A of `mid_pool`). Each leg is buffered below
/// the swap floor (a sub-floor 2-hop swap rounds its output to zero and Cetus aborts), so dust is kept
/// in the protocol to compound into the next harvest, never paid to the caller.
fun swap_rewards_route<Pool, CoinIn, SamCoin, RewardCoin, Mid>(
    self: &mut SuilendAdapter<Pool, CoinIn, SamCoin>,
    lending_market: &mut LendingMarket<Pool>,
    global_config: &GlobalConfig,
    reward_pool: &mut CetusPool<RewardCoin, Mid>,
    mid_pool: &mut CetusPool<CoinIn, Mid>,
    clock: &Clock,
    ctx: &mut TxContext,
): Balance<CoinIn> {
    self.assert_reward_pool<Pool, CoinIn, SamCoin, RewardCoin>(object::id(reward_pool));
    assert!(object::id(mid_pool) == self.mid_pool, EWrongPool);

    let claimed = self.claim_rewards<Pool, CoinIn, SamCoin, RewardCoin>(lending_market, clock, ctx);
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

/// Claim + buffer the LST reward; redeem to SUI and swap to `CoinIn` once the buffer is large enough.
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

    // Below the floor, keep accumulating in the protocol (do not pay out to the keeper).
    if (reward_buffer::add<RewardCoin>(&mut self.id, claimed) < self.min_reward_redeem) {
        return balance::zero<CoinIn>()
    };
    let reward = reward_buffer::take<RewardCoin>(&mut self.id);

    // hop 1: redeem the LST back to SUI (1:1 unstake; works for any amount).
    let sui = liquid_staking::redeem<RewardCoin>(lst_info, reward.into_coin(ctx), system_state, ctx)
        .into_balance();

    // hop 2: SUI -> CoinIn on the CoinIn/SUI pool. No additional floor (0): the reward already cleared the
    // floor in LST units before being redeemed, so swap whatever was redeemed. `buffered_swap` still skips a
    // completely empty buffer, so a zero redeem can't trigger a zero-value swap.
    cetus_swap::buffered_swap_b_to_a<CoinIn, SUI>(
        &mut self.id,
        sui,
        0,
        global_config,
        mid_pool,
        clock,
    )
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
