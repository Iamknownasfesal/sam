// Copyright (c) 2026 Fesal
// SPDX-License-Identifier: LicenseRef-SAM-1.0

#[test_only]
module sam_adapters::apr_tests;

use sam_adapters::apr;
use sui::test_utils::assert_eq;

const MS_PER_YEAR: u64 = 31_536_000_000;

#[test]
fun test_realized_annualizes_growth() {
    // 1 SUI principal grows by 0.1 SUI (10%) over exactly one year -> 10% APR (0.1 in Fixed18).
    let rate = apr::realized(0, 1_000_000_000, 1_100_000_000, 1, MS_PER_YEAR + 1);
    assert_eq(rate, 100_000_000_000_000_000);
}

#[test]
fun test_realized_guards() {
    // no principal -> keep previous
    assert_eq(apr::realized(7, 0, 1_000, 1, MS_PER_YEAR + 1), 7);
    // no growth -> keep previous
    assert_eq(apr::realized(7, 1_000, 1_000, 1, MS_PER_YEAR + 1), 7);
    assert_eq(apr::realized(7, 1_000, 500, 1, MS_PER_YEAR + 1), 7);
    // first observation (last_ms == 0) -> keep previous
    assert_eq(apr::realized(7, 1_000, 2_000, 0, MS_PER_YEAR), 7);
    // window too short -> keep previous
    assert_eq(apr::realized(7, 1_000, 2_000, 1, 1_000), 7);
}
