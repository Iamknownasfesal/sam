// Copyright (c) 2026 Fesal
// SPDX-License-Identifier: LicenseRef-SAM-1.0

/// On-chain, oracle-free APR learning, shared across adapter packages.
///
/// Each adapter measures the realized yield its own position earned between two points in time (the
/// protocol-reported per-share ratio) and annualizes it. The result is stored on the adapter and used
/// purely as a routing weight; it never affects valuation. Functions are `public` because adapters live
/// in separate packages (Scallop/Suilend vs NAVI) that cannot depend on each other; each only ever
/// passes its own `&mut UID`.
module sam_apr::apr;

use sui::dynamic_field as df;

const MS_PER_YEAR: u256 = 31_536_000_000;
const FIXED18_BASE: u256 = 1_000_000_000_000_000_000;
const MIN_ELAPSED_MS: u64 = 3_600_000;
const RATIO_MIN_ELAPSED_MS: u64 = 180_000;

/// Cap on a learned reward APR (Fixed18): 500%. A lumpy harvest annualized over a short window can spike
/// arbitrarily high; clamping keeps a transient spike from dominating the routing weight.
const MAX_REWARD_APR: u256 = 5_000_000_000_000_000_000;

/// Cap on a learned base APR (Fixed18): 1000%. The base APR is learned from a protocol's per-share ratio,
/// which is normally monotonic and can't be jumped within the minimum window. But a discontinuous index
/// step (bad-debt socialization, a migration, or a vendor accounting change) annualized over a short
/// window could spike the routing weight without bound; clamping keeps one glitch from dominating routing.
const MAX_BASE_APR: u256 = 10_000_000_000_000_000_000;

public struct SyncKey() has copy, drop, store;
public struct RatioKey() has copy, drop, store;

public fun last_ratio(id: &UID): u256 {
    if (df::exists(id, RatioKey())) *df::borrow(id, RatioKey()) else 0
}

fun set_ratio(id: &mut UID, ratio: u256) {
    if (df::exists(id, RatioKey())) {
        *df::borrow_mut(id, RatioKey()) = ratio;
    } else {
        df::add(id, RatioKey(), ratio);
    }
}

/// Per-share ratio (Fixed18 raw) from an underlying `value` and `shares` count.
public fun ratio_from_amounts(value: u64, shares: u64): u256 {
    if (shares == 0) 0 else (value as u256) * FIXED18_BASE / (shares as u256)
}

/// Update the stored APR from the protocol's own per-share ratio growth. The ratio's own scale cancels
/// in the growth fraction, so any consistent fixed-point scale works.
public fun update_apr_from_ratio(id: &mut UID, prev_apr: u256, current_ratio: u256, now_ms: u64): u256 {
    let last_ms = last_sync_ms(id);
    if (last_ms == 0) {
        set_sync_ms(id, now_ms);
        set_ratio(id, current_ratio);
        return prev_apr
    };

    if (now_ms <= last_ms || now_ms - last_ms < RATIO_MIN_ELAPSED_MS) {
        return prev_apr
    };

    let elapsed = now_ms - last_ms;
    let last = last_ratio(id);
    let apr = if (last > 0 && current_ratio > last) {
        let raw = (current_ratio - last) * MS_PER_YEAR * FIXED18_BASE / (last * (elapsed as u256));
        // Clamp so one discontinuous index step can't spike the routing weight without bound.
        if (raw > MAX_BASE_APR) MAX_BASE_APR else raw
    } else {
        prev_apr
    };

    set_sync_ms(id, now_ms);
    set_ratio(id, current_ratio);
    apr
}

public fun last_sync_ms(id: &UID): u64 {
    if (df::exists(id, SyncKey())) *df::borrow(id, SyncKey()) else 0
}

public fun set_sync_ms(id: &mut UID, now_ms: u64) {
    if (df::exists(id, SyncKey())) {
        *df::borrow_mut(id, SyncKey()) = now_ms;
    } else {
        df::add(id, SyncKey(), now_ms);
    }
}

public fun realized(
    prev_apr: u256,
    coin_in: u64,
    current_value: u64,
    last_ms: u64,
    now_ms: u64,
): u256 {
    if (coin_in == 0 || current_value <= coin_in || last_ms == 0 || now_ms <= last_ms) {
        return prev_apr
    };

    let elapsed = now_ms - last_ms;
    if (elapsed < MIN_ELAPSED_MS) return prev_apr;

    let growth = ((current_value - coin_in) as u256);
    growth * MS_PER_YEAR * FIXED18_BASE / ((coin_in as u256) * (elapsed as u256))
}

// === Reward-emission APR ===
//
// Base APR (above) is learned from the protocol's own per-share ratio and so captures only the lending
// interest. Liquidity-mining rewards are paid as separate tokens that never move that ratio, so an
// adapter that harvests and swaps rewards to CoinIn records their realized value separately. The adapter
// accumulates that value (a reward below the swap floor stays buffered, contributing 0 to a cycle) in its
// own `reward_flow` field, and `accrue_reward` annualizes it against the deposited principal once enough
// time has elapsed. A cycle with no realized reward keeps the previously learned value rather than
// zeroing it, so buffering does not make the weight flap. The result is added to the base APR to form the
// routing weight; it never affects valuation.

/// Annualize accumulated reward `flow` (CoinIn value) against `principal` since `last_ms`. Returns the
/// `(reward_apr, flow, sync_ms)` the adapter should store next: it advances and zeroes the flow only when
/// it computes a fresh value, otherwise it keeps accumulating and retains `prev_apr`. This is pure: the
/// adapter holds the state in struct fields and threads it through.
public fun accrue_reward(
    prev_apr: u256,
    flow: u64,
    principal: u64,
    last_ms: u64,
    now_ms: u64,
): (u256, u64, u64) {
    if (last_ms == 0) return (prev_apr, flow, now_ms); // first observation: start the clock
    if (flow == 0 || principal == 0) return (prev_apr, flow, last_ms);

    let computed = realized(0, principal, principal + flow, last_ms, now_ms);
    if (computed == 0) return (prev_apr, flow, last_ms); // not enough time yet; keep accumulating

    // Clamp so a one-off buffer flush over a short window can't spike the routing weight.
    let capped = if (computed > MAX_REWARD_APR) MAX_REWARD_APR else computed;
    (capped, 0, now_ms)
}
