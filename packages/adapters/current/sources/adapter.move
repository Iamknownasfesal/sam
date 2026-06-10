// Copyright (c) 2026 Fesal
// SPDX-License-Identifier: LicenseRef-SAM-1.0

/// Current lending adapter. Current is a cToken market (Scallop-family): supplying mints cTokens whose
/// per-share exchange rate rises with interest, and the position lives in an obligation the adapter owns.
/// The base APR is learned from that exchange rate (like Suilend); withdrawals go through `withdraw_as_coin`
/// and pass the shared `XOracle` by reference. The vault carries no debt, so no price refresh is needed.
/// Reward emissions are claimed per `(reward_type, reward_index)` and either folded directly (a reward that
/// is already `CoinIn`) or swapped to `CoinIn` in a single Cetus hop on an admin-pinned pool.
module sam_current_adapter::current_adapter;

use cetus_clmm::{config::GlobalConfig, pool::{Self, Pool as CetusPool}, tick_math};
use math::float;
use protocol::{
    app::ProtocolApp,
    coin_decimals_registry::CoinDecimalsRegistry,
    deposit as current_deposit,
    enter_market,
    liquidity_mining,
    market::{Self, Market},
    market_type::MainMarket,
    obligation::{Self, ObligationOwnerCap},
    withdraw as current_withdraw
};
use x_oracle::x_oracle::XOracle;
use interest_math::fixed18::{Self, Fixed18};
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
use std::type_name::{Self, TypeName};
use sui::{balance::{Self, Balance}, clock::Clock, coin::{Self, Coin}, dynamic_field as df, table::{Self, Table}};

/// Default floor (overridable): a reward swap below this rounds its Cetus output to zero, so it is buffered
/// to compound into the next harvest instead of being lost. Native (CoinIn) rewards skip the floor.
const DEFAULT_MIN_REWARD_REDEEM: u64 = 1_000_000;

/// Below this much harvestable base growth the redeem is skipped: a sub-cToken withdraw floors to zero and
/// Current aborts on it, so the dust is left to compound into the next cycle.
const MIN_HARVEST: u64 = 1_000;

/// A Cetus pool passed to a reward swap does not match the adapter's admin-pinned pool id.
const EWrongPool: u64 = 0;

/// Dynamic-field key for the accumulated reward buffer, one `Balance<T>` per swap reward / intermediate
/// coin type (a heterogeneous, type-keyed map a plain field can't hold).
public struct RewardBufferKey has copy, drop, store { coin: TypeName }

public struct CurrentWitness<phantom SamCoin>() has drop;

/// Holds the vault's Current position. The obligation is owned via `obligation_owner_cap`; `coin_in` tracks
/// the supplied principal (harvests pull only the growth above it). `reward_pool_table` pins, per reward
/// coin that must be swapped, the canonical `CoinIn/RewardCoin` Cetus pool so a harvest cannot route through
/// an attacker's pool; a reward that is already `CoinIn` needs no entry.
public struct CurrentAdapter<phantom CoinIn, phantom SamCoin> has key, store {
    id: UID,
    coin_in: u64,
    obligation_owner_cap: ObligationOwnerCap,
    // Withdraw/redeem over-delivery dust, held as raw CoinIn until the next harvest folds it into earnings.
    dust: Balance<CoinIn>,
    reward_pool_table: Table<TypeName, ID>,
    min_reward_redeem: u64,
    // Base lending APR learned from the cToken exchange rate (routing weight only, never valuation), with
    // the ratio value + sync time the learning is measured against.
    apr: u256,
    apr_ratio: u256,
    apr_sync_ms: u64,
    // Reward-emission APR accounting: realized swapped/folded reward value annualized against principal.
    reward_flow: u64,
    reward_apr: u256,
    reward_sync_ms: u64,
}

/// A hot-potato accumulator for one approve cycle. `begin_approve` opens it (learning the APR, harvesting
/// base growth, snapshotting liquidity); `harvest_reward_native` / `harvest_reward_swap` fold in any number
/// of rewards; `end_approve` reports the combined earnings and records the routing point.
public struct RewardHarvest<phantom CoinIn, phantom SamCoin> {
    earnings: Balance<CoinIn>,
    available: Fixed18,
    apr: Fixed18,
    depth: Fixed18,
}

