// Copyright (c) 2026 Fesal
// SPDX-License-Identifier: LicenseRef-SAM-1.0

/// Wraps the share coin's `TreasuryCap` so only the vault can mint/burn. Requires zero pre-existing
/// supply at construction: the exchange rate assumes every outstanding share was minted against tracked
/// underlying.
module sam::sam_coin_treasury;

use sam::sam_errors as errors;
use sui::coin::TreasuryCap;

// === Structs ===

public struct SamTreasury<phantom T> has store {
    cap: TreasuryCap<T>,
}

public(package) fun new<T>(treasury_cap: TreasuryCap<T>): SamTreasury<T> {
    assert!(treasury_cap.total_supply() == 0, errors::treasury_must_have_no_supply!());

    SamTreasury { cap: treasury_cap }
}

// === Public Package Functions ===

public(package) fun inner<T>(self: &SamTreasury<T>): &TreasuryCap<T> {
    &self.cap
}

public(package) fun inner_mut<T>(self: &mut SamTreasury<T>): &mut TreasuryCap<T> {
    &mut self.cap
}
