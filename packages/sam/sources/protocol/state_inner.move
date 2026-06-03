// Copyright (c) 2026 Fesal
// SPDX-License-Identifier: LicenseRef-SAM-1.0

module sam::state_inner;

use interest_math::fixed18::{Self, Fixed18};
use sam::{
    exchange_rate::{Self, ExchangeRate},
    extended_field::{Self, ExtendedField},
    fee_balances::{Self, FeeBalances},
    fee_config::{Self, FeeConfig},
    ptr::{Self, ProtocolRegistry, ProtocolLiquidity, ProtocolPoint, ProtocolRequest},
    rbr::{Self, RebalanceRequest},
    sam_coin_metadata::{Self, SamMetadata},
    sam_coin_treasury::{Self, SamTreasury},
    sam_errors as errors,
    sam_events as events,
    wdr::{Self, WithdrawRequest}
};
use std::{type_name::{Self, TypeName}, u64::min as min_u64};
use sui::{
    balance::{Self, Balance},
    coin::{Self, CoinMetadata, TreasuryCap, Coin},
    dynamic_field as df
};

// === Structs ===

public struct SamStateV1<phantom CoinIn, phantom SamCoin> has key, store {
    id: UID,
    paused: bool,
    balance: Balance<CoinIn>,
    total_coin_in: u64,
    deployed_liquidity: Fixed18,
    available_liquidity: Fixed18,
    exchange_rate: ExchangeRate,
    fees: FeeBalances<CoinIn>,
    fee_config: FeeConfig,
    registry: ExtendedField<ProtocolRegistry>,
    treasury: ExtendedField<SamTreasury<SamCoin>>,
    metadata: ExtendedField<SamMetadata>,
}

// === Package Functions ===

public(package) fun new<CoinIn, SamCoin>(
    treasury_cap: TreasuryCap<SamCoin>,
    coin_metadata: &CoinMetadata<SamCoin>,
    ctx: &mut TxContext,
): SamStateV1<CoinIn, SamCoin> {
    let sam_treasury = sam_coin_treasury::new(treasury_cap, ctx);
    let sam_metadata = sam_coin_metadata::new(coin_metadata);
    let registry = ptr::new(ctx);

    let state = SamStateV1<CoinIn, SamCoin> {
        id: object::new(ctx),
        paused: false,
        balance: balance::zero(),
        total_coin_in: 0,
        deployed_liquidity: fixed18::zero(),
        available_liquidity: fixed18::zero(),
        exchange_rate: exchange_rate::empty(),
        fee_config: fee_config::new(),
        fees: fee_balances::new(),
        registry: extended_field::new(registry, ctx),
        treasury: extended_field::new(sam_treasury, ctx),
        metadata: extended_field::new(sam_metadata, ctx),
    };

    events::new_state<CoinIn, SamCoin>(
        state.id.to_inner(),
        coin_metadata.get_decimals(),
        coin_metadata.get_name(),
        coin_metadata.get_symbol(),
    );

    state
}

public(package) fun deposit<CoinIn, SamCoin>(
    state: &mut SamStateV1<CoinIn, SamCoin>,
    coin_in: Coin<CoinIn>,
    ctx: &mut TxContext,
): Coin<SamCoin> {
    assert!(!state.paused, errors::protocol_paused!());
    assert!(coin_in.value() > 0, errors::zero_coin_value!());

    let mut coin_balance = coin::into_balance(coin_in);
    let mut coin_value = coin_balance.value();
    let fee = state.fee_config.deposit().calc_up(coin_value);
    state.fees.add_deposit(coin_balance.split(fee));
    coin_value = coin_value - fee;

    state.balance.join(coin_balance);

    state.total_coin_in = state.total_coin_in + coin_value;

    let decimals = state.metadata.borrow().decimals();
    let deposit_amount = fixed18::u64_to_fixed18(coin_value, decimals);

    state.available_liquidity = state.available_liquidity.add(deposit_amount);

    let sam_amount = state.exchange_rate.add_coin_in_down(coin_value);

    events::deposit<CoinIn, SamCoin>(fee, coin_value, sam_amount, tx_context::sender(ctx));

    state.treasury.borrow_mut().inner_mut().mint(sam_amount, ctx)
}

