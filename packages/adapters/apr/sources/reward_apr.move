// Copyright (c) 2026 Fesal
// SPDX-License-Identifier: LicenseRef-SAM-1.0

/// Reward-emission APR learning, the companion of `sam_apr::apr`.
///
/// The base APR is learned from the protocol's own per-share ratio and so captures only the lending
/// interest. Liquidity-mining rewards are paid as separate tokens that never move that ratio, so an
/// adapter that harvests and swaps rewards to `CoinIn` records their realized value separately via
/// `record` (a reward below the swap floor stays buffered, contributing 0 to a cycle), and `accrue`
/// annualizes the accumulated flow against the deposited principal once enough time has elapsed. A
/// cycle with no realized reward keeps the previously learned value rather than zeroing it, so
/// buffering does not make the weight flap. The result is added to the base APR to form the routing
/// weight; it never affects valuation.
///
/// All APR values are Fixed18 raw u256 (1e18 = 100%).
module sam_apr::reward_apr;

use sam_apr::apr;

/// Minimum window before accumulated reward flow is annualized. Reward harvests are lumpy, so a short
/// window would annualize one harvest into an absurd rate; below it the flow keeps accumulating.
const MIN_ELAPSED_MS: u64 = 3_600_000;

/// Cap on a learned reward APR (Fixed18): 500%. A lumpy harvest annualized over a short window can spike
/// arbitrarily high; clamping keeps a transient spike from dominating the routing weight.
const MAX_REWARD_APR: u256 = 5_000_000_000_000_000_000;

// === Structs ===

/// Learned reward-emission APR plus the realized flow accumulated since `last_sync_ms`: `flow` is the
/// `CoinIn` value of rewards harvested (swapped) since the window opened, `apr` the last annualization.
public struct RewardAprState has copy, drop, store {
    apr: u256,
    flow: u64,
    last_sync_ms: u64,
}

// === Public Functions ===

/// A fresh state (APR 0, no flow; the first `accrue` only starts the clock).
public fun new(): RewardAprState {
    RewardAprState { apr: 0, flow: 0, last_sync_ms: 0 }
}

/// The learned reward APR (Fixed18 raw).
public fun value(self: &RewardAprState): u256 {
    self.apr
}

/// Record the realized `CoinIn` value of one harvested-and-swapped reward into the open window.
public fun record(self: &mut RewardAprState, value: u64) {
    self.flow = self.flow + value;
}

/// Annualize the accumulated flow against `principal`. Re-learns the APR and opens a new window only
/// once the minimum window has elapsed; otherwise the flow keeps accumulating and the previously
/// learned APR is retained.
public fun accrue(self: &mut RewardAprState, principal: u64, now_ms: u64) {
    // First observation: start the clock and drop any pre-clock flow. That flow accrued over an unknown
    // (possibly long) pre-clock window; annualizing it over the first measured window would spike the
    // routing weight at bootstrap. The flow's value is already credited to earnings, so zeroing the
    // accumulator here loses nothing — it only prevents the one-cycle weight spike.
    if (self.last_sync_ms == 0) {
        self.flow = 0;
        self.last_sync_ms = now_ms;
        return
    };
    if (self.flow == 0 || principal == 0 || now_ms <= self.last_sync_ms) return;

    let elapsed = now_ms - self.last_sync_ms;
    if (elapsed < MIN_ELAPSED_MS) return; // not enough time yet; keep accumulating

    // A flow so small it annualizes to zero is left accumulating rather than wiping the learned APR.
    let computed = apr::annualize(self.flow, principal, elapsed);
    if (computed == 0) return;

    // Clamp so a one-off buffer flush over a short window can't spike the routing weight.
    self.apr = if (computed > MAX_REWARD_APR) MAX_REWARD_APR else computed;
    self.flow = 0;
    self.last_sync_ms = now_ms;
}
