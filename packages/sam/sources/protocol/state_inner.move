// Copyright (c) 2026 Fesal
// SPDX-License-Identifier: LicenseRef-SAM-1.0

/// The vault's inner state and accounting core, reached only through `sam::state` (which holds it as a
/// dynamic object field so the logic can be swapped wholesale at an upgrade). Owns the share/underlying
/// exchange rate, the idle balance, fee accrual, the incentive stream, the protocol registry, and the
/// allocation algorithms that size every withdraw and rebalance request the adapters then settle.
module sam::state_inner;

use interest_math::fixed18::{Self, Fixed18};
use sam::{
    exchange_rate::{Self, ExchangeRate},
    fee_balances::{Self, FeeBalances},
    fee_config::{Self, FeeConfig},
    ptr::{Self, ProtocolRegistry, ProtocolLiquidity, ProtocolRequest},
    rbr::{Self, RebalanceRequest},
    sam_coin_metadata::{Self, SamMetadata},
    sam_coin_treasury::{Self, SamTreasury},
    sam_errors as errors,
    sam_events as events,
    wdr::{Self, WithdrawRequest}
};
use std::{type_name::{Self, TypeName}, u64::min as min_u64};
use sui::{
    balance::{Self, Balance},
    clock::Clock,
    coin::{Self, TreasuryCap, Coin},
    coin_registry::Currency
};

// === Constants ===

/// Default idle buffer: fraction of the vault total kept liquid for instant withdrawals (bps).
const DEFAULT_IDLE_BUFFER_BPS: u64 = 500; // 5%

/// Default cap on a single protocol's total allocation, as a fraction of the managed pool (idle surplus
/// + all deployed funds); enforced on the protocol's rebalance target, not on one move's size (bps).
const DEFAULT_MAX_EXPOSURE_BPS: u64 = 7000; // 70%

/// Default cap on how large a share of a reserve's currently-withdrawable (unborrowed) liquidity a single
/// rebalance may occupy. APR drives the target; this keeps the vault inside the market's exit capacity so
/// it never becomes a position it could not later withdraw. Admin-configurable per vault.
const DEFAULT_MAX_DEPTH_BPS: u64 = 5_000; // 50%

/// Minimum per-protocol deploy (base units). Below this a deposit can mint zero protocol shares and
/// abort (e.g. Scallop `mint_market_coin_too_small`), so such dust is left idle until it grows. This
/// matters at the idle-buffer boundary, where `deployable` can be a handful of atomic units.
const MIN_DEPLOY: u64 = 1_000;

/// Virtual APR floor (Fixed18, 0.5%) added to every protocol in the routing weight. A protocol can only
/// learn its real APR by holding a position over time, but a fresh adapter starts at zero, and a pure
/// APR-weighted target gives a zero-APR protocol zero allocation once the others have learned theirs, so
/// it would stay locked out forever. The floor gives every protocol a small exploratory share so an
/// unmeasured one always gets seeded and can learn; once its real APR is known the floor is negligible.
/// It also makes the all-zero (fresh-vault) case an even split, so no separate branch is needed.
const BOOTSTRAP_APR_FLOOR: u256 = 5_000_000_000_000_000;

// === Structs ===

public struct SamStateV1<phantom CoinIn, phantom SamCoin> has key, store {
    id: UID,
    paused: bool,
    decimals: u8,
    balance: Balance<CoinIn>,
    deployed_liquidity: Fixed18,
    exchange_rate: ExchangeRate,
    fees: FeeBalances<CoinIn>,
    fee_config: FeeConfig,
    allocation_config: AllocationConfig,
    incentive: IncentiveStream<CoinIn>,
    registry: ProtocolRegistry,
    treasury: SamTreasury<SamCoin>,
    metadata: SamMetadata,
}

/// Allocation parameters for the rebalancer, in basis points. `idle_buffer_bps` is the fraction of the
/// vault kept liquid for instant withdrawals; `max_exposure_bps` caps how much of a single rebalance may
/// go into one protocol; `max_depth_bps` caps a protocol's target at that fraction of the reserve's
/// currently-withdrawable (unborrowed) liquidity.
public struct AllocationConfig has copy, drop, store {
    idle_buffer_bps: u64,
    max_exposure_bps: u64,
    max_depth_bps: u64,
}

/// An incentive denominated in the vault's `CoinIn` that vests into the vault linearly over time. The
/// unreleased `reserve` is held off the books (not part of `total_coin_in`, so it is not withdrawable);
/// `total - released` of it vests between `start_ms` and `end_ms` and is folded into earnings as it does.
public struct IncentiveStream<phantom CoinIn> has store {
    reserve: Balance<CoinIn>,
    total: u64,
    released: u64,
    start_ms: u64,
    end_ms: u64,
}

// === Package Functions ===

