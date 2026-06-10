/// Minimal compile-time interface for Current's `x_oracle`. Declares only the shared `XOracle` handle so
/// the adapter can pass it to `withdraw_as_coin` by reference; the Pyth price refresh that mutates it is a
/// separate move call composed at the PTB level (no on-chain pyth dependency needed here). Linkage resolves
/// to the real on-chain oracle package at publish.
module x_oracle::x_oracle;

public struct XOracle has key {
    id: UID,
}
