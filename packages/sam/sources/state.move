// Copyright (c) 2026 Fesal
// SPDX-License-Identifier: LicenseRef-SAM-1.0

/// Public entry surface of a SAM vault. A `SAMState<CoinIn, SamCoin>` is the shared object users and
/// adapters interact with; the actual accounting lives in a `SamStateV1` held as a dynamic object field
/// (`Key`), so an upgrade can swap the whole inner implementation without migrating the outer object.
///
/// Every user action runs one approval cycle: `new_protocol_request` opens a `ProtocolRequest` hot
/// potato, each registered adapter approves it (reporting liquidity, depth, APR, and harvested
/// earnings), and the action consumes it — so balances, prices, and earnings are always settled across
/// ALL protocols before any funds move. Withdrawals and rebalances likewise hand out hot-potato
/// requests (`WithdrawRequest` / `RebalanceRequest`) that the adapters fill in the same PTB; the
/// type-level `(CoinIn, SamCoin)` pair binds every request to the one vault that issued it.
///
/// Admin entry points are gated by `AdminWitness<SAM>` (see `sam::acl`) and every function checks the
/// package version against the shared `AllowedVersions` object, so superseded packages stop serving.
module sam::state;

use interest_math::fixed18::Fixed18;
use sam::{
    acl::AdminWitness,
    ptr::{Self, ProtocolRequest},
    rbr::RebalanceRequest,
    sam::SAM,
    sam_allowed_versions::AllowedVersions,
    state_inner::{Self, SamStateV1},
    wdr::WithdrawRequest
};
use std::type_name::TypeName;
use sui::{
    balance::{Self, Balance},
    clock::Clock,
    coin::{Coin, TreasuryCap},
    coin_registry::Currency,
    dynamic_field as dof
};

// === Structs ===

/// Dynamic-object-field key under which the inner `SamStateV1` is stored.
public struct Key() has copy, drop, store;

/// The shared vault object. Deliberately a bare shell: all state hangs off `id` so the inner
/// implementation can be replaced at an upgrade.
public struct SAMState<phantom CoinIn, phantom SamCoin> has key {
    id: UID,
}

// === Constructors ===

/// Create and share a vault for `CoinIn`, minting shares as `SamCoin`. The treasury cap must have zero
/// supply (the vault must be the only minter for the share price to be meaningful).
public fun new<CoinIn, SamCoin>(
    treasury_cap: TreasuryCap<SamCoin>,
    currency: &Currency<SamCoin>,
    av: &AllowedVersions,
    _: &AdminWitness<SAM>,
    ctx: &mut TxContext,
) {
    av.assert_pkg_version();

    let mut sam = SAMState<CoinIn, SamCoin> {
        id: object::new(ctx),
    };

    let state = state_inner::new<CoinIn, SamCoin>(treasury_cap, currency, ctx);

    dof::add(&mut sam.id, Key(), state);

    transfer::share_object(sam)
}

// === User Functions ===

/// Deposit `coin_in` and mint `SamCoin` shares at the current exchange rate (after the cycle's vested
/// incentive and harvested earnings are folded in, so the depositor pays the up-to-date price). The
/// deposit lands in the idle balance; pair with `deposit_and_rebalance` to deploy it immediately.
public fun deposit<CoinIn, SamCoin>(
    self: &mut SAMState<CoinIn, SamCoin>,
    coin_in: Coin<CoinIn>,
    protocol_request: ProtocolRequest<CoinIn>,
    clock: &Clock,
    av: &AllowedVersions,
    ctx: &mut TxContext,
): Coin<SamCoin> {
    av.assert_pkg_version();

    let state = self.state_mut();
    state.accrue_incentive(clock);
    state.consume_protocol_earnings(protocol_request);
    state.deposit(coin_in, ctx)
}

/// Vest the incentive that has accrued so far into the vault, lifting the share price for every holder.
/// Permissionless; typically poked by the keeper each rebalance so the price reflects the stream to now.
public fun accrue_incentive<CoinIn, SamCoin>(
    self: &mut SAMState<CoinIn, SamCoin>,
    clock: &Clock,
    av: &AllowedVersions,
) {
    av.assert_pkg_version();
    self.state_mut().accrue_incentive(clock);
}

