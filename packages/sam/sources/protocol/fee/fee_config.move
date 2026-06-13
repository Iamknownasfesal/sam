// Copyright (c) 2026 Fesal
// SPDX-License-Identifier: LicenseRef-SAM-1.0

/// The vault's fee schedule in basis points: `deposit` and `withdraw` are taken from user flows,
/// `protocol` from harvested earnings. All start at zero and are hard-capped at `MAX_FEE_BPS`.
module sam::fee_config;

use interest_bps::bps::{Self, BPS};
use sam::sam_errors as errors;

// === Constants ===

/// Hard cap on every configurable fee (deposit / withdraw / protocol): 30%.
const MAX_FEE_BPS: u64 = 3_000;

// === Structs ===

public struct FeeConfig has copy, drop, store {
    protocol: BPS,
    deposit: BPS,
    withdraw: BPS,
}

// === Public View Functions ===

public fun protocol(self: &FeeConfig): BPS {
    self.protocol
}

public fun withdraw(self: &FeeConfig): BPS {
    self.withdraw
}

public fun deposit(self: &FeeConfig): BPS {
    self.deposit
}

// === Package Functions ===

public(package) fun new(): FeeConfig {
    FeeConfig {
        deposit: bps::new(0),
        withdraw: bps::new(0),
        protocol: bps::new(0),
    }
}

public(package) fun set_deposit(self: &mut FeeConfig, deposit: u64) {
    assert!(deposit <= MAX_FEE_BPS, errors::fee_exceeds_maximum!());
    self.deposit = bps::new(deposit);
}

public(package) fun set_withdraw(self: &mut FeeConfig, withdraw: u64) {
    assert!(withdraw <= MAX_FEE_BPS, errors::fee_exceeds_maximum!());
    self.withdraw = bps::new(withdraw);
}

public(package) fun set_protocol(self: &mut FeeConfig, protocol: u64) {
    assert!(protocol <= MAX_FEE_BPS, errors::fee_exceeds_maximum!());
    self.protocol = bps::new(protocol);
}
