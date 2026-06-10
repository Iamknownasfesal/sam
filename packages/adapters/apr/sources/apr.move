// Copyright (c) 2026 Fesal
// SPDX-License-Identifier: LicenseRef-SAM-1.0

/// On-chain, oracle-free APR learning, shared across adapter packages.
///
/// Each adapter measures the realized yield its own position earned between two points in time (the
/// protocol-reported per-share ratio) and annualizes it. The result is stored on the adapter and used
/// purely as a routing weight; it never affects valuation. Functions are `public` because adapters live
/// in separate packages (Scallop/Suilend vs NAVI) that cannot depend on each other; all functions are
/// pure — each adapter holds the `(apr, last_ratio, last_sync_ms)` state in its own struct fields and
/// threads it through.
module sam_apr::apr;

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

/// Per-share ratio (Fixed18 raw) from an underlying `value` and `shares` count.
public fun ratio_from_amounts(value: u64, shares: u64): u256 {
    if (shares == 0) 0 else (value as u256) * FIXED18_BASE / (shares as u256)
}

/// Update the APR from the protocol's own per-share ratio growth. The ratio's own scale cancels in the
/// growth fraction, so any consistent fixed-point scale works. Returns the `(apr, last_ratio,
/// last_sync_ms)` the adapter should store next: the baseline ratio + sync time advance only on the first
/// observation or once the minimum window has elapsed.
public fun update_apr_from_ratio(
    prev_apr: u256,
    last_ratio: u256,
    last_sync_ms: u64,
    current_ratio: u256,
    now_ms: u64,
): (u256, u256, u64) {
    if (last_sync_ms == 0) {
        return (prev_apr, current_ratio, now_ms)
    };

    if (now_ms <= last_sync_ms || now_ms - last_sync_ms < RATIO_MIN_ELAPSED_MS) {
        return (prev_apr, last_ratio, last_sync_ms)
    };

    let elapsed = now_ms - last_sync_ms;
    let apr = if (last_ratio > 0 && current_ratio > last_ratio) {
        let raw = (current_ratio - last_ratio) * MS_PER_YEAR * FIXED18_BASE / (last_ratio * (elapsed as u256));
        // Clamp so one discontinuous index step can't spike the routing weight without bound.
        if (raw > MAX_BASE_APR) MAX_BASE_APR else raw
    } else {
        prev_apr
    };

    (apr, current_ratio, now_ms)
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
    // First observation: start the clock and drop any pre-clock flow. That flow accrued over an unknown
    // (possibly long) pre-clock window; annualizing it over the first measured window would spike the
    // routing weight at bootstrap. The flow's value is already credited to earnings, so zeroing the
    // accumulator here loses nothing — it only prevents the one-cycle weight spike.
    if (last_ms == 0) return (prev_apr, 0, now_ms);
    if (flow == 0 || principal == 0) return (prev_apr, flow, last_ms);

    let computed = realized(0, principal, principal + flow, last_ms, now_ms);
    if (computed == 0) return (prev_apr, flow, last_ms); // not enough time yet; keep accumulating

    // Clamp so a one-off buffer flush over a short window can't spike the routing weight.
    let capped = if (computed > MAX_REWARD_APR) MAX_REWARD_APR else computed;
    (capped, 0, now_ms)
}
