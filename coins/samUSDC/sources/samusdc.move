module sam_usdc::samusdc;

use sui::coin;

public struct SAMUSDC() has drop;

fun init(otw: SAMUSDC, ctx: &mut TxContext) {
    let (treasury_cap, coin_metadata) = coin::create_currency<SAMUSDC>(
        otw,
        6,
        b"samUSDC",
        b"Sam USDC",
        b"Sam USDC",
        0x1::option::some<0x2::url::Url>(
            0x2::url::new_unsafe_from_bytes(
                b"https://usesam.xyz/tokens/samusdc.svg",
            ),
        ),
        ctx,
    );

    transfer::public_transfer(treasury_cap, ctx.sender());
    transfer::public_share_object(coin_metadata);
}
