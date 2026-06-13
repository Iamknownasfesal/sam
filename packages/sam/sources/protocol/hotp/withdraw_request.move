// Copyright (c) 2026 Fesal
// SPDX-License-Identifier: LicenseRef-SAM-1.0

/// Withdraw request hot potato: the protocol-sourced part of one user redemption. `state::withdraw`
/// issues one per protocol that must contribute, the adapter named by `witness` `fill`s it, and
/// `state::consume_withdraw_request` settles it into the payout; having no abilities it cannot be
/// dropped half-way.
module sam::wdr;

use sam::sam_errors as errors;
use std::type_name::{Self, TypeName};
use sui::balance::{Self, Balance};

/// `SamCoin` binds the request to its issuing vault at the type level: a `(CoinIn, SamCoin)` pair
/// identifies exactly one vault (the share coin's treasury is unique), so a request filled against one
/// vault's position can never be settled against another vault sharing the same `CoinIn`.
public struct WithdrawRequest<phantom CoinIn, phantom SamCoin> {
    coin_amount: u64,
    balance: Balance<CoinIn>,
    witness: TypeName,
}

// === Public View Functions ===

public fun get_coin_amount<CoinIn, SamCoin>(request: &WithdrawRequest<CoinIn, SamCoin>): u64 {
    request.coin_amount
}

public fun get_witness<CoinIn, SamCoin>(request: &WithdrawRequest<CoinIn, SamCoin>): TypeName {
    request.witness
}

// === Package Functions ===

public(package) fun new<CoinIn, SamCoin>(
    coin_amount: u64,
    witness: TypeName,
): WithdrawRequest<CoinIn, SamCoin> {
    WithdrawRequest {
        coin_amount,
        balance: balance::zero(),
        witness,
    }
}

public(package) fun fill<CoinIn, SamCoin, WithdrawRequestWitness: drop>(
    request: &mut WithdrawRequest<CoinIn, SamCoin>,
    coin_in: Balance<CoinIn>,
    _: WithdrawRequestWitness,
) {
    assert!(
        request.witness == type_name::with_defining_ids<WithdrawRequestWitness>(),
        errors::withdraw_witness_mismatch!(),
    );

    assert!(
        request.balance.value() + coin_in.value() <= request.coin_amount,
        errors::withdraw_amount_mismatch!(),
    );

    request.balance.join(coin_in);
}

/// Settling under-filled within a dust tolerance is deliberate: adapters clamp redemptions to their real
/// held position, so a rounding/dust shortfall (up to ~0.001% + 100 base units, the same envelope as the
/// withdraw-side liquidity clamp) must not abort the whole withdrawal. The share burn already debited the
/// full requested amount, so the shortfall is absorbed by the withdrawer, not the vault. Beyond the
/// tolerance the consume aborts: a request cannot be settled without running its adapter fill, which
/// would otherwise forfeit the unfilled amount as principal no accounting path can reach.
public(package) fun consume<CoinIn, SamCoin>(
    request: WithdrawRequest<CoinIn, SamCoin>,
): (Balance<CoinIn>, TypeName) {
    let WithdrawRequest { coin_amount, balance, witness } = request;

    // `fill` bounds the balance at `coin_amount`, so the subtraction cannot underflow.
    assert!(
        coin_amount - balance.value() <= coin_amount / 100_000 + 100,
        errors::withdraw_amount_mismatch!(),
    );

    (balance, witness)
}

// === Routing Macros ===

/// Run `$fill` on each request whose `witness` is `$witness`; pass the whole vector through for the
/// next adapter's leg. Holds the walk every adapter package would otherwise repeat; expands at the call
/// site, so the adapters stay in their own packages with no runtime coupling.
public macro fun fill_matching<$CoinIn, $SamCoin>(
    $requests: vector<WithdrawRequest<$CoinIn, $SamCoin>>,
    $witness: TypeName,
    $fill: |&mut WithdrawRequest<$CoinIn, $SamCoin>|,
): vector<WithdrawRequest<$CoinIn, $SamCoin>> {
    let witness = $witness;
    let mut requests = $requests;
    requests.do_mut!(|request| {
        if (request.get_witness() == witness) {
            $fill(request);
        };
    });
    requests
}
