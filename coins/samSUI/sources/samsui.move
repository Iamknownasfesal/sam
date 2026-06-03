module sam_sui::samsui;

use sui::coin;

public struct SAMSUI() has drop;

fun init(otw: SAMSUI, ctx: &mut TxContext) {
    let (treasury_cap, coin_metadata) = coin::create_currency<SAMSUI>(
        otw,
        9,
        b"samsui",
        b"Sam SUI",
        b"Sam SUI",
        0x1::option::some<0x2::url::Url>(
            0x2::url::new_unsafe_from_bytes(
                b"https://interestprotocol.infura-ipfs.io/ipfs/QmaHxXK6Ch8TC9RVJQdbVvavUe695zSztZfGMHdWGeGFVZ",
            ),
        ),
        ctx,
    );

    transfer::public_transfer(treasury_cap, ctx.sender());
    transfer::public_share_object(coin_metadata);
}
