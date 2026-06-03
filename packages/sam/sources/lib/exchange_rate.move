// Copyright (c) 2026 Fesal
// SPDX-License-Identifier: LicenseRef-SAM-1.0

module sam::exchange_rate;

use interest_math::u128::{mul_div_down, mul_div_up};

// === Structs ===

public struct ExchangeRate has copy, drop, store {
    sam: u128,
    coin_in: u128,
}

// === Public Mutative Package Functions ===

public(package) fun empty(): ExchangeRate {
    ExchangeRate { sam: 0, coin_in: 0 }
}

public(package) fun new(coin_in: u64, sam: u64): ExchangeRate {
    ExchangeRate { sam: (sam as u128), coin_in: (coin_in as u128) }
}

public(package) fun sub_sam_down(self: &mut ExchangeRate, shares: u64): u64 {
    let underlying = to_coin_in_down(self, shares);
    self.coin_in = self.coin_in - (underlying as u128);
    self.sam = self.sam - (shares as u128);
    underlying
}

public(package) fun add_coin_in_down(self: &mut ExchangeRate, underlying: u64): u64 {
    let shares = to_sam_down(self, underlying);
    self.coin_in = self.coin_in + (underlying as u128);
    self.sam = self.sam + (shares as u128);
    shares
}

public(package) fun sub_coin_in_down(self: &mut ExchangeRate, underlying: u64): u64 {
    let shares = to_sam_down(self, underlying);
    self.coin_in = self.coin_in - (underlying as u128);
    self.sam = self.sam - (shares as u128);
    shares
}

public(package) fun sub_coin_in_up(self: &mut ExchangeRate, underlying: u64): u64 {
    let shares = to_sam_up(self, underlying);
    self.coin_in = self.coin_in - (underlying as u128);
    self.sam = self.sam - (shares as u128);
    shares
}

public(package) fun add_earnings(self: &mut ExchangeRate, underlying: u64) {
    self.coin_in = self.coin_in + (underlying as u128);
}

// === Public View Package Functions ===

public(package) fun is_empty(self: ExchangeRate): bool {
    self.coin_in == 0
}

public(package) fun coin_in(self: ExchangeRate): u64 {
    (self.coin_in as u64)
}

public(package) fun sam(self: ExchangeRate): u64 {
    (self.sam as u64)
}

public(package) fun to_sam_down(self: &ExchangeRate, coin_in: u64): u64 {
    if (self.coin_in == 0 || self.sam == 0) return coin_in;
    (mul_div_down((coin_in as u128), self.sam, self.coin_in) as u64)
}

public(package) fun to_sam_up(self: &ExchangeRate, coin_in: u64): u64 {
    if (self.coin_in == 0 || self.sam == 0) return coin_in;
    (mul_div_up((coin_in as u128), self.sam, self.coin_in) as u64)
}

public(package) fun to_coin_in_down(self: &ExchangeRate, sam: u64): u64 {
    if (self.sam == 0 || self.coin_in == 0) return sam;
    (mul_div_down((sam as u128), self.coin_in, self.sam) as u64)
}

public(package) fun to_coin_in_up(self: &ExchangeRate, sam: u64): u64 {
    if (self.sam == 0 || self.coin_in == 0) return sam;
    (mul_div_up((sam as u128), self.coin_in, self.sam) as u64)
}
