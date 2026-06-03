// Copyright (c) 2026 Fesal
// SPDX-License-Identifier: LicenseRef-SAM-1.0

module sam_adapters::suilend_adapter;

use cetus_clmm::{config::GlobalConfig, pool::{Self, Pool as CetusPool}, tick_math};
use interest_math::fixed18::{Self, Fixed18};
use math::u64;
use sam::{
    acl::AdminWitness,
    ptr::ProtocolRequest,
    rbr::RebalanceRequest,
    sam::SAM,
    sam_allowed_versions::AllowedVersions,
    state::SAMState,
    wdr::WithdrawRequest
};
use sam_adapters::apr;
use std::type_name::{Self, TypeName};
use sui::{balance::{Self, Balance}, clock::Clock, coin::Coin, sui::SUI, table::{Self, Table}};
use sui_system::sui_system::SuiSystemState;
use suilend::{decimal, lending_market::{ObligationOwnerCap, LendingMarket, RateLimiterExemption}};

public struct SuilendWitness<phantom SamCoin>() has drop;

public struct SuilendAdapter<phantom Pool, phantom CoinIn, phantom SamCoin> has key, store {
    id: UID,
    coin_in: u64,
    obligation_owner_cap: ObligationOwnerCap<Pool>,
    reserve_array_index: u64,
    reward_index_table: Table<TypeName, u64>,
    reward_pool_table: Table<TypeName, ID>,
    apr: u256,
}

public fun new<Pool, CoinIn, SamCoin>(
    lending_market: &mut LendingMarket<Pool>,
    reserve_array_index: u64,
    reward_index_table_keys: vector<TypeName>,
    reward_index_table_values: vector<u64>,
    reward_pool_table_keys: vector<TypeName>,
    reward_pool_table_values: vector<ID>,
    _: &AdminWitness<SAM>,
    ctx: &mut TxContext,
) {
    let mut reward_index_table = table::new(ctx);
    let mut reward_pool_table = table::new(ctx);

    reward_index_table_keys.zip_do!(reward_index_table_values, |key, value| {
        reward_index_table.add(key, value);
    });

    reward_pool_table_keys.zip_do!(reward_pool_table_values, |key, value| {
        reward_pool_table.add(key, value);
    });

    transfer::public_share_object(SuilendAdapter<Pool, CoinIn, SamCoin> {
        id: object::new(ctx),
        coin_in: 0,
        obligation_owner_cap: lending_market.create_obligation(ctx),
        reserve_array_index,
        reward_index_table,
        reward_pool_table,
        apr: 0,
    })
}

public fun set_reward_index_table<Pool, CoinIn, SamCoin>(
    self: &mut SuilendAdapter<Pool, CoinIn, SamCoin>,
    old_type_names_to_drop: vector<TypeName>,
    reward_index_table_keys: vector<TypeName>,
    reward_index_table_values: vector<u64>,
    _: &AdminWitness<SAM>,
) {
    old_type_names_to_drop.do!(|key| {
        self.reward_index_table.remove(key);
    });

    reward_index_table_keys.zip_do!(reward_index_table_values, |key, value| {
        self.reward_index_table.add(key, value);
    });
}

public fun set_reward_pool_table<Pool, CoinIn, SamCoin>(
    self: &mut SuilendAdapter<Pool, CoinIn, SamCoin>,
    old_type_names_to_drop: vector<TypeName>,
    reward_pool_table_keys: vector<TypeName>,
    reward_pool_table_values: vector<ID>,
    _: &AdminWitness<SAM>,
) {
    old_type_names_to_drop.do!(|key| {
        self.reward_pool_table.remove(key);
    });

    reward_pool_table_keys.zip_do!(reward_pool_table_values, |key, value| {
        self.reward_pool_table.add(key, value);
    });
}

public fun update_apr<Pool, CoinIn, SamCoin>(
    self: &mut SuilendAdapter<Pool, CoinIn, SamCoin>,
    apr: u256,
    _: &AdminWitness<SAM>,
) {
    self.apr = apr;
}