public fun new<CoinIn, SamCoin>(
    app: &ProtocolApp,
    market: &mut Market<MainMarket>,
    _: &AdminWitness<SAM>,
    ctx: &mut TxContext,
) {
    let obligation_owner_cap = enter_market::enter_market_return(app, market, ctx);
    transfer::public_share_object(CurrentAdapter<CoinIn, SamCoin> {
        id: object::new(ctx),
        coin_in: 0,
        obligation_owner_cap,
        dust: balance::zero(),
        reward_pool_table: table::new(ctx),
        min_reward_redeem: DEFAULT_MIN_REWARD_REDEEM,
        apr: 0,
        apr_ratio: 0,
        apr_sync_ms: 0,
        reward_flow: 0,
        reward_apr: 0,
        reward_sync_ms: 0,
    })
}

/// Pin the canonical `CoinIn/RewardCoin` Cetus pool for a reward coin that is swapped to `CoinIn`.
public fun set_reward_pool<CoinIn, SamCoin, RewardCoin>(
    self: &mut CurrentAdapter<CoinIn, SamCoin>,
    reward_pool: ID,
    _: &AdminWitness<SAM>,
) {
    let key = type_name::with_defining_ids<RewardCoin>();
    if (self.reward_pool_table.contains(key)) {
        self.reward_pool_table.remove(key);
    };
    self.reward_pool_table.add(key, reward_pool);
}

/// Remove a swap reward's pinned pool so it can no longer be harvested through this adapter.
public fun drop_reward_pool<CoinIn, SamCoin, RewardCoin>(
    self: &mut CurrentAdapter<CoinIn, SamCoin>,
    _: &AdminWitness<SAM>,
) {
    self.reward_pool_table.remove(type_name::with_defining_ids<RewardCoin>());
}

/// Admin: set the minimum accumulated reward required before a swap reward is redeemed.
public fun set_min_reward_redeem<CoinIn, SamCoin>(
    self: &mut CurrentAdapter<CoinIn, SamCoin>,
    value: u64,
    _: &AdminWitness<SAM>,
) {
    self.min_reward_redeem = value;
}

public fun min_reward_redeem<CoinIn, SamCoin>(self: &CurrentAdapter<CoinIn, SamCoin>): u64 {
    self.min_reward_redeem
}

public fun update_apr<CoinIn, SamCoin>(
    self: &mut CurrentAdapter<CoinIn, SamCoin>,
    apr: u256,
    _: &AdminWitness<SAM>,
) {
    self.apr = apr;
}

// === Deposit / withdraw ===

/// Deploy one rebalance request's funds into the Current obligation, tracking them as principal.
public fun allocate_to_protocol<CoinIn, SamCoin>(
    self: &mut CurrentAdapter<CoinIn, SamCoin>,
    state: &mut SAMState<CoinIn, SamCoin>,
    app: &ProtocolApp,
    market: &mut Market<MainMarket>,
    rebalance_request: RebalanceRequest<CoinIn, SamCoin>,
    clock: &Clock,
    av: &AllowedVersions,
    ctx: &mut TxContext,
) {
    let coin_in = state.allocate_to_protocol(rebalance_request, CurrentWitness<SamCoin>(), av, ctx);
    self.coin_in = self.coin_in + coin_in.value();
    current_deposit::deposit<MainMarket, CoinIn>(
        app,
        market,
        &self.obligation_owner_cap,
        coin_in.into_coin(ctx),
        clock,
        ctx,
    );
}

/// Withdraw exactly `amount` of underlying from the obligation, untrack it from `coin_in`, and cap the
/// delivery at `amount` (over-delivery dust is buffered for the next harvest).
fun redeem_exact<CoinIn, SamCoin>(
    self: &mut CurrentAdapter<CoinIn, SamCoin>,
    app: &ProtocolApp,
    market: &mut Market<MainMarket>,
    registry: &CoinDecimalsRegistry,
    x_oracle: &XOracle,
    amount: u64,
    clock: &Clock,
    ctx: &mut TxContext,
): Balance<CoinIn> {
    let coin_type = type_name::with_defining_ids<CoinIn>();
    let held_ctokens = market
        .borrow_obligation<MainMarket>(self.obligation_owner_cap.id())
        .ctoken_amount_by_coin<MainMarket>(coin_type);
    let exchange_rate = market.exchange_rate<MainMarket>(coin_type);
    // The held cTokens back at most this much underlying; coin_in can sit above it by rounding dust, so cap
    // the requested amount at the real held value. The shortfall settles within the wdr/rbr under-fill envelope.
    let amount = amount.min(float::floor(float::mul_u64(exchange_rate, held_ctokens)));

    // The held value can also sit a few units above coin_in once supply interest has accrued past the tracked
    // principal but below the harvest floor, so drop coin_in by at most itself rather than underflowing.
    self.coin_in = if (self.coin_in > amount) self.coin_in - amount else 0;
    if (amount == 0) return balance::zero<CoinIn>();

    // withdraw_as_coin redeems a cToken amount, not an underlying amount. Convert the underlying target to
    // cTokens (rounded up so the redeemed coin covers it) and cap at the held balance so the split can never
    // ask for more cTokens than the obligation holds (which would abort ctoken_table::split_ctoken, 203).
    let ctokens = float::ceil(float::div(float::from(amount), exchange_rate)).min(held_ctokens);
    let redeemed = current_withdraw::withdraw_as_coin<MainMarket, CoinIn>(
        app,
        market,
        &self.obligation_owner_cap,
        registry,
        ctokens,
        x_oracle,
        clock,
        ctx,
    ).into_balance();

    self.buffer_excess(redeemed, amount)
}

