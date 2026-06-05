#[test_only]
module sam::sam_coin_treasury_tests;

use sam::{sam_coin_treasury, sam_errors as errors};
use sui::coin;
use std::unit_test::{assert_eq, destroy};

public struct BTC()

#[test]
fun test_end_to_end() {
    let mut ctx = tx_context::dummy();

    let btc_treasury_cap = coin::create_treasury_cap_for_testing(&mut ctx);

    let mut sam_treasury = sam_coin_treasury::new<BTC>(
        btc_treasury_cap,
        &mut ctx,
    );

    let btc_coin = sam_treasury.inner_mut().mint(100, &mut ctx);

    assert_eq!(sam_treasury.inner().total_supply(), 100);
    assert_eq!(sam_treasury.inner_mut().burn(btc_coin), 100);

    destroy(sam_treasury);
}

#[
    test,
    expected_failure(
        abort_code = errors::ETreasuryMustHaveNoSupply,
        location = sam_coin_treasury,
    ),
]
fun test_treasury_must_have_no_supply() {
    let mut ctx = tx_context::dummy();

    let mut btc_treasury_cap = coin::create_treasury_cap_for_testing(&mut ctx);

    let btc_coin = btc_treasury_cap.mint(1, &mut ctx);

    let sam_treasury = sam_coin_treasury::new<BTC>(btc_treasury_cap, &mut ctx);

    destroy(sam_treasury);
    destroy(btc_coin);
}
