// Copyright (c) 2026 Fesal
// SPDX-License-Identifier: LicenseRef-SAM-1.0

/// Scallop lending adapter. Holds the vault's position as a `MarketCoin<CoinIn>` balance directly on the
/// adapter (Scallop's share token), with the deposited principal tracked in `coin_in` so harvests pull
/// only the interest above it. Scallop pays no separate reward emissions here, so the approve cycle is a
/// single call (`approve_protocol_request`) rather than the begin/harvest/end split the other adapters
/// need.
module sam_scallop::scallop_adapter;

use interest_math::fixed18;
use math::u64;
use protocol::{accrue_interest, market::Market, mint, redeem, reserve::MarketCoin, version::Version};
use sam::{
    acl::AdminWitness,
    ptr::ProtocolRequest,
    rbr::RebalanceRequest,
    sam::SAM,
    sam_allowed_versions::AllowedVersions,
    state::SAMState,
    wdr::WithdrawRequest
};
use sam_apr::apr::{Self, AprState};
use std::type_name::{Self, TypeName};
use sui::{balance::{Self, Balance}, clock::Clock};

// === Structs ===

public struct ScallopWitness<phantom SamCoin>() has drop;

public struct ScallopAdapter<phantom Pool, phantom CoinIn, phantom SamCoin> has key, store {
    id: UID,
    /// Tracked principal in underlying units; harvests pull only the interest above it.
    coin_in: u64,
    balance: Balance<MarketCoin<CoinIn>>,
    // Base lending APR learned from Scallop's market-coin price (routing weight only, never valuation).
    apr: AprState,
    // Redeem-overshoot dust, held as raw `CoinIn` until the next harvest folds it into earnings.
    // Re-minting such dust into the market instead would trip Scallop's minimum-mint check and abort
    // the whole withdrawal.
    dust: Balance<CoinIn>,
}

// === Setup & Admin Functions ===

/// Create and share the adapter for one Scallop market.
public fun new<Pool, CoinIn, SamCoin>(_: &AdminWitness<SAM>, ctx: &mut TxContext) {
    transfer::public_share_object(ScallopAdapter<Pool, CoinIn, SamCoin> {
        id: object::new(ctx),
        coin_in: 0,
        balance: balance::zero(),
        apr: apr::new(),
        dust: balance::zero(),
    })
}

/// Admin: seed the learned APR (routing weight only; the on-chain learning keeps running on top).
public fun update_apr<Pool, CoinIn, SamCoin>(
    self: &mut ScallopAdapter<Pool, CoinIn, SamCoin>,
    apr: u256,
    _: &AdminWitness<SAM>,
) {
    self.apr.set(apr);
}

// === Approve Cycle ===

/// Approve this reserve onto the shared request: learn the realized APR on-chain from Scallop's
/// market-coin price, harvest the accrued interest, and report the reserve's available liquidity, depth,
/// and routing APR.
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
    let interest_balance = self.redeem_interest(market, sca_version, clock, ctx);

    let decimals = state.decimals();
    // The reserve's withdrawable cash bounds both our `available` position (so a withdraw never aborts)
    // and `depth`, the cap basis for how large a share of the market a rebalance may target.
    let cash = reserve_cash<CoinIn>(market);
    let available = if (self.coin_in < cash) self.coin_in else cash;

    state.approve_protocol_request(
        protocol_request,
        fixed18::u64_to_fixed18(available, decimals),
        fixed18::u64_to_fixed18(cash, decimals),
        fixed18::from_raw_u256(self.apr.value()),
        interest_balance,
        ScallopWitness<SamCoin>(),
        av,
        ctx,
    );
}

// === Allocation (deposit side) ===