public(package) fun withdraw<CoinIn, SamCoin>(
    state: &mut SamStateV1<CoinIn, SamCoin>,
    sam_coin: Coin<SamCoin>,
    liquidity: vector<ProtocolLiquidity>,
    ctx: &TxContext,
): (Balance<CoinIn>, vector<WithdrawRequest<CoinIn>>) {
    assert!(!state.paused, errors::protocol_paused!());
    assert!(sam_coin.value() > 0, errors::zero_coin_value!());

    let sam_value = sam_coin.value();

    let coin_in_amount = state.exchange_rate.sub_sam_down(sam_value);

    state.treasury.borrow_mut().inner_mut().burn(sam_coin);

    let balance = state.balance.value();

    let mut coin_in_balance = state.balance.split(min_u64(coin_in_amount, balance));

    let decimals = state.metadata.borrow().decimals();

    state.available_liquidity =
        state
            .available_liquidity
            .sub(
                fixed18::u64_to_fixed18(
                    min_u64(coin_in_amount, balance),
                    decimals,
                ),
            );

    state.total_coin_in = state.total_coin_in - coin_in_amount;

    let fee = state.fee_config.withdraw().calc_up(coin_in_balance.value());
    state.fees.add_withdraw(coin_in_balance.split(fee));

    let mut requests = vector[];

    if (coin_in_amount <= balance) {
        events::withdraw<CoinIn, SamCoin>(
            fee,
            sam_value,
            coin_in_amount,
            tx_context::sender(ctx),
            vector[],
            vector[],
            coin_in_amount,
        );

        return (coin_in_balance, requests)
    };

    let total_available_liquidity = liquidity.fold!(fixed18::zero(), |acc, protocol_liquidity| {
        acc.add(protocol_liquidity.available_liquidity())
    });

    let available_u64 = total_available_liquidity.to_u64_up(decimals);

    let mut remaining = coin_in_amount - balance;

    // Absorb sub-unit rounding drift between the exchange-rate accounting and the protocols' actual
    // holdings: cap the protocol-sourced amount at what is actually available so accumulated rounding
    // can never brick the final withdrawal. A genuine liquidity shortfall (far beyond rounding dust)
    // still aborts.
    if (remaining > available_u64) {
        assert!(
            remaining - available_u64 <= remaining / 100_000 + 100,
            errors::insufficient_liquidity!(),
        );
        remaining = available_u64;
    };

    state.deployed_liquidity =
        state.deployed_liquidity.sub(fixed18::u64_to_fixed18(remaining, decimals));

    let mut total_weight = fixed18::zero();
    let mut weights = vector[];

    liquidity.do!(|protocol_liquidity| {
        let liquidity_ratio = protocol_liquidity
            .available_liquidity()
            .div_up(total_available_liquidity);

        let apr = {
            let apr = protocol_liquidity.apr();

            if (apr == fixed18::zero()) {
                fixed18::one()
            } else {
                apr
            }
        };

        let apr_weight = fixed18::one().div_up(apr);
        let combined_weight = liquidity_ratio.mul_up(apr_weight);
        total_weight = total_weight.add(combined_weight);
        weights.push_back(combined_weight);
    });

    let mut distributed = 0;

    liquidity.zip_do!(weights, |protocol_liquidity, weight| {
        // Round the share UP so a non-last protocol never under-takes its portion; otherwise, when
        // the withdrawal consumes the full deployed amount, the remainder could exceed what the last
        // protocol can cover and the `remaining == 0` invariant would fail. Each take is still capped
        // by the protocol's available liquidity.
        let share = weight.div_up(total_weight);
        let available = protocol_liquidity.available_liquidity().to_u64_up(decimals);

        let to_withdraw = if (distributed == (weights.length() - 1)) {
            min_u64(remaining, available)
        } else {
            min_u64(
                share.mul_up(fixed18::u64_to_fixed18(remaining, decimals)).to_u64_up(decimals),
                available,
            )
        };

        remaining = remaining - to_withdraw;
        distributed = distributed + 1;

        if (to_withdraw > 0) {
            requests.push_back(
                wdr::new(
                    to_withdraw,
                    protocol_liquidity.witness_type_name(),
                ),
            );
        };
    });

    assert!(remaining == 0, errors::insufficient_liquidity!());

    events::withdraw<CoinIn, SamCoin>(
        fee,
        sam_value,
        coin_in_amount,
        tx_context::sender(ctx),
        requests.map_ref!(|request| request.get_witness()),
        requests.map_ref!(|request| request.get_coin_amount()),
        coin_in_balance.value(),
    );

    (coin_in_balance, requests)
}