/// The underlying value the obligation's held cTokens currently back, i.e. the most this adapter can
/// actually redeem. `coin_in` can sit above this by accumulated rounding dust (see `redeem_exact`).
fun withdrawable_value<CoinIn, SamCoin>(
    self: &CurrentAdapter<CoinIn, SamCoin>,
    market: &Market<MainMarket>,
): u64 {
    let coin_type = type_name::with_defining_ids<CoinIn>();
    let ctoken_amount = market
        .borrow_obligation<MainMarket>(self.obligation_owner_cap.id())
        .ctoken_amount_by_coin<MainMarket>(coin_type);
    float::floor(float::mul_u64(market.exchange_rate<MainMarket>(coin_type), ctoken_amount))
}

/// Cap `redeemed` at `amount`; the excess (an over-delivery on the redeem) is buffered as raw CoinIn and
/// folded into the next harvest, so it can never trip the `<= amount` fill assert.
fun buffer_excess<CoinIn, SamCoin>(
    self: &mut CurrentAdapter<CoinIn, SamCoin>,
    mut redeemed: Balance<CoinIn>,
    amount: u64,
): Balance<CoinIn> {
    if (redeemed.value() <= amount) return redeemed;
    let excess_value = redeemed.value() - amount;
    self.dust.join(redeemed.split(excess_value));
    redeemed
}

public fun withdraw_wdr<CoinIn, SamCoin>(
    self: &mut CurrentAdapter<CoinIn, SamCoin>,
    state: &mut SAMState<CoinIn, SamCoin>,
    app: &ProtocolApp,
    market: &mut Market<MainMarket>,
    registry: &CoinDecimalsRegistry,
    x_oracle: &XOracle,
    withdraw_request: &mut WithdrawRequest<CoinIn, SamCoin>,
    clock: &Clock,
    av: &AllowedVersions,
    ctx: &mut TxContext,
) {
    let amount = withdraw_request.get_coin_amount();
    let redeemed = self.redeem_exact(app, market, registry, x_oracle, amount, clock, ctx);
    state.fill_withdraw_request(withdraw_request, redeemed, CurrentWitness<SamCoin>(), av, ctx)
}

public fun withdraw_rbr<CoinIn, SamCoin>(
    self: &mut CurrentAdapter<CoinIn, SamCoin>,
    state: &mut SAMState<CoinIn, SamCoin>,
    app: &ProtocolApp,
    market: &mut Market<MainMarket>,
    registry: &CoinDecimalsRegistry,
    x_oracle: &XOracle,
    rebalance_request: &mut RebalanceRequest<CoinIn, SamCoin>,
    clock: &Clock,
    av: &AllowedVersions,
    ctx: &mut TxContext,
) {
    let amount = rebalance_request.amount();
    let redeemed = self.redeem_exact(app, market, registry, x_oracle, amount, clock, ctx);
    state.fill_rebalance_request(rebalance_request, redeemed, CurrentWitness<SamCoin>(), av, ctx)
}

// === Approve cycle ===

/// Open an approval: learn the realized APR from the cToken exchange rate, harvest the accrued base growth,
/// snapshot liquidity. Fold in rewards with `harvest_reward_*`, then finalize with `end_approve`.
public fun begin_approve<CoinIn, SamCoin>(
    self: &mut CurrentAdapter<CoinIn, SamCoin>,
    state: &SAMState<CoinIn, SamCoin>,
    app: &ProtocolApp,
    market: &mut Market<MainMarket>,
    registry: &CoinDecimalsRegistry,
    x_oracle: &XOracle,
    clock: &Clock,
    ctx: &mut TxContext,
): RewardHarvest<CoinIn, SamCoin> {
    // Falls back to reporting our own position as depth (no reserve-cash hint): callers that can read the
    // reserve cash off-chain should use `begin_approve_with_depth` so a fresh adapter isn't stranded at zero.
    let reserve_cash = self.coin_in;
    self.begin_approve_with_depth(state, app, market, registry, x_oracle, reserve_cash, clock, ctx)
}

