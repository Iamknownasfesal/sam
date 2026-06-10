module protocol::enter_market;

use protocol::app::ProtocolApp;
use protocol::market::Market;
use protocol::obligation::ObligationOwnerCap;

/// Open a fresh obligation under the market and return its owner cap.
public fun enter_market_return<MarketType>(
    _app: &ProtocolApp,
    _market: &mut Market<MarketType>,
    _ctx: &mut TxContext,
): ObligationOwnerCap {
    abort 0
}