public(package) fun new<CoinIn, SamCoin>(
    treasury_cap: TreasuryCap<SamCoin>,
    currency: &Currency<SamCoin>,
    ctx: &mut TxContext,
): SamStateV1<CoinIn, SamCoin> {
    let state = SamStateV1<CoinIn, SamCoin> {
        id: object::new(ctx),
        paused: false,
        decimals: currency.decimals(),
        balance: balance::zero(),
        deployed_liquidity: fixed18::zero(),
        exchange_rate: exchange_rate::empty(),
        fee_config: fee_config::new(),
        fees: fee_balances::new(),
        allocation_config: AllocationConfig {
            idle_buffer_bps: DEFAULT_IDLE_BUFFER_BPS,
            max_exposure_bps: DEFAULT_MAX_EXPOSURE_BPS,
            max_depth_bps: DEFAULT_MAX_DEPTH_BPS,
        },
        incentive: IncentiveStream {
            reserve: balance::zero(),
            total: 0,
            released: 0,
            start_ms: 0,
            end_ms: 0,
        },
        registry: ptr::new(),
        treasury: sam_coin_treasury::new(treasury_cap),
        metadata: sam_coin_metadata::new(currency),
    };

    events::new_state<CoinIn, SamCoin>(
        state.id.to_inner(),
        currency.decimals(),
        currency.name(),
        currency.symbol(),
    );

    state
}

public(package) fun deposit<CoinIn, SamCoin>(
    state: &mut SamStateV1<CoinIn, SamCoin>,
    coin_in: Coin<CoinIn>,
    ctx: &mut TxContext,
): Coin<SamCoin> {
    assert!(!state.paused, errors::protocol_paused!());
    assert!(coin_in.value() > 0, errors::zero_coin_value!());

    let mut coin_balance = coin::into_balance(coin_in);
    let mut coin_value = coin_balance.value();
    let fee = state.fee_config.deposit().calc_up(coin_value);
    if (fee > 0) {
        state.fees.add_deposit(coin_balance.split(fee));
        coin_value = coin_value - fee;
    };

    state.balance.join(coin_balance);

    let sam_amount = state.exchange_rate.add_coin_in_down(coin_value);

    // Reject deposits too small to mint a share (would otherwise round to 0 shares and donate the
    // deposit to existing holders). Reverts cleanly, undoing the accounting above.
    assert!(sam_amount > 0, errors::zero_shares_minted!());

    events::deposit<CoinIn, SamCoin>(fee, coin_value, sam_amount, ctx.sender());

    state.treasury.inner_mut().mint(sam_amount, ctx)
}

