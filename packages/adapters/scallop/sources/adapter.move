// Copyright (c) 2026 Fesal
// SPDX-License-Identifier: LicenseRef-SAM-1.0

module sam_scallop::scallop_adapter;

use interest_math::fixed18::{Self, Fixed18};
use math::u64;
use sam_apr::apr;
use protocol::{market::Market, mint, redeem, reserve::MarketCoin, version::Version};
use sam::{
    acl::AdminWitness,
    ptr::ProtocolRequest,
    rbr::RebalanceRequest,
    sam::SAM,
    sam_allowed_versions::AllowedVersions,
    state::SAMState,
    wdr::WithdrawRequest
};
use std::type_name::{Self, TypeName};
use sui::{balance::{Self, Balance}, clock::Clock};

public struct ScallopWitness<phantom SamCoin>() has drop;

public struct ScallopAdapter<phantom Pool, phantom CoinIn, phantom SamCoin> has key, store {
    id: UID,
    coin_in: u64,
    balance: Balance<MarketCoin<CoinIn>>,
    apr: u256,
}

public fun new<Pool, CoinIn, SamCoin>(_: &AdminWitness<SAM>, ctx: &mut TxContext) {
    transfer::public_share_object(ScallopAdapter<Pool, CoinIn, SamCoin> {
        id: object::new(ctx),
        coin_in: 0,
        balance: balance::zero(),
        apr: 0,
    })
}

public fun update_apr<Pool, CoinIn, SamCoin>(
    self: &mut ScallopAdapter<Pool, CoinIn, SamCoin>,
    apr: u256,
    _: &AdminWitness<SAM>,
) {
    self.apr = apr;
}

public fun withdraw_wdr<Pool, CoinIn, SamCoin>(
    self: &mut ScallopAdapter<Pool, CoinIn, SamCoin>,
    state: &mut SAMState<CoinIn, SamCoin>,
    market: &mut Market,
    sca_version: &Version,
    withdraw_request: &mut WithdrawRequest<CoinIn>,
    clock: &Clock,
    av: &AllowedVersions,
    ctx: &mut TxContext,
) {
    let amount = withdraw_request.get_coin_amount();

    self.coin_in = self.coin_in - amount;

    let (
        balance_sheet_cash,
        balance_sheet_debt,
        balance_sheet_revenue,
        balance_sheet_market_coin_supply,
    ) = market.vault().balance_sheets().borrow(type_name::with_defining_ids<CoinIn>()).balance_sheet();

    let amount_to_redeem = u64::mul_div(
        amount,
        balance_sheet_market_coin_supply,
        balance_sheet_cash + balance_sheet_debt - balance_sheet_revenue,
    );

    // Clamp to the held MarketCoins: minting floors the MarketCoins received while crediting the full
    // underlying to coin_in, so accumulated dust makes the requested redeem exceed the held position on a
    // full drain, which would abort the split. The dust shortfall stays as protocol yield.
    let amount_to_redeem = if (amount_to_redeem > self.balance.value()) self.balance.value() else amount_to_redeem;

    let mut redeemed_balance = redeem::redeem(
        sca_version,
        market,
        self.balance.split(amount_to_redeem).into_coin(ctx),
        clock,
        ctx,
    ).into_balance();

    // Scallop's redeem can round up, so the redeemed amount can exceed the requested amount.
    // Re-mint the excess back into the position and fill the request with exactly the requested amount.
    if (redeemed_balance.value() > amount) {
        let excess_value = redeemed_balance.value() - amount;
        let excess = redeemed_balance.split(excess_value);
        let minted = mint::mint(sca_version, market, excess.into_coin(ctx), clock, ctx);
        self.balance.join(minted.into_balance());
    };

    state.fill_withdraw_request(
        withdraw_request,
        redeemed_balance,
        ScallopWitness<SamCoin>(),
        av,
        ctx,
    )
}

public fun withdraw_rbr<Pool, CoinIn, SamCoin>(
    self: &mut ScallopAdapter<Pool, CoinIn, SamCoin>,
    state: &mut SAMState<CoinIn, SamCoin>,
    market: &mut Market,
    sca_version: &Version,
    rebalance_request: &mut RebalanceRequest<CoinIn>,
    clock: &Clock,
    av: &AllowedVersions,
    ctx: &mut TxContext,
) {
    let amount = rebalance_request.amount();

    self.coin_in = self.coin_in - amount;

    let (
        balance_sheet_cash,
        balance_sheet_debt,
        balance_sheet_revenue,
        balance_sheet_market_coin_supply,
    ) = market.vault().balance_sheets().borrow(type_name::with_defining_ids<CoinIn>()).balance_sheet();

    let amount_to_redeem = u64::mul_div(
        amount,
        balance_sheet_market_coin_supply,
        balance_sheet_cash + balance_sheet_debt - balance_sheet_revenue,
    );

    // Clamp to the held MarketCoins so accumulated mint-floor dust can never make a full drain redeem more
    // than the held position (which would abort the split). The dust shortfall stays as protocol yield.
    let amount_to_redeem = if (amount_to_redeem > self.balance.value()) self.balance.value() else amount_to_redeem;

    let mut redeemed_balance = redeem::redeem(
        sca_version,
        market,
        self.balance.split(amount_to_redeem).into_coin(ctx),
        clock,
        ctx,
    ).into_balance();

    // Re-mint any redeem overshoot so the request is filled with exactly the requested amount.
    if (redeemed_balance.value() > amount) {
        let excess_value = redeemed_balance.value() - amount;
        let excess = redeemed_balance.split(excess_value);
        let minted = mint::mint(sca_version, market, excess.into_coin(ctx), clock, ctx);
        self.balance.join(minted.into_balance());
    };

    state.fill_rebalance_request(
        rebalance_request,
        redeemed_balance,
        ScallopWitness<SamCoin>(),
        av,
        ctx,
    )
}

