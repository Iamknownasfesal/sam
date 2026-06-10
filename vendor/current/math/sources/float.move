/// Minimal compile-time interface for Current's `math::float`. Only the `Decimal` type and the accessors
/// the adapter uses are declared; bodies are unreachable and linkage resolves to the real on-chain package.
module math::float;

public struct Decimal has copy, drop, store {
    value: u256,
}

/// `self * val`, keeping the 18-decimal fixed point.
public fun mul_u64(_self: Decimal, _val: u64): Decimal {
    abort 0
}

/// Floor to the nearest whole `u64`.
public fun floor(_self: Decimal): u64 {
    abort 0
}
