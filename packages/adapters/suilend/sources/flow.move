// Copyright (c) 2026 Fesal
// SPDX-License-Identifier: LicenseRef-SAM-1.0

/// PTB-composable Suilend half of the deposit/withdraw/rebalance flow. A vault can hold any number of
/// Suilend markets (the main reserve plus isolated markets), each its own `LendingMarket<P>` with a
/// distinct `SuilendWitness<P, SamCoin>`. `allocate_suilend` deploys one market's matching rebalance
/// requests and returns the rest; `fill_suilend` / `fill_suilend_sui` settle one market's matching
/// withdraw requests in place and pass the vector through. Approval is opened directly on the adapter via
/// `begin_approve` / `harvest_reward` / `end_approve`. The caller chains one call per market.
module sam_suilend::flow;

use cetus_clmm::{config::GlobalConfig, pool::Pool as CetusPool};
use liquid_staking::liquid_staking::LiquidStakingInfo;
use sam::{
    ptr::ProtocolRequest,
    rbr::RebalanceRequest,
    sam_allowed_versions::AllowedVersions,
    state::SAMState,
    wdr::WithdrawRequest
};
use sam_suilend::suilend_adapter::{Self, SuilendAdapter};
use sui::{clock::Clock, sui::SUI};
use sui_system::sui_system::SuiSystemState;
use suilend::lending_market::LendingMarket;

/// Approve a non-staked Suilend reserve that pays no rewards: snapshot liquidity + base growth and report.
public fun approve_suilend<SuilendPool, CoinIn, SamCoin>(
    state: &mut SAMState<CoinIn, SamCoin>,
    ptr: &mut ProtocolRequest<CoinIn>,
    suilend: &mut SuilendAdapter<SuilendPool, CoinIn, SamCoin>,
    lending_market: &mut LendingMarket<SuilendPool>,
    clock: &Clock,
    av: &AllowedVersions,
    ctx: &mut TxContext,
) {
    let harvest = suilend.begin_approve(state, lending_market, clock, option::none(), ctx);
    suilend.end_approve(state, ptr, harvest, clock, av, ctx);
}

/// Approve a non-staked Suilend reserve that pays one liquid-staking-token reward: snapshot, then redeem
/// `RewardCoin` (an LST) back to SUI and swap SUI to `CoinIn` on Cetus before reporting.
public fun approve_suilend_lst<SuilendPool, CoinIn, SamCoin, RewardCoin: drop>(
    state: &mut SAMState<CoinIn, SamCoin>,
    ptr: &mut ProtocolRequest<CoinIn>,
    suilend: &mut SuilendAdapter<SuilendPool, CoinIn, SamCoin>,
    lending_market: &mut LendingMarket<SuilendPool>,
    global_config: &GlobalConfig,
    lst_info: &mut LiquidStakingInfo<RewardCoin>,
    system_state: &mut SuiSystemState,
    mid_pool: &mut CetusPool<CoinIn, SUI>,
    clock: &Clock,
    av: &AllowedVersions,
    ctx: &mut TxContext,
) {
    let mut harvest = suilend.begin_approve(state, lending_market, clock, option::none(), ctx);
    suilend.harvest_reward_lst(
        &mut harvest,
        lending_market,
        global_config,
        lst_info,
        system_state,
        mid_pool,
        clock,
        ctx,
    );
    suilend.end_approve(state, ptr, harvest, clock, av, ctx);
}

/// Approve a non-staked Suilend reserve that pays one reward token: snapshot, then claim `RewardCoin`
/// and swap it to `CoinIn` via the 2-hop Cetus route `RewardCoin -> Mid -> CoinIn` (e.g. an isolated
/// market paying BLUE or DEEP, routed Reward -> SUI -> USDC).
public fun approve_suilend_reward<SuilendPool, CoinIn, SamCoin, RewardCoin, Mid>(
    state: &mut SAMState<CoinIn, SamCoin>,
    ptr: &mut ProtocolRequest<CoinIn>,
    suilend: &mut SuilendAdapter<SuilendPool, CoinIn, SamCoin>,
    lending_market: &mut LendingMarket<SuilendPool>,
    global_config: &GlobalConfig,
    reward_pool: &mut CetusPool<RewardCoin, Mid>,
    mid_pool: &mut CetusPool<CoinIn, Mid>,
    clock: &Clock,
    av: &AllowedVersions,
    ctx: &mut TxContext,
) {
    let mut harvest = suilend.begin_approve(state, lending_market, clock, option::none(), ctx);
    suilend.harvest_reward(&mut harvest, lending_market, global_config, reward_pool, mid_pool, clock, ctx);
    suilend.end_approve(state, ptr, harvest, clock, av, ctx);
}

