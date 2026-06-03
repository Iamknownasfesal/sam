// Copyright (c) 2026 Fesal
// SPDX-License-Identifier: LicenseRef-SAM-1.0

/// Production entry point for the samSUI vault (CoinIn = SUI, SamCoin = SAMSUI) over Scallop + Suilend.
/// Uses the on-chain-harvest approvals (no reward oracle), the staked-SUI Suilend flow, and the
/// permissionless score-based `rebalance_optimal`.
module sam_single::single;

use protocol::{market::Market, version::Version};
use sam::{sam_allowed_versions::AV, state::SAMState};
use sam_adapters::{
    scallop_adapter::{Self, ScallopAdapter},
    suilend_adapter::{Self, SuilendAdapter}
};
use sam_sui::samsui::SAMSUI;
use sui::{clock::Clock, coin::Coin, sui::SUI};
use sui_system::sui_system::SuiSystemState;
use suilend::lending_market::LendingMarket;

const EUnknownProtocol: u64 = 71;

public fun deposit<ScallopPool, SuilendPool>(
    state: &mut SAMState<SUI, SAMSUI>,
    coin_in: Coin<SUI>,
    scallop_adapter: &mut ScallopAdapter<ScallopPool, SUI, SAMSUI>,
    suilend_adapter: &mut SuilendAdapter<SuilendPool, SUI, SAMSUI>,
    market: &mut Market,
    sca_version: &Version,
    lending_market: &mut LendingMarket<SuilendPool>,
    system_state: &mut SuiSystemState,
    clock: &Clock,
    av: &AV,
    ctx: &mut TxContext,
): Coin<SAMSUI> {
    let avs = av.get_allowed_versions();
    let mut ptr = state.new_protocol_request(&avs, ctx);

    scallop_adapter.approve_protocol_request(state, market, sca_version, &mut ptr, clock, &avs, ctx);
    suilend_adapter.approve_protocol_request_sui(
        state,
        lending_market,
        &mut ptr,
        clock,
        option::none(),
        system_state,
        &avs,
        ctx,
    );

    state.deposit(coin_in, ptr, &avs, ctx)
}

public fun withdraw<ScallopPool, SuilendPool>(
    state: &mut SAMState<SUI, SAMSUI>,
    sam_coin: Coin<SAMSUI>,
    scallop_adapter: &mut ScallopAdapter<ScallopPool, SUI, SAMSUI>,
    suilend_adapter: &mut SuilendAdapter<SuilendPool, SUI, SAMSUI>,
    market: &mut Market,
    sca_version: &Version,
    lending_market: &mut LendingMarket<SuilendPool>,
    system_state: &mut SuiSystemState,
    clock: &Clock,
    av: &AV,
    ctx: &mut TxContext,
): Coin<SUI> {
    let avs = av.get_allowed_versions();
    let mut ptr = state.new_protocol_request(&avs, ctx);

    scallop_adapter.approve_protocol_request(state, market, sca_version, &mut ptr, clock, &avs, ctx);
    suilend_adapter.approve_protocol_request_sui(
        state,
        lending_market,
        &mut ptr,
        clock,
        option::none(),
        system_state,
        &avs,
        ctx,
    );

    let (balance_out, mut requests) = state.withdraw(sam_coin, ptr, &avs, ctx);

    let scallop_witness = scallop_adapter::witness_type<SAMSUI>();
    let suilend_witness = suilend_adapter::witness_type<SAMSUI>();

    requests.do_mut!(|request| {
        let witness = request.get_witness();
        if (witness == scallop_witness) {
            scallop_adapter.withdraw_wdr(state, market, sca_version, request, clock, &avs, ctx);
        } else if (witness == suilend_witness) {
            suilend_adapter.withdraw_wdr_sui(
                state,
                lending_market,
                request,
                clock,
                option::none(),
                system_state,
                &avs,
                ctx,
            );
        } else {
            abort EUnknownProtocol
        };
    });

    let withdraw_coin = state.consume_withdraw_request(requests, &avs, ctx);

    let mut coin_out = balance_out.into_coin(ctx);
    coin_out.join(withdraw_coin);
    coin_out
}

/// Permissionless: distributes the vault's idle balance across Scallop + Suilend by score = apr x depth.
public fun rebalance<ScallopPool, SuilendPool>(
    state: &mut SAMState<SUI, SAMSUI>,
    scallop_adapter: &mut ScallopAdapter<ScallopPool, SUI, SAMSUI>,
    suilend_adapter: &mut SuilendAdapter<SuilendPool, SUI, SAMSUI>,
    market: &mut Market,
    sca_version: &Version,
    lending_market: &mut LendingMarket<SuilendPool>,
    system_state: &mut SuiSystemState,
    clock: &Clock,
    av: &AV,
    ctx: &mut TxContext,
) {
    let avs = av.get_allowed_versions();
    let mut ptr = state.new_protocol_request(&avs, ctx);

    scallop_adapter.approve_protocol_request(state, market, sca_version, &mut ptr, clock, &avs, ctx);
    suilend_adapter.approve_protocol_request_sui(
        state,
        lending_market,
        &mut ptr,
        clock,
        option::none(),
        system_state,
        &avs,
        ctx,
    );

    let requests = state.rebalance_optimal(ptr, &avs, ctx);

    let scallop_witness = scallop_adapter::witness_type<SAMSUI>();
    let suilend_witness = suilend_adapter::witness_type<SAMSUI>();

    requests.do!(|request| {
        let witness = *request.to_witness().borrow();
        if (witness == scallop_witness) {
            scallop_adapter.allocate_to_protocol(state, market, sca_version, request, clock, &avs, ctx);
        } else if (witness == suilend_witness) {
            suilend_adapter.allocate_to_protocol(state, lending_market, request, clock, &avs, ctx);
        } else {
            abort EUnknownProtocol
        };
    });
}
