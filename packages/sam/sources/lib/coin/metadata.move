// Copyright (c) 2026 Fesal
// SPDX-License-Identifier: LicenseRef-SAM-1.0

/// A plain-struct snapshot of the share coin's `Currency` metadata, cached on the vault so reads never
/// need the registry object; refreshed via `state::refresh_metadata`.
module sam::sam_coin_metadata;

use std::string::String;
use sui::coin_registry::Currency;

// === Structs ===

public struct SamMetadata has copy, drop, store {
    name: String,
    symbol: String,
    description: String,
    icon_url: String,
    decimals: u8,
}

// === Package Functions ===

public(package) fun new<T>(currency: &Currency<T>): SamMetadata {
    SamMetadata {
        name: currency.name(),
        symbol: currency.symbol(),
        description: currency.description(),
        icon_url: currency.icon_url(),
        decimals: currency.decimals(),
    }
}

public(package) fun name(self: &SamMetadata): String {
    self.name
}

public(package) fun symbol(self: &SamMetadata): String {
    self.symbol
}

public(package) fun description(self: &SamMetadata): String {
    self.description
}

public(package) fun icon_url(self: &SamMetadata): String {
    self.icon_url
}

public(package) fun decimals(self: &SamMetadata): u8 {
    self.decimals
}
