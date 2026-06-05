#[test_only]
module sam::event_wrapper_tests;

use sam::event_wrapper::emit_event;
use sui::test_scenario as ts;
use std::unit_test::assert_eq;

public struct A() has copy, drop;

#[test]
fun test_emit_event() {
    let sender = @0x1;
    let mut scenario = ts::begin(sender);

    emit_event<A>(A());

    let tx = scenario.next_tx(sender);

    assert_eq!(tx.num_user_events(), 1);

    scenario.end();
}