public(package) fun rebalance<CoinIn, SamCoin>(
    state: &mut SamStateV1<CoinIn, SamCoin>,
    from_protocols: vector<Option<TypeName>>,
    to_protocols: vector<Option<TypeName>>,
    amounts: vector<u64>,
    ctx: &TxContext,
): vector<RebalanceRequest<CoinIn>> {
    assert!(!state.paused, errors::protocol_paused!());

    assert!(
        from_protocols.length() == to_protocols.length() && 
        from_protocols.length() == amounts.length(),
        errors::vector_length_mismatch!(),
    );

    let registry = state.registry.borrow();
    let mut requests = vector[];
    let decimals = state.metadata.borrow().decimals();

    let mut i = 0;

    while (i < from_protocols.length()) {
        let from_protocol = *from_protocols.borrow(i);
        let to_protocol = *to_protocols.borrow(i);
        let amount = *amounts.borrow(i);

        assert!(amount > 0, errors::zero_coin_value!());

        if (option::is_some(&from_protocol)) {
            assert!(
                registry.contains_type_name(*from_protocol.borrow()),
                errors::rebalance_witness_mismatch!(),
            );
        };

        if (option::is_some(&to_protocol)) {
            assert!(
                registry.contains_type_name(*to_protocol.borrow()),
                errors::rebalance_witness_mismatch!(),
            );
        };

        let mut request = rbr::new<CoinIn>(amount, from_protocol, to_protocol);

        let amount_fixed18 = fixed18::u64_to_fixed18(amount, decimals);

        if (from_protocol.is_none()) {
            state.available_liquidity = state.available_liquidity.sub(amount_fixed18);
            state.deployed_liquidity = state.deployed_liquidity.add(amount_fixed18);

            request.fill_idle(state.balance.split(amount));
        };

        if (to_protocol.is_none()) {
            state.deployed_liquidity = state.deployed_liquidity.sub(amount_fixed18);
            state.available_liquidity = state.available_liquidity.add(amount_fixed18);
        };

        requests.push_back(request);

        i = i + 1;
    };

    events::rebalance(
        from_protocols,
        to_protocols,
        amounts,
        tx_context::sender(ctx),
    );

    requests
}

/// Permissionless rebalance: anyone may call it, but every move is validated on-chain to not lower
/// yield (the destination's APR must be >= the source's APR, where idle counts as APR 0). The APRs
/// come from each protocol's on-chain approval, so no admin or oracle decides the allocation.
public(package) fun rebalance_auto<CoinIn, SamCoin>(
    state: &mut SamStateV1<CoinIn, SamCoin>,
    from_protocols: vector<Option<TypeName>>,
    to_protocols: vector<Option<TypeName>>,
    amounts: vector<u64>,
    liquidity: &vector<ProtocolLiquidity>,
    ctx: &TxContext,
): vector<RebalanceRequest<CoinIn>> {
    assert!(
        from_protocols.length() == to_protocols.length(),
        errors::vector_length_mismatch!(),
    );

    let mut i = 0;
    while (i < from_protocols.length()) {
        let from_apr = apr_of(liquidity, *from_protocols.borrow(i));
        let to_apr = apr_of(liquidity, *to_protocols.borrow(i));

        assert!(to_apr.gte(from_apr), errors::rebalance_not_improving!());

        i = i + 1;
    };

    rebalance(state, from_protocols, to_protocols, amounts, ctx)
}

