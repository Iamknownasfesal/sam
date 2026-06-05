#[test_only]
module sam::fee_balances_tests;

use sam::{btc::BTC, fee_balances};
use sui::coin;
use std::unit_test::{assert_eq, destroy};

#[test]
fun test_new() {
    let balances = fee_balances::new<BTC>();

    assert_eq!(fee_balances::deposit(&balances), 0);
    assert_eq!(fee_balances::withdraw(&balances), 0);
    assert_eq!(fee_balances::protocol(&balances), 0);

    destroy(balances);
}

#[test]
fun test_add_deposit() {
    let mut ctx = tx_context::dummy();
    let mut balances = fee_balances::new<BTC>();
    let coin = coin::mint_for_testing<BTC>(100, &mut ctx);
    fee_balances::add_deposit(&mut balances, coin.into_balance());
    assert_eq!(fee_balances::deposit(&balances), 100);

    destroy(balances);
}

#[test]
fun test_add_withdraw() {
    let mut balances = fee_balances::new<BTC>();
    let mut ctx = tx_context::dummy();
    let coin = coin::mint_for_testing<BTC>(200, &mut ctx);
    fee_balances::add_withdraw(&mut balances, coin.into_balance());
    assert_eq!(fee_balances::withdraw(&balances), 200);

    destroy(balances);
}

#[test]
fun test_add_protocol() {
    let mut balances = fee_balances::new<BTC>();
    let mut ctx = tx_context::dummy();
    let coin = coin::mint_for_testing<BTC>(300, &mut ctx);
    fee_balances::add_protocol(&mut balances, coin.into_balance());
    assert_eq!(fee_balances::protocol(&balances), 300);

    destroy(balances);
}

#[test]
fun test_withdraw_all() {
    let mut balances = fee_balances::new<BTC>();
    let mut ctx = tx_context::dummy();

    fee_balances::add_deposit(
        &mut balances,
        coin::mint_for_testing<BTC>(100, &mut ctx).into_balance(),
    );
    fee_balances::add_withdraw(
        &mut balances,
        coin::mint_for_testing<BTC>(200, &mut ctx).into_balance(),
    );
    fee_balances::add_protocol(
        &mut balances,
        coin::mint_for_testing<BTC>(300, &mut ctx).into_balance(),
    );

    let total = fee_balances::withdraw_all(&mut balances);
    assert_eq!(total.value(), 600);

    assert_eq!(fee_balances::deposit(&balances), 0);
    assert_eq!(fee_balances::withdraw(&balances), 0);
    assert_eq!(fee_balances::protocol(&balances), 0);

    destroy(balances);
    destroy(total);
}

#[test]
fun test_withdraw_individual() {
    let mut balances = fee_balances::new<BTC>();
    let mut ctx = tx_context::dummy();

    fee_balances::add_deposit(
        &mut balances,
        coin::mint_for_testing<BTC>(100, &mut ctx).into_balance(),
    );
    fee_balances::add_withdraw(
        &mut balances,
        coin::mint_for_testing<BTC>(200, &mut ctx).into_balance(),
    );
    fee_balances::add_protocol(
        &mut balances,
        coin::mint_for_testing<BTC>(300, &mut ctx).into_balance(),
    );

    let deposit = fee_balances::withdraw_deposit(&mut balances);
    let withdraw = fee_balances::withdraw_withdraw(&mut balances);
    let protocol = fee_balances::withdraw_protocol(&mut balances);

    assert_eq!(deposit.value(), 100);
    assert_eq!(withdraw.value(), 200);
    assert_eq!(protocol.value(), 300);

    assert_eq!(fee_balances::deposit(&balances), 0);
    assert_eq!(fee_balances::withdraw(&balances), 0);
    assert_eq!(fee_balances::protocol(&balances), 0);

    destroy(balances);
    destroy(deposit);
    destroy(withdraw);
    destroy(protocol);
}

#[test]
fun test_end_to_end() {
    let mut balances = fee_balances::new<BTC>();
    let mut ctx = tx_context::dummy();
    fee_balances::add_deposit(
        &mut balances,
        coin::mint_for_testing<BTC>(100, &mut ctx).into_balance(),
    );
    fee_balances::add_withdraw(
        &mut balances,
        coin::mint_for_testing<BTC>(200, &mut ctx).into_balance(),
    );
    fee_balances::add_protocol(
        &mut balances,
        coin::mint_for_testing<BTC>(300, &mut ctx).into_balance(),
    );

    assert_eq!(fee_balances::deposit(&balances), 100);
    assert_eq!(fee_balances::withdraw(&balances), 200);
    assert_eq!(fee_balances::protocol(&balances), 300);

    let total = fee_balances::withdraw_all(&mut balances);
    assert_eq!(total.value(), 600);

    assert_eq!(fee_balances::deposit(&balances), 0);
    assert_eq!(fee_balances::withdraw(&balances), 0);
    assert_eq!(fee_balances::protocol(&balances), 0);

    destroy(balances);
    destroy(total);
}
