/// Minimal compile-time interface for Cetus CLMM, pinned (via published-at) to the CURRENT on-chain
/// package version so `config::checked_package_version` passes — the `mainnet-v1.25.0` git interface
/// links an older version (`0xdc67d6de…`) that the GlobalConfig now rejects. Bodies are unreachable.
module cetus_clmm::config;

public struct GlobalConfig has key, store {
    id: UID,
}
