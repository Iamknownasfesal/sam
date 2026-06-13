// Copyright (c) 2026 Fesal
// SPDX-License-Identifier: LicenseRef-SAM-1.0

/// Rebalance request hot potato: one funds movement of `amount` between a source (`from_witness`; idle
/// when none) and a sink (`to_witness`; idle when none). The source adapter `fill`s it, the sink adapter
/// `consume`s it (or `consume_idle` credits idle), and having no abilities it cannot be dropped half-way.
module sam::rbr;

use sam::sam_errors as errors;
use std::type_name::{Self, TypeName};
use sui::balance::{Self, Balance};

/// `SamCoin` binds the request to its issuing vault at the type level: a `(CoinIn, SamCoin)` pair
/// identifies exactly one vault (the share coin's treasury is unique), so a request filled against one
/// vault's position can never be settled against another vault sharing the same `CoinIn`.
public struct RebalanceRequest<phantom CoinIn, phantom SamCoin> {
    amount: u64,
    from_witness: Option<TypeName>,
    from_balance: Balance<CoinIn>,
    to_witness: Option<TypeName>,
}

// === Package Functions ===

public(package) fun new<CoinIn, SamCoin>(
    amount: u64,
    from_witness: Option<TypeName>,
    to_witness: Option<TypeName>,
): RebalanceRequest<CoinIn, SamCoin> {
    RebalanceRequest {
        amount,
        from_witness,
        from_balance: balance::zero(),
        to_witness,
    }
}

public(package) fun fill<CoinIn, SamCoin, Witness: drop>(
    request: &mut RebalanceRequest<CoinIn, SamCoin>,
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

public(package) fun fill_idle<CoinIn, SamCoin>(
    request: &mut RebalanceRequest<CoinIn, SamCoin>,
    from_balance: Balance<CoinIn>,
) {
    assert!(
        request.from_balance.value() + from_balance.value() <= request.amount,
        errors::coin_value_mismatch!(),
    );

    assert!(request.from_witness.is_none(), errors::rebalance_witness_mismatch!());

    request.from_balance.join(from_balance);
}

public(package) fun consume<CoinIn, SamCoin, Witness: drop>(
    request: RebalanceRequest<CoinIn, SamCoin>,
    _: Witness,
): Balance<CoinIn> {
    let RebalanceRequest { amount, from_balance, from_witness: _, to_witness } = request;

    // Non-mutating compare (like `fill`): a reclaim request (to = none) misrouted here aborts with the
    // intended witness-mismatch code instead of `std::option::extract`'s EOPTION_NOT_SET.
    assert!(
        to_witness == option::some(type_name::with_defining_ids<Witness>()),
        errors::rebalance_witness_mismatch!(),
    );

    // Same under-fill envelope as `wdr::consume`: adapters clamp redemptions to their real held
    // position, so a rounding/dust shortfall (up to ~0.001% + 100 base units) settles, but a request
    // routed into the sink with its source leg never filled (from_balance far below `amount`) aborts
    // rather than silently depositing nothing while its Rebalance event already claimed the move.
    assert!(
        amount - from_balance.value() <= amount / 100_000 + 100,
        errors::coin_value_mismatch!(),
    );

    from_balance
}

public(package) fun consume_idle<CoinIn, SamCoin>(
    request: RebalanceRequest<CoinIn, SamCoin>,
): Balance<CoinIn> {
    let RebalanceRequest { from_balance, to_witness, .. } = request;

    assert!(to_witness.is_none(), errors::rebalance_witness_mismatch!());

    from_balance
}

// === Public View Functions ===

public fun from_witness<CoinIn, SamCoin>(
    request: &RebalanceRequest<CoinIn, SamCoin>,
): Option<TypeName> {
    request.from_witness
}

public fun to_witness<CoinIn, SamCoin>(
    request: &RebalanceRequest<CoinIn, SamCoin>,
): Option<TypeName> {
    request.to_witness
}

public fun amount<CoinIn, SamCoin>(request: &RebalanceRequest<CoinIn, SamCoin>): u64 {
    request.amount
}

// === Routing Macros ===
// Every adapter package repeats the same PTB leg: walk the request vector, act on the requests bound to
// its own witness, and pass the rest through. These macros hold that walk in one place; they expand at
// the call site, so the adapters stay in their own packages with no runtime coupling.

/// Consume each request whose SINK (`to_witness`) is `$witness` with `$allocate`; return the rest
/// (other protocols' requests and idle-bound reclaims) untouched.
public macro fun allocate_matching<$CoinIn, $SamCoin>(
    $requests: vector<RebalanceRequest<$CoinIn, $SamCoin>>,
    $witness: TypeName,
    $allocate: |RebalanceRequest<$CoinIn, $SamCoin>|,
): vector<RebalanceRequest<$CoinIn, $SamCoin>> {
    let witness = $witness;
    let requests = $requests;
    let mut leftover = vector[];
    requests.do!(|request| {
        // Safe compare (no borrow): a reclaim request (to = None) falls through to `leftover`.
        if (request.to_witness() == option::some(witness)) {
            $allocate(request);
        } else {
            leftover.push_back(request);
        };
    });
    leftover
}

/// Run `$fill` on each request whose SOURCE (`from_witness`) is `$witness` (moves and reclaims alike);
/// pass the whole vector through for the next leg.
public macro fun fill_matching<$CoinIn, $SamCoin>(
    $requests: vector<RebalanceRequest<$CoinIn, $SamCoin>>,
    $witness: TypeName,
    $fill: |&mut RebalanceRequest<$CoinIn, $SamCoin>|,
): vector<RebalanceRequest<$CoinIn, $SamCoin>> {
    let witness = $witness;
    let mut requests = $requests;
    requests.do_mut!(|request| {
        if (request.from_witness() == option::some(witness)) {
            $fill(request);
        };
    });
    requests
}
