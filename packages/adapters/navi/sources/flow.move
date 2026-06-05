// Copyright (c) 2026 Fesal
// SPDX-License-Identifier: LicenseRef-SAM-1.0

/// PTB-composable NAVI half of the deposit/withdraw/rebalance flow. Consumes the leftover requests the
/// Scallop/Suilend `flow` left behind (which target NAVI) and finishes them.
module sam_navi_adapter::flow;

use lending_core::{
    incentive_v2::Incentive as IncentiveV2,
    incentive_v3::Incentive,
    pool::Pool,
    storage::Storage
};
use oracle::oracle::PriceOracle;
use sam::{
    rbr::RebalanceRequest,
    sam_allowed_versions::AllowedVersions,
    state::SAMState,
    wdr::WithdrawRequest
};
use sam_navi_adapter::navi_adapter::{Self, NaviAdapter};
use sui::clock::Clock;
use sui_system::sui_system::SuiSystemState;

const EUnknownProtocol: u64 = 71;

/// Deploy the NAVI share of the rebalance requests. The vector must contain only NAVI requests (the
/// Scallop/Suilend `flow::allocate` already consumed its own); anything else aborts.
public fun allocate<CoinIn, SamCoin>(
    state: &mut SAMState<CoinIn, SamCoin>,
    requests: vector<RebalanceRequest<CoinIn>>,
    navi: &mut NaviAdapter<CoinIn, SamCoin>,
    clock: &Clock,
    storage: &mut Storage,
    pool: &mut Pool<CoinIn>,
    incentive_v2: &mut IncentiveV2,
    incentive_v3: &mut Incentive,
    av: &AllowedVersions,
    ctx: &mut TxContext,
) {
    let navi_w = navi_adapter::witness_type<SamCoin>();
    requests.do!(|request| {
        let witness = *request.to_witness().borrow();
        if (witness == navi_w) {
            navi.allocate_to_protocol(state, clock, storage, pool, incentive_v2, incentive_v3, request, av, ctx);
        } else {
            abort EUnknownProtocol
        };
    });
}

/// Fill the NAVI withdraw requests for the staked-SUI vault, returning the (now fully-filled) vector
/// to be consumed by `state::consume_withdraw_request`.
public fun fill_sui<CoinIn, SamCoin>(
    state: &mut SAMState<CoinIn, SamCoin>,
    requests: vector<WithdrawRequest<CoinIn>>,
    navi: &mut NaviAdapter<CoinIn, SamCoin>,
    clock: &Clock,
    oracle: &PriceOracle,
    storage: &mut Storage,
    pool: &mut Pool<CoinIn>,
    incentive_v2: &mut IncentiveV2,
    incentive_v3: &mut Incentive,
    system_state: &mut SuiSystemState,
    av: &AllowedVersions,
    ctx: &mut TxContext,
): vector<WithdrawRequest<CoinIn>> {
    let navi_w = navi_adapter::witness_type<SamCoin>();
    let mut requests = requests;
    requests.do_mut!(|request| {
        let witness = request.get_witness();
        if (witness == navi_w) {
            navi.withdraw_wdr_sui(
                state,
                clock,
                oracle,
                storage,
                pool,
                incentive_v2,
                incentive_v3,
                system_state,
                request,
                av,
                ctx,
            );
        };
    });
    requests
}

/// Fill the NAVI withdraw requests for a non-staked vault (e.g. USDC).
public fun fill<CoinIn, SamCoin>(
    state: &mut SAMState<CoinIn, SamCoin>,
    requests: vector<WithdrawRequest<CoinIn>>,
    navi: &mut NaviAdapter<CoinIn, SamCoin>,
    clock: &Clock,
    oracle: &PriceOracle,
    storage: &mut Storage,
    pool: &mut Pool<CoinIn>,
    incentive_v2: &mut IncentiveV2,
    incentive_v3: &mut Incentive,
    av: &AllowedVersions,
    ctx: &mut TxContext,
): vector<WithdrawRequest<CoinIn>> {
    let navi_w = navi_adapter::witness_type<SamCoin>();
    let mut requests = requests;
    requests.do_mut!(|request| {
        let witness = request.get_witness();
        if (witness == navi_w) {
            navi.withdraw_wdr(
                state,
                clock,
                oracle,
                storage,
                pool,
                incentive_v2,
                incentive_v3,
                request,
                av,
                ctx,
            );
        };
    });
    requests
}