public fun withdraw_wdr<Pool, CoinIn, SamCoin>(
    self: &mut SuilendAdapter<Pool, CoinIn, SamCoin>,
    state: &mut SAMState<CoinIn, SamCoin>,
    lending_market: &mut LendingMarket<Pool>,
    withdraw_request: &mut WithdrawRequest<CoinIn>,
    clock: &Clock,
    rate_limiter_exemption: Option<RateLimiterExemption<Pool, CoinIn>>,
    av: &AllowedVersions,
    ctx: &mut TxContext,
) {
    let amount = withdraw_request.get_coin_amount();

    self.coin_in = self.coin_in - amount;

    state.fill_withdraw_request(
        withdraw_request,
        withdraw_sui_amount(
            self,
            lending_market,
            clock,
            rate_limiter_exemption,
            amount,
            ctx,
        ),
        SuilendWitness<SamCoin>(),
        av,
        ctx,
    )
}

public fun withdraw_rbr<Pool, CoinIn, SamCoin>(
    self: &mut SuilendAdapter<Pool, CoinIn, SamCoin>,
    state: &mut SAMState<CoinIn, SamCoin>,
    lending_market: &mut LendingMarket<Pool>,
    rebalance_request: &mut RebalanceRequest<CoinIn>,
    clock: &Clock,
    rate_limiter_exemption: Option<RateLimiterExemption<Pool, CoinIn>>,
    av: &AllowedVersions,
    ctx: &mut TxContext,
) {
    let amount = rebalance_request.amount();

    self.coin_in = self.coin_in - amount;

    state.fill_rebalance_request(
        rebalance_request,
        withdraw_sui_amount(
            self,
            lending_market,
            clock,
            rate_limiter_exemption,
            amount,
            ctx,
        ),
        SuilendWitness<SamCoin>(),
        av,
        ctx,
    )
}

/// Staked-reserve variant of `withdraw_rbr` for SUI: pulls funds out of the Suilend SUI reserve through
/// the unstake flow, so protocol->protocol (and protocol->idle) rebalances work for the staked reserve.
public fun withdraw_rbr_sui<Pool, SamCoin>(
    self: &mut SuilendAdapter<Pool, SUI, SamCoin>,
    state: &mut SAMState<SUI, SamCoin>,
    lending_market: &mut LendingMarket<Pool>,
    rebalance_request: &mut RebalanceRequest<SUI>,
    clock: &Clock,
    rate_limiter_exemption: Option<RateLimiterExemption<Pool, SUI>>,
    system_state: &mut SuiSystemState,
    av: &AllowedVersions,
    ctx: &mut TxContext,
) {
    let amount = rebalance_request.amount();

    self.coin_in = self.coin_in - amount;

    let redeemed = withdraw_staked_sui_amount(
        self,
        lending_market,
        clock,
        rate_limiter_exemption,
        system_state,
        amount,
        ctx,
    );

    let redeemed = restake_excess(self, lending_market, clock, redeemed, amount, ctx);

    state.fill_rebalance_request(
        rebalance_request,
        redeemed,
        SuilendWitness<SamCoin>(),
        av,
        ctx,
    )
}

public fun allocate_to_protocol<Pool, CoinIn, SamCoin>(
    self: &mut SuilendAdapter<Pool, CoinIn, SamCoin>,
    state: &mut SAMState<CoinIn, SamCoin>,
    lending_market: &mut LendingMarket<Pool>,
    rebalance_request: RebalanceRequest<CoinIn>,
    clock: &Clock,
    av: &AllowedVersions,
    ctx: &mut TxContext,
) {
    let coin_in = state.allocate_to_protocol(
        rebalance_request,
        SuilendWitness<SamCoin>(),
        av,
        ctx,
    );

    self.coin_in = self.coin_in + coin_in.value();

    let cTokens = lending_market.deposit_liquidity_and_mint_ctokens(
        self.reserve_array_index,
        clock,
        coin_in.into_coin(ctx),
        ctx,
    );

    lending_market.deposit_ctokens_into_obligation(
        self.reserve_array_index,
        &self.obligation_owner_cap,
        clock,
        cTokens,
        ctx,
    )
}

