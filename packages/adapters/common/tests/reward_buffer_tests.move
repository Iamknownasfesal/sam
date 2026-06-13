// Copyright (c) 2026 Fesal
// SPDX-License-Identifier: LicenseRef-SAM-1.0

#[test_only]
module sam_adapter_common::reward_buffer_tests;

use sam_adapter_common::reward_buffer;
use sui::balance;

public struct FOO has drop {}

#[test]
fun test_add_take_and_zero_handling() {
    let mut ctx = sui::tx_context::dummy();
    let mut uid = sui::object::new(&mut ctx);

    // Adding a zero balance to an empty buffer is a no-op: returns 0 and creates no field, so the swap
    // helpers' `buffered == 0` guard is reachable cleanly without leaking a dynamic field.
    assert!(reward_buffer::add(&mut uid, balance::create_for_testing<FOO>(0)) == 0, 0);
    // take on the still-empty buffer returns zero (the missing-field path).
    reward_buffer::take<FOO>(&mut uid).destroy_zero();

    // Adding accumulates in place and returns the running total.
    assert!(reward_buffer::add(&mut uid, balance::create_for_testing<FOO>(100)) == 100, 1);
    assert!(reward_buffer::add(&mut uid, balance::create_for_testing<FOO>(50)) == 150, 2);

    // take returns the whole buffer and clears it.
    let taken = reward_buffer::take<FOO>(&mut uid);
    assert!(taken.value() == 150, 3);
    taken.destroy_for_testing();

    // take after a take returns zero again.
    let empty = reward_buffer::take<FOO>(&mut uid);
    assert!(empty.value() == 0, 4);
    empty.destroy_zero();

    sui::object::delete(uid);
}
