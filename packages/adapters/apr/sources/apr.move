// Copyright (c) 2026 Fesal
// SPDX-License-Identifier: LicenseRef-SAM-1.0

/// On-chain, oracle-free base-APR learning, shared across adapter packages.
///
/// Each adapter measures the realized yield its own position earned between two points in time (the
/// protocol-reported per-share ratio) and annualizes it. The result is stored on the adapter and used
/// purely as a routing weight; it never affects valuation. The module is `public` because adapters live
/// in separate packages (Scallop/Suilend vs NAVI) that cannot depend on each other; each adapter embeds
/// an `AprState` in its own struct and calls `observe_ratio` whenever it reads the protocol's ratio.
///
/// All APR values are Fixed18 raw u256 (1e18 = 100%).
module sam_apr::apr;

const MS_PER_YEAR: u256 = 31_536_000_000;
const FIXED18_BASE: u256 = 1_000_000_000_000_000_000;

/// Minimum window between two ratio observations before the APR is re-learned. Below it the growth
/// fraction is mostly rounding noise, so the baseline is left untouched and keeps accumulating.
const RATIO_MIN_ELAPSED_MS: u64 = 180_000;

/// Cap on a learned base APR (Fixed18): 1000%. The base APR is learned from a protocol's per-share ratio,
/// which is normally monotonic and can't be jumped within the minimum window. But a discontinuous index
/// step (bad-debt socialization, a migration, or a vendor accounting change) annualized over a short
/// window could spike the routing weight without bound; clamping keeps one glitch from dominating routing.
const MAX_BASE_APR: u256 = 10_000_000_000_000_000_000;

// === Structs ===

/// Base lending APR learned from a protocol's per-share ratio, plus the baseline `(last_ratio,
/// last_sync_ms)` the next learning window is measured against.
public struct AprState has copy, drop, store {
    apr: u256,
    last_ratio: u256,
    last_sync_ms: u64,
}

// === Public Functions ===

/// A fresh, unlearned state (APR 0; the first `observe_ratio` only records the baseline).
public fun new(): AprState {
    AprState { apr: 0, last_ratio: 0, last_sync_ms: 0 }
}

/// The learned APR (Fixed18 raw).
public fun value(self: &AprState): u256 {
    self.apr
}

/// Override the learned APR (admin seeding); the learning baseline is left untouched.
public fun set(self: &mut AprState, apr: u256) {
    self.apr = apr;
}

/// Learn the APR from the protocol's own per-share ratio growth. The ratio's own scale cancels in the
/// growth fraction, so any consistent fixed-point scale works. The baseline ratio + sync time advance
/// only on the first observation or once the minimum window has elapsed; in between, the previously
/// learned APR is kept.
public fun observe_ratio(self: &mut AprState, current_ratio: u256, now_ms: u64) {
    if (self.last_sync_ms == 0) {
        self.last_ratio = current_ratio;
        self.last_sync_ms = now_ms;
        return
    };

    if (now_ms <= self.last_sync_ms || now_ms - self.last_sync_ms < RATIO_MIN_ELAPSED_MS) {
        return
    };

    let elapsed = now_ms - self.last_sync_ms;
    if (self.last_ratio > 0 && current_ratio > self.last_ratio) {
        let raw =
            (current_ratio - self.last_ratio) * MS_PER_YEAR * FIXED18_BASE /
            (self.last_ratio * (elapsed as u256));
        // Clamp so one discontinuous index step can't spike the routing weight without bound.
        self.apr = if (raw > MAX_BASE_APR) MAX_BASE_APR else raw;
    };

    self.last_ratio = current_ratio;
    self.last_sync_ms = now_ms;
}

/// Per-share ratio (Fixed18 raw) from an underlying `value` and `shares` count, for protocols that
/// report amounts rather than a ratio.
public fun ratio_from_amounts(value: u64, shares: u64): u256 {
    if (shares == 0) 0 else (value as u256) * FIXED18_BASE / (shares as u256)
}

// === Package Functions ===

/// Annualize `growth` earned on `principal` over `elapsed_ms` (Fixed18 raw). Shared with the
/// reward-APR module; returns 0 when there is nothing to annualize.
public(package) fun annualize(growth: u64, principal: u64, elapsed_ms: u64): u256 {
    if (growth == 0 || principal == 0 || elapsed_ms == 0) return 0;
    (growth as u256) * MS_PER_YEAR * FIXED18_BASE / ((principal as u256) * (elapsed_ms as u256))
}