public fun approve_protocol_request<Pool, CoinIn, SamCoin, RewardCoin>(
    self: &mut SuilendAdapter<Pool, CoinIn, SamCoin>,
    state: &mut SAMState<CoinIn, SamCoin>,
    lending_market: &mut LendingMarket<Pool>,
    protocol_request: &mut ProtocolRequest<CoinIn>,
    global_config: &GlobalConfig,
    pool: &mut CetusPool<CoinIn, RewardCoin>,
    clock: &Clock,
    rate_limiter_exemption: Option<RateLimiterExemption<Pool, CoinIn>>,
    av: &AllowedVersions,
    ctx: &mut TxContext,
): Coin<RewardCoin> {
    let (mut receive_a, receive_b) = self.swap_rewards<Pool, CoinIn, SamCoin, RewardCoin>(
        lending_market,
        global_config,
        pool,
        clock,
        ctx,
    );

    let redeemed = self.redeem_growth(
        lending_market,
        clock,
        rate_limiter_exemption,
        ctx,
    );

    receive_a.join(redeemed);

    let available = self.get_available_liquidity(lending_market, state.decimals());
    let apr = self.get_apr();

    state.approve_protocol_request(
        protocol_request,
        available,
        apr,
        receive_a,
        SuilendWitness<SamCoin>(),
        av,
        ctx,
    );

    receive_b.into_coin(ctx)
}

public fun approve_protocol_request_no_rewards<Pool, CoinIn, SamCoin>(
    self: &mut SuilendAdapter<Pool, CoinIn, SamCoin>,
    state: &mut SAMState<CoinIn, SamCoin>,
    lending_market: &mut LendingMarket<Pool>,
    protocol_request: &mut ProtocolRequest<CoinIn>,
    clock: &Clock,
    rate_limiter_exemption: Option<RateLimiterExemption<Pool, CoinIn>>,
    av: &AllowedVersions,
    ctx: &mut TxContext,
) {
    let redeemed = self.redeem_growth(
        lending_market,
        clock,
        rate_limiter_exemption,
        ctx,
    );

    let available = self.get_available_liquidity(lending_market, state.decimals());
    let apr = self.get_apr();

    state.approve_protocol_request(
        protocol_request,
        available,
        apr,
        redeemed,
        SuilendWitness<SamCoin>(),
        av,
        ctx,
    );
}

public fun approve_protocol_request_zero<Pool, CoinIn, SamCoin>(
    self: &SuilendAdapter<Pool, CoinIn, SamCoin>,
    state: &mut SAMState<CoinIn, SamCoin>,
    lending_market: &LendingMarket<Pool>,
    protocol_request: &mut ProtocolRequest<CoinIn>,
    av: &AllowedVersions,
    ctx: &mut TxContext,
) {
    let available = self.get_available_liquidity(lending_market, state.decimals());
    let apr = self.get_apr();

    state.approve_protocol_request(
        protocol_request,
        available,
        apr,
        balance::zero<CoinIn>(),
        SuilendWitness<SamCoin>(),
        av,
        ctx,
    );
}

/// Approve for the staked SUI reserve: learns the realized APR on-chain, harvests the accrued
/// growth through the unstake flow, and reports it as earnings. No admin oracle, no reward swap.
public fun approve_protocol_request_sui<Pool, SamCoin>(
    self: &mut SuilendAdapter<Pool, SUI, SamCoin>,
    state: &mut SAMState<SUI, SamCoin>,
    lending_market: &mut LendingMarket<Pool>,
    protocol_request: &mut ProtocolRequest<SUI>,
    clock: &Clock,
    rate_limiter_exemption: Option<RateLimiterExemption<Pool, SUI>>,
    system_state: &mut SuiSystemState,
    av: &AllowedVersions,
    ctx: &mut TxContext,
) {
    let redeemed = redeem_growth_sui(
        self,
        lending_market,
        clock,
        rate_limiter_exemption,
        system_state,
        ctx,
    );

    let decimals = state.decimals();
    let available = self.get_available_liquidity(lending_market, decimals);
    let depth = fixed18::u64_to_fixed18(
        lending_market.reserve<Pool, SUI>().available_amount(),
        decimals,
    );
    let apr = self.get_apr();

    state.approve_protocol_request(
        protocol_request,
        available,
        apr,
        redeemed,
        SuilendWitness<SamCoin>(),
        av,
        ctx,
    );

    state.record_point(apr, depth, SuilendWitness<SamCoin>(), av);
}

