// Copyright (c) 2026 Fesal
// SPDX-License-Identifier: LicenseRef-SAM-1.0

/// Every event the package emits, all routed through `sam::event_wrapper` so indexers can subscribe to
/// the single wrapper type. Vault events carry the `(CoinIn, SamCoin)` type names so one event stream
/// serves every vault.
module sam::sam_events;

use sam::event_wrapper::emit_event;
use std::{string::String, type_name::{Self, TypeName}};

// === Structs ===

/// A super-admin handover was proposed; it can be finalized 3 epochs after `start`.
public struct StartSuperAdminTransfer has copy, drop {
    new_admin: address,
    start: u64,
}

/// The pending super-admin handover completed; payload is the new holder.
public struct FinishSuperAdminTransfer(address) has copy, drop;

/// An admin was added; payload is the `Admin` OBJECT id (the value `revoke` keys on), not a wallet.
public struct NewAdmin(address) has copy, drop;

/// An admin was revoked; payload is the `Admin` object id.
public struct RevokeAdmin(address) has copy, drop;

/// An `Admin` object was destroyed (and removed from the ACL if still present).
public struct DestroyAdmin(address) has copy, drop;

/// The super admin was destroyed; the protocol can never mint a new one.
public struct DestroySuperAdmin(address) has copy, drop;

/// A user deposit: `coin_in_amount` (net of `fee_taken`) entered the vault, minting `sam_amount` shares.
public struct Deposit has copy, drop {
    fee_taken: u64,
    coin_in_amount: u64,
    sam_amount: u64,
    sender: address,
    sam_coin: TypeName,
    coin_in: TypeName,
}

/// A user redemption: `sam_amount` shares burned for `coin_in_amount`, of which
/// `direct_withdraw_amount` was served from idle and the rest sourced per `protocols` /
/// `protocol_amounts`. `fee_taken` is the fee on the idle-served part only; the protocol-sourced parts
/// report theirs in `ProtocolWithdraw`.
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

/// One protocol-sourced leg of a redemption settling: `protocol` returned `protocol_amount` gross,
/// delivering `coin_in_amount` after `fee_taken`.
public struct ProtocolWithdraw has copy, drop {
    fee_taken: u64,
    coin_in_amount: u64,
    sender: address,
    sam_coin: TypeName,
    coin_in: TypeName,
    protocol: TypeName,
    protocol_amount: u64,
}

/// Harvested or vested earnings folded into the vault: `earnings_value` lifted the share price,
/// `fee_taken` went to the protocol fee balance. With no shares outstanding the whole amount is
/// reported in `fee_taken` (it goes to fees rather than gifting the next depositor).
public struct Earnings has copy, drop {
    fee_taken: u64,
    earnings_value: u64,
    earnings_coin: TypeName,
    sam_coin: TypeName,
}

/// Funds moved between protocols and/or idle (`none` = idle), one entry per leg. Emitted by both the
/// admin `rebalance` and the permissionless `rebalance_optimal` (which skips it on an on-target no-op).
public struct Rebalance has copy, drop {
    from_protocols: vector<Option<TypeName>>,
    to_protocols: vector<Option<TypeName>>,
    amounts: vector<u64>,
    rebalancer: address,
    coin_in: TypeName,
    sam_coin: TypeName,
}

/// A vault was created; `id` is the inner state object's id, the rest the share coin's metadata.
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
