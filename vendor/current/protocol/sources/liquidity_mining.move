module protocol::liquidity_mining;

use sui::clock::Clock;
use sui::coin::Coin;
use protocol::app::ProtocolApp;
use protocol::market::Market;
use protocol::obligation::ObligationOwnerCap;

/// Claim a liquidity-mining reward stream as a coin (`reward_type` selects deposit/borrow side,
/// `reward_index` the slot).
#[allow(unused_type_parameter)]
public fun claim_reward_as_coin<MarketType, CoinType, RewardCoinType>(
    _app: &ProtocolApp,
    _market: &mut Market<MarketType>,
    _obligation_owner_cap: &ObligationOwnerCap,
    _reward_type: u8,
    _reward_index: u64,
    _clock: &Clock,
    _ctx: &mut TxContext,
): Coin<RewardCoinType> {
    abort 0
}
