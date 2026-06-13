// Copyright (c) 2026 Fesal
// SPDX-License-Identifier: LicenseRef-SAM-1.0

/// Accrued-fee custody, split by source (deposit / withdraw / protocol) so each stream is separately
/// observable on-chain; withdrawn together by the admin.
module sam::fee_balances;

use sui::balance::{Self, Balance};

// === Structs ===

public struct FeeBalances<phantom T> has store {
    deposit: Balance<T>,
    withdraw: Balance<T>,
    protocol: Balance<T>,
}

// === Public View Functions ===

public fun deposit<T>(self: &FeeBalances<T>): u64 {
    self.deposit.value()
}

public fun withdraw<T>(self: &FeeBalances<T>): u64 {
    self.withdraw.value()
}

public fun protocol<T>(self: &FeeBalances<T>): u64 {
    self.protocol.value()
}

// === Public Package Functions ===

public(package) fun new<T>(): FeeBalances<T> {
    FeeBalances {
        deposit: balance::zero(),
        withdraw: balance::zero(),
        protocol: balance::zero(),
    }
}

public(package) fun add_deposit<T>(self: &mut FeeBalances<T>, coin: Balance<T>) {
    self.deposit.join(coin);
}

public(package) fun add_withdraw<T>(self: &mut FeeBalances<T>, coin: Balance<T>) {
    self.withdraw.join(coin);
}

public(package) fun add_protocol<T>(self: &mut FeeBalances<T>, coin: Balance<T>) {
    self.protocol.join(coin);
}

public(package) fun withdraw_all<T>(self: &mut FeeBalances<T>): Balance<T> {
    let mut out = balance::zero();

    out.join(self.deposit.withdraw_all());
    out.join(self.withdraw.withdraw_all());
    out.join(self.protocol.withdraw_all());

    out
}

public(package) fun withdraw_deposit<T>(self: &mut FeeBalances<T>): Balance<T> {
    self.deposit.withdraw_all()
}

public(package) fun withdraw_withdraw<T>(self: &mut FeeBalances<T>): Balance<T> {
    self.withdraw.withdraw_all()
}

public(package) fun withdraw_protocol<T>(self: &mut FeeBalances<T>): Balance<T> {
    self.protocol.withdraw_all()
}
