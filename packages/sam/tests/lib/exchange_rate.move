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

#[test]
// Burning the last share rounds coin_in down to a leftover unit that backs no shares; the exit clears it so
// the vault returns to a clean empty state instead of stranding dust that would dilute the next deposit.
fun test_full_exit_clears_coin_in() {
    // coin_in sits above sam after earnings: redeeming everything rounds down and would leave 1 behind.
    let mut rate = exchange_rate::new(1500, 1000);

    // to_coin_in_down(1000) = floor(1000 * (1500+1) / (1000+1)) = floor(1501000/1001) = 1499.
    let underlying = rate.sub_sam_down(1000);
    assert_eq!(underlying, 1499);

    // The 1 unit that would otherwise linger is cleared with the last share.
    assert_eq!(rate.sam(), 0);
    assert_eq!(rate.coin_in(), 0);

    destroy(rate);
}

#[test]
// A partial exit leaves shares outstanding, so coin_in is kept (reduced proportionally), never zeroed.
fun test_partial_exit_keeps_coin_in() {
    let mut rate = exchange_rate::new(1500, 1000);

    // to_coin_in_down(400) = floor(400 * 1501 / 1001) = floor(600400/1001) = 599.
    let underlying = rate.sub_sam_down(400);
    assert_eq!(underlying, 599);
    assert_eq!(rate.sam(), 600);
    assert_eq!(rate.coin_in(), 901);

    destroy(rate);
}

#[test]
// A drained vault can carry coin_in dust with zero shares. Without healing, the next deposit would price
// against that dust (a 2-unit deposit into coin_in=1 would mint only floor(2*1/2)=1, the reported 2:1 skew);
// add_coin_in_down drops the unowned dust first so the first depositor back in is minted exactly 1:1.
fun test_deposit_into_residual_dust_heals_to_one_to_one() {
    let mut rate = exchange_rate::new(1, 0);

    let shares = rate.add_coin_in_down(2_000_000_000);

    assert_eq!(shares, 2_000_000_000);
    assert_eq!(rate.sam(), 2_000_000_000);
    assert_eq!(rate.coin_in(), 2_000_000_000);

    destroy(rate);
}

#[test]
// Earnings credited to an already-empty vault leave coin_in with zero shares too; the next deposit heals it.
fun test_deposit_after_earnings_to_empty_heals() {
    let mut rate = exchange_rate::empty();
    rate.add_earnings(50);
    assert_eq!(rate.coin_in(), 50);
    assert_eq!(rate.sam(), 0);

    let shares = rate.add_coin_in_down(1000);

    assert_eq!(shares, 1000);
    assert_eq!(rate.sam(), 1000);
    assert_eq!(rate.coin_in(), 1000);

    destroy(rate);
}

#[test]
// End to end: deposit, accrue, fully exit (coin_in clears), then redeposit and mint a clean 1:1 again.
fun test_full_round_trip_returns_clean_one_to_one() {
    let mut rate = exchange_rate::empty();

    assert_eq!(rate.add_coin_in_down(1000), 1000);
    rate.add_earnings(500);

    // Full exit: to_coin_in_down(1000) = floor(1000 * 1501 / 1001) = 1499, clearing the 1-unit remainder.
    assert_eq!(rate.sub_sam_down(1000), 1499);
    assert_eq!(rate.sam(), 0);
    assert_eq!(rate.coin_in(), 0);

    // The next deposit is priced fresh, not against any leftover from the prior cycle.
    assert_eq!(rate.add_coin_in_down(2000), 2000);
    assert_eq!(rate.sam(), 2000);
    assert_eq!(rate.coin_in(), 2000);

    destroy(rate);
}
