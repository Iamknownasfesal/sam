/// Minimal compile-time interface for NAVI's price oracle. Declares only the `PriceOracle` shared
/// object type so adapters can reference it by type; at publish, linkage resolves to the real
/// on-chain oracle package. Bodies are intentionally unreachable.
module oracle::oracle;

public struct PriceOracle has key {
    id: UID,
}