/// Approve a non-staked Suilend reserve whose reward token is paired directly with `CoinIn` on Cetus:
/// snapshot, then claim `RewardCoin` and swap it in a single hop on the `CoinIn/RewardCoin` pool
/// (e.g. a raw SUI emission on a USDC vault, where no two-hop route exists).
public fun approve_suilend_reward_direct<SuilendPool, CoinIn, SamCoin, RewardCoin>(
    state: &mut SAMState<CoinIn, SamCoin>,
    ptr: &mut ProtocolRequest<CoinIn>,
    suilend: &mut SuilendAdapter<SuilendPool, CoinIn, SamCoin>,
    lending_market: &mut LendingMarket<SuilendPool>,
    global_config: &GlobalConfig,
    reward_pool: &mut CetusPool<CoinIn, RewardCoin>,
    clock: &Clock,
    av: &AllowedVersions,
    ctx: &mut TxContext,
) {
    let mut harvest = suilend.begin_approve(state, lending_market, clock, option::none(), ctx);
    suilend.harvest_reward_direct(&mut harvest, lending_market, global_config, reward_pool, clock, ctx);
    suilend.end_approve(state, ptr, harvest, clock, av, ctx);
}

/// Approve the staked-SUI Suilend reserve (no rewards): snapshot liquidity + base growth and report.
public fun approve_suilend_sui<SuilendPool, SamCoin>(
    state: &mut SAMState<SUI, SamCoin>,
    ptr: &mut ProtocolRequest<SUI>,
    suilend: &mut SuilendAdapter<SuilendPool, SUI, SamCoin>,
    lending_market: &mut LendingMarket<SuilendPool>,
    system_state: &mut SuiSystemState,
    clock: &Clock,
    av: &AllowedVersions,
    ctx: &mut TxContext,
) {
    let harvest = suilend.begin_approve_sui(
        state,
        lending_market,
        clock,
        option::none(),
        system_state,
        ctx,
    );
    suilend.end_approve(state, ptr, harvest, clock, av, ctx);
}

/// Approve the staked-SUI Suilend reserve and harvest its LST emission (e.g. sSUI): snapshot + base growth,
/// then claim the reward, redeem it to SUI and fold it directly (no swap, the vault coin is SUI).
public fun approve_suilend_sui_lst<SuilendPool, SamCoin, RewardCoin: drop>(
    state: &mut SAMState<SUI, SamCoin>,
    ptr: &mut ProtocolRequest<SUI>,
    suilend: &mut SuilendAdapter<SuilendPool, SUI, SamCoin>,
    lending_market: &mut LendingMarket<SuilendPool>,
    lst_info: &mut LiquidStakingInfo<RewardCoin>,
    system_state: &mut SuiSystemState,
    clock: &Clock,
    av: &AllowedVersions,
    ctx: &mut TxContext,
) {
    let mut harvest = suilend.begin_approve_sui(
        state,
        lending_market,
        clock,
        option::none(),
        system_state,
        ctx,
    );
    suilend.harvest_reward_lst_native(&mut harvest, lending_market, lst_info, system_state, clock, ctx);
    suilend.end_approve(state, ptr, harvest, clock, av, ctx);
}

/// Deploy one Suilend market's share of the rebalance requests; return the rest untouched. Allocation is
/// deposit-side, so it is identical for staked and non-staked reserves.
public fun allocate_suilend<SuilendPool, CoinIn, SamCoin>(
    state: &mut SAMState<CoinIn, SamCoin>,
    requests: vector<RebalanceRequest<CoinIn, SamCoin>>,
    suilend: &mut SuilendAdapter<SuilendPool, CoinIn, SamCoin>,
    lending_market: &mut LendingMarket<SuilendPool>,
    clock: &Clock,
    av: &AllowedVersions,
    ctx: &mut TxContext,
): vector<RebalanceRequest<CoinIn, SamCoin>> {
    let w = suilend_adapter::witness_type<SuilendPool, SamCoin>();
    let mut leftover = vector[];
    requests.do!(|request| {
        // Safe compare (no borrow): a reclaim request (to = None) falls through to `leftover`.
        if (request.to_witness() == option::some(w)) {
            suilend.allocate_to_protocol(state, lending_market, request, clock, av, ctx);
        } else {
            leftover.push_back(request);
        };
    });
    leftover
}

