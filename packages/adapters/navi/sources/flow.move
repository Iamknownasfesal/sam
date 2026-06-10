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
    navi.end_approve(state, ptr, harvest, clock, av, ctx);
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
    navi.end_approve(state, ptr, harvest, clock, av, ctx);
}

/// Approve a non-staked NAVI reserve whose reward token is paired directly with `CoinIn` on Cetus:
/// harvest base growth, then claim `RewardCoin` and swap it in a single hop on the `CoinIn/RewardCoin`
/// pool (e.g. a raw SUI emission on a USDC vault, where no two-hop route exists).
public fun approve_navi_reward_direct<CoinIn, SamCoin, RewardCoin>(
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
    reward_pool: &mut CetusPool<CoinIn, RewardCoin>,
    av: &AllowedVersions,
    ctx: &mut TxContext,
) {
    let mut harvest = navi.begin_approve(state, clock, oracle, storage, pool, incentive_v2, incentive_v3);
    navi.harvest_reward_direct(
        &mut harvest,
        clock,
        storage,
        incentive_v3,
        reward_fund,
        global_config,
        reward_pool,
    );
    navi.end_approve(state, ptr, harvest, clock, av, ctx);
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
    navi.end_approve(state, ptr, harvest, clock, av, ctx);
}

/// Staked-SUI approve that also harvests a reward paired directly with `CoinIn` as coin A of the pinned
/// `RewardCoin/CoinIn` pool (e.g. the SUI reserve's vSUI emission on a samSUI vault, swapped vSUI -> SUI).
public fun approve_navi_sui_reward<CoinIn, SamCoin, RewardCoin>(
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
    reward_fund: &mut RewardFund<RewardCoin>,
    global_config: &GlobalConfig,
    reward_pool: &mut CetusPool<RewardCoin, CoinIn>,
    av: &AllowedVersions,
    ctx: &mut TxContext,
) {
    let mut harvest = navi.begin_approve_sui(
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
    navi.harvest_reward_direct_a(
        &mut harvest,
        clock,
        storage,
        incentive_v3,
        reward_fund,
        global_config,
        reward_pool,
    );
    navi.end_approve(state, ptr, harvest, clock, av, ctx);
}

/// Deploy the NAVI share of the rebalance requests; return the rest (other protocols' deploys/moves and
/// idle-bound reclaims) untouched for the next leg / the terminal reclaim step.
public fun allocate<CoinIn, SamCoin>(
    state: &mut SAMState<CoinIn, SamCoin>,
    requests: vector<RebalanceRequest<CoinIn, SamCoin>>,
    navi: &mut NaviAdapter<CoinIn, SamCoin>,
    clock: &Clock,
    storage: &mut Storage,
    pool: &mut Pool<CoinIn>,
    incentive_v2: &mut IncentiveV2,
    incentive_v3: &mut Incentive,
    av: &AllowedVersions,
    ctx: &mut TxContext,
): vector<RebalanceRequest<CoinIn, SamCoin>> {
    let navi_w = navi_adapter::witness_type<SamCoin>();
    let mut leftover = vector[];
    requests.do!(|request| {
        // Safe compare (no borrow): a reclaim request (to = None) falls through to `leftover`.
        if (request.to_witness() == option::some(navi_w)) {
            navi.allocate_to_protocol(state, clock, storage, pool, incentive_v2, incentive_v3, request, av, ctx);
        } else {
            leftover.push_back(request);
        };
    });
    leftover
}

/// Fill the NAVI from-side of the rebalance requests: withdraw the requested amount and settle it into
/// each request whose source is NAVI (moves and reclaims). Passes the rest through.
public fun fill_rebalance<CoinIn, SamCoin>(
    state: &mut SAMState<CoinIn, SamCoin>,
    requests: vector<RebalanceRequest<CoinIn, SamCoin>>,
    navi: &mut NaviAdapter<CoinIn, SamCoin>,
    clock: &Clock,
    oracle: &PriceOracle,
    storage: &mut Storage,
    pool: &mut Pool<CoinIn>,
    incentive_v2: &mut IncentiveV2,
    incentive_v3: &mut Incentive,
    av: &AllowedVersions,
    ctx: &mut TxContext,
): vector<RebalanceRequest<CoinIn, SamCoin>> {
    let navi_w = navi_adapter::witness_type<SamCoin>();
    let mut requests = requests;
    requests.do_mut!(|request| {
        if (request.from_witness() == option::some(navi_w)) {
            navi.withdraw_rbr(state, clock, oracle, storage, pool, incentive_v2, incentive_v3, request, av, ctx);
        };
    });
    requests
}

/// Staked-SUI variant of `fill_rebalance`: withdraws through the unstake flow.
public fun fill_rebalance_sui<CoinIn, SamCoin>(
    state: &mut SAMState<CoinIn, SamCoin>,
    requests: vector<RebalanceRequest<CoinIn, SamCoin>>,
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
): vector<RebalanceRequest<CoinIn, SamCoin>> {
    let navi_w = navi_adapter::witness_type<SamCoin>();
    let mut requests = requests;
    requests.do_mut!(|request| {
        if (request.from_witness() == option::some(navi_w)) {
            navi.withdraw_rbr_sui(state, clock, oracle, storage, pool, incentive_v2, incentive_v3, system_state, request, av, ctx);
        };
    });
    requests
}

/// Fill the NAVI withdraw requests for the staked-SUI vault, returning the (now fully-filled) vector
/// to be consumed by `state::consume_withdraw_request`.
public fun fill_sui<CoinIn, SamCoin>(
    state: &mut SAMState<CoinIn, SamCoin>,
    requests: vector<WithdrawRequest<CoinIn, SamCoin>>,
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
): vector<WithdrawRequest<CoinIn, SamCoin>> {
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
    requests: vector<WithdrawRequest<CoinIn, SamCoin>>,
    navi: &mut NaviAdapter<CoinIn, SamCoin>,
    clock: &Clock,
    oracle: &PriceOracle,
    storage: &mut Storage,
    pool: &mut Pool<CoinIn>,
    incentive_v2: &mut IncentiveV2,
    incentive_v3: &mut Incentive,
    av: &AllowedVersions,
    ctx: &mut TxContext,
): vector<WithdrawRequest<CoinIn, SamCoin>> {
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