public fun allocate_to_protocol<Pool, CoinIn, SamCoin>(
    self: &mut ScallopAdapter<Pool, CoinIn, SamCoin>,
    state: &mut SAMState<CoinIn, SamCoin>,
    market: &mut Market,
    sca_version: &Version,
    rebalance_request: RebalanceRequest<CoinIn>,
    clock: &Clock,
    av: &AllowedVersions,
    ctx: &mut TxContext,
) {
    let coin_in = state.allocate_to_protocol(
        rebalance_request,
        ScallopWitness<SamCoin>(),
        av,
        ctx,
    );

    self.coin_in = self.coin_in + coin_in.value();

    let minted_coin = mint::mint(
        sca_version,
        market,
        coin_in.into_coin(ctx),
        clock,
        ctx,
    );

    self.balance.join(minted_coin.into_balance());
}

public fun approve_protocol_request<Pool, CoinIn, SamCoin>(
    self: &mut ScallopAdapter<Pool, CoinIn, SamCoin>,
    state: &mut SAMState<CoinIn, SamCoin>,
    market: &mut Market,
    sca_version: &Version,
    protocol_request: &mut ProtocolRequest<CoinIn>,
    clock: &Clock,
    av: &AllowedVersions,
    ctx: &mut TxContext,
) {
    let interest_balance = redeem_interest(self, market, sca_version, clock, ctx);

    let decimals = state.decimals();
    let available = self.get_available_liquidity(market, decimals);
    let depth = reserve_depth<CoinIn>(market, decimals);
    let apr = self.get_apr();

    state.approve_protocol_request(
        protocol_request,
        available,
        apr,
        interest_balance,
        ScallopWitness<SamCoin>(),
        av,
        ctx,
    );

    state.record_point(apr, depth, ScallopWitness<SamCoin>(), av);
}

fun reserve_depth<CoinIn>(market: &Market, decimals: u8): Fixed18 {
    let (cash, debt, revenue, _) = market
        .vault()
        .balance_sheets()
        .borrow(type_name::with_defining_ids<CoinIn>())
        .balance_sheet();

    fixed18::u64_to_fixed18(cash + debt - revenue, decimals)
}

public fun witness_type<SamCoin>(): TypeName {
    type_name::with_defining_ids<ScallopWitness<SamCoin>>()
}

/// Redeems only the interest earned from the market and returns the balance
fun redeem_interest<Pool, CoinIn, SamCoin>(
    self: &mut ScallopAdapter<Pool, CoinIn, SamCoin>,
    market: &mut Market,
    sca_version: &Version,
    clock: &Clock,
    ctx: &mut TxContext,
): Balance<CoinIn> {
    let market_coin_amount = self.balance.value();

    let (
        balance_sheet_cash,
        balance_sheet_debt,
        balance_sheet_revenue,
        balance_sheet_market_coin_supply,
    ) = market.vault().balance_sheets().borrow(type_name::with_defining_ids<CoinIn>()).balance_sheet();

    let total_value = balance_sheet_cash + balance_sheet_debt - balance_sheet_revenue;

    let current_value = if (balance_sheet_market_coin_supply == 0) {
        0
    } else {
        u64::mul_div(market_coin_amount, total_value, balance_sheet_market_coin_supply)
    };

    // Learn the realized APR on-chain from Scallop's own market-coin price (total_value / supply),
    // which rises with yield independently of our deposits/withdrawals/harvests.
    let now = clock.timestamp_ms();
    let ratio = apr::ratio_from_amounts(total_value, balance_sheet_market_coin_supply);
    self.apr = apr::update_apr_from_ratio(&mut self.id, self.apr, ratio, now);

    // If we've earned interest (current value > original deposit)
    if (current_value > self.coin_in) {
        let interest_earned = current_value - self.coin_in;

        // Calculate how many market coins correspond to the interest earned
        let amount_to_redeem = u64::mul_div(
            interest_earned,
            balance_sheet_market_coin_supply,
            total_value,
        );

        // Only redeem if we have interest to claim
        if (amount_to_redeem > 0) {
            return redeem::redeem(
                sca_version,
                market,
                self.balance.split(amount_to_redeem).into_coin(ctx),
                clock,
                ctx,
            ).into_balance()
        }
    };
    balance::zero()
}

fun get_apr<Pool, CoinIn, SamCoin>(self: &ScallopAdapter<Pool, CoinIn, SamCoin>): Fixed18 {
    fixed18::from_raw_u256(self.apr)
}

fun get_available_liquidity<Pool, CoinIn, SamCoin>(
    self: &ScallopAdapter<Pool, CoinIn, SamCoin>,
    market: &Market,
    decimals: u8,
): Fixed18 {
    let (balance_sheet_cash, balance_sheet_debt, balance_sheet_revenue, _) = market
        .vault()
        .balance_sheets()
        .borrow(type_name::with_defining_ids<CoinIn>())
        .balance_sheet();

    let available_liquidity = balance_sheet_cash + balance_sheet_debt - balance_sheet_revenue;

    // Return the minimum of coin_in and available_liquidity
    // This ensures we don't try to withdraw more than what's available in the reserve
    let amount = if (available_liquidity < self.coin_in) available_liquidity else self.coin_in;

    fixed18::u64_to_fixed18(amount, decimals)
}