/// Learns the realized APR on-chain (current cToken value vs tracked principal over elapsed time)
/// and harvests the accrued growth from the staked SUI reserve. Returns the harvested balance.
fun redeem_growth_sui<Pool, SamCoin>(
    self: &mut SuilendAdapter<Pool, SUI, SamCoin>,
    lending_market: &mut LendingMarket<Pool>,
    clock: &Clock,
    rate_limiter_exemption: Option<RateLimiterExemption<Pool, SUI>>,
    system_state: &mut SuiSystemState,
    ctx: &mut TxContext,
): Balance<SUI> {
    let c_token_amount = lending_market
        .obligation(self.obligation_owner_cap.obligation_id())
        .deposited_ctoken_amount<Pool, SUI>();

    let current_value = lending_market
        .reserve<Pool, SUI>()
        .ctoken_ratio()
        .mul(decimal::from(c_token_amount))
        .saturating_floor();

    let now = clock.timestamp_ms();
    self.apr = apr::realized(self.apr, self.coin_in, current_value, apr::last_sync_ms(&self.id), now);
    apr::set_sync_ms(&mut self.id, now);

    if (current_value <= self.coin_in) {
        return balance::zero<SUI>()
    };

    let growth = current_value - self.coin_in;

    withdraw_staked_sui_amount(
        self,
        lending_market,
        clock,
        rate_limiter_exemption,
        system_state,
        growth,
        ctx,
    )
}

public fun approve_protocol_request_two_rewards<Pool, CoinIn, SamCoin, RewardCoin1, RewardCoin2>(
    self: &mut SuilendAdapter<Pool, CoinIn, SamCoin>,
    state: &mut SAMState<CoinIn, SamCoin>,
    lending_market: &mut LendingMarket<Pool>,
    protocol_request: &mut ProtocolRequest<CoinIn>,
    global_config: &GlobalConfig,
    pool_1: &mut CetusPool<CoinIn, RewardCoin1>,
    pool_2: &mut CetusPool<CoinIn, RewardCoin2>,
    clock: &Clock,
    rate_limiter_exemption: Option<RateLimiterExemption<Pool, CoinIn>>,
    av: &AllowedVersions,
    ctx: &mut TxContext,
): (Coin<RewardCoin1>, Coin<RewardCoin2>) {
    let (mut receive_a, receive_b) = self.swap_rewards<Pool, CoinIn, SamCoin, RewardCoin1>(
        lending_market,
        global_config,
        pool_1,
        clock,
        ctx,
    );

    let (receive_c, receive_d) = self.swap_rewards<Pool, CoinIn, SamCoin, RewardCoin2>(
        lending_market,
        global_config,
        pool_2,
        clock,
        ctx,
    );

    let redeemed = self.redeem_growth(
        lending_market,
        clock,
        rate_limiter_exemption,
        ctx,
    );

    receive_a.join(redeemed);
    receive_a.join(receive_c);

    let available = self.get_available_liquidity(lending_market, state.decimals());
    let apr = self.get_apr();

    state.approve_protocol_request(
        protocol_request,
        available,
        apr,
        receive_a,
        SuilendWitness<SamCoin>(),
        av,
        ctx,
    );

    (receive_b.into_coin(ctx), receive_d.into_coin(ctx))
}

public fun approve_protocol_request_three_rewards<
    Pool,
    CoinIn,
    SamCoin,
    RewardCoin1,
    RewardCoin2,
    RewardCoin3,