/// Returns the idle-served balance, the withdraw requests that settle the user's redemption through the
/// adapters, and a set of reclaim requests (source -> idle) that top the idle buffer back up when this
/// withdraw had to drain idle. The reclaims settle through `reclaim_from_protocol`, which always credits
/// idle and never the caller, so the top-up cannot be redirected.
public(package) fun withdraw<CoinIn, SamCoin>(
    state: &mut SamStateV1<CoinIn, SamCoin>,
    sam_coin: Coin<SamCoin>,
    liquidity: vector<ProtocolLiquidity>,
    ctx: &TxContext,
): (
    Balance<CoinIn>,
    vector<WithdrawRequest<CoinIn, SamCoin>>,
    vector<RebalanceRequest<CoinIn, SamCoin>>,
) {
    assert!(!state.paused, errors::protocol_paused!());
    assert!(sam_coin.value() > 0, errors::zero_coin_value!());

    let sam_value = sam_coin.value();

    let coin_in_amount = state.exchange_rate.sub_sam_down(sam_value);

    state.treasury.inner_mut().burn(sam_coin);

    let balance = state.balance.value();
    let idle_served = min_u64(coin_in_amount, balance);

    let mut coin_in_balance = state.balance.split(idle_served);

    let decimals = state.decimals;

    let fee = state.fee_config.withdraw().calc_up(coin_in_balance.value());
    if (fee > 0) {
        state.fees.add_withdraw(coin_in_balance.split(fee));
    };

    if (coin_in_amount <= balance) {
        events::withdraw<CoinIn, SamCoin>(
            fee,
            sam_value,
            coin_in_amount,
            ctx.sender(),
            vector[],
            vector[],
            idle_served,
        );

        return (coin_in_balance, vector[], vector[])
    };

    let n = liquidity.length();
    let mut total_weight = fixed18::zero();
    let mut weights = vector[];
    // Each protocol's withdrawable liquidity in base units, converted once and reused by every pass.
    // Their u64 sum is also the clamp bound below, so the bound and the per-pass capacities can never
    // disagree (and the separate Fixed18 fold it replaces would only cost gas).
    let mut avail_u64 = vector[];
    let mut available_total = 0u128;

    liquidity.do_ref!(|protocol_liquidity| {
        let available = protocol_liquidity.available_liquidity();
        let available_units = available.to_u64_up(decimals);
        avail_u64.push_back(available_units);
        available_total = available_total + (available_units as u128);

        // Weight = available / apr (drain liquid, low-yield positions first). The normalization by the
        // liquidity total cancels in `share` below, so dividing by it here would only cost gas. An empty
        // protocol weighs zero (div_up(0, apr) is always zero), so skip its u256 mul_div outright.
        let combined_weight = if (available_units == 0) {
            fixed18::zero()
        } else {
            let apr = protocol_liquidity.apr();
            let apr = if (apr == fixed18::zero()) fixed18::one() else apr;
            available.div_up(apr)
        };
        total_weight = total_weight.add(combined_weight);
        weights.push_back(combined_weight);
    });

    let mut remaining = coin_in_amount - balance;

    // Absorb sub-unit rounding drift between the exchange-rate accounting and the protocols' actual
    // holdings: cap the protocol-sourced amount at what is actually available so accumulated rounding
    // can never brick the final withdrawal. A genuine liquidity shortfall (far beyond rounding dust)
    // still aborts. When the tolerance fires, the withdrawing user absorbs the clamped difference
    // (up to ~0.001% + 100 base units) — their shares were already burned for the full amount.
    if ((remaining as u128) > available_total) {
        // Fits: it is strictly below `remaining`, a u64.
        let available_total = available_total as u64;
        assert!(
            remaining - available_total <= remaining / 100_000 + 100,
            errors::insufficient_liquidity!(),
        );
        remaining = available_total;

        // The whole shortfall was rounding dust against empty protocols: nothing to source, and the
        // weight math below would divide by a zero total. Settle with the idle-served part alone.
        if (remaining == 0) {
            events::withdraw<CoinIn, SamCoin>(
                fee,
                sam_value,
                coin_in_amount,
                ctx.sender(),
                vector[],
                vector[],
                idle_served,
            );

            return (coin_in_balance, vector[], vector[])
        };
    };

    let mut amounts = vector[];

    // Pass 1: assign each protocol its APR/liquidity-weighted share of the full protocol-sourced
    // amount, capped by what it can actually give (its available liquidity) and by the running
    // remainder so we never over-withdraw.
    let need = fixed18::u64_to_fixed18(remaining, decimals);
    let mut i = 0;
    while (i < n) {
        let available = *avail_u64.borrow(i);
        // Once the remainder is exhausted, or for an empty protocol, the take is zero regardless of the
        // weighted share — skip the three u256 mul_divs that would only be clamped back to zero.
        let take = if (remaining == 0 || available == 0) {
            0
        } else {
            let share = (*weights.borrow(i)).div_up(total_weight);
            let want = share.mul_up(need).to_u64_up(decimals);
            min_u64(min_u64(want, available), remaining)
        };
        amounts.push_back(take);
        remaining = remaining - take;
        i = i + 1;
    };

    // Pass 2: a protocol whose weighted share exceeded its available liquidity leaves a shortfall;
    // fill it greedily from any protocol with spare capacity. Total available is guaranteed (above)
    // to cover the withdrawal, so this always drives `remaining` to zero.
    i = 0;
    while (i < n && remaining > 0) {
        let spare = *avail_u64.borrow(i) - *amounts.borrow(i);
        let take = min_u64(spare, remaining);
        *amounts.borrow_mut(i) = *amounts.borrow(i) + take;
        remaining = remaining - take;
        i = i + 1;
    };

    assert!(remaining == 0, errors::insufficient_liquidity!());

    // Withdraw requests that settle the user's redemption; the event vectors are built in the same
    // pass instead of re-walking the requests afterwards.
    let mut requests = vector[];
    let mut ev_protocols = vector[];
    let mut ev_amounts = vector[];
    i = 0;
    while (i < n) {
        let amt = *amounts.borrow(i);
        if (amt > 0) {
            let witness = liquidity.borrow(i).witness_type_name();
            requests.push_back(wdr::new<CoinIn, SamCoin>(amt, witness));
            ev_protocols.push_back(witness);
            ev_amounts.push_back(amt);
        };
        i = i + 1;
    };

    let buffer = state.idle_buffer_target();
    let mut reclaims = vector[];
    let mut topped = 0;
    i = 0;
    // Once the unfilled buffer demand drops below MIN_DEPLOY no later protocol can contribute a
    // reclaim above the dust floor either, so stop scanning instead of walking the tail for nothing.
    while (i < n && buffer - topped >= MIN_DEPLOY) {
        let leftover = *avail_u64.borrow(i) - *amounts.borrow(i);
        let take = min_u64(leftover, buffer - topped);
        if (take >= MIN_DEPLOY) {
            reclaims.push_back(
                rbr::new<CoinIn, SamCoin>(
                    take,
                    option::some(liquidity.borrow(i).witness_type_name()),
                    option::none(),
                ),
            );
            topped = topped + take;
        };
        i = i + 1;
    };

    events::withdraw<CoinIn, SamCoin>(
        fee,
        sam_value,
        coin_in_amount,
        ctx.sender(),
        ev_protocols,
        ev_amounts,
        idle_served,
    );

    (coin_in_balance, requests, reclaims)
}

