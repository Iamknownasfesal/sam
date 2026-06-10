#[test_only]
module sam::rbr_tests;

use sam::{rbr, sam_errors as errors};
use std::type_name;
use sui::balance;
use std::unit_test::{assert_eq, destroy};

#[test_only]
public struct ProtocolA has drop {}

#[test_only]
public struct ProtocolB has drop {}

#[test_only]
public struct CoinType {}

#[test_only]
public struct SamCoinType {}

#[test]
fun test_new_request() {
    let coin_amount = 1000;
    let protocol_a_type = type_name::with_defining_ids<ProtocolA>();

    let deploy_request = rbr::new<CoinType, SamCoinType>(
        coin_amount,
        option::none(),
        option::some(protocol_a_type),
    );

    assert_eq!(deploy_request.amount(), coin_amount);
    assert_eq!(deploy_request.from_witness(), option::none());
    assert_eq!(deploy_request.to_witness(), option::some(protocol_a_type));

    destroy(deploy_request);

    let withdraw_request = rbr::new<CoinType, SamCoinType>(
        coin_amount,
        option::some(protocol_a_type),
        option::none(),
    );

    assert_eq!(withdraw_request.amount(), coin_amount);
    assert_eq!(withdraw_request.from_witness(), option::some(protocol_a_type));
    assert_eq!(withdraw_request.to_witness(), option::none());

    destroy(withdraw_request);

    let mut idle_to_protocol = rbr::new<CoinType, SamCoinType>(
        coin_amount,
        option::none(),
        option::some(protocol_a_type),
    );

    let coin_balance = balance::create_for_testing<CoinType>(coin_amount);
    idle_to_protocol.fill_idle(coin_balance);

    let deployed_balance = idle_to_protocol.consume(ProtocolA {});
    assert_eq!(deployed_balance.value(), coin_amount);
    deployed_balance.destroy_for_testing();

    let mut protocol_to_idle = rbr::new<CoinType, SamCoinType>(
        coin_amount,
        option::some(protocol_a_type),
        option::none(),
    );

    let coin_balance = balance::create_for_testing<CoinType>(coin_amount);
    protocol_to_idle.fill(coin_balance, ProtocolA {});

    let withdrawn_balance = protocol_to_idle.consume_idle();
    assert_eq!(withdrawn_balance.value(), coin_amount);

    withdrawn_balance.destroy_for_testing();
}

#[test, expected_failure(abort_code = errors::ERebalanceWitnessMismatch, location = sam::rbr)]
fun test_witness_mismatch_fill() {
    let coin_amount = 1000;
    let protocol_a_type = type_name::with_defining_ids<ProtocolA>();

    let mut rebalance_request = rbr::new<CoinType, SamCoinType>(
        coin_amount,
        option::some(protocol_a_type),
        option::none(),
    );

    let coin_balance = balance::create_for_testing<CoinType>(coin_amount);

    rebalance_request.fill(coin_balance, ProtocolB {});

    let balance = rebalance_request.consume_idle();
    balance.destroy_for_testing();
}

#[test, expected_failure(abort_code = errors::ERebalanceWitnessMismatch, location = sam::rbr)]
fun test_witness_mismatch_consume() {
    let coin_amount = 1000;
    let protocol_a_type = type_name::with_defining_ids<ProtocolA>();

    let mut rebalance_request = rbr::new<CoinType, SamCoinType>(
        coin_amount,
        option::none(),
        option::some(protocol_a_type),
    );

    let coin_balance = balance::create_for_testing<CoinType>(coin_amount);
    rebalance_request.fill_idle(coin_balance);

    let balance = rebalance_request.consume(ProtocolB {});
    balance.destroy_for_testing();
}

#[test, expected_failure(abort_code = errors::ECoinValueMismatch, location = sam::rbr)]
fun test_coin_value_mismatch() {
    let request_amount = 1000;
    let protocol_a_type = type_name::with_defining_ids<ProtocolA>();

    let mut rebalance_request = rbr::new<CoinType, SamCoinType>(
        request_amount,
        option::some(protocol_a_type),
        option::none(),
    );

    let coin_balance = balance::create_for_testing<CoinType>(request_amount + 1);

    rebalance_request.fill(coin_balance, ProtocolA {});

    let balance = rebalance_request.consume_idle();
    balance.destroy_for_testing();
}

#[test, expected_failure(abort_code = errors::ECoinValueMismatch, location = sam::rbr)]
// A move request routed into the sink with its source leg never filled (from_balance == 0, far below
// `amount`) must abort instead of silently depositing nothing while its Rebalance event claimed the move.
fun test_consume_grossly_underfilled_aborts() {
    let protocol_a_type = type_name::with_defining_ids<ProtocolA>();
    let protocol_b_type = type_name::with_defining_ids<ProtocolB>();

    // source = A, sink = B; never fill the from-side.
    let rebalance_request = rbr::new<CoinType, SamCoinType>(
        1_000_000,
        option::some(protocol_a_type),
        option::some(protocol_b_type),
    );

    let balance = rebalance_request.consume(ProtocolB {});
    balance.destroy_for_testing();
}

#[test]
// A move filled within the dust tolerance (~0.001% + 100 units) settles, mirroring wdr::consume.
fun test_consume_within_dust_tolerance() {
    let protocol_a_type = type_name::with_defining_ids<ProtocolA>();
    let protocol_b_type = type_name::with_defining_ids<ProtocolB>();

    let mut rebalance_request = rbr::new<CoinType, SamCoinType>(
        1_000_000,
        option::some(protocol_a_type),
        option::some(protocol_b_type),
    );

    // Shortfall of 100 == 1_000_000 / 100_000 + 100, the exact tolerance.
    rebalance_request.fill(balance::create_for_testing<CoinType>(999_900), ProtocolA {});

    let balance = rebalance_request.consume(ProtocolB {});
    assert_eq!(balance.value(), 999_900);
    balance.destroy_for_testing();
}
