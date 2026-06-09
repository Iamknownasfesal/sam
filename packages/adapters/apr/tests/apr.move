// Copyright (c) 2026 Fesal
// SPDX-License-Identifier: LicenseRef-SAM-1.0

#[test_only]
module sam_apr::apr_tests;

use sam_apr::apr;
use std::unit_test::assert_eq;

const MS_PER_YEAR: u64 = 31_536_000_000;

#[test]
fun test_realized_annualizes_growth() {
    // 1 SUI principal grows by 0.1 SUI (10%) over exactly one year -> 10% APR (0.1 in Fixed18).
    let rate = apr::realized(0, 1_000_000_000, 1_100_000_000, 1, MS_PER_YEAR + 1);
    assert_eq!(rate, 100_000_000_000_000_000);
}

#[test]
fun test_realized_guards() {
    // no principal -> keep previous
    assert_eq!(apr::realized(7, 0, 1_000, 1, MS_PER_YEAR + 1), 7);
    // no growth -> keep previous
    assert_eq!(apr::realized(7, 1_000, 1_000, 1, MS_PER_YEAR + 1), 7);
    assert_eq!(apr::realized(7, 1_000, 500, 1, MS_PER_YEAR + 1), 7);
    // first observation (last_ms == 0) -> keep previous
    assert_eq!(apr::realized(7, 1_000, 2_000, 0, MS_PER_YEAR), 7);
    // window too short -> keep previous
    assert_eq!(apr::realized(7, 1_000, 2_000, 1, 1_000), 7);
}

#[test]
fun test_base_apr_clamped() {
    // First observation just records the baseline ratio + sync time and keeps prev_apr.
    let (apr0, ratio0, sync0) = apr::update_apr_from_ratio(
        0,
        0,
        0,
        1_000_000_000_000_000_000,
        1_000,
    );
    assert_eq!(apr0, 0);
    assert_eq!(ratio0, 1_000_000_000_000_000_000);
    assert_eq!(sync0, 1_000);

    // A 1e12x ratio jump over a just-past-minimum (180s) window annualizes astronomically; it must be
    // clamped to MAX_BASE_APR = 1000% (1e19 Fixed18) rather than dominating the routing weight.
    let (apr1, _, _) = apr::update_apr_from_ratio(
        0,
        ratio0,
        sync0,
        1_000_000_000_000_000_000_000_000_000_000,
        1_000 + 180_001,
    );
    assert_eq!(apr1, 10_000_000_000_000_000_000);
}
