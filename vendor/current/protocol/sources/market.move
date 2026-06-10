module protocol::market;

use std::type_name::TypeName;
use math::float::Decimal;
use protocol::obligation::Obligation;

public struct Market<phantom MarketType> has key, store {
    id: UID,
}

/// cToken -> underlying exchange rate for `coin_type` (rises as supply interest accrues).
public fun exchange_rate<MarketType>(_market: &Market<MarketType>, _coin_type: TypeName): Decimal {
    abort 0
}

/// Borrow an obligation by id for reading its cToken balances.
public fun borrow_obligation<MarketType>(_market: &Market<MarketType>, _obligation_id: ID): &Obligation<MarketType> {
    abort 0
}
