#[test_only]
module sam::wdr_tests;

use sam::{sam_errors as errors, wdr};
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
fun test_new_withdraw_request() {
    let coin_amount = 1000;
    let protocol_a_type = type_name::with_defining_ids<ProtocolA>();

    let mut withdraw_request = wdr::new<CoinType, SamCoinType>(coin_amount, protocol_a_type);

    assert_eq!(withdraw_request.get_coin_amount(), coin_amount);
    assert_eq!(withdraw_request.get_witness(), protocol_a_type);

    // Create balance with correct amount
    let coin_balance = balance::create_for_testing<CoinType>(coin_amount);

    // Fill the withdraw request with correct witness
    withdraw_request.fill(coin_balance, ProtocolA {});

    destroy(withdraw_request);
}

#[test, expected_failure(abort_code = errors::EWithdrawWitnessMismatch, location = sam::wdr)]
fun test_witness_mismatch() {
    let coin_amount = 1000;
    let protocol_a_type = type_name::with_defining_ids<ProtocolA>();

    let mut withdraw_request = wdr::new<CoinType, SamCoinType>(coin_amount, protocol_a_type);

    // Create balance with correct amount
    let coin_balance = balance::create_for_testing<CoinType>(coin_amount);

    // This should fail because we're using ProtocolB witness with ProtocolA type name
    withdraw_request.fill(coin_balance, ProtocolB {});

    destroy(withdraw_request);
}

#[test, expected_failure(abort_code = errors::EWithdrawAmountMismatch, location = sam::wdr)]
fun test_amount_mismatch() {
    let coin_amount = 1000;
    let protocol_a_type = type_name::with_defining_ids<ProtocolA>();

    let mut withdraw_request = wdr::new<CoinType, SamCoinType>(coin_amount, protocol_a_type);

    // Create balance with incorrect amount
    let coin_balance = balance::create_for_testing<CoinType>(coin_amount + 100);

    // This should fail because the amount doesn't match
    withdraw_request.fill(coin_balance, ProtocolA {});

    destroy(withdraw_request);
}

#[test]
fun test_consume_within_dust_tolerance() {
    let mut withdraw_request = wdr::new<CoinType, SamCoinType>(1000, type_name::with_defining_ids<ProtocolA>());

    // Shortfall of 100 is exactly the absolute tolerance (1000 / 100_000 + 100).
    withdraw_request.fill(balance::create_for_testing<CoinType>(900), ProtocolA {});

    let (balance, witness) = withdraw_request.consume();

    assert_eq!(balance.value(), 900);
    assert_eq!(witness, type_name::with_defining_ids<ProtocolA>());

    destroy(balance);
}

#[test, expected_failure(abort_code = errors::EWithdrawAmountMismatch, location = sam::wdr)]
fun test_consume_unfilled_aborts() {
    let withdraw_request = wdr::new<CoinType, SamCoinType>(1000, type_name::with_defining_ids<ProtocolA>());

    // Consuming without running the adapter fill must abort, not forfeit the amount.
    let (balance, _) = withdraw_request.consume();

    destroy(balance);
}
