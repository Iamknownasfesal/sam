// Copyright (c) 2026 Fesal
// SPDX-License-Identifier: LicenseRef-SAM-1.0

module sam::fee_config;

use interest_bps::bps::{Self, BPS};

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
    self.deposit = bps::new(deposit);
}

public(package) fun set_withdraw(self: &mut FeeConfig, withdraw: u64) {
    self.withdraw = bps::new(withdraw);
}

public(package) fun set_protocol(self: &mut FeeConfig, protocol: u64) {
    self.protocol = bps::new(protocol);
}
