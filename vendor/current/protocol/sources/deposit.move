module protocol::deposit;

use sui::clock::Clock;
use sui::coin::Coin;
use protocol::app::ProtocolApp;
use protocol::market::Market;
use protocol::obligation::ObligationOwnerCap;

/// Supply `coin` of `CoinType` into the obligation; mints appreciating cTokens internally.
public fun deposit<MarketType, CoinType>(
    _app: &ProtocolApp,
    _market: &mut Market<MarketType>,
    _obligation_owner_cap: &ObligationOwnerCap,
    _coin: Coin<CoinType>,
    _clock: &Clock,
    _ctx: &TxContext,
) {
    abort 0
}
