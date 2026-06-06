// Copyright (c) 2026 Fesal
// SPDX-License-Identifier: LicenseRef-SAM-1.0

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

public struct Key() has copy, drop, store;

public struct SAMState<phantom CoinIn, phantom SamCoin> has key {
    id: UID,
}

// === New SAM Functions ===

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
): (Coin<SamCoin>, vector<RebalanceRequest<CoinIn>>) {
    av.assert_pkg_version();

    let state = self.state_mut();
    state.accrue_incentive(clock);
    state.consume_protocol_earnings(protocol_request);
    let sam_coin = state.deposit(coin_in, ctx);
    let requests = state.rebalance_optimal(ctx);
    (sam_coin, requests)
}

public fun withdraw<CoinIn, SamCoin>(
    self: &mut SAMState<CoinIn, SamCoin>,
    sam_coin: Coin<SamCoin>,
    protocol_request: ProtocolRequest<CoinIn>,
    clock: &Clock,
    av: &AllowedVersions,
    ctx: &mut TxContext,
): (Balance<CoinIn>, vector<WithdrawRequest<CoinIn>>) {
    av.assert_pkg_version();

    let state = self.state_mut();
    state.accrue_incentive(clock);
    let liquidity = state.consume_protocol_earnings(protocol_request);
    state.withdraw(sam_coin, liquidity, ctx)
}

/// Withdraw and, in the same approval cycle, deploy any residual idle balance back across protocols
/// so the vault is left fully allocated. Returns the idle-funded balance, the withdraw requests to
/// settle through the adapters, and the rebalance requests to route through `allocate_to_protocol`.
public fun withdraw_and_rebalance<CoinIn, SamCoin>(
    self: &mut SAMState<CoinIn, SamCoin>,
    sam_coin: Coin<SamCoin>,
    protocol_request: ProtocolRequest<CoinIn>,
    clock: &Clock,
    av: &AllowedVersions,
    ctx: &mut TxContext,
): (Balance<CoinIn>, vector<WithdrawRequest<CoinIn>>, vector<RebalanceRequest<CoinIn>>) {
    av.assert_pkg_version();

    let state = self.state_mut();
    state.accrue_incentive(clock);
    let liquidity = state.consume_protocol_earnings(protocol_request);
    let (balance_out, withdraw_requests) = state.withdraw(sam_coin, liquidity, ctx);
    let rebalance_requests = state.rebalance_optimal(ctx);
    (balance_out, withdraw_requests, rebalance_requests)
}

// === Rebalance Functions ===

public fun rebalance<CoinIn, SamCoin>(
    self: &mut SAMState<CoinIn, SamCoin>,
    protocol_request: ProtocolRequest<CoinIn>,
    from_protocols: vector<Option<TypeName>>,
    to_protocols: vector<Option<TypeName>>,
    amounts: vector<u64>,
    av: &AllowedVersions,
    _: &AdminWitness<SAM>,
    ctx: &mut TxContext,
): vector<RebalanceRequest<CoinIn>> {
    av.assert_pkg_version();

    let state = self.state_mut();
    state.consume_protocol_earnings(protocol_request);
    state.rebalance(from_protocols, to_protocols, amounts, ctx)
}

/// Permissionless rebalance: callable by anyone (no admin). Each move is validated on-chain so it
/// only routes funds toward higher (or equal) APR, using the protocols' own on-chain APRs.
public fun rebalance_auto<CoinIn, SamCoin>(
    self: &mut SAMState<CoinIn, SamCoin>,
    protocol_request: ProtocolRequest<CoinIn>,
    from_protocols: vector<Option<TypeName>>,
    to_protocols: vector<Option<TypeName>>,
    amounts: vector<u64>,
    av: &AllowedVersions,
    ctx: &mut TxContext,
): vector<RebalanceRequest<CoinIn>> {
    av.assert_pkg_version();

    let state = self.state_mut();
    let liquidity = state.consume_protocol_earnings(protocol_request);
    state.rebalance_auto(from_protocols, to_protocols, amounts, &liquidity, ctx)
}

/// Called by a protocol's adapter (authenticated by its `Witness`) to record its current learned APR
/// and liquidity depth, which `rebalance_optimal` uses to score allocations.
public fun record_point<CoinIn, SamCoin, Witness: drop>(
    self: &mut SAMState<CoinIn, SamCoin>,
    apr: Fixed18,
    depth: Fixed18,
    _: Witness,
    av: &AllowedVersions,
) {
    av.assert_pkg_version();
    self.state_mut().record_point<CoinIn, SamCoin, Witness>(apr, depth);
}

