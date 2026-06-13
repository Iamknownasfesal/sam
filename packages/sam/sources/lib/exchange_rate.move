// Copyright (c) 2026 Fesal
// SPDX-License-Identifier: LicenseRef-SAM-1.0

/// The vault's share/underlying exchange rate: `sam` shares outstanding against `coin_in` total
/// underlying (idle + deployed + accrued earnings). All rounding is down, in the vault's favour, and an
/// ERC4626-style virtual offset bounds share-price manipulation (see `VIRTUAL`).
module sam::exchange_rate;

use interest_math::u128::mul_div_down;

// === Constants ===

/// Virtual shares + virtual assets offset (ERC4626-style). Both sides of the share/asset ratio are
/// computed as if the vault held one extra virtual share backed by one extra virtual unit of `coin_in`.
/// This removes the empty-vault special case (the ratio is well defined from the first deposit) and makes
/// any share-price inflation uneconomical: a would-be attacker can never drive the price-per-share far
/// from 1 by leaving a tiny supply outstanding. The cost is that a full exit leaves at most sub-unit dust
/// in the vault rather than draining `coin_in` to exactly zero.
const VIRTUAL: u128 = 1;

// === Structs ===

public struct ExchangeRate has copy, drop, store {
    sam: u128,
    coin_in: u128,
}

// === Public Mutative Package Functions ===

public(package) fun empty(): ExchangeRate {
    ExchangeRate { sam: 0, coin_in: 0 }
}

#[test_only]
public(package) fun new(coin_in: u64, sam: u64): ExchangeRate {
    ExchangeRate { sam: (sam as u128), coin_in: (coin_in as u128) }
}

public(package) fun sub_sam_down(self: &mut ExchangeRate, shares: u64): u64 {
    let underlying = to_coin_in_down(self, shares);
    self.coin_in = self.coin_in - (underlying as u128);
    self.sam = self.sam - (shares as u128);
    // Rounding down on the way out leaves coin_in dust once the last share is burned; it backs no shares, so
    // clear it to keep the empty vault at a clean 1:1 for the next deposit.
    if (self.sam == 0) self.coin_in = 0;
    underlying
}

public(package) fun add_coin_in_down(self: &mut ExchangeRate, underlying: u64): u64 {
    // Any coin_in held while there are no shares is unowned dust (from a prior full exit or earnings credited
    // to an empty vault); drop it before pricing so it cannot dilute the first depositor back in.
    if (self.sam == 0) self.coin_in = 0;
    let shares = to_sam_down(self, underlying);
    self.coin_in = self.coin_in + (underlying as u128);
    self.sam = self.sam + (shares as u128);
    shares
}

public(package) fun add_earnings(self: &mut ExchangeRate, underlying: u64) {
    self.coin_in = self.coin_in + (underlying as u128);
}

// === Public View Package Functions ===

public(package) fun coin_in(self: ExchangeRate): u64 {
    (self.coin_in as u64)
}

public(package) fun sam(self: ExchangeRate): u64 {
    (self.sam as u64)
}

/// Shares minted for `coin_in` underlying, rounded down (in the vault's favour). The `+ VIRTUAL` offset on
/// both terms makes this well defined even for an empty vault (mints 1:1) and bounds price manipulation.
public(package) fun to_sam_down(self: &ExchangeRate, coin_in: u64): u64 {
    (mul_div_down((coin_in as u128), self.sam + VIRTUAL, self.coin_in + VIRTUAL) as u64)
}

/// Underlying owed for `sam` shares, rounded down (in the vault's favour), with the same virtual offset.
public(package) fun to_coin_in_down(self: &ExchangeRate, sam: u64): u64 {
    (mul_div_down((sam as u128), self.coin_in + VIRTUAL, self.sam + VIRTUAL) as u64)
}
