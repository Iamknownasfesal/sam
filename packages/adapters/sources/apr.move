// Copyright (c) 2026 Fesal
// SPDX-License-Identifier: LicenseRef-SAM-1.0

/// On-chain, oracle-free APR learning.
///
/// Each adapter measures the realized yield its own position earned between two points in time
/// (the protocol-reported current value vs the tracked principal) and annualizes it. The result is
/// stored on the adapter and used purely as a routing weight; it never affects valuation. A minimum
/// elapsed window avoids noisy updates over tiny intervals.
module sam_adapters::apr;

use sui::dynamic_field as df;

const MS_PER_YEAR: u256 = 31_536_000_000;

const FIXED18_BASE: u256 = 1_000_000_000_000_000_000;

/// Ignore updates measured over a window shorter than this (1 hour).
const MIN_ELAPSED_MS: u64 = 3_600_000;

public struct SyncKey() has copy, drop, store;

public(package) fun last_sync_ms(id: &UID): u64 {
    if (df::exists_(id, SyncKey())) *df::borrow(id, SyncKey()) else 0
}

public(package) fun set_sync_ms(id: &mut UID, now_ms: u64) {
    if (df::exists_(id, SyncKey())) {
        *df::borrow_mut(id, SyncKey()) = now_ms;
    } else {
        df::add(id, SyncKey(), now_ms);
    }
}

/// Returns the new annualized rate as a raw Fixed18 value, or `prev_apr` when there is not enough
/// signal yet (no principal, no growth, too short a window, or first observation).
public(package) fun realized(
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