/// Fully on-chain permissionless rebalance: distributes the idle balance across protocols
/// proportional to score = apr x depth. Anyone may call it; the amounts are computed on-chain, so no
/// single protocol can be over-allocated and no admin decides the split.
public fun rebalance_optimal<CoinIn, SamCoin>(
    self: &mut SAMState<CoinIn, SamCoin>,
    protocol_request: ProtocolRequest<CoinIn>,
    av: &AllowedVersions,
    ctx: &mut TxContext,
): vector<RebalanceRequest<CoinIn>> {
    av.assert_pkg_version();

    let state = self.state_mut();
    state.consume_protocol_earnings(protocol_request);
    state.rebalance_optimal(ctx)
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

public fun set_paused<CoinIn, SamCoin>(
    self: &mut SAMState<CoinIn, SamCoin>,
    paused: bool,
    av: &AllowedVersions,
    _: &AdminWitness<SAM>,
) {
    av.assert_pkg_version();
    self.state_mut().set_paused(paused);
}

public fun update_deposit_fee<CoinIn, SamCoin>(
    self: &mut SAMState<CoinIn, SamCoin>,
    new_deposit_fee: u64,
    av: &AllowedVersions,
    _: &AdminWitness<SAM>,
) {
    av.assert_pkg_version();
    self.state_mut().update_deposit_fee(new_deposit_fee);
}

public fun update_withdraw_fee<CoinIn, SamCoin>(
    self: &mut SAMState<CoinIn, SamCoin>,
    new_withdraw_fee: u64,
    av: &AllowedVersions,
    _: &AdminWitness<SAM>,
) {
    av.assert_pkg_version();
    self.state_mut().update_withdraw_fee(new_withdraw_fee);
}

public fun update_protocol_fee<CoinIn, SamCoin>(
    self: &mut SAMState<CoinIn, SamCoin>,
    new_protocol_fee: u64,
    av: &AllowedVersions,
    _: &AdminWitness<SAM>,
) {
    av.assert_pkg_version();
    self.state_mut().update_protocol_fee(new_protocol_fee);
}

public fun register_protocol<CoinIn, SamCoin, Witness>(
    self: &mut SAMState<CoinIn, SamCoin>,
    av: &AllowedVersions,
    _: &AdminWitness<SAM>,
) {
    av.assert_pkg_version();
    self.state_mut().register_protocol<CoinIn, SamCoin, Witness>();
}

/// Admin: configure the allocator. `idle_buffer_bps` = fraction of the vault kept idle for instant
/// withdrawals; `max_exposure_bps` = max share of a single rebalance into one protocol. Both in bps.
public fun set_allocation_config<CoinIn, SamCoin>(
    self: &mut SAMState<CoinIn, SamCoin>,
    idle_buffer_bps: u64,
    max_exposure_bps: u64,
    av: &AllowedVersions,
    _: &AdminWitness<SAM>,
) {
    av.assert_pkg_version();
    self.state_mut().set_allocation_config(idle_buffer_bps, max_exposure_bps);
}

public fun allocation_config<CoinIn, SamCoin>(self: &SAMState<CoinIn, SamCoin>): (u64, u64) {
    self.state().get_allocation_config()
}

public fun unregister_protocol<CoinIn, SamCoin, Witness>(
    self: &mut SAMState<CoinIn, SamCoin>,
    av: &AllowedVersions,
    _: &AdminWitness<SAM>,
) {
    av.assert_pkg_version();
    self.state_mut().unregister_protocol<CoinIn, SamCoin, Witness>();
}

public fun withdraw_fees<CoinIn, SamCoin>(
    self: &mut SAMState<CoinIn, SamCoin>,
    av: &AllowedVersions,
    _: &AdminWitness<SAM>,
    ctx: &mut TxContext,
): Coin<CoinIn> {
    av.assert_pkg_version();
    self.state_mut().withdraw_all_fees().into_coin(ctx)
}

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

public fun new_protocol_request<CoinIn, SamCoin>(
    _: &mut SAMState<CoinIn, SamCoin>,
    av: &AllowedVersions,
    _: &mut TxContext,
): ProtocolRequest<CoinIn> {
    av.assert_pkg_version();
    ptr::request()
}

public fun approve_protocol_request<CoinIn, SamCoin, Witness: drop>(
    self: &mut SAMState<CoinIn, SamCoin>,
    protocol_request: &mut ProtocolRequest<CoinIn>,
    available: Fixed18,
    apr: Fixed18,
    earnings: Balance<CoinIn>,
    witness: Witness,
    av: &AllowedVersions,
    _: &mut TxContext,
) {
    av.assert_pkg_version();
    self.state_mut().approve_protocol_request(protocol_request, available, apr, earnings, witness)
}

// === Withdraw Request Functions ===

public fun fill_withdraw_request<CoinIn, SamCoin, Witness: drop>(
    _: &mut SAMState<CoinIn, SamCoin>,
    withdraw_request: &mut WithdrawRequest<CoinIn>,
    coin_in: Balance<CoinIn>,
    witness: Witness,
    av: &AllowedVersions,
    _: &mut TxContext,
) {
    av.assert_pkg_version();
    withdraw_request.fill(coin_in, witness)
}

public fun consume_withdraw_request<CoinIn, SamCoin>(
    self: &mut SAMState<CoinIn, SamCoin>,
    withdraw_requests: vector<WithdrawRequest<CoinIn>>,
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

public fun allocate_to_protocol<CoinIn, SamCoin, Witness: drop>(
    self: &mut SAMState<CoinIn, SamCoin>,
    rebalance_request: RebalanceRequest<CoinIn>,
    witness: Witness,
    av: &AllowedVersions,
    _: &mut TxContext,
): Balance<CoinIn> {
    av.assert_pkg_version();
    self.state_mut().allocate_to_protocol(rebalance_request, witness)
}

public fun reclaim_from_protocol<CoinIn, SamCoin>(
    self: &mut SAMState<CoinIn, SamCoin>,
    rebalance_request: RebalanceRequest<CoinIn>,
    av: &AllowedVersions,
    _: &mut TxContext,
) {
    av.assert_pkg_version();
    self.state_mut().reclaim_from_protocol(rebalance_request)
}

public fun fill_rebalance_request<CoinIn, SamCoin, Witness: drop>(
    _: &mut SAMState<CoinIn, SamCoin>,
    rebalance_request: &mut RebalanceRequest<CoinIn>,
    balance: Balance<CoinIn>,
    witness: Witness,
    av: &AllowedVersions,
    _: &mut TxContext,
) {
    av.assert_pkg_version();
    rebalance_request.fill(balance, witness)
}

// === View Functions ===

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
