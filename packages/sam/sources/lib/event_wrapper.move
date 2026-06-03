// Copyright (c) 2026 Fesal
// SPDX-License-Identifier: LicenseRef-SAM-1.0

module sam::event_wrapper;

use sui::event::emit;

// === Structs ===

public struct Event<T: copy + drop>(T) has copy, drop;
// === Public Package Functions ===

public(package) fun emit_event<T: copy + drop>(event: T) {
    emit(Event(event));
}
