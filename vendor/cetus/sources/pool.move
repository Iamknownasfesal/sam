module cetus_clmm::pool;

use cetus_clmm::config::GlobalConfig;
use sui::balance::Balance;
use sui::clock::Clock;

public struct Pool<phantom CoinTypeA, phantom CoinTypeB> has key, store {
    id: UID,
}

/// Hot-potato receipt (no abilities) returned by `flash_swap`, consumed by `repay_flash_swap`.
public struct FlashSwapReceipt<phantom CoinTypeA, phantom CoinTypeB> {
    pool_id: ID,
}

public fun flash_swap<CoinTypeA, CoinTypeB>(
    _config: &GlobalConfig,
    _pool: &mut Pool<CoinTypeA, CoinTypeB>,
    _a2b: bool,
    _by_amount_in: bool,
    _amount: u64,
    _sqrt_price_limit: u128,
    _clock: &Clock,
): (Balance<CoinTypeA>, Balance<CoinTypeB>, FlashSwapReceipt<CoinTypeA, CoinTypeB>) {
    abort 0
}

public fun repay_flash_swap<CoinTypeA, CoinTypeB>(
    _config: &GlobalConfig,
    _pool: &mut Pool<CoinTypeA, CoinTypeB>,
    _coin_a: Balance<CoinTypeA>,
    _coin_b: Balance<CoinTypeB>,
    _receipt: FlashSwapReceipt<CoinTypeA, CoinTypeB>,
) {
    abort 0
}

public fun swap_pay_amount<CoinTypeA, CoinTypeB>(_receipt: &FlashSwapReceipt<CoinTypeA, CoinTypeB>): u64 {
    abort 0
}
