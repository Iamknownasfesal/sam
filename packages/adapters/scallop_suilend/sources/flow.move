// Copyright (c) 2026 Fesal
// SPDX-License-Identifier: LicenseRef-SAM-1.0

/// PTB-composable Scallop + Suilend half of the deposit/withdraw/rebalance flow. Allocation and fill
/// dispatch over the request vector here, handling the Scallop/Suilend witnesses and returning any other
/// (i.e. NAVI) requests as a leftover vector for the NAVI package to finish - so neither package needs
/// to reference the other's witness, keeping their conflicting linkages apart.
module sam_adapters::flow;

use cetus_clmm::{config::GlobalConfig, pool::Pool as CetusPool};
use liquid_staking::liquid_staking::LiquidStakingInfo;
use protocol::{market::Market, version::Version};
use sam::{
    ptr::ProtocolRequest,
    rbr::RebalanceRequest,
    sam_allowed_versions::AllowedVersions,
    state::SAMState,
    wdr::WithdrawRequest
};
use sam_adapters::{scallop_adapter::{Self, ScallopAdapter}, suilend_adapter::{Self, SuilendAdapter}};
use sui::{clock::Clock, sui::SUI};
use sui_system::sui_system::SuiSystemState;
use suilend::lending_market::LendingMarket;

/// Approve Scallop + the staked-SUI Suilend reserve onto the shared request.
public fun approve_sui<ScallopPool, SuilendPool, SamCoin>(
    state: &mut SAMState<SUI, SamCoin>,
    ptr: &mut ProtocolRequest<SUI>,
    scallop: &mut ScallopAdapter<ScallopPool, SUI, SamCoin>,
    suilend: &mut SuilendAdapter<SuilendPool, SUI, SamCoin>,
    market: &mut Market,
    sca_version: &Version,
    lending_market: &mut LendingMarket<SuilendPool>,
    system_state: &mut SuiSystemState,
    clock: &Clock,
    av: &AllowedVersions,
    ctx: &mut TxContext,
) {
    scallop.approve_protocol_request(state, market, sca_version, ptr, clock, av, ctx);
    suilend.approve_protocol_request_sui(
        state,
        lending_market,
        ptr,
        clock,
        option::none(),
        system_state,
        av,
        ctx,
    );
}

/// Approve Scallop + the non-staked Suilend reserve (e.g. USDC) onto the shared request.
public fun approve<ScallopPool, SuilendPool, CoinIn, SamCoin>(
    state: &mut SAMState<CoinIn, SamCoin>,
    ptr: &mut ProtocolRequest<CoinIn>,
    scallop: &mut ScallopAdapter<ScallopPool, CoinIn, SamCoin>,
    suilend: &mut SuilendAdapter<SuilendPool, CoinIn, SamCoin>,
    market: &mut Market,
    sca_version: &Version,
    lending_market: &mut LendingMarket<SuilendPool>,
    clock: &Clock,
    av: &AllowedVersions,
    ctx: &mut TxContext,
) {
    scallop.approve_protocol_request(state, market, sca_version, ptr, clock, av, ctx);
    suilend.approve_protocol_request_point(
        state,
        lending_market,
        ptr,
        clock,
        option::none(),
        av,
        ctx,
    );
}

/// Approve Scallop + the non-staked Suilend reserve, harvesting Suilend's reward emissions and swapping
/// them to `CoinIn` via the 2-hop Cetus route (RewardCoin -> Mid -> CoinIn). Used by the USDC vault,
/// whose Suilend reserve pays SpringSUI/sSUI deposit rewards.
public fun approve_usdc<ScallopPool, SuilendPool, CoinIn, SamCoin, RewardCoin, Mid>(
    state: &mut SAMState<CoinIn, SamCoin>,
    ptr: &mut ProtocolRequest<CoinIn>,
    scallop: &mut ScallopAdapter<ScallopPool, CoinIn, SamCoin>,
    suilend: &mut SuilendAdapter<SuilendPool, CoinIn, SamCoin>,
    market: &mut Market,
    sca_version: &Version,
    lending_market: &mut LendingMarket<SuilendPool>,
    global_config: &GlobalConfig,
    reward_pool: &mut CetusPool<RewardCoin, Mid>,
    mid_pool: &mut CetusPool<CoinIn, Mid>,
    clock: &Clock,
    av: &AllowedVersions,
    ctx: &mut TxContext,
) {
    scallop.approve_protocol_request(state, market, sca_version, ptr, clock, av, ctx);
    suilend.approve_protocol_request_usdc<SuilendPool, CoinIn, SamCoin, RewardCoin, Mid>(
        state,
        lending_market,
        ptr,
        global_config,
        reward_pool,
        mid_pool,
        clock,
        option::none(),
        av,
        ctx,
    );
}

