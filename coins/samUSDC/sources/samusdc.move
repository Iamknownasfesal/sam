module sam_usdc::samusdc;

use std::string;
use sui::coin_registry;

public struct SAMUSDC() has drop;

fun init(otw: SAMUSDC, ctx: &mut TxContext) {
    let (currency_init, treasury_cap) = coin_registry::new_currency_with_otw(
        otw,
        6,
        string::utf8(b"samUSDC"),
        string::utf8(b"Sam USDC"),
        string::utf8(b"Sam USDC"),
        string::utf8(b"https://usesam.xyz/tokens/samusdc.svg"),
        ctx,
    );

    let metadata_cap = currency_init.finalize(ctx);

    transfer::public_transfer(treasury_cap, ctx.sender());
    transfer::public_transfer(metadata_cap, ctx.sender());
}
