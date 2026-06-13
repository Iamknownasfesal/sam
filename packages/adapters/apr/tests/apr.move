// Copyright (c) 2026 Fesal
// SPDX-License-Identifier: LicenseRef-SAM-1.0

#[test_only]
module sam_apr::apr_tests;

use sam_apr::{apr, reward_apr};
use std::unit_test::assert_eq;

const MS_PER_YEAR: u64 = 31_536_000_000;
const FIXED18: u256 = 1_000_000_000_000_000_000;

#[test]
fun test_reward_accrue_annualizes_flow() {
    let mut state = reward_apr::new();
    // First observation starts the clock and drops pre-clock flow.
    state.record(999);
    state.accrue(1_000_000_000, 1);
    assert_eq!(state.value(), 0);

    // 1 SUI principal earns 0.1 SUI of reward flow over exactly one year -> 10% APR (0.1 Fixed18).
    state.record(100_000_000);
    state.accrue(1_000_000_000, MS_PER_YEAR + 1);
    assert_eq!(state.value(), 100_000_000_000_000_000);
}

#[test]
fun test_reward_accrue_guards() {
    let mut state = reward_apr::new();
    state.accrue(1_000, 1); // first observation: clock starts, apr kept

    // no principal -> keep accumulating
    state.record(1_000);
    state.accrue(0, MS_PER_YEAR);
    assert_eq!(state.value(), 0);

    // window too short (< 1h) -> keep accumulating
    state.accrue(1_000, 1_000);
    assert_eq!(state.value(), 0);

    // a huge one-off flush over a short-but-valid window is clamped to MAX_REWARD_APR = 500% (5e18).
    state.record(1_000_000_000_000);
    state.accrue(1, 3_600_001);
    assert_eq!(state.value(), 5 * FIXED18);
}

#[test]
fun test_base_apr_clamped() {
    let mut state = apr::new();
    // First observation just records the baseline ratio + sync time and keeps the APR.
    state.observe_ratio(FIXED18, 1_000);
    assert_eq!(state.value(), 0);

    // A 1e12x ratio jump over a just-past-minimum (180s) window annualizes astronomically; it must be
    // clamped to MAX_BASE_APR = 1000% (1e19 Fixed18) rather than dominating the routing weight.
    state.observe_ratio(FIXED18 * 1_000_000_000_000, 1_000 + 180_001);
    assert_eq!(state.value(), 10_000_000_000_000_000_000);
}

#[test]
fun test_base_apr_learns_and_keeps() {
    let mut state = apr::new();
    state.observe_ratio(FIXED18, 0);
    // last_sync_ms == 0 is the unobserved sentinel, so an observation at t=0 re-baselines.
    state.observe_ratio(FIXED18, 1);

    // 10% ratio growth over one year -> 10% APR.
    state.observe_ratio(FIXED18 + FIXED18 / 10, MS_PER_YEAR + 1);
    assert_eq!(state.value(), 100_000_000_000_000_000);

    // Sub-window observation: APR and baseline kept.
    state.observe_ratio(FIXED18 * 2, MS_PER_YEAR + 2);
    assert_eq!(state.value(), 100_000_000_000_000_000);

    // A non-growing ratio past the window keeps the learned APR but advances the baseline.
    state.observe_ratio(FIXED18, MS_PER_YEAR + 200_000);
    assert_eq!(state.value(), 100_000_000_000_000_000);

    // Admin seed overrides the learned value.
    state.set(42);
    assert_eq!(state.value(), 42);
}

#[test]
fun test_ratio_from_amounts() {
    assert_eq!(apr::ratio_from_amounts(0, 0), 0);
    assert_eq!(apr::ratio_from_amounts(5, 0), 0);
    // value == shares -> ratio 1.0
    assert_eq!(apr::ratio_from_amounts(1_000, 1_000), FIXED18);
    // value 2x shares -> ratio 2.0
    assert_eq!(apr::ratio_from_amounts(2_000, 1_000), 2 * FIXED18);
}