/// Scallop + Suilend approval where Suilend's reward is a SUI LST harvested via the redeem route
/// (`RewardCoin` -> SUI via SpringSUI, then SUI -> CoinIn via Cetus). `mid_pool` is the CoinIn/SUI pool.
public fun approve_usdc_lst<ScallopPool, SuilendPool, CoinIn, SamCoin, RewardCoin: drop>(
    state: &mut SAMState<CoinIn, SamCoin>,
    ptr: &mut ProtocolRequest<CoinIn>,
    scallop: &mut ScallopAdapter<ScallopPool, CoinIn, SamCoin>,
    suilend: &mut SuilendAdapter<SuilendPool, CoinIn, SamCoin>,
    market: &mut Market,
    sca_version: &Version,
    lending_market: &mut LendingMarket<SuilendPool>,
    global_config: &GlobalConfig,
    lst_info: &mut LiquidStakingInfo<RewardCoin>,
    system_state: &mut SuiSystemState,
    mid_pool: &mut CetusPool<CoinIn, SUI>,
    clock: &Clock,
    av: &AllowedVersions,
    ctx: &mut TxContext,
) {
    scallop.approve_protocol_request(state, market, sca_version, ptr, clock, av, ctx);
    suilend.approve_protocol_request_usdc_lst<SuilendPool, CoinIn, SamCoin, RewardCoin>(
        state,
        lending_market,
        ptr,
        global_config,
        lst_info,
        system_state,
        mid_pool,
        clock,
        option::none(),
        av,
        ctx,
    );
}

/// Deploy the Scallop/Suilend share of the rebalance requests; return the rest (NAVI) untouched.
/// Allocation is deposit-side, so it is identical for staked and non-staked reserves.
public fun allocate<ScallopPool, SuilendPool, CoinIn, SamCoin>(
    state: &mut SAMState<CoinIn, SamCoin>,
    requests: vector<RebalanceRequest<CoinIn>>,
    scallop: &mut ScallopAdapter<ScallopPool, CoinIn, SamCoin>,
    suilend: &mut SuilendAdapter<SuilendPool, CoinIn, SamCoin>,
    market: &mut Market,
    sca_version: &Version,
    lending_market: &mut LendingMarket<SuilendPool>,
    clock: &Clock,
    av: &AllowedVersions,
    ctx: &mut TxContext,
): vector<RebalanceRequest<CoinIn>> {
    let sca_w = scallop_adapter::witness_type<SamCoin>();
    let sui_w = suilend_adapter::witness_type<SamCoin>();
    let mut leftover = vector[];
    requests.do!(|request| {
        let witness = *request.to_witness().borrow();
        if (witness == sca_w) {
            scallop.allocate_to_protocol(state, market, sca_version, request, clock, av, ctx);
        } else if (witness == sui_w) {
            suilend.allocate_to_protocol(state, lending_market, request, clock, av, ctx);
        } else {
            leftover.push_back(request);
        };
    });
    leftover
}

/// Fill the Scallop/Suilend withdraw requests for the staked-SUI vault; leave NAVI requests unfilled.
public fun fill_sui<ScallopPool, SuilendPool, SamCoin>(
    state: &mut SAMState<SUI, SamCoin>,
    requests: vector<WithdrawRequest<SUI>>,
    scallop: &mut ScallopAdapter<ScallopPool, SUI, SamCoin>,
    suilend: &mut SuilendAdapter<SuilendPool, SUI, SamCoin>,
    market: &mut Market,
    sca_version: &Version,
    lending_market: &mut LendingMarket<SuilendPool>,
    system_state: &mut SuiSystemState,
    clock: &Clock,
    av: &AllowedVersions,
    ctx: &mut TxContext,
): vector<WithdrawRequest<SUI>> {
    let sca_w = scallop_adapter::witness_type<SamCoin>();
    let sui_w = suilend_adapter::witness_type<SamCoin>();
    let mut requests = requests;
    requests.do_mut!(|request| {
        let witness = request.get_witness();
        if (witness == sca_w) {
            scallop.withdraw_wdr(state, market, sca_version, request, clock, av, ctx);
        } else if (witness == sui_w) {
            suilend.withdraw_wdr_sui(
                state,
                lending_market,
                request,
                clock,
                option::none(),
                system_state,
                av,
                ctx,
            );
        };
    });
    requests
}

/// Fill the Scallop/Suilend withdraw requests for a non-staked vault (e.g. USDC); leave NAVI unfilled.
public fun fill<ScallopPool, SuilendPool, CoinIn, SamCoin>(
    state: &mut SAMState<CoinIn, SamCoin>,
    requests: vector<WithdrawRequest<CoinIn>>,
    scallop: &mut ScallopAdapter<ScallopPool, CoinIn, SamCoin>,
    suilend: &mut SuilendAdapter<SuilendPool, CoinIn, SamCoin>,
    market: &mut Market,
    sca_version: &Version,
    lending_market: &mut LendingMarket<SuilendPool>,
    clock: &Clock,
    av: &AllowedVersions,
    ctx: &mut TxContext,
): vector<WithdrawRequest<CoinIn>> {
    let sca_w = scallop_adapter::witness_type<SamCoin>();
    let sui_w = suilend_adapter::witness_type<SamCoin>();
    let mut requests = requests;
    requests.do_mut!(|request| {
        let witness = request.get_witness();
        if (witness == sca_w) {
            scallop.withdraw_wdr(state, market, sca_version, request, clock, av, ctx);
        } else if (witness == sui_w) {
            suilend.withdraw_wdr(
                state,
                lending_market,
                request,
                clock,
                option::none(),
                av,
                ctx,
            );
        };
    });
    requests
}
