// Copyright (c) 2026 Fesal
// SPDX-License-Identifier: LicenseRef-SAM-1.0

/// PTB-composable Scallop half of the deposit/withdraw/rebalance flow. `approve_scallop` reports the
/// reserve onto the shared request; `allocate_scallop` deploys the matching rebalance requests and
/// returns the rest as a leftover vector; `fill_scallop` settles the matching withdraw requests in place
/// and passes the vector through. The caller chains one call per protocol and hands the final leftover to
/// the next adapter package.
module sam_scallop::flow;

use protocol::{market::Market, version::Version};
use sam::{
    ptr::ProtocolRequest,
    rbr::RebalanceRequest,
    sam_allowed_versions::AllowedVersions,
    state::SAMState,
    wdr::WithdrawRequest
};
use sam_scallop::scallop_adapter::{Self, ScallopAdapter};
use sui::clock::Clock;

/// Approve the Scallop reserve onto the shared request.
public fun approve_scallop<ScallopPool, CoinIn, SamCoin>(
    state: &mut SAMState<CoinIn, SamCoin>,
    ptr: &mut ProtocolRequest<CoinIn>,
    scallop: &mut ScallopAdapter<ScallopPool, CoinIn, SamCoin>,
    market: &mut Market,
    sca_version: &Version,
    clock: &Clock,
    av: &AllowedVersions,
    ctx: &mut TxContext,
) {
    scallop.approve_protocol_request(state, market, sca_version, ptr, clock, av, ctx);
}

/// Deploy the Scallop share of the rebalance requests; return the rest untouched.
public fun allocate_scallop<ScallopPool, CoinIn, SamCoin>(
    state: &mut SAMState<CoinIn, SamCoin>,
    requests: vector<RebalanceRequest<CoinIn, SamCoin>>,
    scallop: &mut ScallopAdapter<ScallopPool, CoinIn, SamCoin>,
    market: &mut Market,
    sca_version: &Version,
    clock: &Clock,
    av: &AllowedVersions,
    ctx: &mut TxContext,
): vector<RebalanceRequest<CoinIn, SamCoin>> {
    let w = scallop_adapter::witness_type<SamCoin>();
    let mut leftover = vector[];
    requests.do!(|request| {
        // Safe compare (no borrow): a reclaim request (to = None) falls through to `leftover`.
        if (request.to_witness() == option::some(w)) {
            scallop.allocate_to_protocol(state, market, sca_version, request, clock, av, ctx);
        } else {
            leftover.push_back(request);
        };
    });
    leftover
}

/// Fill the Scallop from-side of the rebalance requests: withdraw the requested amount and settle it into
/// each request whose source is Scallop (moves and reclaims). Passes the rest through.
public fun fill_rebalance_scallop<ScallopPool, CoinIn, SamCoin>(
    state: &mut SAMState<CoinIn, SamCoin>,
    requests: vector<RebalanceRequest<CoinIn, SamCoin>>,
    scallop: &mut ScallopAdapter<ScallopPool, CoinIn, SamCoin>,
    market: &mut Market,
    sca_version: &Version,
    clock: &Clock,
    av: &AllowedVersions,
    ctx: &mut TxContext,
): vector<RebalanceRequest<CoinIn, SamCoin>> {
    let w = scallop_adapter::witness_type<SamCoin>();
    let mut requests = requests;
    requests.do_mut!(|request| {
        if (request.from_witness() == option::some(w)) {
            scallop.withdraw_rbr(state, market, sca_version, request, clock, av, ctx);
        };
    });
    requests
}

/// Fill the Scallop withdraw requests; leave the rest for the next protocol.
public fun fill_scallop<ScallopPool, CoinIn, SamCoin>(
    state: &mut SAMState<CoinIn, SamCoin>,
    requests: vector<WithdrawRequest<CoinIn, SamCoin>>,
    scallop: &mut ScallopAdapter<ScallopPool, CoinIn, SamCoin>,
    market: &mut Market,
    sca_version: &Version,
    clock: &Clock,
    av: &AllowedVersions,
    ctx: &mut TxContext,
): vector<WithdrawRequest<CoinIn, SamCoin>> {
    let w = scallop_adapter::witness_type<SamCoin>();
    let mut requests = requests;
    requests.do_mut!(|request| {
        if (request.get_witness() == w) {
            scallop.withdraw_wdr(state, market, sca_version, request, clock, av, ctx);
        };
    });
    requests
}