public(package) fun rebalance<CoinIn, SamCoin>(
    state: &mut SamStateV1<CoinIn, SamCoin>,
    from_protocols: vector<Option<TypeName>>,
    to_protocols: vector<Option<TypeName>>,
    amounts: vector<u64>,
    ctx: &TxContext,
): vector<RebalanceRequest<CoinIn, SamCoin>> {
    assert!(!state.paused, errors::protocol_paused!());

    let n = from_protocols.length();

    assert!(
        n == to_protocols.length() && n == amounts.length(),
        errors::vector_length_mismatch!(),
    );

    let registry = &state.registry;
    let mut requests = vector[];
    let decimals = state.decimals;

    let mut i = 0;

    while (i < n) {
        let from_protocol = *from_protocols.borrow(i);
        let to_protocol = *to_protocols.borrow(i);
        let amount = *amounts.borrow(i);

        assert!(amount > 0, errors::zero_coin_value!());
        // A same-source-and-sink move (including idle -> idle) moves nothing but still pays the
        // protocol's withdraw/deposit rounding, so reject it outright.
        assert!(from_protocol != to_protocol, errors::rebalance_same_protocol!());

        if (from_protocol.is_some()) {
            assert!(
                registry.contains_type_name(*from_protocol.borrow()),
                errors::rebalance_witness_mismatch!(),
            );
        };

        if (to_protocol.is_some()) {
            assert!(
                registry.contains_type_name(*to_protocol.borrow()),
                errors::rebalance_witness_mismatch!(),
            );
        };

        let mut request = rbr::new<CoinIn, SamCoin>(amount, from_protocol, to_protocol);

        if (from_protocol.is_none()) {
            state.deployed_liquidity =
                state.deployed_liquidity.add(fixed18::u64_to_fixed18(amount, decimals));

            request.fill_idle(state.balance.split(amount));
        };

        requests.push_back(request);

        i = i + 1;
    };

    events::rebalance<CoinIn, SamCoin>(
        from_protocols,
        to_protocols,
        amounts,
        ctx.sender(),
    );

    requests
}

// === Optimal auto-rebalance (weighted by learned APR) ===

