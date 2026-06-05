module sam_sui::samsui;

use std::string;
use sui::coin_registry;

public struct SAMSUI() has drop;

fun init(otw: SAMSUI, ctx: &mut TxContext) {
    let (currency_init, treasury_cap) = coin_registry::new_currency_with_otw(
        otw,
        9,
        string::utf8(b"samsui"),
        string::utf8(b"Sam SUI"),
        string::utf8(b"Sam SUI"),
        string::utf8(b"https://usesam.xyz/tokens/samsui.svg"),
        ctx,
    );

    let metadata_cap = currency_init.finalize(ctx);

    transfer::public_transfer(treasury_cap, ctx.sender());
    transfer::public_transfer(metadata_cap, ctx.sender());
}
