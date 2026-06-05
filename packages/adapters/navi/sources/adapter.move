// Copyright (c) 2026 Fesal
// SPDX-License-Identifier: LicenseRef-SAM-1.0

/// NAVI lending adapter. Lives in its own package because NAVI and Suilend pin incompatible Switchboard
/// oracle versions and so cannot share a Move package's linkage; the deposit/withdraw/rebalance flow is
/// composed across packages at the PTB level.
module sam_navi_adapter::navi_adapter;

use interest_math::fixed18::{Self, Fixed18};
use lending_core::{
    account::{Self, AccountCap},
    incentive_v2::Incentive as IncentiveV2,
    incentive_v3::{Self, Incentive},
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
use std::type_name::{Self, TypeName};
use sui::{balance::{Self, Balance}, clock::Clock};
use sui_system::sui_system::SuiSystemState;

/// NAVI supply/borrow indexes are RAY-scaled (1e27).
const RAY: u256 = 1_000_000_000_000_000_000_000_000_000;

public struct NaviWitness<phantom SamCoin>() has drop;

/// Holds the vault's NAVI position. NAVI tracks deposits internally in `Storage` keyed by the
/// `AccountCap`'s address, so the adapter owns the position by owning the cap. `coin_in` is the tracked
/// principal in underlying units (harvests pull only the growth above it, mirroring the other adapters).
public struct NaviAdapter<phantom CoinIn, phantom SamCoin> has key, store {
    id: UID,
    coin_in: u64,
    account_cap: AccountCap,
    /// NAVI reserve asset id (native USDC = 10, SUI = 0).
    asset: u8,
    apr: u256,
}

public fun new<CoinIn, SamCoin>(asset: u8, _: &AdminWitness<SAM>, ctx: &mut TxContext) {
    transfer::public_share_object(NaviAdapter<CoinIn, SamCoin> {
        id: object::new(ctx),
        coin_in: 0,
        account_cap: lending::create_account(ctx),
        asset,
        apr: 0,
    })
}

public fun update_apr<CoinIn, SamCoin>(
    self: &mut NaviAdapter<CoinIn, SamCoin>,
    apr: u256,
    _: &AdminWitness<SAM>,
) {
    self.apr = apr;
}

public fun allocate_to_protocol<CoinIn, SamCoin>(
    self: &mut NaviAdapter<CoinIn, SamCoin>,
    state: &mut SAMState<CoinIn, SamCoin>,
    clock: &Clock,
    storage: &mut Storage,
    pool: &mut Pool<CoinIn>,
    incentive_v2: &mut IncentiveV2,
    incentive_v3: &mut Incentive,
    rebalance_request: RebalanceRequest<CoinIn>,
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
    withdraw_request: &mut WithdrawRequest<CoinIn>,
    av: &AllowedVersions,
    ctx: &mut TxContext,
) {
    let amount = withdraw_request.get_coin_amount();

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

    state.fill_withdraw_request(
        withdraw_request,
        redeemed,
        NaviWitness<SamCoin>(),
        av,
        ctx,
    )
}

public fun approve_protocol_request<CoinIn, SamCoin>(
    self: &mut NaviAdapter<CoinIn, SamCoin>,
    state: &mut SAMState<CoinIn, SamCoin>,
    clock: &Clock,
    oracle: &PriceOracle,
    storage: &mut Storage,
    pool: &mut Pool<CoinIn>,
    incentive_v2: &mut IncentiveV2,
    incentive_v3: &mut Incentive,
    protocol_request: &mut ProtocolRequest<CoinIn>,
    av: &AllowedVersions,
    ctx: &mut TxContext,
) {
    let interest_balance = redeem_growth(
        self,
        clock,
        oracle,
        storage,
        pool,
        incentive_v2,
        incentive_v3,
        ctx,
    );

    record(self, state, storage, interest_balance, protocol_request, av, ctx);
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
    withdraw_request: &mut WithdrawRequest<CoinIn>,
    av: &AllowedVersions,
    ctx: &mut TxContext,
) {
    let amount = withdraw_request.get_coin_amount();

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

    state.fill_withdraw_request(
        withdraw_request,
        redeemed,
        NaviWitness<SamCoin>(),
        av,
        ctx,
    )
}

public fun approve_protocol_request_sui<CoinIn, SamCoin>(
    self: &mut NaviAdapter<CoinIn, SamCoin>,
    state: &mut SAMState<CoinIn, SamCoin>,
    clock: &Clock,
    oracle: &PriceOracle,
    storage: &mut Storage,
    pool: &mut Pool<CoinIn>,
    incentive_v2: &mut IncentiveV2,
    incentive_v3: &mut Incentive,
    system_state: &mut SuiSystemState,
    protocol_request: &mut ProtocolRequest<CoinIn>,
    av: &AllowedVersions,
    ctx: &mut TxContext,
) {
    let interest_balance = redeem_growth_sui(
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

    record(self, state, storage, interest_balance, protocol_request, av, ctx);
}

public fun witness_type<SamCoin>(): TypeName {
    type_name::get<NaviWitness<SamCoin>>()
}

// === internals ===

/// Reports liquidity + earnings + the (apr, depth) routing point. Shared by both approve variants.
fun record<CoinIn, SamCoin>(
    self: &NaviAdapter<CoinIn, SamCoin>,
    state: &mut SAMState<CoinIn, SamCoin>,
    storage: &mut Storage,
    interest_balance: Balance<CoinIn>,
    protocol_request: &mut ProtocolRequest<CoinIn>,
    av: &AllowedVersions,
    ctx: &mut TxContext,
) {
    let decimals = state.decimals();
    let available = self.get_available_liquidity(decimals);
    let depth = self.reserve_depth(storage, decimals);
    let apr = self.get_apr();

    state.approve_protocol_request(
        protocol_request,
        available,
        apr,
        interest_balance,
        NaviWitness<SamCoin>(),
        av,
        ctx,
    );

    state.record_point(apr, depth, NaviWitness<SamCoin>(), av);
}

fun redeem_growth<CoinIn, SamCoin>(
    self: &mut NaviAdapter<CoinIn, SamCoin>,
    clock: &Clock,
    oracle: &PriceOracle,
    storage: &mut Storage,
    pool: &mut Pool<CoinIn>,
    incentive_v2: &mut IncentiveV2,
    incentive_v3: &mut Incentive,
    ctx: &mut TxContext,
): Balance<CoinIn> {
    let growth = self.learn_and_growth(storage, pool, clock);
    if (growth == 0) {
        return balance::zero<CoinIn>()
    };

    incentive_v3::withdraw_with_account_cap(
        clock,
        oracle,
        storage,
        pool,
        self.asset,
        growth,
        incentive_v2,
        incentive_v3,
        &self.account_cap,
    )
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
    if (growth == 0) {
        return balance::zero<CoinIn>()
    };

    incentive_v3::withdraw_with_account_cap_v2(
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
    )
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
    self.apr = apr::update_apr_from_ratio(&mut self.id, self.apr, supply_index, now);

    if (current_value <= self.coin_in) 0 else current_value - self.coin_in
}

fun get_apr<CoinIn, SamCoin>(self: &NaviAdapter<CoinIn, SamCoin>): Fixed18 {
    fixed18::from_raw_u256(self.apr)
}

/// Withdrawable liquidity is capped at the tracked principal: the position's value sits at `coin_in`
/// after each harvest, and NAVI's reserve cash always covers it.
fun get_available_liquidity<CoinIn, SamCoin>(
    self: &NaviAdapter<CoinIn, SamCoin>,
    decimals: u8,
): Fixed18 {
    fixed18::u64_to_fixed18(self.coin_in, decimals)
}

/// Reserve depth = NAVI's total supplied underlying for this asset (used only as a routing cap).
fun reserve_depth<CoinIn, SamCoin>(
    self: &NaviAdapter<CoinIn, SamCoin>,
    storage: &mut Storage,
    decimals: u8,
): Fixed18 {
    let (total_scaled, _) = storage::get_total_supply(storage, self.asset);
    let (supply_index, _) = storage::get_index(storage, self.asset);
    let total_underlying = ray_mul(total_scaled, supply_index) as u64;
    fixed18::u64_to_fixed18(total_underlying, decimals)
}

/// NAVI's `ray_mul`: round-half-up fixed-point multiply at RAY (1e27) scale.
fun ray_mul(a: u256, b: u256): u256 {
    (a * b + RAY / 2) / RAY
}
