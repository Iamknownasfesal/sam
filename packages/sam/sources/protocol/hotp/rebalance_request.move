// Copyright (c) 2026 Fesal
// SPDX-License-Identifier: LicenseRef-SAM-1.0

module sam::rbr;

use sam::sam_errors as errors;
use std::type_name::{Self, TypeName};
use sui::balance::{Self, Balance};

public struct RebalanceRequest<phantom CoinIn> {
    amount: u64,
    from_witness: Option<TypeName>,
    from_balance: Balance<CoinIn>,
    to_witness: Option<TypeName>,
}

// === Package Functions ===

public(package) fun new<CoinIn>(
    amount: u64,
    from_witness: Option<TypeName>,
    to_witness: Option<TypeName>,
): RebalanceRequest<CoinIn> {
    RebalanceRequest {
        amount,
        from_witness,
        from_balance: balance::zero(),
        to_witness,
    }
}

public(package) fun fill<CoinIn, Witness: drop>(
    request: &mut RebalanceRequest<CoinIn>,
    from_balance: Balance<CoinIn>,
    _: Witness,
) {
    assert!(
        request.from_balance.value() + from_balance.value() <= request.amount,
        errors::coin_value_mismatch!(),
    );

    // Non-mutating witness check. The previous `extract()` consumed `from_witness` on the first fill, so a
    // second (partial) fill aborted inside `Option::extract` instead of the intended witness/amount path
    // and the request was wedged at the partial amount. Comparing without mutating keeps the source bound
    // to its witness across calls, so a fill can be completed in one or several legs up to `amount`.
    assert!(
        request.from_witness == option::some(type_name::with_defining_ids<Witness>()),
        errors::rebalance_witness_mismatch!(),
    );

    request.from_balance.join(from_balance);
}

public(package) fun fill_idle<CoinIn>(
    request: &mut RebalanceRequest<CoinIn>,
    from_balance: Balance<CoinIn>,
) {
    assert!(
        request.from_balance.value() + from_balance.value() <= request.amount,
        errors::coin_value_mismatch!(),
    );

    assert!(request.from_witness.is_none(), errors::rebalance_witness_mismatch!());

    request.from_balance.join(from_balance);
}

public(package) fun consume<CoinIn, Witness: drop>(
    request: RebalanceRequest<CoinIn>,
    _: Witness,
): Balance<CoinIn> {
    let RebalanceRequest { from_balance, mut to_witness, .. } = request;

    assert!(
        to_witness.extract() == type_name::with_defining_ids<Witness>(),
        errors::rebalance_witness_mismatch!(),
    );

    from_balance
}

/// Returns the source witness alongside the balance so the consumer can verify the request was issued
/// against its own registry (requests are typed only by `CoinIn`, not by vault).
public(package) fun consume_idle<CoinIn>(
    request: RebalanceRequest<CoinIn>,
): (Balance<CoinIn>, Option<TypeName>) {
    let RebalanceRequest { from_balance, from_witness, to_witness, .. } = request;

    assert!(to_witness.is_none(), errors::rebalance_witness_mismatch!());

    (from_balance, from_witness)
}

// === Public View Functions ===

public fun from_witness<CoinIn>(request: &RebalanceRequest<CoinIn>): Option<TypeName> {
    request.from_witness
}

public fun to_witness<CoinIn>(request: &RebalanceRequest<CoinIn>): Option<TypeName> {
    request.to_witness
}

public fun amount<CoinIn>(request: &RebalanceRequest<CoinIn>): u64 {
    request.amount
}
