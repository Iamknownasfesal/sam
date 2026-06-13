// Copyright (c) 2026 Fesal
// SPDX-License-Identifier: LicenseRef-SAM-1.0

/// Small `sui::table` helpers shared by the adapter packages.
module sam_adapter_common::table_util;

use sui::table::Table;

/// Insert-or-replace: `table::add` aborts on a duplicate key, so drop any existing entry first.
public fun upsert<K: copy + drop + store, V: store + drop>(t: &mut Table<K, V>, key: K, value: V) {
    if (t.contains(key)) {
        t.remove(key);
    };
    t.add(key, value);
}
