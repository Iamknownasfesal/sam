// Copyright (c) DEFI, LDA
// SPDX-License-Identifier: LicenseRef-SAM-1.0

module sam::btc;

use sui::coin::create_currency;

// === Structs ===

public struct BTC() has drop;

// === Initializer ===

fun init(witness: BTC, ctx: &mut TxContext) {
    let (treasury, metadata) = create_currency(
        witness,
        9,
        b"BTC",
        b"BTC",
        b"BTC",
        option::none(),
        ctx,
    );

    transfer::public_transfer(treasury, ctx.sender());
    transfer::public_share_object(metadata);
}

// === Test Only Functions ===

#[test_only]
public fun init_for_test(ctx: &mut TxContext) {
    init(BTC(), ctx);
}
