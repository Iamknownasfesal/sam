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
use liquid_staking::liquid_staking::{Self, LiquidStakingInfo};
use sam_apr::apr;
use std::type_name::{Self, TypeName};
use sui::{balance::{Self, Balance}, clock::Clock, coin::Coin, dynamic_field as df, sui::SUI, table::{Self, Table}};
use sui_system::sui_system::SuiSystemState;
use suilend::{decimal, lending_market::{ObligationOwnerCap, LendingMarket, RateLimiterExemption}};

/// Reward/intermediate amounts below these (9-decimal LSTs) are dust whose 2-hop swap rounds to zero;
/// they're swept to the keeper rather than aborting the harvest. ~0.001 of the token.
const MIN_REWARD_SWAP: u64 = 1_000_000;
const MIN_MID_SWAP: u64 = 1_000_000;

/// Default floor (overridable per adapter via `set_min_reward_redeem`): reward emissions are accumulated
/// in a per-coin buffer and only redeemed + swapped once they cross this amount; below it the reward
/// would swap to zero USDC and is instead kept in the protocol to compound into the next harvest.
/// ~0.001 sSUI.
const DEFAULT_MIN_REWARD_REDEEM: u64 = 1_000_000;

/// Dynamic-field key for the accumulated reward buffer, one entry per coin type.
public struct RewardBufferKey has copy, drop, store { coin: TypeName }

/// Dynamic-field key for the (admin-settable) minimum reward buffer required before redeeming + swapping.
public struct MinRewardRedeemKey has copy, drop, store {}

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

