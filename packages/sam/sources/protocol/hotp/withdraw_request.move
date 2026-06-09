// Copyright (c) 2026 Fesal
// SPDX-License-Identifier: LicenseRef-SAM-1.0

module sam::wdr;

use sam::sam_errors as errors;
use std::type_name::{Self, TypeName};
use sui::balance::{Self, Balance};

public struct WithdrawRequest<phantom CoinIn> {
    coin_amount: u64,
    balance: Balance<CoinIn>,
    witness: TypeName,
}

// === Public View Functions ===

public fun get_coin_amount<CoinIn>(request: &WithdrawRequest<CoinIn>): u64 {
    request.coin_amount
}

public fun get_witness<CoinIn>(request: &WithdrawRequest<CoinIn>): TypeName {
    request.witness
}

// === Package Functions ===

public(package) fun new<CoinIn>(coin_amount: u64, witness: TypeName): WithdrawRequest<CoinIn> {
    WithdrawRequest {
        coin_amount,
        balance: balance::zero(),
        witness,
    }
}

public(package) fun fill<CoinIn, WithdrawRequestWitness: drop>(
    request: &mut WithdrawRequest<CoinIn>,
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

/// Settling under-filled is deliberate: adapters clamp redemptions to their real held position, so a
/// rounding/dust shortfall (a few base units) must not abort the whole withdrawal. The share burn already
/// debited the full requested amount, so any shortfall is absorbed by the withdrawer, not the vault.
public(package) fun consume<CoinIn>(request: WithdrawRequest<CoinIn>): (Balance<CoinIn>, TypeName) {
    let WithdrawRequest { coin_amount, balance, witness } = request;

    assert!(balance.value() <= coin_amount, errors::withdraw_amount_mismatch!());

    (balance, witness)
}