/// Open an approval reporting `reserve_cash` (the reserve's withdrawable underlying, read off-chain) as the
/// depth + available-liquidity basis, so the optimizer can size and exit a Current position correctly.
public fun begin_approve_with_depth<CoinIn, SamCoin>(
    self: &mut CurrentAdapter<CoinIn, SamCoin>,
    state: &SAMState<CoinIn, SamCoin>,
    app: &ProtocolApp,
    market: &mut Market<MainMarket>,
    registry: &CoinDecimalsRegistry,
    x_oracle: &XOracle,
    reserve_cash: u64,
    clock: &Clock,
    ctx: &mut TxContext,
): RewardHarvest<CoinIn, SamCoin> {
    let earnings = self.redeem_growth(app, market, registry, x_oracle, clock, ctx);
    let held = self.withdrawable_value(market);
    self.snapshot(state, earnings, reserve_cash, held)
}

/// Learn the APR from the cToken exchange rate and return the base growth above the tracked principal,
/// redeemed to `CoinIn`. Any dust buffered by past withdrawals is folded in too.
fun redeem_growth<CoinIn, SamCoin>(
    self: &mut CurrentAdapter<CoinIn, SamCoin>,
    app: &ProtocolApp,
    market: &mut Market<MainMarket>,
    registry: &CoinDecimalsRegistry,
    x_oracle: &XOracle,
    clock: &Clock,
    ctx: &mut TxContext,
): Balance<CoinIn> {
    let coin_type = type_name::with_defining_ids<CoinIn>();
    let ctoken_amount = market
        .borrow_obligation<MainMarket>(self.obligation_owner_cap.id())
        .ctoken_amount_by_coin<MainMarket>(coin_type);
    let exchange_rate = market.exchange_rate<MainMarket>(coin_type);
    let current_value = float::floor(float::mul_u64(exchange_rate, ctoken_amount));

    // Learn the APR from the exchange rate (value / shares), which rises with supply interest independently
    // of our deposits/withdrawals/harvests.
    let ratio = apr::ratio_from_amounts(current_value, ctoken_amount);
    let (a, ratio_next, sync) = apr::update_apr_from_ratio(
        self.apr,
        self.apr_ratio,
        self.apr_sync_ms,
        ratio,
        clock.timestamp_ms(),
    );
    self.apr = a;
    self.apr_ratio = ratio_next;
    self.apr_sync_ms = sync;

    let mut earnings = self.dust.withdraw_all();
    if (current_value > self.coin_in) {
        let growth = current_value - self.coin_in;
        // A sub-cToken redeem floors to zero and Current aborts on it; leave such dust to compound.
        if (growth >= MIN_HARVEST) {
            // withdraw_as_coin redeems a cToken amount; convert the underlying growth to cTokens (rounded down
            // so the harvest never reaches into principal) before redeeming.
            let ctokens = float::floor(float::div(float::from(growth), exchange_rate));
            earnings.join(
                current_withdraw::withdraw_as_coin<MainMarket, CoinIn>(
                    app,
                    market,
                    &self.obligation_owner_cap,
                    registry,
                    ctokens,
                    x_oracle,
                    clock,
                    ctx,
                ).into_balance(),
            );
        };
    };
    earnings
}

/// Snapshot the reserve's withdrawable liquidity, depth, and learned APR onto a fresh harvest. Current's
/// reserve cash has no public on-chain accessor, so `reserve_cash` (the reserve's withdrawable underlying)
/// is read off-chain and passed in: `available` (the from-side withdrawable) is our position capped at that
/// cash, and `depth` (the to-side capacity the optimizer caps a target against) is the reserve cash itself.
/// Reporting the position as depth would strand a fresh adapter at zero capacity and starve its bootstrap.
fun snapshot<CoinIn, SamCoin>(
    self: &CurrentAdapter<CoinIn, SamCoin>,
    state: &SAMState<CoinIn, SamCoin>,
    earnings: Balance<CoinIn>,
    reserve_cash: u64,
    held: u64,
): RewardHarvest<CoinIn, SamCoin> {
    let decimals = state.decimals();
    // Report the obligation's real cToken-backed value (capped at the reserve's withdrawable cash) as the
    // from-side available, not coin_in: coin_in can sit above the held value by accumulated redeem rounding,
    // and over-reporting it makes the withdraw planning allocate Current more than it can deliver, which
    // then breaches the wdr/rbr under-fill envelope and aborts the withdraw.
    let withdrawable = if (reserve_cash < held) reserve_cash else held;
    RewardHarvest {
        earnings,
        available: fixed18::u64_to_fixed18(withdrawable, decimals),
        depth: fixed18::u64_to_fixed18(reserve_cash, decimals),
        apr: self.get_apr(),
    }
}