/// Consume a rebalance request bound for Scallop and mint its funds into the market position.
public fun allocate_to_protocol<Pool, CoinIn, SamCoin>(
    self: &mut ScallopAdapter<Pool, CoinIn, SamCoin>,
    state: &mut SAMState<CoinIn, SamCoin>,
    market: &mut Market,
    sca_version: &Version,
    rebalance_request: RebalanceRequest<CoinIn, SamCoin>,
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

// === Withdrawal Fills ===

/// Fill a user withdraw request from the Scallop market.
public fun withdraw_wdr<Pool, CoinIn, SamCoin>(
    self: &mut ScallopAdapter<Pool, CoinIn, SamCoin>,
    state: &mut SAMState<CoinIn, SamCoin>,
    market: &mut Market,
    sca_version: &Version,
    withdraw_request: &mut WithdrawRequest<CoinIn, SamCoin>,
    clock: &Clock,
    av: &AllowedVersions,
    ctx: &mut TxContext,
) {
    let amount = withdraw_request.get_coin_amount();
    let redeemed_balance = self.redeem_exact(market, sca_version, amount, clock, ctx);

    state.fill_withdraw_request(
        withdraw_request,
        redeemed_balance,
        ScallopWitness<SamCoin>(),
        av,
        ctx,
    )
}

/// Fill the from-side of a rebalance request from the Scallop market, so funds can be moved from
/// Scallop to another protocol or back to idle. Mirrors `withdraw_wdr` but settles a `RebalanceRequest`.
public fun withdraw_rbr<Pool, CoinIn, SamCoin>(
    self: &mut ScallopAdapter<Pool, CoinIn, SamCoin>,
    state: &mut SAMState<CoinIn, SamCoin>,
    market: &mut Market,
    sca_version: &Version,
    rebalance_request: &mut RebalanceRequest<CoinIn, SamCoin>,
    clock: &Clock,
    av: &AllowedVersions,
    ctx: &mut TxContext,
) {
    let amount = rebalance_request.amount();
    let redeemed_balance = self.redeem_exact(market, sca_version, amount, clock, ctx);

    state.fill_rebalance_request(
        rebalance_request,
        redeemed_balance,
        ScallopWitness<SamCoin>(),
        av,
        ctx,
    )
}

// === View Functions ===

/// The witness type this adapter approves and consumes requests with.
public fun witness_type<SamCoin>(): TypeName {
    type_name::with_defining_ids<ScallopWitness<SamCoin>>()
}

// === Internal Functions ===

/// This coin's balance sheet from the market vault: `(cash, debt, revenue, market_coin_supply)`.
fun balance_sheet<CoinIn>(market: &Market): (u64, u64, u64, u64) {
    market
        .vault()
        .balance_sheets()
        .borrow(type_name::with_defining_ids<CoinIn>())
        .balance_sheet()
}

/// The reserve's currently-withdrawable cash for this asset (liquid cash minus reserved revenue, i.e.
/// total supplied minus what is borrowed out), in the coin's native units.
fun reserve_cash<CoinIn>(market: &Market): u64 {
    let (cash, _debt, revenue, _) = balance_sheet<CoinIn>(market);

    if (cash > revenue) cash - revenue else 0
}

/// Redeem exactly `amount` of underlying from the market and untrack it from `coin_in`. Shared by the
/// withdraw- and rebalance-request fills.
fun redeem_exact<Pool, CoinIn, SamCoin>(
    self: &mut ScallopAdapter<Pool, CoinIn, SamCoin>,
    market: &mut Market,
    sca_version: &Version,
    amount: u64,
    clock: &Clock,
    ctx: &mut TxContext,
): Balance<CoinIn> {
    self.coin_in = self.coin_in - amount;

    // Scallop accrues interest inside `redeem` and pays out at the post-accrual price; accrue first so the
    // balance-sheet read below matches it exactly (idempotent within the same second). Otherwise
    // amount_to_redeem is sized against a stale, lower total_value, the payout overshoots into dust, and
    // in the cash-constrained case the fresh accrual can push the redeem past the reserve's withdrawable
    // cash and abort the whole withdrawal instead of under-filling within the wdr tolerance.
    accrue_interest::accrue_interest_for_market(sca_version, market, clock);

    let (cash, debt, revenue, market_coin_supply) = balance_sheet<CoinIn>(market);

    let amount_to_redeem = u64::mul_div(
        amount,
        market_coin_supply,
        cash + debt - revenue,
    );

    // Clamp to the held MarketCoins: minting floors the MarketCoins received while crediting the full
    // underlying to coin_in, so accumulated dust makes the requested redeem exceed the held position on a
    // full drain, which would abort the split. The dust shortfall stays as protocol yield.
    let held = self.balance.value();
    let amount_to_redeem = if (amount_to_redeem > held) held else amount_to_redeem;

    // A request below one MarketCoin's value floors to zero; Scallop's redeem aborts on a zero redeem
    // amount, so deliver nothing and let the under-fill be absorbed instead.
    if (amount_to_redeem == 0) {
        return balance::zero<CoinIn>()
    };

    let mut redeemed_balance = redeem::redeem(
        sca_version,
        market,
        self.balance.split(amount_to_redeem).into_coin(ctx),
        clock,
        ctx,
    ).into_balance();

    // Scallop's redeem can round up, so the redeemed amount can exceed the requested amount. The excess
    // is rounding dust: re-minting it would trip Scallop's minimum-mint check and abort the withdrawal,
    // so it is buffered on the adapter and folded into the next harvest's earnings instead.
    if (redeemed_balance.value() > amount) {
        let excess_value = redeemed_balance.value() - amount;
        self.dust.join(redeemed_balance.split(excess_value));
    };

    redeemed_balance
}

/// Learn the APR from Scallop's market-coin price and redeem only the interest earned above the tracked
/// principal, folding in any buffered redeem-overshoot dust.
fun redeem_interest<Pool, CoinIn, SamCoin>(
    self: &mut ScallopAdapter<Pool, CoinIn, SamCoin>,
    market: &mut Market,
    sca_version: &Version,
    clock: &Clock,
    ctx: &mut TxContext,
): Balance<CoinIn> {
    let market_coin_amount = self.balance.value();

    // Accrue before reading the balance sheet so total_value (and the learned ratio) match the
    // post-accrual price the redeem below pays out at; idempotent within the same second.
    accrue_interest::accrue_interest_for_market(sca_version, market, clock);

    let (cash, debt, revenue, market_coin_supply) = balance_sheet<CoinIn>(market);

    let total_value = cash + debt - revenue;

    let current_value = if (market_coin_supply == 0) {
        0
    } else {
        u64::mul_div(market_coin_amount, total_value, market_coin_supply)
    };

    // Learn the realized APR on-chain from Scallop's own market-coin price (total_value / supply),
    // which rises with yield independently of our deposits/withdrawals/harvests.
    self.apr.observe_ratio(
        apr::ratio_from_amounts(total_value, market_coin_supply),
        clock.timestamp_ms(),
    );

    // Any redeem-overshoot dust buffered by past withdrawals is folded into this harvest.
    let mut interest = self.dust.withdraw_all();

    if (current_value > self.coin_in) {
        let interest_earned = current_value - self.coin_in;

        // Clamp the harvest to the reserve's withdrawable cash (cash - revenue). Redeeming beyond it
        // aborts inside Scallop (reserve requires cash - redeem >= revenue), and because this runs in
        // every approval cycle — which ptr::consume requires from every protocol — that abort would
        // freeze every deposit/withdraw/rebalance of the whole vault while the reserve is illiquid.
        // The deferred interest stays in the position and is harvested once liquidity returns.
        let withdrawable = if (cash > revenue) cash - revenue else 0;
        let interest_earned = if (interest_earned > withdrawable) withdrawable else interest_earned;

        // MarketCoins worth `interest_earned` of underlying at the post-accrual price.
        let amount_to_redeem = u64::mul_div(
            interest_earned,
            market_coin_supply,
            total_value,
        );

        if (amount_to_redeem > 0) {
            interest.join(
                redeem::redeem(
                    sca_version,
                    market,
                    self.balance.split(amount_to_redeem).into_coin(ctx),
                    clock,
                    ctx,
                ).into_balance(),
            );
        }
    };
    interest
}