/// Deposit and immediately deploy the resulting idle balance across protocols using the SAME
/// approval cycle (the protocol points recorded during `protocol_request`'s approval are reused).
/// Returns the minted SamCoin plus the rebalance requests to route through the adapters'
/// `allocate_to_protocol`, so a single deposit transaction leaves no idle funds sitting unproductive.
public fun deposit_and_rebalance<CoinIn, SamCoin>(
    self: &mut SAMState<CoinIn, SamCoin>,
    coin_in: Coin<CoinIn>,
    protocol_request: ProtocolRequest<CoinIn>,
    clock: &Clock,
    av: &AllowedVersions,
    ctx: &mut TxContext,
): (Coin<SamCoin>, vector<RebalanceRequest<CoinIn, SamCoin>>) {
    av.assert_pkg_version();

    let state = self.state_mut();
    state.accrue_incentive(clock);
    // Snapshot per-protocol deployed + apr from the approval cycle, fold earnings, add the deposit to
    // idle, then rebalance the whole pool toward target. The deposit only touches idle, so the snapshot
    // stays accurate for the move computation.
    let liquidity = state.consume_protocol_earnings(protocol_request);
    let sam_coin = state.deposit(coin_in, ctx);
    let requests = state.rebalance_optimal(&liquidity, ctx);
    (sam_coin, requests)
}

/// Burn `sam_coin` and redeem the underlying at the current exchange rate. Returns the idle-served
/// part immediately plus the `WithdrawRequest`s the adapters must fill for the protocol-sourced rest,
/// and `RebalanceRequest` reclaims that top the idle buffer back up (they settle through
/// `reclaim_from_protocol`, which only ever credits idle, so the top-up cannot be redirected).
public fun withdraw<CoinIn, SamCoin>(
    self: &mut SAMState<CoinIn, SamCoin>,
    sam_coin: Coin<SamCoin>,
    protocol_request: ProtocolRequest<CoinIn>,
    clock: &Clock,
    av: &AllowedVersions,
    ctx: &mut TxContext,
): (Balance<CoinIn>, vector<WithdrawRequest<CoinIn, SamCoin>>, vector<RebalanceRequest<CoinIn, SamCoin>>) {
    av.assert_pkg_version();

    let state = self.state_mut();
    state.accrue_incentive(clock);
    let liquidity = state.consume_protocol_earnings(protocol_request);
    state.withdraw(sam_coin, liquidity, ctx)
}

// === Rebalance Functions ===

/// Admin-directed rebalance: move `amounts[i]` from `from_protocols[i]` to `to_protocols[i]` (`none` =
/// idle on either side). Returns the hot-potato requests the adapters fill and consume in the same PTB.
public fun rebalance<CoinIn, SamCoin>(
    self: &mut SAMState<CoinIn, SamCoin>,
    protocol_request: ProtocolRequest<CoinIn>,
    from_protocols: vector<Option<TypeName>>,
    to_protocols: vector<Option<TypeName>>,
    amounts: vector<u64>,
    av: &AllowedVersions,
    _: &AdminWitness<SAM>,
    ctx: &mut TxContext,
): vector<RebalanceRequest<CoinIn, SamCoin>> {
    av.assert_pkg_version();

    let state = self.state_mut();
    state.consume_protocol_earnings(protocol_request);
    state.rebalance(from_protocols, to_protocols, amounts, ctx)
}

/// Fully on-chain permissionless rebalance: distributes liquidity across protocols in proportion to
/// learned APR, capped by a per-protocol exposure limit and by a fraction of each reserve's withdrawable
/// depth. Anyone may call it; the amounts are computed on-chain, so no single protocol can be
/// over-allocated and no admin decides the split.
public fun rebalance_optimal<CoinIn, SamCoin>(
    self: &mut SAMState<CoinIn, SamCoin>,
    protocol_request: ProtocolRequest<CoinIn>,
    av: &AllowedVersions,
    ctx: &mut TxContext,
): vector<RebalanceRequest<CoinIn, SamCoin>> {
    av.assert_pkg_version();

    let state = self.state_mut();
    let liquidity = state.consume_protocol_earnings(protocol_request);
    state.rebalance_optimal(&liquidity, ctx)
}