>(
    self: &mut SuilendAdapter<Pool, CoinIn, SamCoin>,
    state: &mut SAMState<CoinIn, SamCoin>,
    lending_market: &mut LendingMarket<Pool>,
    protocol_request: &mut ProtocolRequest<CoinIn>,
    global_config: &GlobalConfig,
    pool_1: &mut CetusPool<CoinIn, RewardCoin1>,
    pool_2: &mut CetusPool<CoinIn, RewardCoin2>,
    pool_3: &mut CetusPool<CoinIn, RewardCoin3>,
    clock: &Clock,
    rate_limiter_exemption: Option<RateLimiterExemption<Pool, CoinIn>>,
    av: &AllowedVersions,
    ctx: &mut TxContext,
): (Coin<RewardCoin1>, Coin<RewardCoin2>, Coin<RewardCoin3>) {
    let (mut receive_a, receive_b) = self.swap_rewards<Pool, CoinIn, SamCoin, RewardCoin1>(
        lending_market,
        global_config,
        pool_1,
        clock,
        ctx,
    );

    let (receive_c, receive_d) = self.swap_rewards<Pool, CoinIn, SamCoin, RewardCoin2>(
        lending_market,
        global_config,
        pool_2,
        clock,
        ctx,
    );

    let (receive_e, receive_f) = self.swap_rewards<Pool, CoinIn, SamCoin, RewardCoin3>(
        lending_market,
        global_config,
        pool_3,
        clock,
        ctx,
    );

    let redeemed = self.redeem_growth(
        lending_market,
        clock,
        rate_limiter_exemption,
        ctx,
    );

    receive_a.join(redeemed);
    receive_a.join(receive_c);
    receive_a.join(receive_e);

    let available = self.get_available_liquidity(lending_market, state.decimals());
    let apr = self.get_apr();

    state.approve_protocol_request(
        protocol_request,
        available,
        apr,
        receive_a,
        SuilendWitness<SamCoin>(),
        av,
        ctx,
    );

    (receive_b.into_coin(ctx), receive_d.into_coin(ctx), receive_f.into_coin(ctx))
}

public fun witness_type<SamCoin>(): TypeName {
    type_name::get<SuilendWitness<SamCoin>>()
}

// === Staked SUI reserve withdraw ===
// The Suilend SUI reserve liquid-stakes its deposits, so its plain liquidity balance is zero.
// Withdrawing requires the request -> unstake_sui_from_staker -> fulfill flow with the SuiSystemState.

public fun withdraw_wdr_sui<Pool, SamCoin>(
    self: &mut SuilendAdapter<Pool, SUI, SamCoin>,
    state: &mut SAMState<SUI, SamCoin>,
    lending_market: &mut LendingMarket<Pool>,
    withdraw_request: &mut WithdrawRequest<SUI>,
    clock: &Clock,
    rate_limiter_exemption: Option<RateLimiterExemption<Pool, SUI>>,
    system_state: &mut SuiSystemState,
    av: &AllowedVersions,
    ctx: &mut TxContext,
) {
    let amount = withdraw_request.get_coin_amount();

    self.coin_in = self.coin_in - amount;

    let redeemed = withdraw_staked_sui_amount(
        self,
        lending_market,
        clock,
        rate_limiter_exemption,
        system_state,
        amount,
        ctx,
    );

    let redeemed = restake_excess(self, lending_market, clock, redeemed, amount, ctx);

    state.fill_withdraw_request(
        withdraw_request,
        redeemed,
        SuilendWitness<SamCoin>(),
        av,
        ctx,
    )
}

fun withdraw_staked_sui_amount<Pool, SamCoin>(
    self: &SuilendAdapter<Pool, SUI, SamCoin>,
    lending_market: &mut LendingMarket<Pool>,
    clock: &Clock,
    rate_limiter_exemption: Option<RateLimiterExemption<Pool, SUI>>,
    system_state: &mut SuiSystemState,
    sui_amount: u64,
    ctx: &mut TxContext,
): Balance<SUI> {
    let ctoken_ratio = lending_market.reserve<Pool, SUI>().ctoken_ratio();

    // floor(sui_amount / ctoken_ratio) so the redeemed underlying is always <= sui_amount
    let c_token_amount = decimal::from(sui_amount).div(ctoken_ratio).floor();

    if (c_token_amount == 0) {
        return balance::zero<SUI>()
    };

    let cTokens = lending_market.withdraw_ctokens<Pool, SUI>(
        self.reserve_array_index,
        &self.obligation_owner_cap,
        clock,
        c_token_amount,
        ctx,
    );

    let liquidity_request = lending_market.redeem_ctokens_and_withdraw_liquidity_request<Pool, SUI>(
        self.reserve_array_index,
        clock,
        cTokens,
        rate_limiter_exemption,
        ctx,
    );

    lending_market.unstake_sui_from_staker<Pool>(
        self.reserve_array_index,
        &liquidity_request,
        system_state,
        ctx,
    );

    lending_market
        .fulfill_liquidity_request<Pool, SUI>(
            self.reserve_array_index,
            liquidity_request,
            ctx,
        )
        .into_balance()
}

