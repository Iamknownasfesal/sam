// Copyright (c) 2026 Fesal
// SPDX-License-Identifier: LicenseRef-SAM-1.0

module sam::sam_coin_treasury;

use sam::sam_errors as errors;
use sui::{coin::TreasuryCap, dynamic_object_field as dof};

// === Structs ===

public struct Key() has copy, drop, store;

public struct SamTreasury<phantom T> has key, store {
    id: UID,
}

public(package) fun new<T>(treasury_cap: TreasuryCap<T>, ctx: &mut TxContext): SamTreasury<T> {
    assert!(treasury_cap.total_supply() == 0, errors::treasury_must_have_no_supply!());

    let mut sam_treasury = SamTreasury {
        id: object::new(ctx),
    };

    dof::add(&mut sam_treasury.id, Key(), treasury_cap);

    sam_treasury
}

// === Public Package Functions ===

public(package) fun inner<T>(self: &SamTreasury<T>): &TreasuryCap<T> {
    dof::borrow(&self.id, Key())
}

public(package) fun inner_mut<T>(self: &mut SamTreasury<T>): &mut TreasuryCap<T> {
    dof::borrow_mut(&mut self.id, Key())
}
