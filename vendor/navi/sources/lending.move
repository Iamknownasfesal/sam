module lending_core::lending;

use lending_core::account::AccountCap;

public fun create_account(_ctx: &mut TxContext): AccountCap {
    abort 0
}

public fun delete_account(_cap: AccountCap) {
    abort 0
}
