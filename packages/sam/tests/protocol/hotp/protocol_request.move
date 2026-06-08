#[test_only]
module sam::ptr_tests;

use interest_math::fixed18;
use sam::{ptr, sam_errors as errors};
use std::type_name;
use sui::{balance, test_scenario};
use std::unit_test::{assert_eq, destroy};

#[test_only]
public struct ProtocolA has drop {}

#[test_only]
public struct ProtocolB has drop {}

#[test_only]
public struct CoinType {}

#[test]
fun test_registry_and_approval() {
    let mut scenario = test_scenario::begin(@0x1);
    let ctx = test_scenario::ctx(&mut scenario);

    let mut registry = ptr::new(ctx);
    registry.add<ProtocolA>();
    registry.add<ProtocolB>();

    assert!(registry.contains<ProtocolA>(), 0);
    assert!(registry.contains<ProtocolB>(), 0);
    assert!(registry.contains_type_name(type_name::with_defining_ids<ProtocolA>()), 0);

    let mut request = ptr::request<CoinType>();

    let available_a = fixed18::from_u64(1000);
    let depth_a = fixed18::from_u64(5000);
    let apr_a = fixed18::from_u64(5); // 5% APR
    let earnings_a = balance::create_for_testing<CoinType>(100);

    registry.approve_request(
        &mut request,
        ProtocolA {},
        available_a,
        depth_a,
        apr_a,
        earnings_a,
    );

    let available_b = fixed18::from_u64(2000);
    let depth_b = fixed18::from_u64(9000);
    let apr_b = fixed18::from_u64(7); // 7% APR
    let earnings_b = balance::create_for_testing<CoinType>(200);

    registry.approve_request(
        &mut request,
        ProtocolB {},
        available_b,
        depth_b,
        apr_b,
        earnings_b,
    );

    let (earnings, protocol_liquidity) = registry.consume(request);

    assert_eq!(earnings.value(), 300);
    assert_eq!(protocol_liquidity.length(), 2);

    let liquidity_a = protocol_liquidity[0];
    let liquidity_b = protocol_liquidity[1];

    assert_eq!(liquidity_a.available_liquidity(), available_a);
    assert_eq!(liquidity_a.depth(), depth_a);
    assert_eq!(liquidity_a.apr(), apr_a);
    assert_eq!(liquidity_a.witness_type_name(), type_name::with_defining_ids<ProtocolA>());

    assert_eq!(liquidity_b.available_liquidity(), available_b);
    assert_eq!(liquidity_b.depth(), depth_b);
    assert_eq!(liquidity_b.apr(), apr_b);
    assert_eq!(liquidity_b.witness_type_name(), type_name::with_defining_ids<ProtocolB>());

    destroy(earnings);

    registry.remove<ProtocolA>();
    assert!(!registry.contains<ProtocolA>(), 0);
    assert!(registry.contains<ProtocolB>(), 0);

    destroy(registry);
    test_scenario::end(scenario);
}

#[test]
// Approving in a different order than the registry was built in still consumes cleanly: the check is
// set-based, not order-based. This is the guard against an unregister + re-register reordering the
// registry and bricking every deposit/withdraw/rebalance.
fun test_consume_approval_order_insensitive() {
    let mut scenario = test_scenario::begin(@0x1);
    let ctx = test_scenario::ctx(&mut scenario);

    let mut registry = ptr::new(ctx);
    registry.add<ProtocolA>();
    registry.add<ProtocolB>();

    let mut request = ptr::request<CoinType>();
    // Approve B first, then A: the reverse of registration order.
    registry.approve_request(
        &mut request,
        ProtocolB {},
        fixed18::from_u64(2000),
        fixed18::from_u64(9000),
        fixed18::from_u64(7),
        balance::create_for_testing<CoinType>(200),
    );
    registry.approve_request(
        &mut request,
        ProtocolA {},
        fixed18::from_u64(1000),
        fixed18::from_u64(5000),
        fixed18::from_u64(5),
        balance::create_for_testing<CoinType>(100),
    );

    let (earnings, protocol_liquidity) = registry.consume(request);
    assert_eq!(earnings.value(), 300);
    assert_eq!(protocol_liquidity.length(), 2);

    destroy(earnings);
    destroy(registry);
    test_scenario::end(scenario);
}

#[test, expected_failure(abort_code = errors::EProtocolApprovalsMismatch, location = sam::ptr)]
fun test_incomplete_approvals() {
    let mut scenario = test_scenario::begin(@0x1);
    let ctx = test_scenario::ctx(&mut scenario);

    let mut registry = ptr::new(ctx);
    registry.add<ProtocolA>();
    registry.add<ProtocolB>();

    let mut request = ptr::request<CoinType>();
    let available = fixed18::from_u64(1000);
    let depth = fixed18::from_u64(5000);
    let apr = fixed18::from_u64(5);
    let earnings = balance::create_for_testing<CoinType>(100);

    registry.approve_request(
        &mut request,
        ProtocolA {},
        available,
        depth,
        apr,
        earnings,
    );

    let (earnings, _protocol_liquidity) = registry.consume(request);

    destroy(earnings);
    destroy(registry);

    test_scenario::end(scenario);
}