/// Finalize: fold this cycle's reward emissions into the base APR, report the reserve's available liquidity
/// + accumulated earnings onto the request, and record the (apr, depth) routing point.
public fun end_approve<CoinIn, SamCoin>(
    self: &mut CurrentAdapter<CoinIn, SamCoin>,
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
        CurrentWitness<SamCoin>(),
        av,
        ctx,
    );
}

// === Reward harvesting ===

/// Fold a reward stream that is already `CoinIn` (e.g. a SUI emission on a SUI vault, or USDC on a USDC
/// vault) directly into the harvest. No swap, so no floor.
public fun harvest_reward_native<CoinIn, SamCoin>(
    self: &mut CurrentAdapter<CoinIn, SamCoin>,
    harvest: &mut RewardHarvest<CoinIn, SamCoin>,
    app: &ProtocolApp,
    market: &mut Market<MainMarket>,
    reward_type: u8,
    reward_index: u64,
    clock: &Clock,
    ctx: &mut TxContext,
) {
    // Claiming a reward on a reserve the obligation has no deposit in aborts (no user reward manager yet),
    // so skip until the first allocation has landed.
    if (!self.has_deposit(market)) return;
    let claimed = liquidity_mining::claim_reward_as_coin<MainMarket, CoinIn, CoinIn>(
        app,
        market,
        &self.obligation_owner_cap,
        reward_type,
        reward_index,
        clock,
        ctx,
    ).into_balance();
    self.reward_flow = self.reward_flow + claimed.value();
    harvest.earnings.join(claimed);
}

/// Fold a reward stream paid in `RewardCoin` (not `CoinIn`) into the harvest, swapped in a single Cetus hop
/// on the admin-pinned `CoinIn/RewardCoin` pool (e.g. a SUI emission on a USDC vault). Buffered below the
/// floor so a sub-floor swap that would round to zero is kept to compound into the next harvest.
public fun harvest_reward_swap<CoinIn, SamCoin, RewardCoin>(
    self: &mut CurrentAdapter<CoinIn, SamCoin>,
    harvest: &mut RewardHarvest<CoinIn, SamCoin>,
    app: &ProtocolApp,
    market: &mut Market<MainMarket>,
    global_config: &GlobalConfig,
    reward_pool: &mut CetusPool<CoinIn, RewardCoin>,
    reward_type: u8,
    reward_index: u64,
    clock: &Clock,
    ctx: &mut TxContext,
) {
    let key = type_name::with_defining_ids<RewardCoin>();
    assert!(object::id(reward_pool) == *self.reward_pool_table.borrow(key), EWrongPool);

    // Skip until the first allocation has landed (claiming with no deposit aborts).
    if (!self.has_deposit(market)) return;
    let claimed = liquidity_mining::claim_reward_as_coin<MainMarket, CoinIn, RewardCoin>(
        app,
        market,
        &self.obligation_owner_cap,
        reward_type,
        reward_index,
        clock,
        ctx,
    ).into_balance();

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

public fun witness_type<SamCoin>(): TypeName {
    type_name::with_defining_ids<CurrentWitness<SamCoin>>()
}

// === internals ===

fun get_apr<CoinIn, SamCoin>(self: &CurrentAdapter<CoinIn, SamCoin>): Fixed18 {
    fixed18::from_raw_u256(self.apr)
}

/// True when the obligation still holds a cToken position in `CoinIn`. The reward index is resolved
/// off-chain (Current exposes no public reward-manager accessor), so harvests take it as a parameter; this
/// guard keeps a harvest a clean no-op before any deposit has landed.
fun has_deposit<CoinIn, SamCoin>(self: &CurrentAdapter<CoinIn, SamCoin>, market: &Market<MainMarket>): bool {
    let coin_type = type_name::with_defining_ids<CoinIn>();
    market
        .borrow_obligation<MainMarket>(self.obligation_owner_cap.id())
        .ctoken_amount_by_coin<MainMarket>(coin_type) > 0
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

/// Exact-in swap of the whole of `input` from B to A on a Cetus `Pool<A, B>` (b2a). Returns the A output;
/// any B not consumed by the swap is joined back into `input` for the caller to re-buffer.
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