// === Admin Functions ===

/// Fund an incentive in the vault's own `CoinIn` that vests linearly over `duration_ms`. Mints no shares;
/// as it vests it lifts the share price for every holder. `incentive` is the coin to vest; admin-gated so
/// the vesting rate cannot be diluted by a dust top-up. `duration_ms = 0` vests immediately.
public fun add_incentive<CoinIn, SamCoin>(
    self: &mut SAMState<CoinIn, SamCoin>,
    incentive: Coin<CoinIn>,
    duration_ms: u64,
    clock: &Clock,
    av: &AllowedVersions,
    _: &AdminWitness<SAM>,
) {
    av.assert_pkg_version();
    self.state_mut().add_incentive(incentive.into_balance(), duration_ms, clock);
}

/// Admin: pause/unpause the vault. While paused every user action and rebalance aborts; only the
/// approval cycle itself (earnings folding) keeps running so accounting never drifts.
public fun set_paused<CoinIn, SamCoin>(
    self: &mut SAMState<CoinIn, SamCoin>,
    paused: bool,
    av: &AllowedVersions,
    _: &AdminWitness<SAM>,
) {
    av.assert_pkg_version();
    self.state_mut().set_paused(paused);
}

/// Admin: set the deposit fee in bps (capped by `fee_config::MAX_FEE_BPS`).
public fun update_deposit_fee<CoinIn, SamCoin>(
    self: &mut SAMState<CoinIn, SamCoin>,
    new_deposit_fee: u64,
    av: &AllowedVersions,
    _: &AdminWitness<SAM>,
) {
    av.assert_pkg_version();
    self.state_mut().update_deposit_fee(new_deposit_fee);
}

/// Admin: set the withdraw fee in bps (taken on both the idle-served and protocol-sourced parts).
public fun update_withdraw_fee<CoinIn, SamCoin>(
    self: &mut SAMState<CoinIn, SamCoin>,
    new_withdraw_fee: u64,
    av: &AllowedVersions,
    _: &AdminWitness<SAM>,
) {
    av.assert_pkg_version();
    self.state_mut().update_withdraw_fee(new_withdraw_fee);
}

/// Admin: set the protocol (performance) fee in bps, taken from harvested earnings before they lift
/// the share price.
public fun update_protocol_fee<CoinIn, SamCoin>(
    self: &mut SAMState<CoinIn, SamCoin>,
    new_protocol_fee: u64,
    av: &AllowedVersions,
    _: &AdminWitness<SAM>,
) {
    av.assert_pkg_version();
    self.state_mut().update_protocol_fee(new_protocol_fee);
}

/// Admin: register an adapter's `Witness` type. From the next cycle on, every approval set must include
/// it, and it becomes a valid rebalance source/sink.
public fun register_protocol<CoinIn, SamCoin, Witness>(
    self: &mut SAMState<CoinIn, SamCoin>,
    av: &AllowedVersions,
    _: &AdminWitness<SAM>,
) {
    av.assert_pkg_version();
    self.state_mut().register_protocol<CoinIn, SamCoin, Witness>();
}

/// Admin: configure the allocator. `idle_buffer_bps` = fraction of the vault kept idle for instant
/// withdrawals; `max_exposure_bps` = max share of a single rebalance into one protocol; `max_depth_bps` =
/// max share of a reserve's withdrawable liquidity a protocol's target may occupy. All in bps.
public fun set_allocation_config<CoinIn, SamCoin>(
    self: &mut SAMState<CoinIn, SamCoin>,
    idle_buffer_bps: u64,
    max_exposure_bps: u64,
    max_depth_bps: u64,
    av: &AllowedVersions,
    _: &AdminWitness<SAM>,
) {
    av.assert_pkg_version();
    self.state_mut().set_allocation_config(idle_buffer_bps, max_exposure_bps, max_depth_bps);
}

