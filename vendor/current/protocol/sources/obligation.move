module protocol::obligation;

use std::type_name::TypeName;

/// Proof of ownership for an obligation, held by the adapter.
public struct ObligationOwnerCap has key, store {
    id: UID,
}

/// The position inside a market (opaque to the adapter; read via accessors).
public struct Obligation<phantom MarketType> has key, store {
    id: UID,
}

/// The obligation id this cap owns.
public fun id(_cap: &ObligationOwnerCap): ID {
    abort 0
}

/// The cToken amount this obligation holds for `coin_type` (shares; multiply by the market exchange rate
/// for the underlying value).
public fun ctoken_amount_by_coin<MarketType>(_obligation: &Obligation<MarketType>, _coin_type: TypeName): u64 {
    abort 0
}
