#[test_only]
module sam::exchange_rate_tests;

use sam::exchange_rate;
use std::unit_test::{assert_eq, destroy};

#[test]
fun test_empty() {
    let rate = exchange_rate::empty();

    assert_eq!(rate.sam(), 0);
    assert_eq!(rate.coin_in(), 0);

    // Well defined on an empty vault thanks to the virtual offset: mints / redeems 1:1, no panic.
    assert_eq!(rate.to_sam_down(10), 10);
    assert_eq!(rate.to_coin_in_down(10), 10);

    assert_eq!(rate.sam(), 0);
    assert_eq!(rate.coin_in(), 0);

    destroy(rate);
}

#[test]
fun test_new() {
    let rate = exchange_rate::new(100, 111);

    assert_eq!(rate.sam(), 111);
    assert_eq!(rate.coin_in(), 100);

    destroy(rate);
}

#[test]
// The first deposit into an empty vault mints shares 1:1 (the virtual offset is symmetric at 0/0).
fun test_first_deposit_mints_one_to_one() {
    let mut rate = exchange_rate::empty();

    let shares = rate.add_coin_in_down(1_000_000_000);

    assert_eq!(shares, 1_000_000_000);
    assert_eq!(rate.sam(), 1_000_000_000);
    assert_eq!(rate.coin_in(), 1_000_000_000);

    destroy(rate);
}

#[test]
// With the virtual offset, conversions never round in the user's favour and stay well defined as the
// rate drifts above 1:1. Values are mul_div_down with a +1 offset on both sides.
fun test_end_to_end() {
    let mut rate = exchange_rate::new(80, 100);

    // to_sam_down(10) = floor(10 * (100+1) / (80+1)) = floor(1010/81) = 12
    assert_eq!(rate.to_sam_down(10), 12);
    // to_coin_in_down(10) = floor(10 * (80+1) / (100+1)) = floor(810/101) = 8
    assert_eq!(rate.to_coin_in_down(10), 8);

    // Burn 7 shares: underlying = floor(7 * 81 / 101) = floor(567/101) = 5.
    let underlying = rate.sub_sam_down(7);
    assert_eq!(underlying, 5);
    assert_eq!(rate.sam(), 93);
    assert_eq!(rate.coin_in(), 75);

    // Deposit 12 underlying: shares = floor(12 * (93+1) / (75+1)) = floor(1128/76) = 14.
    let shares = rate.add_coin_in_down(12);
    assert_eq!(shares, 14);
    assert_eq!(rate.sam(), 107);
    assert_eq!(rate.coin_in(), 87);

    // Earnings lift coin_in only (mint no shares), raising the price per share.
    rate.add_earnings(10);
    assert_eq!(rate.sam(), 107);
    assert_eq!(rate.coin_in(), 97);

    destroy(rate);
}
