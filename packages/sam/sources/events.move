// Copyright (c) 2026 Fesal
// SPDX-License-Identifier: LicenseRef-SAM-1.0

module sam::sam_events;

use sam::event_wrapper::emit_event;
use std::{string::String, type_name::{Self, TypeName}};

// === Structs ===

public struct StartSuperAdminTransfer has copy, drop {
    new_admin: address,
    start: u64,
}

public struct FinishSuperAdminTransfer(address) has copy, drop;

public struct NewAdmin(address) has copy, drop;

public struct RevokeAdmin(address) has copy, drop;

public struct DestroyAdmin(address) has copy, drop;

public struct DestroySuperAdmin(address) has copy, drop;

public struct Deposit has copy, drop {
    fee_taken: u64,
    coin_in_amount: u64,
    sam_amount: u64,
    sender: address,
    sam_coin: TypeName,
    coin_in: TypeName,
}

public struct Withdraw has copy, drop {
    fee_taken: u64,
    sam_amount: u64,
    coin_in_amount: u64,
    sender: address,
    sam_coin: TypeName,
    coin_in: TypeName,
    protocols: vector<TypeName>,
    protocol_amounts: vector<u64>,
    direct_withdraw_amount: u64,
}

public struct ProtocolWithdraw has copy, drop {
    fee_taken: u64,
    coin_in_amount: u64,
    sender: address,
    sam_coin: TypeName,
    coin_in: TypeName,
    protocol: TypeName,
    protocol_amount: u64,
}

public struct Earnings has copy, drop {
    fee_taken: u64,
    earnings_value: u64,
    earnings_coin: TypeName,
    sam_coin: TypeName,
}

public struct Rebalance has copy, drop {
    from_protocols: vector<Option<TypeName>>,
    to_protocols: vector<Option<TypeName>>,
    amounts: vector<u64>,
    rebalancer: address,
    coin_in: TypeName,
    sam_coin: TypeName,
}

public struct NewState has copy, drop {
    id: ID,
    coin_in: TypeName,
    sam_coin: TypeName,
    decimals: u8,
    name: String,
    symbol: String,
}

// === Package Functions ===

public(package) fun start_super_admin_transfer(new_admin: address, start: u64) {
    emit_event(StartSuperAdminTransfer {
        new_admin,
        start,
    });
}

public(package) fun finish_super_admin_transfer(new_admin: address) {
    emit_event(FinishSuperAdminTransfer(new_admin));
}

public(package) fun new_admin(admin: address) {
    emit_event(NewAdmin(admin));
}

public(package) fun revoke_admin(admin: address) {
    emit_event(RevokeAdmin(admin));
}

public(package) fun destroy_admin(admin: address) {
    emit_event(DestroyAdmin(admin));
}

public(package) fun destroy_super_admin(super_admin: address) {
    emit_event(DestroySuperAdmin(super_admin));
}

public(package) fun deposit<CoinIn, SamCoin>(
    fee_taken: u64,
    coin_in_amount: u64,
    sam_amount: u64,
    sender: address,
) {
    emit_event(Deposit {
        fee_taken,
        coin_in_amount,
        sam_amount,
        sender,
        coin_in: type_name::with_defining_ids<CoinIn>(),
        sam_coin: type_name::with_defining_ids<SamCoin>(),
    });
}

public(package) fun withdraw<CoinIn, SamCoin>(
    fee_taken: u64,
    sam_amount: u64,
    coin_in_amount: u64,
    sender: address,
    protocols: vector<TypeName>,
    protocol_amounts: vector<u64>,
    direct_withdraw_amount: u64,
) {
    emit_event(Withdraw {
        fee_taken,
        sam_amount,
        coin_in_amount,
        sender,
        sam_coin: type_name::with_defining_ids<SamCoin>(),
        coin_in: type_name::with_defining_ids<CoinIn>(),
        protocols,
        protocol_amounts,
        direct_withdraw_amount,
    });
}

public(package) fun protocol_withdraw<CoinIn, SamCoin>(
    fee_taken: u64,
    coin_in_amount: u64,
    sender: address,
    protocol: TypeName,
    protocol_amount: u64,
) {
    emit_event(ProtocolWithdraw {
        fee_taken,
        coin_in_amount,
        sender,
        sam_coin: type_name::with_defining_ids<SamCoin>(),
        coin_in: type_name::with_defining_ids<CoinIn>(),
        protocol,
        protocol_amount,
    });
}

public(package) fun earnings<CoinIn, SamCoin>(fee_taken: u64, earnings_value: u64) {
    emit_event(Earnings {
        fee_taken,
        earnings_value,
        earnings_coin: type_name::with_defining_ids<CoinIn>(),
        sam_coin: type_name::with_defining_ids<SamCoin>(),
    });
}

public(package) fun rebalance<CoinIn, SamCoin>(
    from_protocols: vector<Option<TypeName>>,
    to_protocols: vector<Option<TypeName>>,
    amounts: vector<u64>,
    rebalancer: address,
) {
    emit_event(Rebalance {
        from_protocols,
        to_protocols,
        amounts,
        rebalancer,
        coin_in: type_name::with_defining_ids<CoinIn>(),
        sam_coin: type_name::with_defining_ids<SamCoin>(),
    });
}

public(package) fun new_state<CoinIn, SamCoin>(
    id: ID,
    decimals: u8,
    name: String,
    symbol: String,
) {
    emit_event(NewState {
        id,
        coin_in: type_name::with_defining_ids<CoinIn>(),
        sam_coin: type_name::with_defining_ids<SamCoin>(),
        decimals,
        name,
        symbol,
    });
}
