module protocol::withdraw;

use sui::clock::Clock;
use sui::coin::Coin;
use x_oracle::x_oracle::XOracle;
use protocol::app::ProtocolApp;
use protocol::coin_decimals_registry::CoinDecimalsRegistry;
use protocol::market::Market;
use protocol::obligation::ObligationOwnerCap;

/// Redeem `amount` of `CoinType` underlying from the obligation. Requires a refreshed `XOracle`.
public fun withdraw_as_coin<MarketType, CoinType>(
    _app: &ProtocolApp,
    _market: &mut Market<MarketType>,
    _obligation_owner_cap: &ObligationOwnerCap,
    _coin_decimals_registry: &CoinDecimalsRegistry,
    _amount: u64,
    _x_oracle: &XOracle,
    _clock: &Clock,
    _ctx: &mut TxContext,
): Coin<CoinType> {
    abort 0
}
