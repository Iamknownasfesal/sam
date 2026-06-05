#[test_only]
module sam::exchange_rate_tests;

use sam::exchange_rate;
use std::unit_test::{assert_eq, destroy};

#[test]
fun test_empty() {
    let rate = exchange_rate::empty();

    assert_eq!(rate.sam(), 0);
    assert_eq!(rate.coin_in(), 0);

    // doesn't panic
    let underlying = rate.to_sam_down(10);
    assert_eq!(underlying, 10);

    let shares = rate.to_coin_in_down(10);
    assert_eq!(shares, 10);

    let underlying = rate.to_sam_up(10);
    assert_eq!(underlying, 10);

    let shares = rate.to_coin_in_up(10);
    assert_eq!(shares, 10);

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

// Regression: earnings harvested while sam supply is 0 leaves coin_in > 0 with sam == 0.
// A deposit then must still mint 1:1 (treat the vault as empty), not 0 shares.
#[test]
fun test_degenerate_coin_in_without_shares() {
    let rate = exchange_rate::new(44, 0);

    assert_eq!(rate.coin_in(), 44);
    assert_eq!(rate.sam(), 0);

    // deposits mint 1:1 instead of mul_div(x, 0, 44) == 0
    assert_eq!(rate.to_sam_down(1_000_000_000), 1_000_000_000);
    assert_eq!(rate.to_sam_up(1_000_000_000), 1_000_000_000);

    destroy(rate);
}

#[test]
fun test_end_to_end() {
    let mut rate = exchange_rate::new(80, 100);

    let underlying = rate.to_sam_down(10);
    let shares = rate.to_coin_in_down(10);

    assert_eq!(underlying, 12);
    assert_eq!(shares, 8);

    // Exchange rate is 1:1
    let underlying = rate.to_sam_up(10);
    let shares = rate.to_coin_in_up(10);

    assert_eq!(underlying, 13);
    assert_eq!(shares, 8);

    let underlying = rate.sub_sam_down(7);

    assert_eq!(rate.sam(), 93);
    assert_eq!(rate.coin_in(), 75);

    // Rounds down to 5
    assert_eq!(underlying, 5);

    let shares = rate.add_coin_in_down(12);

    assert_eq!(rate.sam(), 107);
    assert_eq!(rate.coin_in(), 87);

    // Rounds down to 14
    assert_eq!(shares, 14);

    let shares = rate.sub_coin_in_down(7);

    assert_eq!(rate.sam(), 99);
    assert_eq!(rate.coin_in(), 80);

    // Rounds down to 2
    assert_eq!(shares, 8);

    let shares = rate.sub_coin_in_up(7);

    assert_eq!(rate.sam(), 90);
    assert_eq!(rate.coin_in(), 73);

    // Rounds down to 2
    assert_eq!(shares, 9);

    rate.add_earnings(10);

    assert_eq!(rate.sam(), 90);
    assert_eq!(rate.coin_in(), 83);

    destroy(rate);
}
