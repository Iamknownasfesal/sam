// Copyright (c) 2026 Fesal
// SPDX-License-Identifier: LicenseRef-SAM-1.0

/// PTB-orchestration entry points for the Current adapter's request-vector legs. The approve cycle itself
/// (begin_approve, the per-reward harvest calls, end_approve) is threaded directly across the programmable
/// transaction from the adapter's public functions, because Current's reward indices rotate and are
/// resolved off-chain so the number and kind of harvest calls vary per approve. The allocate / fill legs
/// stay here: they iterate the shared request vectors and match this market's witness, which a PTB can't.
/// Current carries no debt for the vault, so the shared `XOracle` is passed by reference without a refresh.
module sam_current_adapter::flow;

use protocol::{
    app::ProtocolApp,
    coin_decimals_registry::CoinDecimalsRegistry,
    market::Market,
    market_type::MainMarket
};
use sam::{
    rbr::RebalanceRequest,
    sam_allowed_versions::AllowedVersions,
    state::SAMState,
    wdr::WithdrawRequest
};
use sam_current_adapter::current_adapter::{Self, CurrentAdapter};
use sui::clock::Clock;
use x_oracle::x_oracle::XOracle;

/// Deploy this market's share of the rebalance requests (sink = Current); pass the rest through.
public fun allocate_current<CoinIn, SamCoin>(
    state: &mut SAMState<CoinIn, SamCoin>,
    requests: vector<RebalanceRequest<CoinIn, SamCoin>>,
    current: &mut CurrentAdapter<CoinIn, SamCoin>,
    app: &ProtocolApp,
    market: &mut Market<MainMarket>,
    clock: &Clock,
    av: &AllowedVersions,
    ctx: &mut TxContext,
): vector<RebalanceRequest<CoinIn, SamCoin>> {
    let w = current_adapter::witness_type<SamCoin>();
    let mut leftover = vector[];
    requests.do!(|request| {
        if (request.to_witness() == option::some(w)) {
            current.allocate_to_protocol(state, app, market, request, clock, av, ctx);
        } else {
            leftover.push_back(request);
        };
    });
    leftover
}

/// Fill this market's rebalance requests on the from-side (moves and reclaims); pass the rest through.
public fun fill_rebalance_current<CoinIn, SamCoin>(
    state: &mut SAMState<CoinIn, SamCoin>,
    requests: vector<RebalanceRequest<CoinIn, SamCoin>>,
    current: &mut CurrentAdapter<CoinIn, SamCoin>,
    app: &ProtocolApp,
    market: &mut Market<MainMarket>,
    registry: &CoinDecimalsRegistry,
    x_oracle: &XOracle,
    clock: &Clock,
    av: &AllowedVersions,
    ctx: &mut TxContext,
): vector<RebalanceRequest<CoinIn, SamCoin>> {
    let w = current_adapter::witness_type<SamCoin>();
    let mut requests = requests;
    requests.do_mut!(|request| {
        if (request.from_witness() == option::some(w)) {
            current.withdraw_rbr(state, app, market, registry, x_oracle, request, clock, av, ctx);
        };
    });
    requests
}

/// Fill this market's user-withdraw requests; leave the rest.
public fun fill_current<CoinIn, SamCoin>(
    state: &mut SAMState<CoinIn, SamCoin>,
    requests: vector<WithdrawRequest<CoinIn, SamCoin>>,
    current: &mut CurrentAdapter<CoinIn, SamCoin>,
    app: &ProtocolApp,
    market: &mut Market<MainMarket>,
    registry: &CoinDecimalsRegistry,
    x_oracle: &XOracle,
    clock: &Clock,
    av: &AllowedVersions,
    ctx: &mut TxContext,
): vector<WithdrawRequest<CoinIn, SamCoin>> {
    let w = current_adapter::witness_type<SamCoin>();
    let mut requests = requests;
    requests.do_mut!(|request| {
        if (request.get_witness() == w) {
            current.withdraw_wdr(state, app, market, registry, x_oracle, request, clock, av, ctx);
        };
    });
    requests
}