/// Distributes the deployable idle balance across the registered protocols, weighted purely by their
/// learned APR (chase the best yield). A protocol's depth is used ONLY as a withdrawability cap, never
/// as a weight, so a big-but-low-yield pool no longer attracts funds just for being big. Each move is
/// also capped at MAX_EXPOSURE_BPS of the deployable amount for diversification, and an idle buffer of
/// IDLE_BUFFER_BPS of the vault total is always kept liquid for instant withdrawals. Falls back to an
/// even split when no APR has been learned yet. Computed entirely on-chain.
/// Permissionless full rebalance toward the APR-weighted target. Unlike a deploy-only pass, this both
/// deploys idle AND moves already-deployed liquidity: it computes each protocol's target share of the
/// whole pool (idle - buffer + currently deployed), then funds every under-target protocol from idle
/// first and from over-target protocols second, emitting `idle -> sink` deploys and direct `source ->
/// sink` moves. Moves never touch idle (so they don't depend on reclaimed funds being available mid-call)
/// and are bounded by each source's withdrawable `available_liquidity`, so an illiquid protocol simply
/// contributes less rather than aborting. Anyone may call it; the allocation is computed on-chain from the
/// protocols' own learned APRs, so no caller or admin decides it. `liquidity` is the per-protocol snapshot
/// from the approval cycle (deployed + apr per protocol).
public(package) fun rebalance_optimal<CoinIn, SamCoin>(
    state: &mut SamStateV1<CoinIn, SamCoin>,
    liquidity: &vector<ProtocolLiquidity>,
    ctx: &TxContext,
): vector<RebalanceRequest<CoinIn, SamCoin>> {
    assert!(!state.paused, errors::protocol_paused!());

    let mut requests = vector[];
    let n = liquidity.length();
    if (n == 0) return requests;

    let decimals = state.decimals;
    let (_, max_exposure_bps, max_depth_bps) = get_allocation_config(state);

    // Per-protocol current deployed (withdrawable) and total learned APR.
    let mut current = vector[];
    let mut total_current = 0;
    // Weight each protocol by its APR plus a small floor, so an unmeasured (zero-APR) protocol still gets
    // a share; `total_apr` is the floored total (sum of apr + floor over all protocols).
    let floor = fixed18::from_raw_u256(BOOTSTRAP_APR_FLOOR);
    let mut total_apr = fixed18::zero();
    liquidity.do_ref!(|pl| {
        let cur = pl.available_liquidity().to_u64(decimals);
        current.push_back(cur);
        total_current = total_current + cur;
        total_apr = total_apr.add(pl.apr()).add(floor);
    });

    // Idle is treated as a node with target = buffer: the pool spread across protocols is everything
    // above the buffer (idle surplus + all deployed). When idle < buffer the pool shrinks below the
    // deployed total, so the net is a reclaim from protocols back into idle to refill the buffer.
    let idle = state.balance.value();
    let total = idle + total_current;
    let buffer = state.idle_buffer_target();
    let pool = if (total > buffer) total - buffer else 0;
    // pool == 0 with nothing deployed (fresh/empty vault poke) genuinely has nothing to do. With funds
    // still deployed, fall through: every target computes to zero, the deploy loops no-op, and the
    // trailing idle-refill loop reclaims whatever is still withdrawable back into idle — the behavior a
    // full de-risk (idle_buffer_bps = 10_000) or an over-buffer drift is supposed to produce.
    if (pool == 0 && total_current == 0) return requests;

    // Idle available to deploy this round (only the surplus above the buffer).
    let idle_left_init = if (idle > buffer) idle - buffer else 0;
    let pool_fixed18 = fixed18::u64_to_fixed18(pool, decimals);
    // The diversification cap only makes sense with more than one protocol; with a single registered
    // protocol it would otherwise strand (1 - max_exposure) of the pool as idle forever.
    let max_per = if (n <= 1) {
        pool
    } else {
        bps_share(pool, max_exposure_bps)
    };

    // Target per protocol (APR-weighted, capped) and remaining releasable supply of over-target ones.
    let mut target = vector[];
    let mut supply = vector[];
    let mut i = 0;
    while (i < n) {
        let pl = liquidity.borrow(i);
        // Floored APR weight: (apr + floor) / total. The floor guarantees a nonzero share for an
        // unmeasured protocol, and makes the all-zero case an even split (floor / n*floor = 1/n).
        let want = pl.apr().add(floor).div_down(total_apr).mul_down(pool_fixed18).to_u64(decimals);
        // The want can still round to zero on a tiny pool, so the target is zero regardless of the depth
        // cap; skip its Fixed18 conversion. Otherwise cap the target at a fraction of this reserve's own
        // depth, so a high-APR but shallow market can't be over-allocated into a position it couldn't exit.
        let t = if (want == 0) {
            0
        } else {
            let depth_cap = bps_share(pl.depth().to_u64(decimals), max_depth_bps);
            min_u64(min_u64(want, max_per), depth_cap)
        };
        target.push_back(t);
        let cur = *current.borrow(i);
        supply.push_back(if (cur > t) cur - t else 0);
        i = i + 1;
    };

    let mut ev_from = vector[];
    let mut ev_to = vector[];
    let mut ev_amounts = vector[];
    let mut idle_left = idle_left_init;
    // Sum the idle actually deployed and fold it into deployed_liquidity once at the end: nothing in the
    // loop reads the counter, and u64_to_fixed18 is exactly distributive over u64 addition for
    // decimals <= 18, so a single conversion of the total is bit-identical to per-sink conversions.
    let mut deployed_from_idle = 0;

    // For each under-target protocol, fund its deficit from idle first, then from over-target protocols.
    let mut s = 0;
    while (s < n) {
        let cur = *current.borrow(s);
        let t = *target.borrow(s);
        if (t > cur) {
            let sink = liquidity.borrow(s).witness_type_name();
            let mut demand = t - cur;

            // Deploy idle into the sink (sub-mint dust is skipped to avoid mint aborts).
            let from_idle = min_u64(demand, idle_left);
            if (from_idle >= MIN_DEPLOY) {
                let mut req = rbr::new<CoinIn, SamCoin>(from_idle, option::none(), option::some(sink));
                req.fill_idle(state.balance.split(from_idle));
                requests.push_back(req);
                ev_from.push_back(option::none());
                ev_to.push_back(option::some(sink));
                ev_amounts.push_back(from_idle);
                idle_left = idle_left - from_idle;
                demand = demand - from_idle;
                deployed_from_idle = deployed_from_idle + from_idle;
            };

            // Move the rest directly from over-target protocols (source -> sink; idle untouched).
            let mut src = 0;
            while (src < n && demand >= MIN_DEPLOY) {
                let sup = *supply.borrow(src);
                if (src != s && sup >= MIN_DEPLOY) {
                    let move_amt = min_u64(demand, sup);
                    let source = liquidity.borrow(src).witness_type_name();
                    requests.push_back(
                        rbr::new<CoinIn, SamCoin>(move_amt, option::some(source), option::some(sink)),
                    );
                    ev_from.push_back(option::some(source));
                    ev_to.push_back(option::some(sink));
                    ev_amounts.push_back(move_amt);
                    *supply.borrow_mut(src) = sup - move_amt;
                    demand = demand - move_amt;
                };
                src = src + 1;
            };
        };
        s = s + 1;
    };

    // Refill the idle buffer: when idle is below it, reclaim the leftover over-target supply back into
    // idle (source -> idle). Capped at the shortfall, so idle is topped up to the buffer and no more.
    let mut idle_demand = if (idle < buffer) buffer - idle else 0;
    let mut src = 0;
    while (src < n && idle_demand >= MIN_DEPLOY) {
        let sup = *supply.borrow(src);
        if (sup >= MIN_DEPLOY) {
            let amount = min_u64(idle_demand, sup);
            let source = liquidity.borrow(src).witness_type_name();
            requests.push_back(
                rbr::new<CoinIn, SamCoin>(amount, option::some(source), option::none()),
            );
            ev_from.push_back(option::some(source));
            ev_to.push_back(option::none());
            ev_amounts.push_back(amount);
            *supply.borrow_mut(src) = sup - amount;
            idle_demand = idle_demand - amount;
        };
        src = src + 1;
    };

    if (deployed_from_idle > 0) {
        state.deployed_liquidity =
            state.deployed_liquidity.add(fixed18::u64_to_fixed18(deployed_from_idle, decimals));
    };

    // An on-target pass produces no requests (the common case for every deposit_and_rebalance and
    // keeper poke between drifts); skip the event so it does not pollute the indexed activity feed.
    if (!ev_amounts.is_empty()) {
        events::rebalance<CoinIn, SamCoin>(ev_from, ev_to, ev_amounts, ctx.sender());
    };

    requests
}