/// Caps `redeemed` to exactly `amount` for the request fill. Unstaking returns principal plus accrued
/// staking rewards, so `redeemed` can exceed `amount`. The excess is re-staked into the obligation (it
/// stays as vault yield). Sub-cToken dust (1 MIST when ctoken_ratio > 1) cannot mint a cToken, so it is
/// returned to the caller rather than aborting the whole withdrawal.
fun restake_excess<Pool, SamCoin>(
    self: &SuilendAdapter<Pool, SUI, SamCoin>,
    lending_market: &mut LendingMarket<Pool>,
    clock: &Clock,
    mut redeemed: Balance<SUI>,
    amount: u64,
    ctx: &mut TxContext,
): Balance<SUI> {
    if (redeemed.value() <= amount) {
        return redeemed
    };

    let excess_value = redeemed.value() - amount;
    let excess = redeemed.split(excess_value);

    let ctoken_ratio = lending_market.reserve<Pool, SUI>().ctoken_ratio();
    let mint_amount = decimal::from(excess_value).div(ctoken_ratio).floor();

    if (mint_amount == 0) {
        transfer::public_transfer(excess.into_coin(ctx), ctx.sender());
        return redeemed
    };

    let cTokens = lending_market.deposit_liquidity_and_mint_ctokens<Pool, SUI>(
        self.reserve_array_index,
        clock,
        excess.into_coin(ctx),
        ctx,
    );

    lending_market.deposit_ctokens_into_obligation<Pool, SUI>(
        self.reserve_array_index,
        &self.obligation_owner_cap,
        clock,
        cTokens,
        ctx,
    );

    redeemed
}

fun get_available_liquidity<Pool, CoinIn, SamCoin>(
    self: &SuilendAdapter<Pool, CoinIn, SamCoin>,
    lending_market: &LendingMarket<Pool>,
    decimals: u8,
): Fixed18 {
    let available_liquidity = lending_market.reserve<Pool, CoinIn>().available_amount();

    // Return the minimum of coin_in and available_liquidity
    // This ensures we don't try to withdraw more than what's available in the reserve
    let amount = if (available_liquidity < self.coin_in) available_liquidity else self.coin_in;

    fixed18::u64_to_fixed18(amount, decimals)
}

fun get_apr<Pool, CoinIn, SamCoin>(self: &SuilendAdapter<Pool, CoinIn, SamCoin>): Fixed18 {
    fixed18::from_raw_u256(self.apr)
}

fun swap_rewards<Pool, CoinIn, SamCoin, RewardCoin>(
    self: &SuilendAdapter<Pool, CoinIn, SamCoin>,
    lending_market: &mut LendingMarket<Pool>,
    global_config: &GlobalConfig,
    pool: &mut CetusPool<CoinIn, RewardCoin>,
    clock: &Clock,
    ctx: &mut TxContext,
): (Balance<CoinIn>, Balance<RewardCoin>) {
    let reward_pool = *self.reward_pool_table.borrow(type_name::get<RewardCoin>());

    assert!(reward_pool == object::id(pool));

    let mut reward = self.claim_rewards<Pool, CoinIn, SamCoin, RewardCoin>(
        lending_market,
        clock,
        ctx,
    );

    let (receive_a, mut receive_b, flash_receipt) = pool::flash_swap(
        global_config,
        pool,
        false,
        true,
        reward.value(),
        tick_math::min_sqrt_price(),
        clock,
    );

    pool::repay_flash_swap(
        global_config,
        pool,
        balance::zero<CoinIn>(),
        reward.split(pool::swap_pay_amount(&flash_receipt)),
        flash_receipt,
    );

    receive_b.join(reward);

    (receive_a, receive_b)
}

