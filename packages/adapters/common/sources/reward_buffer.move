// Copyright (c) 2026 Fesal
// SPDX-License-Identifier: LicenseRef-SAM-1.0

/// Per-coin reward accumulation buffer, shared by the adapter packages.
///
/// Reward emissions arrive in amounts too small to swap profitably (or at all: a sub-floor Cetus swap
/// rounds its output to zero and aborts), so adapters accumulate each reward/intermediate coin in a
/// buffer attached to the adapter object and only swap the whole buffer once it crosses a configured
/// floor. One `Balance<T>` is held per coin type under a `RewardBufferKey` dynamic field; a
/// heterogeneous, type-keyed map is the one thing a plain struct field can't hold, so it stays a df.
///
/// Functions are `public` because the adapters live in separate packages (NAVI and Suilend pin
/// incompatible Switchboard versions and cannot share one). This is safe: both take `&mut UID`, which
/// only the module that owns the object can produce, so a foreign caller can never read or drain
/// another adapter's buffer — at most `add` lets anyone donate to their own objects.
module sam_adapter_common::reward_buffer;

use std::type_name::{Self, TypeName};
use sui::{balance::{Self, Balance}, dynamic_field as df};

// === Structs ===

/// Dynamic-field key for the accumulated buffer of one coin type.
public struct RewardBufferKey has copy, drop, store { coin: TypeName }

// === Public Functions ===

/// Join `incoming` into the accumulated buffer for `T` in place (creating the field only when there is
/// something to hold) and return the buffered total.
public fun add<T>(id: &mut UID, incoming: Balance<T>): u64 {
    let key = RewardBufferKey { coin: type_name::with_defining_ids<T>() };
    if (df::exists(id, key)) {
        let buf = df::borrow_mut<RewardBufferKey, Balance<T>>(id, key);
        buf.join(incoming);
        buf.value()
    } else if (incoming.value() == 0) {
        incoming.destroy_zero();
        0
    } else {
        let total = incoming.value();
        df::add(id, key, incoming);
        total
    }
}

/// Remove and return the whole accumulated buffer for `T` (zero if none).
public fun take<T>(id: &mut UID): Balance<T> {
    let key = RewardBufferKey { coin: type_name::with_defining_ids<T>() };
    if (df::exists(id, key)) {
        df::remove<RewardBufferKey, Balance<T>>(id, key)
    } else {
        balance::zero<T>()
    }
}