public(package) fun allocate_to_protocol<CoinIn, SamCoin, ToWitness: drop>(
    state: &SamStateV1<CoinIn, SamCoin>,
    request: RebalanceRequest<CoinIn, SamCoin>,
    to_witness: ToWitness,
): Balance<CoinIn> {
    assert!(!state.paused, errors::protocol_paused!());

    request.consume(to_witness)
}

public(package) fun reclaim_from_protocol<CoinIn, SamCoin>(
    state: &mut SamStateV1<CoinIn, SamCoin>,
    request: RebalanceRequest<CoinIn, SamCoin>,
) {
    assert!(!state.paused, errors::protocol_paused!());

    // Settle the counters against the amount actually reclaimed (zero for an unfilled request), keeping
    // them tied to real fund movement rather than the requested amount.
    let reclaimed = request.consume_idle();
    state.deployed_liquidity =
        state.deployed_liquidity.sub(fixed18::u64_to_fixed18(reclaimed.value(), state.decimals));
    state.balance.join(reclaimed);
}

/// `bps` of `value`, rounded down (widened through u128 so the product cannot overflow).
fun bps_share(value: u64, bps: u64): u64 {
    (((value as u128) * (bps as u128)) / 10_000) as u64
}

/// The idle-buffer target in base units: `idle_buffer_bps` of the vault total. The vault total is read
/// from the exchange rate's `coin_in` — the single source of truth for total underlying (it tracks the
/// identical value a separate `total_coin_in` field used to duplicate on every deposit/withdraw/fold).
fun idle_buffer_target<CoinIn, SamCoin>(state: &SamStateV1<CoinIn, SamCoin>): u64 {
    bps_share(state.exchange_rate.coin_in(), state.allocation_config.idle_buffer_bps)
}

/// Fold harvested or vested `CoinIn` into the vault: lift the exchange rate, join the balance, and update
/// `total_coin_in`. `fee` is the protocol fee already taken from the source; it is only reported
/// in the event. With no shares outstanding, lifting the rate would let the next depositor capture the
/// earnings 1:1 for free, so they are routed to the protocol fee balance instead.
fun fold_earnings<CoinIn, SamCoin>(
    state: &mut SamStateV1<CoinIn, SamCoin>,
    earnings: Balance<CoinIn>,
    fee: u64,
) {
    let value = earnings.value();
    // Nothing earned this cycle (the common case for every deposit/withdraw between harvests): skip the
    // accounting and the event.
    if (value == 0 && fee == 0) {
        earnings.destroy_zero();
        return
    };
    if (state.exchange_rate.sam() == 0) {
        state.fees.add_protocol(earnings);
        events::earnings<CoinIn, SamCoin>(fee + value, 0);
        return
    };

    state.exchange_rate.add_earnings(value);
    state.balance.join(earnings);
    events::earnings<CoinIn, SamCoin>(fee, value);
}

public(package) fun consume_protocol_earnings<CoinIn, SamCoin>(
    state: &mut SamStateV1<CoinIn, SamCoin>,
    ptr: ProtocolRequest<CoinIn>,
): vector<ProtocolLiquidity> {
    let (mut earnings, approvals) = state.registry.consume(ptr);

    let earnings_fee = state.fee_config.protocol().calc_up(earnings.value());
    // Guard the split: between harvests (the hot path of every user action) earnings and the fee are
    // zero, and an unconditional split(0)+join is wasted work — matching the deposit/withdraw fee sites.
    if (earnings_fee > 0) {
        state.fees.add_protocol(earnings.split(earnings_fee));
    };
    state.fold_earnings(earnings, earnings_fee);

    approvals
}

/// Fund the incentive stream so its full reserve vests linearly over `duration_ms` from now. Vests any
/// amount already pending on an existing stream first, then restarts the schedule over `duration_ms` with
/// the combined leftover and new funds. `incentive` is the coin to vest; `duration_ms = 0` vests at once.
public(package) fun add_incentive<CoinIn, SamCoin>(
    state: &mut SamStateV1<CoinIn, SamCoin>,
    incentive: Balance<CoinIn>,
    duration_ms: u64,
    clock: &Clock,
) {
    assert!(incentive.value() > 0, errors::zero_coin_value!());
    accrue_incentive(state, clock);

    let now = clock.timestamp_ms();
    state.incentive.reserve.join(incentive);
    state.incentive.total = state.incentive.reserve.value();
    state.incentive.released = 0;
    state.incentive.start_ms = now;
    state.incentive.end_ms = now + duration_ms;
}

