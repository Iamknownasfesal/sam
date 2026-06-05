module lending_core::pool;

public struct Pool<phantom CoinType> has key, store {
    id: UID,
}

/// Convert a NAVI-normalized (9-decimal) amount to the coin's native units.
public fun unnormal_amount<CoinType>(_pool: &Pool<CoinType>, _amount: u64): u64 {
    abort 0
}

/// Convert a native amount to NAVI-normalized (9-decimal) units.
public fun normal_amount<CoinType>(_pool: &Pool<CoinType>, _amount: u64): u64 {
    abort 0
}
