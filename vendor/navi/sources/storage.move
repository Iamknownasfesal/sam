module lending_core::storage;

public struct Storage has key, store {
    id: UID,
}

/// (current_supply_index, current_borrow_index), RAY-scaled (1e27).
public fun get_index(_storage: &mut Storage, _asset: u8): (u256, u256) {
    abort 0
}

/// (user supply scaled-balance, user borrow scaled-balance).
public fun get_user_balance(_storage: &mut Storage, _asset: u8, _user: address): (u256, u256) {
    abort 0
}

/// (total supply scaled-balance, total borrow scaled-balance).
public fun get_total_supply(_storage: &mut Storage, _asset: u8): (u256, u256) {
    abort 0
}

/// (current_supply_rate, current_borrow_rate), RAY-scaled.
public fun get_current_rate(_storage: &mut Storage, _asset: u8): (u256, u256) {
    abort 0
}
