// Copyright (c) 2026 Fesal
// SPDX-License-Identifier: LicenseRef-SAM-1.0

module sam::sam_coin_metadata;

use std::{ascii::String as ASCIIString, string::String as UTF8String};
use sui::{coin::CoinMetadata, url::Url};

// === Structs ===

public struct SamMetadata has copy, drop, store {
    name: UTF8String,
    symbol: ASCIIString,
    description: UTF8String,
    icon_url: Option<Url>,
    decimals: u8,
}

// === Package Functions ===

public(package) fun new<T>(coin_metadata: &CoinMetadata<T>): SamMetadata {
    SamMetadata {
        name: coin_metadata.get_name(),
        symbol: coin_metadata.get_symbol(),
        description: coin_metadata.get_description(),
        icon_url: coin_metadata.get_icon_url(),
        decimals: coin_metadata.get_decimals(),
    }
}

public(package) fun name(self: &SamMetadata): UTF8String {
    self.name
}

public(package) fun symbol(self: &SamMetadata): ASCIIString {
    self.symbol
}

public(package) fun description(self: &SamMetadata): UTF8String {
    self.description
}

public(package) fun icon_url(self: &SamMetadata): Option<Url> {
    self.icon_url
}

public(package) fun decimals(self: &SamMetadata): u8 {
    self.decimals
}

// === Test Functions ===

#[test_only]
public fun new_for_test(
    name: UTF8String,
    symbol: ASCIIString,
    description: UTF8String,
    icon_url: Option<Url>,
    decimals: u8,
): SamMetadata {
    SamMetadata {
        name,
        symbol,
        description,
        icon_url,
        decimals,
    }
}
