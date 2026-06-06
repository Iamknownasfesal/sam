// Copyright (c) 2026 Fesal
// SPDX-License-Identifier: LicenseRef-SAM-1.0

/// PTB-composable NAVI half of the deposit/withdraw/rebalance flow. Consumes the leftover requests the
/// Scallop/Suilend `flow` left behind (which target NAVI) and finishes them.
module sam_navi_adapter::flow;

use cetus_clmm::{config::GlobalConfig, pool::Pool as CetusPool};
use lending_core::{
    incentive_v2::Incentive as IncentiveV2,
    incentive_v3::{Incentive, RewardFund},
    pool::Pool,
    storage::Storage
};
use oracle::oracle::PriceOracle;
use sam::{
    ptr::ProtocolRequest,
    rbr::RebalanceRequest,
    sam_allowed_versions::AllowedVersions,
    state::SAMState,
    wdr::WithdrawRequest
};
use sam_navi_adapter::navi_adapter::{Self, NaviAdapter};
use sui::clock::Clock;
use sui_system::sui_system::SuiSystemState;

const EUnknownProtocol: u64 = 71;

/// Approve a non-staked NAVI reserve that pays no rewards: harvest base growth, snapshot, and report.
public fun approve_navi<CoinIn, SamCoin>(
    state: &mut SAMState<CoinIn, SamCoin>,
    ptr: &mut ProtocolRequest<CoinIn>,
    navi: &mut NaviAdapter<CoinIn, SamCoin>,
    clock: &Clock,
    oracle: &PriceOracle,
    storage: &mut Storage,
    pool: &mut Pool<CoinIn>,
    incentive_v2: &mut IncentiveV2,
    incentive_v3: &mut Incentive,
    av: &AllowedVersions,
    ctx: &mut TxContext,
) {
    let harvest = navi.begin_approve(state, clock, oracle, storage, pool, incentive_v2, incentive_v3);
    navi_adapter::end_approve(state, ptr, harvest, av, ctx);
}

/// Approve a non-staked NAVI reserve that pays one reward token: harvest base growth, then claim
/// `RewardCoin` and swap it to `CoinIn` via the 2-hop Cetus route `RewardCoin -> Mid -> CoinIn`.
public fun approve_navi_reward<CoinIn, SamCoin, RewardCoin, Mid>(
    state: &mut SAMState<CoinIn, SamCoin>,
    ptr: &mut ProtocolRequest<CoinIn>,
    navi: &mut NaviAdapter<CoinIn, SamCoin>,
    clock: &Clock,
    oracle: &PriceOracle,
    storage: &mut Storage,
    pool: &mut Pool<CoinIn>,
    incentive_v2: &mut IncentiveV2,
    incentive_v3: &mut Incentive,
    reward_fund: &mut RewardFund<RewardCoin>,
    global_config: &GlobalConfig,
    reward_pool: &mut CetusPool<RewardCoin, Mid>,
    mid_pool: &mut CetusPool<CoinIn, Mid>,
    av: &AllowedVersions,
    ctx: &mut TxContext,
) {
    let mut harvest = navi.begin_approve(state, clock, oracle, storage, pool, incentive_v2, incentive_v3);
    navi.harvest_reward(
        &mut harvest,
        clock,
        storage,
        incentive_v3,
        reward_fund,
        global_config,
        reward_pool,
        mid_pool,
    );
    navi_adapter::end_approve(state, ptr, harvest, av, ctx);
}

/// Approve the staked-SUI NAVI reserve (no rewards): harvest base growth through the unstake flow,
/// snapshot, and report.
public fun approve_navi_sui<CoinIn, SamCoin>(
    state: &mut SAMState<CoinIn, SamCoin>,
    ptr: &mut ProtocolRequest<CoinIn>,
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
) {
    let harvest = navi.begin_approve_sui(
        state,
        clock,
        oracle,
        storage,
        pool,
        incentive_v2,
        incentive_v3,
        system_state,
        ctx,
    );
    navi_adapter::end_approve(state, ptr, harvest, av, ctx);
}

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
