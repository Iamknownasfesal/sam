module lending_core::incentive_v3;

use lending_core::account::AccountCap;
use lending_core::incentive_v2::Incentive as IncentiveV2;
use lending_core::pool::Pool;
use lending_core::storage::Storage;
use oracle::oracle::PriceOracle;
use std::ascii::String;
use sui::balance::Balance;
use sui::clock::Clock;
use sui::coin::Coin;
use sui_system::sui_system::SuiSystemState;

public struct Incentive has key, store {
    id: UID,
}

/// Shared object holding the undistributed balance of one reward coin type. Claims are paid out of it.
public struct RewardFund<phantom T> has key, store {
    id: UID,
}

public fun deposit_with_account_cap<CoinType>(
    _clock: &Clock,
    _storage: &mut Storage,
    _pool: &mut Pool<CoinType>,
    _asset: u8,
    _deposit_coin: Coin<CoinType>,
    _incentive_v2: &mut IncentiveV2,
    _incentive_v3: &mut Incentive,
    _account_cap: &AccountCap,
) {
    abort 0
}

public fun withdraw_with_account_cap<CoinType>(
    _clock: &Clock,
    _oracle: &PriceOracle,
    _storage: &mut Storage,
    _pool: &mut Pool<CoinType>,
    _asset: u8,
    _amount: u64,
    _incentive_v2: &mut IncentiveV2,
    _incentive_v3: &mut Incentive,
    _account_cap: &AccountCap,
): Balance<CoinType> {
    abort 0
}

/// Staked-pool (e.g. SUI) variant: unstakes via the pool manager, so it needs the system state.
public fun withdraw_with_account_cap_v2<CoinType>(
    _clock: &Clock,
    _oracle: &PriceOracle,
    _storage: &mut Storage,
    _pool: &mut Pool<CoinType>,
    _asset: u8,
    _amount: u64,
    _incentive_v2: &mut IncentiveV2,
    _incentive_v3: &mut Incentive,
    _account_cap: &AccountCap,
    _system_state: &mut SuiSystemState,
    _ctx: &mut TxContext,
): Balance<CoinType> {
    abort 0
}

/// Claim accrued rewards of coin type `T` for the account behind `account_cap`. `asset_coin_types` and
/// `rule_ids` are parallel: each pair selects one (supplied asset, reward rule) emission to settle.
public fun claim_reward_with_account_cap<T>(
    _clock: &Clock,
    _incentive: &mut Incentive,
    _storage: &mut Storage,
    _reward_fund: &mut RewardFund<T>,
    _asset_coin_types: vector<String>,
    _rule_ids: vector<address>,
    _account_cap: &AccountCap,
): Balance<T> {
    abort 0
}