/// Fold the amount of the incentive stream that has vested since the last call into the vault's earnings.
/// Takes no protocol fee. Idempotent: vesting nothing is a no-op.
public(package) fun accrue_incentive<CoinIn, SamCoin>(
    state: &mut SamStateV1<CoinIn, SamCoin>,
    clock: &Clock,
) {
    let now = clock.timestamp_ms();
    let total = state.incentive.total;
    let released = state.incentive.released;
    let start = state.incentive.start_ms;
    let end = state.incentive.end_ms;

    let target = if (now >= end) {
        total
    } else if (now <= start) {
        0
    } else {
        ((total as u128) * ((now - start) as u128) / ((end - start) as u128)) as u64
    };
    if (target <= released) return;

    state.incentive.released = target;
    let drip = state.incentive.reserve.split(target - released);
    state.fold_earnings(drip, 0);
}

public(package) fun consume_withdraw<CoinIn, SamCoin>(
    state: &mut SamStateV1<CoinIn, SamCoin>,
    request: WithdrawRequest<CoinIn, SamCoin>,
    ctx: &TxContext,
): Balance<CoinIn> {
    assert!(!state.paused, errors::protocol_paused!());

    let (mut coin_in, witness) = request.consume();
    let gross = coin_in.value();

    // Settle deployed_liquidity against the gross amount the protocol actually returned (before fee),
    // tying the counter to real movement rather than the requested amount.
    state.deployed_liquidity =
        state.deployed_liquidity.sub(fixed18::u64_to_fixed18(gross, state.decimals));

    let fee = state.fee_config.withdraw().calc_up(gross);
    if (fee > 0) {
        state.fees.add_withdraw(coin_in.split(fee));
    };

    events::protocol_withdraw<CoinIn, SamCoin>(
        fee,
        coin_in.value(),
        ctx.sender(),
        witness,
        gross,
    );

    coin_in
}

public(package) fun approve_protocol_request<Witness: drop, CoinIn, SamCoin>(
    state: &mut SamStateV1<CoinIn, SamCoin>,
    ptr: &mut ProtocolRequest<CoinIn>,
    available: Fixed18,
    depth: Fixed18,
    apr: Fixed18,
    earnings: Balance<CoinIn>,
    witness: Witness,
) {
    state.registry.approve_request(ptr, witness, available, depth, apr, earnings)
}

// === View Functions ===

/// The `CoinIn` decimals, cached at vault creation.
public(package) fun decimals<CoinIn, SamCoin>(state: &SamStateV1<CoinIn, SamCoin>): u8 {
    state.decimals
}

/// The configured `(idle_buffer_bps, max_exposure_bps, max_depth_bps)` allocation parameters.
public(package) fun get_allocation_config<CoinIn, SamCoin>(
    state: &SamStateV1<CoinIn, SamCoin>,
): (u64, u64, u64) {
    (
        state.allocation_config.idle_buffer_bps,
        state.allocation_config.max_exposure_bps,
        state.allocation_config.max_depth_bps,
    )
}

public(package) fun paused<CoinIn, SamCoin>(state: &SamStateV1<CoinIn, SamCoin>): bool {
    state.paused
}

public(package) fun balance<CoinIn, SamCoin>(state: &SamStateV1<CoinIn, SamCoin>): u64 {
    state.balance.value()
}

public(package) fun total_coin_in<CoinIn, SamCoin>(state: &SamStateV1<CoinIn, SamCoin>): u64 {
    state.exchange_rate.coin_in()
}

public(package) fun deployed_liquidity<CoinIn, SamCoin>(
    state: &SamStateV1<CoinIn, SamCoin>,
): Fixed18 {
    state.deployed_liquidity
}

/// The idle balance as Fixed18. Derived from `balance` on demand — the u64 -> Fixed18 conversion is
/// exact for any decimals <= 18, so a tracked field would be a duplicate of `balance` that every
/// deposit/withdraw/rebalance pays to keep in sync.
public(package) fun available_liquidity<CoinIn, SamCoin>(
    state: &SamStateV1<CoinIn, SamCoin>,
): Fixed18 {
    fixed18::u64_to_fixed18(state.balance.value(), state.decimals)
}

public(package) fun exchange_rate<CoinIn, SamCoin>(
    state: &SamStateV1<CoinIn, SamCoin>,
): ExchangeRate {
    state.exchange_rate
}

public(package) fun fees<CoinIn, SamCoin>(
    state: &SamStateV1<CoinIn, SamCoin>,
): &FeeBalances<CoinIn> {
    &state.fees
}

public(package) fun fee_config<CoinIn, SamCoin>(state: &SamStateV1<CoinIn, SamCoin>): FeeConfig {
    state.fee_config
}