/// Non-staked reserve approve for the allocator (e.g. the USDC reserve): learns the realized APR
/// on-chain from the cToken ratio, harvests the accrued growth, reports liquidity + earnings, and
/// records the (apr, depth) routing point so `rebalance_optimal` can weight this protocol.
public fun approve_protocol_request_point<Pool, CoinIn, SamCoin>(
    self: &mut SuilendAdapter<Pool, CoinIn, SamCoin>,
    state: &mut SAMState<CoinIn, SamCoin>,
    lending_market: &mut LendingMarket<Pool>,
    protocol_request: &mut ProtocolRequest<CoinIn>,
    clock: &Clock,
    rate_limiter_exemption: Option<RateLimiterExemption<Pool, CoinIn>>,
    av: &AllowedVersions,
    ctx: &mut TxContext,
) {
    let ctoken_ratio = lending_market.reserve<Pool, CoinIn>().ctoken_ratio();
    let now = clock.timestamp_ms();
    self.apr = apr::update_apr_from_ratio(&mut self.id, self.apr, decimal::to_scaled_val(ctoken_ratio), now);

    let redeemed = self.redeem_growth(
        lending_market,
        clock,
        rate_limiter_exemption,
        ctx,
    );

    let decimals = state.decimals();
    let available = self.get_available_liquidity(lending_market, decimals);
    let depth = fixed18::u64_to_fixed18(
        lending_market.reserve<Pool, CoinIn>().available_amount(),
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

/// Non-staked reserve approve that ALSO harvests the reserve's liquidity-mining rewards (e.g. the
/// USDC reserve emits SpringSUI/sSUI). The reward is claimed and swapped to the vault's underlying via
/// a 2-hop Cetus route (RewardCoin -> Mid -> CoinIn, e.g. sSUI -> SUI -> USDC), since there's no direct
/// reward/underlying pool. Learns the base APR on-chain, reports base growth + swapped rewards as
/// earnings, and records the routing point.
public fun approve_protocol_request_usdc<Pool, CoinIn, SamCoin, RewardCoin, Mid>(
    self: &mut SuilendAdapter<Pool, CoinIn, SamCoin>,
    state: &mut SAMState<CoinIn, SamCoin>,
    lending_market: &mut LendingMarket<Pool>,
    protocol_request: &mut ProtocolRequest<CoinIn>,
    global_config: &GlobalConfig,
    reward_pool: &mut CetusPool<RewardCoin, Mid>,
    mid_pool: &mut CetusPool<CoinIn, Mid>,
    clock: &Clock,
    rate_limiter_exemption: Option<RateLimiterExemption<Pool, CoinIn>>,
    av: &AllowedVersions,
    ctx: &mut TxContext,
) {
    let ctoken_ratio = lending_market.reserve<Pool, CoinIn>().ctoken_ratio();
    let now = clock.timestamp_ms();
    self.apr = apr::update_apr_from_ratio(&mut self.id, self.apr, decimal::to_scaled_val(ctoken_ratio), now);

    let mut earnings = self.swap_rewards_route<Pool, CoinIn, SamCoin, RewardCoin, Mid>(
        lending_market,
        global_config,
        reward_pool,
        mid_pool,
        clock,
        ctx,
    );
    earnings.join(self.redeem_growth(lending_market, clock, rate_limiter_exemption, ctx));

    let decimals = state.decimals();
    let available = self.get_available_liquidity(lending_market, decimals);
    let depth = fixed18::u64_to_fixed18(
        lending_market.reserve<Pool, CoinIn>().available_amount(),
        decimals,
    );
    let apr = self.get_apr();

    state.approve_protocol_request(
        protocol_request,
        available,
        apr,
        earnings,
        SuilendWitness<SamCoin>(),
        av,
        ctx,
    );

    state.record_point(apr, depth, SuilendWitness<SamCoin>(), av);
}

/// Claim this reserve's reward emissions and swap them to `CoinIn` via a 2-hop Cetus route:
/// RewardCoin (A of `reward_pool`) -> Mid (B) -> CoinIn (A of `mid_pool`). Returns the swapped CoinIn;
/// reward/Mid dust is swept to the caller (keeper). Reward index is read from `reward_index_table`.
fun swap_rewards_route<Pool, CoinIn, SamCoin, RewardCoin, Mid>(
    self: &SuilendAdapter<Pool, CoinIn, SamCoin>,
    lending_market: &mut LendingMarket<Pool>,
    global_config: &GlobalConfig,
    reward_pool: &mut CetusPool<RewardCoin, Mid>,
    mid_pool: &mut CetusPool<CoinIn, Mid>,
    clock: &Clock,
    ctx: &mut TxContext,
): Balance<CoinIn> {
    let mut reward = self.claim_rewards<Pool, CoinIn, SamCoin, RewardCoin>(lending_market, clock, ctx);
    // Below a minimum, a 2-hop swap rounds its output to zero (Cetus aborts). Sweep such dust to the
    // keeper instead of aborting the whole harvest; meaningful reward amounts are swapped into the vault.
    if (reward.value() < MIN_REWARD_SWAP) {
        transfer::public_transfer(reward.into_coin(ctx), ctx.sender());
        return balance::zero<CoinIn>()
    };

    // hop 1: RewardCoin (A) -> Mid (B)
    let (recv_a1, mut mid, receipt1) = pool::flash_swap<RewardCoin, Mid>(
        global_config,
        reward_pool,
        true,
        true,
        reward.value(),
        tick_math::min_sqrt_price(),
        clock,
    );
    pool::repay_flash_swap<RewardCoin, Mid>(
        global_config,
        reward_pool,
        reward.split(pool::swap_pay_amount(&receipt1)),
        balance::zero<Mid>(),
        receipt1,
    );
    reward.join(recv_a1);
    transfer::public_transfer(reward.into_coin(ctx), ctx.sender());

    if (mid.value() < MIN_MID_SWAP) {
        transfer::public_transfer(mid.into_coin(ctx), ctx.sender());
        return balance::zero<CoinIn>()
    };

    // hop 2: Mid (B) -> CoinIn (A)
    let (coin_in, recv_b2, receipt2) = pool::flash_swap<CoinIn, Mid>(
        global_config,
        mid_pool,
        false,
        true,
        mid.value(),
        tick_math::max_sqrt_price(),
        clock,
    );
    pool::repay_flash_swap<CoinIn, Mid>(
        global_config,
        mid_pool,
        balance::zero<CoinIn>(),
        mid.split(pool::swap_pay_amount(&receipt2)),
        receipt2,
    );
    mid.join(recv_b2);
    transfer::public_transfer(mid.into_coin(ctx), ctx.sender());

    coin_in
}

/// Reward harvest via the LST redeem route: claim `RewardCoin` (a SUI LST such as SpringSUI), accumulate
/// it in the per-coin buffer, and once the buffer crosses `MIN_REWARD_REDEEM` redeem it back to SUI
/// (1:1 unstake, no thin-pool dependency or dust abort) and swap SUI -> CoinIn (USDC) via Cetus. Below
/// the floor the reward stays buffered in the protocol to compound into the next harvest, so nothing is
/// paid out to the keeper. `mid_pool` is the CoinIn/SUI Cetus pool.
public fun approve_protocol_request_usdc_lst<Pool, CoinIn, SamCoin, RewardCoin: drop>(
    self: &mut SuilendAdapter<Pool, CoinIn, SamCoin>,
    state: &mut SAMState<CoinIn, SamCoin>,
    lending_market: &mut LendingMarket<Pool>,
    protocol_request: &mut ProtocolRequest<CoinIn>,
    global_config: &GlobalConfig,
    lst_info: &mut LiquidStakingInfo<RewardCoin>,
    system_state: &mut SuiSystemState,
    mid_pool: &mut CetusPool<CoinIn, SUI>,
    clock: &Clock,
    rate_limiter_exemption: Option<RateLimiterExemption<Pool, CoinIn>>,
    av: &AllowedVersions,
    ctx: &mut TxContext,
) {
    let ctoken_ratio = lending_market.reserve<Pool, CoinIn>().ctoken_ratio();
    let now = clock.timestamp_ms();
    self.apr = apr::update_apr_from_ratio(&mut self.id, self.apr, decimal::to_scaled_val(ctoken_ratio), now);

    let mut earnings = self.redeem_rewards_route<Pool, CoinIn, SamCoin, RewardCoin>(
        lending_market,
        global_config,
        lst_info,
        system_state,
        mid_pool,
        clock,
        ctx,
    );
    earnings.join(self.redeem_growth(lending_market, clock, rate_limiter_exemption, ctx));

    let decimals = state.decimals();
    let available = self.get_available_liquidity(lending_market, decimals);
    let depth = fixed18::u64_to_fixed18(
        lending_market.reserve<Pool, CoinIn>().available_amount(),
        decimals,
    );
    let apr = self.get_apr();

    state.approve_protocol_request(
        protocol_request,
        available,
        apr,
        earnings,
        SuilendWitness<SamCoin>(),
        av,
        ctx,
    );

    state.record_point(apr, depth, SuilendWitness<SamCoin>(), av);
}

/// Claim + buffer the LST reward; redeem and swap to CoinIn once the buffer is large enough.
fun redeem_rewards_route<Pool, CoinIn, SamCoin, RewardCoin: drop>(
    self: &mut SuilendAdapter<Pool, CoinIn, SamCoin>,
    lending_market: &mut LendingMarket<Pool>,
    global_config: &GlobalConfig,
    lst_info: &mut LiquidStakingInfo<RewardCoin>,
    system_state: &mut SuiSystemState,
    mid_pool: &mut CetusPool<CoinIn, SUI>,
    clock: &Clock,
    ctx: &mut TxContext,
): Balance<CoinIn> {
    let claimed = self.claim_rewards<Pool, CoinIn, SamCoin, RewardCoin>(lending_market, clock, ctx);
    let min_redeem = min_reward_redeem(&self.id);
    let mut reward = buffer_join_take<RewardCoin>(&mut self.id, claimed);

    // Below the floor, keep accumulating in the protocol (do not pay out to the keeper).
    if (reward.value() < min_redeem) {
        buffer_put<RewardCoin>(&mut self.id, reward);
        return balance::zero<CoinIn>()
    };

    // hop 1: redeem the LST back to SUI (1:1 unstake; works for any amount).
    let mut sui = liquid_staking::redeem<RewardCoin>(lst_info, reward.into_coin(ctx), system_state, ctx)
        .into_balance();

    // hop 2: SUI -> CoinIn (USDC) on the CoinIn/SUI Cetus pool (SUI is the B side, so a2b = false).
    let (coin_in, recv_b, receipt) = pool::flash_swap<CoinIn, SUI>(
        global_config,
        mid_pool,
        false,
        true,
        sui.value(),
        tick_math::max_sqrt_price(),
        clock,
    );
    pool::repay_flash_swap<CoinIn, SUI>(
        global_config,
        mid_pool,
        balance::zero<CoinIn>(),
        sui.split(pool::swap_pay_amount(&receipt)),
        receipt,
    );
    sui.join(recv_b);
    // Any SUI left over from the exact-in swap stays in the protocol's SUI buffer (never paid out).
    let merged_sui = buffer_join_take<SUI>(&mut self.id, sui);
    buffer_put<SUI>(&mut self.id, merged_sui);

    coin_in
}

/// Remove the accumulated buffer for `T` (zero if none) and join `incoming` into it.
fun buffer_join_take<T>(id: &mut UID, incoming: Balance<T>): Balance<T> {
    let key = RewardBufferKey { coin: type_name::get<T>() };
    let mut buf = if (df::exists_(id, key)) {
        df::remove<RewardBufferKey, Balance<T>>(id, key)
    } else {
        balance::zero<T>()
    };
    buf.join(incoming);
    buf
}

/// Store the buffer back (dropping it if empty).
fun buffer_put<T>(id: &mut UID, bal: Balance<T>) {
    if (bal.value() == 0) {
        bal.destroy_zero();
        return
    };
    df::add(id, RewardBufferKey { coin: type_name::get<T>() }, bal);
}

/// Admin: set the minimum accumulated reward required before redeeming + swapping (LST route).
public fun set_min_reward_redeem<Pool, CoinIn, SamCoin>(
    self: &mut SuilendAdapter<Pool, CoinIn, SamCoin>,
    value: u64,
    _: &AdminWitness<SAM>,
) {
    if (df::exists_(&self.id, MinRewardRedeemKey {})) {
        df::remove<MinRewardRedeemKey, u64>(&mut self.id, MinRewardRedeemKey {});
    };
    df::add(&mut self.id, MinRewardRedeemKey {}, value);
}

/// The configured minimum reward buffer, or `DEFAULT_MIN_REWARD_REDEEM` if never set.
public fun min_reward_redeem(id: &UID): u64 {
    if (df::exists_(id, MinRewardRedeemKey {})) {
        *df::borrow<MinRewardRedeemKey, u64>(id, MinRewardRedeemKey {})
    } else {
        DEFAULT_MIN_REWARD_REDEEM
    }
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

    let ctoken_ratio = lending_market.reserve<Pool, SUI>().ctoken_ratio();
    let current_value = ctoken_ratio.mul(decimal::from(c_token_amount)).saturating_floor();

    // Learn the realized APR on-chain from Suilend's cToken ratio, which rises with yield independently
    // of our deposits/withdrawals/harvests. The ratio's own (WAD) scale cancels in the growth fraction.
    let now = clock.timestamp_ms();
    self.apr = apr::update_apr_from_ratio(&mut self.id, self.apr, decimal::to_scaled_val(ctoken_ratio), now);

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