/// Fill one non-staked Suilend market's rebalance requests on the from-side: withdraw the requested amount
/// and settle it into each request whose source is this market (moves and reclaims). Passes the rest
/// through unchanged.
public fun fill_rebalance_suilend<SuilendPool, CoinIn, SamCoin>(
    state: &mut SAMState<CoinIn, SamCoin>,
    requests: vector<RebalanceRequest<CoinIn, SamCoin>>,
    suilend: &mut SuilendAdapter<SuilendPool, CoinIn, SamCoin>,
    lending_market: &mut LendingMarket<SuilendPool>,
    clock: &Clock,
    av: &AllowedVersions,
    ctx: &mut TxContext,
): vector<RebalanceRequest<CoinIn, SamCoin>> {
    let w = suilend_adapter::witness_type<SuilendPool, SamCoin>();
    let mut requests = requests;
    requests.do_mut!(|request| {
        if (request.from_witness() == option::some(w)) {
            suilend.withdraw_rbr(state, lending_market, request, clock, option::none(), av, ctx);
        };
    });
    requests
}

/// Staked-SUI variant of `fill_rebalance_suilend`: withdraws through the unstake flow.
public fun fill_rebalance_suilend_sui<SuilendPool, SamCoin>(
    state: &mut SAMState<SUI, SamCoin>,
    requests: vector<RebalanceRequest<SUI, SamCoin>>,
    suilend: &mut SuilendAdapter<SuilendPool, SUI, SamCoin>,
    lending_market: &mut LendingMarket<SuilendPool>,
    system_state: &mut SuiSystemState,
    clock: &Clock,
    av: &AllowedVersions,
    ctx: &mut TxContext,
): vector<RebalanceRequest<SUI, SamCoin>> {
    let w = suilend_adapter::witness_type<SuilendPool, SamCoin>();
    let mut requests = requests;
    requests.do_mut!(|request| {
        if (request.from_witness() == option::some(w)) {
            suilend.withdraw_rbr_sui(state, lending_market, request, clock, option::none(), system_state, av, ctx);
        };
    });
    requests
}

/// Fill one non-staked Suilend market's withdraw requests; leave the rest.
public fun fill_suilend<SuilendPool, CoinIn, SamCoin>(
    state: &mut SAMState<CoinIn, SamCoin>,
    requests: vector<WithdrawRequest<CoinIn, SamCoin>>,
    suilend: &mut SuilendAdapter<SuilendPool, CoinIn, SamCoin>,
    lending_market: &mut LendingMarket<SuilendPool>,
    clock: &Clock,
    av: &AllowedVersions,
    ctx: &mut TxContext,
): vector<WithdrawRequest<CoinIn, SamCoin>> {
    let w = suilend_adapter::witness_type<SuilendPool, SamCoin>();
    let mut requests = requests;
    requests.do_mut!(|request| {
        if (request.get_witness() == w) {
            suilend.withdraw_wdr(state, lending_market, request, clock, option::none(), av, ctx);
        };
    });
    requests
}

/// Fill the staked-SUI Suilend market's withdraw requests via the unstake flow; leave the rest.
public fun fill_suilend_sui<SuilendPool, SamCoin>(
    state: &mut SAMState<SUI, SamCoin>,
    requests: vector<WithdrawRequest<SUI, SamCoin>>,
    suilend: &mut SuilendAdapter<SuilendPool, SUI, SamCoin>,
    lending_market: &mut LendingMarket<SuilendPool>,
    system_state: &mut SuiSystemState,
    clock: &Clock,
    av: &AllowedVersions,
    ctx: &mut TxContext,
): vector<WithdrawRequest<SUI, SamCoin>> {
    let w = suilend_adapter::witness_type<SuilendPool, SamCoin>();
    let mut requests = requests;
    requests.do_mut!(|request| {
        if (request.get_witness() == w) {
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