fun claim_rewards<Pool, CoinIn, SamCoin, RewardCoin>(
    self: &SuilendAdapter<Pool, CoinIn, SamCoin>,
    lending_market: &mut LendingMarket<Pool>,
    clock: &Clock,
    ctx: &mut TxContext,
): Balance<RewardCoin> {
    lending_market
        .claim_rewards<Pool, RewardCoin>(
            &self.obligation_owner_cap,
            clock,
            self.reserve_array_index,
            *self.reward_index_table.borrow(type_name::get<RewardCoin>()),
            true,
            ctx,
        )
        .into_balance()
}

fun redeem_growth<Pool, CoinIn, SamCoin>(
    self: &SuilendAdapter<Pool, CoinIn, SamCoin>,
    lending_market: &mut LendingMarket<Pool>,
    clock: &Clock,
    rate_limiter_exemption: Option<RateLimiterExemption<Pool, CoinIn>>,
    ctx: &mut TxContext,
): Balance<CoinIn> {
    let c_token_amount = lending_market
        .obligation(self.obligation_owner_cap.obligation_id())
        .deposited_ctoken_amount<Pool, CoinIn>();

    let ctoken_ratio = lending_market.reserve<Pool, CoinIn>().ctoken_ratio();

    let current_value = ctoken_ratio.mul(decimal::from(c_token_amount)).saturating_floor();

    // If current value is less than tracked coin_in (shouldn't happen with positive APR),
    // don't try to redeem anything
    if (current_value <= self.coin_in) {
        return balance::zero<CoinIn>()
    };

    // Calculate the growth amount (current_value - self.coin_in)
    let growth = current_value - self.coin_in;

    // c_tokens worth `growth` of underlying, scoped to this obligation's own deposit:
    // growth * c_token_amount / current_value == growth / ctoken_ratio
    let ctokens_to_redeem = u64::mul_div(growth, c_token_amount, current_value);

    if (ctokens_to_redeem == 0) {
        return balance::zero<CoinIn>()
    };

    withdraw_inner(
        self,
        lending_market,
        clock,
        rate_limiter_exemption,
        ctokens_to_redeem,
        ctx,
    )
}

fun withdraw_sui_amount<Pool, CoinIn, SamCoin>(
    self: &SuilendAdapter<Pool, CoinIn, SamCoin>,
    lending_market: &mut LendingMarket<Pool>,
    clock: &Clock,
    rate_limiter_exemption: Option<RateLimiterExemption<Pool, CoinIn>>,
    sui_amount: u64,
    ctx: &mut TxContext,
): Balance<CoinIn> {
    let ctoken_ratio = lending_market.reserve<Pool, CoinIn>().ctoken_ratio();

    // Convert SUI amount to c_token amount
    let c_token_amount = u64::mul_div(
        sui_amount,
        lending_market.reserve<Pool, CoinIn>().ctoken_supply(),
        ctoken_ratio
            .mul(decimal::from(lending_market.reserve<Pool, CoinIn>().ctoken_supply()))
            .saturating_floor(),
    );

    withdraw_inner(
        self,
        lending_market,
        clock,
        rate_limiter_exemption,
        c_token_amount,
        ctx,
    )
}

fun withdraw_inner<Pool, CoinIn, SamCoin>(
    self: &SuilendAdapter<Pool, CoinIn, SamCoin>,
    lending_market: &mut LendingMarket<Pool>,
    clock: &Clock,
    rate_limiter_exemption: Option<RateLimiterExemption<Pool, CoinIn>>,
    amount: u64,
    ctx: &mut TxContext,
): Balance<CoinIn> {
    let cTokens = lending_market.withdraw_ctokens<Pool, CoinIn>(
        self.reserve_array_index,
        &self.obligation_owner_cap,
        clock,
        amount,
        ctx,
    );

    let mainToken = lending_market.redeem_ctokens_and_withdraw_liquidity(
        self.reserve_array_index,
        clock,
        cTokens,
        rate_limiter_exemption,
        ctx,
    );

    mainToken.into_balance()
}