fun apr_of(liquidity: &vector<ProtocolLiquidity>, witness: Option<TypeName>): Fixed18 {
    if (witness.is_none()) return fixed18::zero();

    let target = *witness.borrow();
    let mut result = fixed18::zero();
    let mut i = 0;

    while (i < liquidity.length()) {
        if (liquidity.borrow(i).witness_type_name() == target) {
            result = liquidity.borrow(i).apr();
        };
        i = i + 1;
    };

    result
}

// === Optimal auto-rebalance (score = apr x depth) ===

public struct PointKey(TypeName) has copy, drop, store;

/// Records a protocol's allocation signals (learned APR + liquidity depth) on the state. Called by the
/// protocol's adapter during approval; the `Witness` makes it unforgeable.
public(package) fun record_point<CoinIn, SamCoin, Witness>(
    state: &mut SamStateV1<CoinIn, SamCoin>,
    apr: Fixed18,
    depth: Fixed18,
) {
    let key = PointKey(type_name::get<Witness>());
    let point = ptr::new_point(apr, depth);

    if (df::exists_(&state.id, key)) {
        *df::borrow_mut(&mut state.id, key) = point;
    } else {
        df::add(&mut state.id, key, point);
    };
}

/// Distributes the idle balance across the registered protocols proportional to score = apr x depth
/// (falling back to depth-weighting when no APR has been learned yet), each move capped by the
/// protocol's depth. The amounts are computed entirely on-chain.
public(package) fun rebalance_optimal<CoinIn, SamCoin>(
    state: &mut SamStateV1<CoinIn, SamCoin>,
    ctx: &TxContext,
): vector<RebalanceRequest<CoinIn>> {
    assert!(!state.paused, errors::protocol_paused!());

    let idle = state.balance.value();
    let protocols = state.registry.borrow().get_all_type_names();

    let mut requests = vector[];
    if (idle == 0 || protocols.is_empty()) return requests;

    let decimals = state.metadata.borrow().decimals();

    let mut total_score = fixed18::zero();
    let mut total_depth = fixed18::zero();

    protocols.do_ref!(|tn| {
        let (apr, depth) = point_of(state, *tn);
        total_score = total_score.add(apr.mul_down(depth));
        total_depth = total_depth.add(depth);
    });

    let use_depth = total_score.is_zero();
    let denominator = if (use_depth) total_depth else total_score;
    if (denominator.is_zero()) return requests;

    let idle_fixed18 = fixed18::u64_to_fixed18(idle, decimals);
    let n = protocols.length();
    let mut distributed = 0;
    let mut ev_to = vector[];
    let mut ev_amounts = vector[];
    let mut i = 0;

    while (i < n) {
        let tn = *protocols.borrow(i);
        let (apr, depth) = point_of(state, tn);
        let weight = if (use_depth) depth else apr.mul_down(depth);
        let share = weight.div_down(denominator);

        let want = if (i == n - 1) {
            idle - distributed
        } else {
            min_u64(share.mul_down(idle_fixed18).to_u64(decimals), idle - distributed)
        };

        // never deploy more than the protocol can hold/return
        let amount = min_u64(want, depth.to_u64(decimals));

        if (amount > 0) {
            let amount_fixed18 = fixed18::u64_to_fixed18(amount, decimals);
            state.available_liquidity = state.available_liquidity.sub(amount_fixed18);
            state.deployed_liquidity = state.deployed_liquidity.add(amount_fixed18);

            let mut request = rbr::new<CoinIn>(amount, option::none(), option::some(tn));
            request.fill_idle(state.balance.split(amount));
            requests.push_back(request);

            ev_to.push_back(option::some(tn));
            ev_amounts.push_back(amount);
            distributed = distributed + amount;
        };

        i = i + 1;
    };

    events::rebalance(vector[], ev_to, ev_amounts, tx_context::sender(ctx));

    requests
}