/// The configured `(idle_buffer_bps, max_exposure_bps, max_depth_bps)` allocation parameters.
public fun allocation_config<CoinIn, SamCoin>(self: &SAMState<CoinIn, SamCoin>): (u64, u64, u64) {
    self.state().get_allocation_config()
}

/// Remove a protocol from the registry. Requires the current approval cycle's `protocol_request` (the same
/// full-set request used by deposit/withdraw/rebalance): the protocol being removed must report zero
/// withdrawable liquidity in it, otherwise its funds would be stranded outside the registry. The request
/// is consumed (its earnings are folded) before the protocol is dropped.
public fun unregister_protocol<CoinIn, SamCoin, Witness>(
    self: &mut SAMState<CoinIn, SamCoin>,
    protocol_request: ProtocolRequest<CoinIn>,
    av: &AllowedVersions,
    _: &AdminWitness<SAM>,
) {
    av.assert_pkg_version();
    self.state_mut().unregister_protocol<CoinIn, SamCoin, Witness>(protocol_request);
}

/// Admin: withdraw every accrued fee balance (deposit + withdraw + protocol) as one coin.
public fun withdraw_fees<CoinIn, SamCoin>(
    self: &mut SAMState<CoinIn, SamCoin>,
    av: &AllowedVersions,
    _: &AdminWitness<SAM>,
    ctx: &mut TxContext,
): Coin<CoinIn> {
    av.assert_pkg_version();
    self.state_mut().withdraw_all_fees().into_coin(ctx)
}

/// Admin: re-cache the share coin's registry metadata (name/symbol/icon) after it changes upstream.
public fun refresh_metadata<CoinIn, SamCoin>(
    self: &mut SAMState<CoinIn, SamCoin>,
    currency: &Currency<SamCoin>,
    av: &AllowedVersions,
    _: &AdminWitness<SAM>,
) {
    av.assert_pkg_version();
    self.state_mut().refresh_metadata(currency);
}

// === Protocol Request Functions ===

/// Open the approval cycle: returns the `ProtocolRequest` hot potato that every registered adapter must
/// approve before any user action can consume it.
public fun new_protocol_request<CoinIn, SamCoin>(
    _: &mut SAMState<CoinIn, SamCoin>,
    av: &AllowedVersions,
    _: &mut TxContext,
): ProtocolRequest<CoinIn> {
    av.assert_pkg_version();
    ptr::request()
}

/// Adapter-facing: record one protocol's approval — its withdrawable `available` liquidity, the
/// reserve's total `depth`, its learned `apr`, and the cycle's harvested `earnings` — onto the open
/// request, authenticated by the adapter's `witness`.
public fun approve_protocol_request<CoinIn, SamCoin, Witness: drop>(
    self: &mut SAMState<CoinIn, SamCoin>,
    protocol_request: &mut ProtocolRequest<CoinIn>,
    available: Fixed18,
    depth: Fixed18,
    apr: Fixed18,
    earnings: Balance<CoinIn>,
    witness: Witness,
    av: &AllowedVersions,
    _: &mut TxContext,
) {
    av.assert_pkg_version();
    self.state_mut().approve_protocol_request(protocol_request, available, depth, apr, earnings, witness)
}

// === Withdraw Request Functions ===

/// Adapter-facing: settle redeemed funds into a withdraw request, authenticated by the adapter's
/// `witness` (which must match the one the request was issued for).
public fun fill_withdraw_request<CoinIn, SamCoin, Witness: drop>(
    _: &mut SAMState<CoinIn, SamCoin>,
    withdraw_request: &mut WithdrawRequest<CoinIn, SamCoin>,
    coin_in: Balance<CoinIn>,
    witness: Witness,
    av: &AllowedVersions,
    _: &mut TxContext,
) {
    av.assert_pkg_version();
    withdraw_request.fill(coin_in, witness)
}

