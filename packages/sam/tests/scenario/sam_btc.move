// Copyright (c) DEFI, LDA
// SPDX-License-Identifier: LicenseRef-SAM-1.0

#[test_only]
module sam::sam_btc;

use std::string;
use sui::coin_registry::{Self, Currency, MetadataCap};
use sui::coin::TreasuryCap;

// === Structs ===

public struct SAM_BTC() has drop;

// === Test Only Functions ===

public fun new_currency_for_test(
    ctx: &mut TxContext,
): (Currency<SAM_BTC>, TreasuryCap<SAM_BTC>, MetadataCap<SAM_BTC>) {
    let (init, treasury_cap) = coin_registry::new_currency_with_otw(
        SAM_BTC(),
        9,
        string::utf8(b"samBTC"),
        string::utf8(b"samBTC"),
        string::utf8(b"samBTC"),
        string::utf8(b""),
        ctx,
    );

    let (currency, metadata_cap) = init.finalize_unwrap_for_testing(ctx);

    (currency, treasury_cap, metadata_cap)
}