fun point_of<CoinIn, SamCoin>(
    state: &SamStateV1<CoinIn, SamCoin>,
    witness: TypeName,
): (Fixed18, Fixed18) {
    let key = PointKey(witness);
    if (df::exists_(&state.id, key)) {
        let point: &ProtocolPoint = df::borrow(&state.id, key);
        (point.point_apr(), point.point_depth())
    } else {
        (fixed18::zero(), fixed18::zero())
    }
}

public(package) fun allocate_to_protocol<CoinIn, SamCoin, ToWitness: drop>(
    state: &SamStateV1<CoinIn, SamCoin>,
    request: RebalanceRequest<CoinIn>,
    to_witness: ToWitness,
): Balance<CoinIn> {
    assert!(!state.paused, errors::protocol_paused!());

    request.consume(to_witness)
}

public(package) fun reclaim_from_protocol<CoinIn, SamCoin>(
    state: &mut SamStateV1<CoinIn, SamCoin>,
    request: RebalanceRequest<CoinIn>,
) {
    assert!(!state.paused, errors::protocol_paused!());

    state.balance.join(request.consume_idle());
}

public(package) fun consume_protocol_earnings<CoinIn, SamCoin>(
    state: &mut SamStateV1<CoinIn, SamCoin>,
    ptr: ProtocolRequest<CoinIn>,
): vector<ProtocolLiquidity> {
    let (mut earnings, approvals) = state
        .registry
        .borrow_mut()
        .consume(
            ptr,
        );

    let mut earnings_value = earnings.value();
    let earnings_fee = state.fee_config.protocol().calc_up(earnings_value);
    state.fees.add_protocol(earnings.split(earnings_fee));
    earnings_value = earnings_value - earnings_fee;
    state.exchange_rate.add_earnings(earnings_value);

    state.balance.join(earnings);

    state.total_coin_in = state.total_coin_in + earnings_value;

    state.available_liquidity =
        state
            .available_liquidity
            .add(fixed18::u64_to_fixed18(earnings_value, state.metadata.borrow().decimals()));

    events::earnings<CoinIn>(earnings_fee, earnings_value);

    approvals
}

public(package) fun consume_withdraw<CoinIn, SamCoin>(
    state: &mut SamStateV1<CoinIn, SamCoin>,
    request: WithdrawRequest<CoinIn>,
    ctx: &TxContext,
): Balance<CoinIn> {
    assert!(!state.paused, errors::protocol_paused!());

    let (mut coin_in, witness) = request.consume();

    let fee = state.fee_config.withdraw().calc_up(coin_in.value());
    state.fees.add_withdraw(coin_in.split(fee));

    events::protocol_withdraw<CoinIn, SamCoin>(
        fee,
        coin_in.value(),
        tx_context::sender(ctx),
        witness,
        coin_in.value(),
    );

    coin_in
}

public(package) fun approve_protocol_request<Witness: drop, CoinIn, SamCoin>(
    state: &mut SamStateV1<CoinIn, SamCoin>,
    ptr: &mut ProtocolRequest<CoinIn>,
    available: Fixed18,
    apr: Fixed18,
    earnings: Balance<CoinIn>,
    witness: Witness,
) {
    state.registry.borrow_mut().approve_request(ptr, witness, available, apr, earnings)
}

// === View Functions ===

public(package) fun paused<CoinIn, SamCoin>(state: &SamStateV1<CoinIn, SamCoin>): bool {
    state.paused
}

public(package) fun balance<CoinIn, SamCoin>(state: &SamStateV1<CoinIn, SamCoin>): u64 {
    balance::value(&state.balance)
}

public(package) fun total_coin_in<CoinIn, SamCoin>(state: &SamStateV1<CoinIn, SamCoin>): u64 {
    state.total_coin_in
}

public(package) fun deployed_liquidity<CoinIn, SamCoin>(
    state: &SamStateV1<CoinIn, SamCoin>,
): Fixed18 {
    state.deployed_liquidity
}

