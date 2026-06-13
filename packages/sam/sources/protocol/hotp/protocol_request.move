// Copyright (c) 2026 Fesal
// SPDX-License-Identifier: LicenseRef-SAM-1.0

/// Protocol approval cycle. `ProtocolRequest` is the hot potato every user action must run first: each
/// registered adapter `approve_request`s it — reporting withdrawable liquidity, reserve depth, learned
/// APR, and this cycle's harvested earnings — and `consume` releases it only when the approval set
/// exactly matches the `ProtocolRegistry`. That guarantee is what lets deposit/withdraw/rebalance trust
/// the resulting `ProtocolLiquidity` snapshot: no protocol can be skipped, stale, or double-counted.
module sam::ptr;

use interest_math::fixed18::Fixed18;
use sam::sam_errors as errors;
use std::type_name::{Self, TypeName};
use sui::{balance::{Self, Balance}, vec_map::{Self, VecMap}, vec_set::{Self, VecSet}};

// === Structs ===

/// One protocol's allocation signals for a single approval cycle: its withdrawable `available`
/// liquidity, the reserve's total `depth` (used to cap how large a share of a market we take), and
/// its learned `apr`.
public struct ProtocolLiquidity has copy, drop {
    available: Fixed18,
    depth: Fixed18,
    apr: Fixed18,
    type_name: TypeName,
}

public struct ProtocolRequest<phantom CoinIn> {
    approvals: VecMap<TypeName, ProtocolLiquidity>,
    earnings: Balance<CoinIn>,
}

public struct ProtocolRegistry has store {
    protocols: VecSet<TypeName>,
}

// === Package Functions ===

public(package) fun new(): ProtocolRegistry {
    ProtocolRegistry {
        protocols: vec_set::empty(),
    }
}

public(package) fun add<StructRule>(registry: &mut ProtocolRegistry) {
    registry.protocols.insert(type_name::with_defining_ids<StructRule>());
}

public(package) fun remove<StructRule>(registry: &mut ProtocolRegistry) {
    registry.protocols.remove(&type_name::with_defining_ids<StructRule>());
}

public(package) fun request<CoinIn>(): ProtocolRequest<CoinIn> {
    ProtocolRequest {
        approvals: vec_map::empty(),
        earnings: balance::zero(),
    }
}

public(package) fun approve_request<CoinIn, ProtocolWitness: drop>(
    registry: &ProtocolRegistry,
    request: &mut ProtocolRequest<CoinIn>,
    _: ProtocolWitness,
    available: Fixed18,
    depth: Fixed18,
    apr: Fixed18,
    earnings: Balance<CoinIn>,
) {
    let witness_type = type_name::with_defining_ids<ProtocolWitness>();

    assert!(
        registry.protocols.contains(&witness_type),
        errors::protocol_approvals_mismatch!(),
    );

    request
        .approvals
        .insert(
            witness_type,
            ProtocolLiquidity {
                available,
                depth,
                apr,
                type_name: witness_type,
            },
        );

    request.earnings.join(earnings);
}

public(package) fun consume<CoinIn>(
    registry: &ProtocolRegistry,
    request: ProtocolRequest<CoinIn>,
): (Balance<CoinIn>, vector<ProtocolLiquidity>) {
    let ProtocolRequest { approvals, earnings } = request;

    // Set equality, order-insensitive: equal counts plus every approval being a registered protocol
    // proves the approvals exactly match the registry (approvals are unique and each was checked at
    // approve time, so no extras or duplicates are possible). Comparing the key vectors directly would
    // be order-sensitive, so an unregister + re-register that reorders the registry would brick every
    // deposit/withdraw/rebalance until the SDK's approval order was changed to match. Downstream
    // consumers match each liquidity row by its own witness type, so order does not matter here.
    assert!(approvals.length() == registry.protocols.length(), errors::protocol_approvals_mismatch!());

    let (keys, values) = approvals.into_keys_values();
    keys.do_ref!(|key| assert!(registry.protocols.contains(key), errors::protocol_approvals_mismatch!()));

    (earnings, values)
}

// === Public View Functions ===

public(package) fun contains<ProtocolWitness>(registry: &ProtocolRegistry): bool {
    registry.protocols.contains(&type_name::with_defining_ids<ProtocolWitness>())
}

public(package) fun contains_type_name(registry: &ProtocolRegistry, type_name: TypeName): bool {
    registry.protocols.contains(&type_name)
}

public(package) fun available_liquidity(liquidity: &ProtocolLiquidity): Fixed18 {
    liquidity.available
}

/// The `available` (withdrawable) liquidity this request's approval cycle reported for `Witness`. Used to
/// gate `unregister_protocol` so a protocol that still holds reachable funds can't be dropped from the
/// registry. Aborts if the protocol was not approved in this request.
public(package) fun available_of<CoinIn, Witness>(request: &ProtocolRequest<CoinIn>): Fixed18 {
    let key = type_name::with_defining_ids<Witness>();
    assert!(request.approvals.contains(&key), errors::protocol_approvals_mismatch!());
    request.approvals.get(&key).available
}

public(package) fun depth(liquidity: &ProtocolLiquidity): Fixed18 {
    liquidity.depth
}

public(package) fun witness_type_name(liquidity: &ProtocolLiquidity): TypeName {
    liquidity.type_name
}

public(package) fun apr(liquidity: &ProtocolLiquidity): Fixed18 {
    liquidity.apr
}

public(package) fun length(registry: &ProtocolRegistry): u64 {
    registry.protocols.length()
}