/// Consume the (filled) withdraw requests into one payout coin, charging the withdraw fee on each
/// protocol-sourced part. The terminal step of a protocol-touching withdrawal.
public fun consume_withdraw_request<CoinIn, SamCoin>(
    self: &mut SAMState<CoinIn, SamCoin>,
    withdraw_requests: vector<WithdrawRequest<CoinIn, SamCoin>>,
    av: &AllowedVersions,
    ctx: &mut TxContext,
): Coin<CoinIn> {
    av.assert_pkg_version();
    let state = self.state_mut();
    let mut coin_in = balance::zero();

    withdraw_requests.destroy!(|request| {
        coin_in.join(state.consume_withdraw(request, ctx))
    });

    coin_in.into_coin(ctx)
}

// === Rebalance Request Functions ===

/// Adapter-facing: consume a rebalance request whose sink is the adapter's `witness`, releasing the
/// filled funds for the adapter to deposit into its protocol.
public fun allocate_to_protocol<CoinIn, SamCoin, Witness: drop>(
    self: &mut SAMState<CoinIn, SamCoin>,
    rebalance_request: RebalanceRequest<CoinIn, SamCoin>,
    witness: Witness,
    av: &AllowedVersions,
    _: &mut TxContext,
): Balance<CoinIn> {
    av.assert_pkg_version();
    self.state_mut().allocate_to_protocol(rebalance_request, witness)
}

/// Consume one idle-bound (to = none) rebalance request, crediting whatever was filled back to the idle
/// balance and settling `deployed_liquidity` against the amount actually returned.
public fun reclaim_from_protocol<CoinIn, SamCoin>(
    self: &mut SAMState<CoinIn, SamCoin>,
    rebalance_request: RebalanceRequest<CoinIn, SamCoin>,
    av: &AllowedVersions,
    _: &mut TxContext,
) {
    av.assert_pkg_version();
    self.state_mut().reclaim_from_protocol(rebalance_request)
}

/// Consume a vector of already-filled reclaim requests (to = idle), crediting each to the idle balance.
/// The terminal step of a rebalance: after the adapters have filled the from-side and `allocate_to_protocol`
/// has consumed every protocol-bound request, only idle-bound reclaims remain.
public fun reclaim_requests<CoinIn, SamCoin>(
    self: &mut SAMState<CoinIn, SamCoin>,
    rebalance_requests: vector<RebalanceRequest<CoinIn, SamCoin>>,
    av: &AllowedVersions,
    _: &mut TxContext,
) {
    av.assert_pkg_version();
    let state = self.state_mut();
    rebalance_requests.destroy!(|request| state.reclaim_from_protocol(request));
}

/// Adapter-facing: settle withdrawn funds into a rebalance request's from-side, authenticated by the
/// source adapter's `witness`.
public fun fill_rebalance_request<CoinIn, SamCoin, Witness: drop>(
    _: &mut SAMState<CoinIn, SamCoin>,
    rebalance_request: &mut RebalanceRequest<CoinIn, SamCoin>,
    balance: Balance<CoinIn>,
    witness: Witness,
    av: &AllowedVersions,
    _: &mut TxContext,
) {
    av.assert_pkg_version();
    rebalance_request.fill(balance, witness)
}

// === View Functions ===

/// The `CoinIn` decimals, cached at vault creation.
public fun decimals<CoinIn, SamCoin>(self: &SAMState<CoinIn, SamCoin>): u8 {
    self.state().decimals()
}

// === Private Functions ===

fun state<CoinIn, SamCoin>(self: &SAMState<CoinIn, SamCoin>): &SamStateV1<CoinIn, SamCoin> {
    dof::borrow(&self.id, Key())
}

fun state_mut<CoinIn, SamCoin>(
    self: &mut SAMState<CoinIn, SamCoin>,
): &mut SamStateV1<CoinIn, SamCoin> {
    dof::borrow_mut(&mut self.id, Key())
}

// === Test Functions ===

#[test_only]
public fun state_for_test<CoinIn, SamCoin>(
    self: &mut SAMState<CoinIn, SamCoin>,
): &SamStateV1<CoinIn, SamCoin> {
    self.state()
}
