#[test_only]
module sam::extended_field_tests;

use sam::extended_field;
use std::unit_test::assert_eq;

#[test]
fun test_end_to_end() {
    let mut ctx = tx_context::dummy();

    let mut field = extended_field::new(100u64, &mut ctx);

    assert_eq!(*field.borrow(), 100);

    *field.borrow_mut() = 200;

    assert_eq!(*field.borrow(), 200);

    field.destroy();
}
