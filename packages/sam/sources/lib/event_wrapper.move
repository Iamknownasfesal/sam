// Copyright (c) 2026 Fesal
// SPDX-License-Identifier: LicenseRef-SAM-1.0

/// Wraps every emitted event in a single generic `Event<T>` type so indexers can subscribe to one
/// wrapper type for the whole package (and `queryEvents` filters keep working across upgrades).
module sam::event_wrapper;

use sui::event::emit;

// === Structs ===

public struct Event<T: copy + drop>(T) has copy, drop;
// === Public Package Functions ===

public(package) fun emit_event<T: copy + drop>(event: T) {
    emit(Event(event));
}
