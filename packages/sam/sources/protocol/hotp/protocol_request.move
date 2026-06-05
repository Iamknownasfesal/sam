// Copyright (c) 2026 Fesal
// SPDX-License-Identifier: LicenseRef-SAM-1.0

module sam::ptr;

use interest_math::fixed18::Fixed18;
use sam::sam_errors as errors;
use std::type_name::{Self, TypeName};
use sui::{balance::{Self, Balance}, vec_map::{Self, VecMap}, vec_set::{Self, VecSet}};

// === Structs ===

public struct ProtocolLiquidity has copy, drop {
    available: Fixed18,
    apr: Fixed18,
    type_name: TypeName,
}

/// A protocol's allocation signals for permissionless auto-rebalancing: its learned APR and its
/// available liquidity depth. Stored fresh on the state each time a protocol is approved.
public struct ProtocolPoint has copy, drop, store {
    apr: Fixed18,
    depth: Fixed18,
}

public(package) fun new_point(apr: Fixed18, depth: Fixed18): ProtocolPoint {
    ProtocolPoint { apr, depth }
}

public(package) fun point_apr(point: &ProtocolPoint): Fixed18 {
    point.apr
}

public(package) fun point_depth(point: &ProtocolPoint): Fixed18 {
    point.depth
}

public struct ProtocolRequest<phantom CoinIn> {
    approvals: VecMap<TypeName, ProtocolLiquidity>,
    earnings: Balance<CoinIn>,
}

public struct ProtocolRegistry has key, store {
    id: UID,
    protocols: VecSet<TypeName>,
}

// === Package Functions ===

public(package) fun new(ctx: &mut TxContext): ProtocolRegistry {
    ProtocolRegistry {
        id: object::new(ctx),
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
    let request = ProtocolRequest {
        approvals: vec_map::empty(),
        earnings: balance::zero(),
    };

    request
}

public(package) fun approve_request<CoinIn, ProtocolWitness: drop>(
    registry: &ProtocolRegistry,
    request: &mut ProtocolRequest<CoinIn>,
    _: ProtocolWitness,
    available: Fixed18,
    apr: Fixed18,
    earnings: Balance<CoinIn>,
) {
    assert!(
        registry.protocols.contains(&type_name::with_defining_ids<ProtocolWitness>()),
        errors::protocol_approvals_mismatch!(),
    );

    request
        .approvals
        .insert(
            type_name::with_defining_ids<ProtocolWitness>(),
            ProtocolLiquidity {
                available,
                apr,
                type_name: type_name::with_defining_ids<ProtocolWitness>(),
            },
        );

    request.earnings.join(earnings);
}

public(package) fun consume<CoinIn>(
    registry: &ProtocolRegistry,
    request: ProtocolRequest<CoinIn>,
): (Balance<CoinIn>, vector<ProtocolLiquidity>) {
    let ProtocolRequest { approvals, earnings } = request;

    assert!(approvals.keys() == registry.protocols.keys(), errors::protocol_approvals_mismatch!());

    let (_, values) = approvals.into_keys_values();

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

public(package) fun witness_type_name(liquidity: &ProtocolLiquidity): TypeName {
    liquidity.type_name
}

public(package) fun apr(liquidity: &ProtocolLiquidity): Fixed18 {
    liquidity.apr
}

public(package) fun length(registry: &ProtocolRegistry): u64 {
    registry.protocols.length()
}

public(package) fun get_all_type_names(registry: &ProtocolRegistry): vector<TypeName> {
    *registry.protocols.keys()
}
