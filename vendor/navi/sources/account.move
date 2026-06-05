/// Minimal compile-time interface for NAVI `lending_core`. Only the public types and signatures the
/// SAM adapter links against are declared; bodies are unreachable (`abort`), since at publish the
/// linkage resolves to NAVI's real on-chain package.
module lending_core::account;

public struct AccountCap has key, store {
    id: UID,
    owner: address,
}

public fun account_owner(cap: &AccountCap): address {
    cap.owner
}
