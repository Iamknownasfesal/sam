// Copyright (c) DEFI, LDA
// SPDX-License-Identifier: LicenseRef-SAM-1.0

module sam::sam_btc;

use sui::coin::create_currency;

// === Structs ===

public struct SAM_BTC() has drop;

// === Initializer ===

fun init(witness: SAM_BTC, ctx: &mut TxContext) {
    let (treasury, metadata) = create_currency(
        witness,
        9,
        b"samBTC",
        b"samBTC",
        b"samBTC",
        option::none(),
        ctx,
    );

    transfer::public_transfer(treasury, ctx.sender());
    transfer::public_share_object(metadata);
}

// === Test Only Functions ===

#[test_only]
public fun init_for_test(ctx: &mut TxContext) {
    init(SAM_BTC(), ctx);
}
