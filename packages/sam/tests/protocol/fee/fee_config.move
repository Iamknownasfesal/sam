#[test_only]
module sam::fee_config_tests;

use interest_bps::bps;
use sam::{fee_config, sam_errors};
use std::unit_test::assert_eq;

#[test]
fun test_new() {
    let config = fee_config::new();
    assert_eq!(bps::value(fee_config::deposit(&config)), 0);
    assert_eq!(bps::value(fee_config::withdraw(&config)), 0);
    assert_eq!(bps::value(fee_config::protocol(&config)), 0);
}

#[test]
fun test_set_deposit() {
    let mut config = fee_config::new();
    fee_config::set_deposit(&mut config, 100);
    assert_eq!(bps::value(fee_config::deposit(&config)), 100);
}

#[test]
fun test_set_withdraw() {
    let mut config = fee_config::new();
    fee_config::set_withdraw(&mut config, 200);
    assert_eq!(bps::value(fee_config::withdraw(&config)), 200);
}

#[test]
fun test_set_protocol() {
    let mut config = fee_config::new();
    fee_config::set_protocol(&mut config, 300);
    assert_eq!(bps::value(fee_config::protocol(&config)), 300);
}

#[test]
// 30% (3000 bps) is exactly the cap and must be allowed.
fun test_set_at_max_fee() {
    let mut config = fee_config::new();
    fee_config::set_deposit(&mut config, 3_000);
    fee_config::set_withdraw(&mut config, 3_000);
    fee_config::set_protocol(&mut config, 3_000);
    assert_eq!(bps::value(fee_config::deposit(&config)), 3_000);
    assert_eq!(bps::value(fee_config::withdraw(&config)), 3_000);
    assert_eq!(bps::value(fee_config::protocol(&config)), 3_000);
}

#[test, expected_failure(abort_code = sam_errors::EFeeExceedsMaximum, location = sam::fee_config)]
fun test_set_deposit_above_max_aborts() {
    let mut config = fee_config::new();
    fee_config::set_deposit(&mut config, 3_001);
    abort
}

#[test, expected_failure(abort_code = sam_errors::EFeeExceedsMaximum, location = sam::fee_config)]
fun test_set_withdraw_above_max_aborts() {
    let mut config = fee_config::new();
    fee_config::set_withdraw(&mut config, 10_000);
    abort
}

#[test, expected_failure(abort_code = sam_errors::EFeeExceedsMaximum, location = sam::fee_config)]
fun test_set_protocol_above_max_aborts() {
    let mut config = fee_config::new();
    fee_config::set_protocol(&mut config, 3_001);
    abort
}

#[test]
fun test_end_to_end() {
    let mut config = fee_config::new();

    fee_config::set_deposit(&mut config, 100);
    fee_config::set_withdraw(&mut config, 200);
    fee_config::set_protocol(&mut config, 300);

    assert_eq!(bps::value(fee_config::deposit(&config)), 100);
    assert_eq!(bps::value(fee_config::withdraw(&config)), 200);
    assert_eq!(bps::value(fee_config::protocol(&config)), 300);
}