public(package) fun available_liquidity<CoinIn, SamCoin>(
    state: &SamStateV1<CoinIn, SamCoin>,
): Fixed18 {
    state.available_liquidity
}

public(package) fun exchange_rate<CoinIn, SamCoin>(
    state: &SamStateV1<CoinIn, SamCoin>,
): ExchangeRate {
    state.exchange_rate
}

public(package) fun fees<CoinIn, SamCoin>(
    state: &SamStateV1<CoinIn, SamCoin>,
): &FeeBalances<CoinIn> {
    &state.fees
}

public(package) fun fee_config<CoinIn, SamCoin>(state: &SamStateV1<CoinIn, SamCoin>): FeeConfig {
    state.fee_config
}

// === Setter Functions ===

public(package) fun set_paused<CoinIn, SamCoin>(
    state: &mut SamStateV1<CoinIn, SamCoin>,
    paused: bool,
) {
    state.paused = paused;
}

public(package) fun update_deposit_fee<CoinIn, SamCoin>(
    state: &mut SamStateV1<CoinIn, SamCoin>,
    new_deposit_fee: u64,
) {
    state.fee_config.set_deposit(new_deposit_fee);
}

public(package) fun update_withdraw_fee<CoinIn, SamCoin>(
    state: &mut SamStateV1<CoinIn, SamCoin>,
    new_withdraw_fee: u64,
) {
    state.fee_config.set_withdraw(new_withdraw_fee);
}

public(package) fun update_protocol_fee<CoinIn, SamCoin>(
    state: &mut SamStateV1<CoinIn, SamCoin>,
    new_protocol_fee: u64,
) {
    state.fee_config.set_protocol(new_protocol_fee);
}

public(package) fun register_protocol<CoinIn, SamCoin, Witness>(
    state: &mut SamStateV1<CoinIn, SamCoin>,
) {
    state.registry.borrow_mut().add<Witness>();
}

public(package) fun unregister_protocol<CoinIn, SamCoin, Witness>(
    state: &mut SamStateV1<CoinIn, SamCoin>,
) {
    state.registry.borrow_mut().remove<Witness>();
}

public(package) fun withdraw_all_fees<CoinIn, SamCoin>(
    state: &mut SamStateV1<CoinIn, SamCoin>,
): Balance<CoinIn> {
    state.fees.withdraw_all()
}

// === Extended Field Functions ===

public(package) fun get_registry<CoinIn, SamCoin>(
    state: &SamStateV1<CoinIn, SamCoin>,
): &ProtocolRegistry {
    state.registry.borrow()
}

public(package) fun get_treasury<CoinIn, SamCoin>(
    state: &SamStateV1<CoinIn, SamCoin>,
): &SamTreasury<SamCoin> {
    state.treasury.borrow()
}

public(package) fun get_metadata<CoinIn, SamCoin>(
    state: &SamStateV1<CoinIn, SamCoin>,
): &SamMetadata {
    state.metadata.borrow()
}

// === Test Only Functions ===

#[test_only]
public(package) fun mut_registry<CoinIn, SamCoin>(
    state: &mut SamStateV1<CoinIn, SamCoin>,
): &mut ProtocolRegistry {
    state.registry.borrow_mut()
}

#[test_only]
public(package) fun mut_treasury<CoinIn, SamCoin>(
    state: &mut SamStateV1<CoinIn, SamCoin>,
): &mut SamTreasury<SamCoin> {
    state.treasury.borrow_mut()
}

#[test_only]
public(package) fun mut_metadata<CoinIn, SamCoin>(
    state: &mut SamStateV1<CoinIn, SamCoin>,
): &mut SamMetadata {
    state.metadata.borrow_mut()
}

#[test_only]
public(package) fun mut_fees<CoinIn, SamCoin>(
    state: &mut SamStateV1<CoinIn, SamCoin>,
): &mut FeeBalances<CoinIn> {
    &mut state.fees
}