// === Setter Functions ===

/// Set the allocation parameters. `idle_buffer_bps` is the fraction of the vault kept liquid for instant
/// withdrawals; `max_exposure_bps` is the cap on how much of a single rebalance may go to one protocol;
/// `max_depth_bps` caps a protocol's target at that fraction of its reserve's withdrawable liquidity.
/// All are in basis points and must not exceed 10_000.
public(package) fun set_allocation_config<CoinIn, SamCoin>(
    state: &mut SamStateV1<CoinIn, SamCoin>,
    idle_buffer_bps: u64,
    max_exposure_bps: u64,
    max_depth_bps: u64,
) {
    assert!(
        idle_buffer_bps <= 10_000 && max_exposure_bps <= 10_000 && max_depth_bps <= 10_000,
        errors::invalid_allocation_config!(),
    );
    state.allocation_config = AllocationConfig { idle_buffer_bps, max_exposure_bps, max_depth_bps };
}

public(package) fun set_paused<CoinIn, SamCoin>(
    state: &mut SamStateV1<CoinIn, SamCoin>,
    paused: bool,
) {
    state.paused = paused;
}

public(package) fun update_deposit_fee<CoinIn, SamCoin>(
    state: &mut SamStateV1<CoinIn, SamCoin>,
    new_deposit_fee: u64,
) {
    state.fee_config.set_deposit(new_deposit_fee);
}

public(package) fun update_withdraw_fee<CoinIn, SamCoin>(
    state: &mut SamStateV1<CoinIn, SamCoin>,
    new_withdraw_fee: u64,
) {
    state.fee_config.set_withdraw(new_withdraw_fee);
}

public(package) fun update_protocol_fee<CoinIn, SamCoin>(
    state: &mut SamStateV1<CoinIn, SamCoin>,
    new_protocol_fee: u64,
) {
    state.fee_config.set_protocol(new_protocol_fee);
}

public(package) fun register_protocol<CoinIn, SamCoin, Witness>(
    state: &mut SamStateV1<CoinIn, SamCoin>,
) {
    state.registry.add<Witness>();
}

public(package) fun unregister_protocol<CoinIn, SamCoin, Witness>(
    state: &mut SamStateV1<CoinIn, SamCoin>,
    ptr: ProtocolRequest<CoinIn>,
) {
    // Refuse to drop a protocol that still reports withdrawable liquidity. Once unregistered it falls out
    // of every approval snapshot (ptr::consume requires approvals == registry), so withdraw and rebalance
    // can no longer source it and its funds are stranded until it is re-registered. The check reads the
    // same approval the adapters report this cycle, so it reflects the live position. (A reserve whose
    // cash is currently illiquid can read zero here, but such funds are unreclaimable through any path
    // anyway, so removing it strands nothing that was reachable.)
    assert!(ptr.available_of<CoinIn, Witness>().is_zero(), errors::protocol_still_funded!());
    // Fold any harvested earnings and validate the full approval set before mutating the registry.
    state.consume_protocol_earnings(ptr);
    state.registry.remove<Witness>();
}

public(package) fun withdraw_all_fees<CoinIn, SamCoin>(
    state: &mut SamStateV1<CoinIn, SamCoin>,
): Balance<CoinIn> {
    state.fees.withdraw_all()
}

// === Extended Field Functions ===

public(package) fun get_registry<CoinIn, SamCoin>(
    state: &SamStateV1<CoinIn, SamCoin>,
): &ProtocolRegistry {
    &state.registry
}

public(package) fun get_treasury<CoinIn, SamCoin>(
    state: &SamStateV1<CoinIn, SamCoin>,
): &SamTreasury<SamCoin> {
    &state.treasury
}

public(package) fun refresh_metadata<CoinIn, SamCoin>(
    state: &mut SamStateV1<CoinIn, SamCoin>,
    currency: &Currency<SamCoin>,
) {
    state.metadata = sam_coin_metadata::new(currency);
}

public(package) fun get_metadata<CoinIn, SamCoin>(
    state: &SamStateV1<CoinIn, SamCoin>,
): &SamMetadata {
    &state.metadata
}

// === Test Only Functions ===

#[test_only]
public(package) fun mut_registry<CoinIn, SamCoin>(
    state: &mut SamStateV1<CoinIn, SamCoin>,
): &mut ProtocolRegistry {
    &mut state.registry
}

#[test_only]
public(package) fun mut_treasury<CoinIn, SamCoin>(
    state: &mut SamStateV1<CoinIn, SamCoin>,
): &mut SamTreasury<SamCoin> {
    &mut state.treasury
}

#[test_only]
public(package) fun mut_metadata<CoinIn, SamCoin>(
    state: &mut SamStateV1<CoinIn, SamCoin>,
): &mut SamMetadata {
    &mut state.metadata
}

#[test_only]
public(package) fun mut_fees<CoinIn, SamCoin>(
    state: &mut SamStateV1<CoinIn, SamCoin>,
): &mut FeeBalances<CoinIn> {
    &mut state.fees
}
