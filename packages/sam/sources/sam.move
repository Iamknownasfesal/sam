// Copyright (c) 2026 Fesal
// SPDX-License-Identifier: LicenseRef-SAM-1.0

/// Package entry module: claims the publisher and bootstraps the `SAM`-typed access-control objects
/// (super admin + shared ACL) at publish time. `SAM` is the phantom type every `AdminWitness` in the
/// protocol is parameterized over.
module sam::sam;

use sam::acl;
use sui::package;

// === Structs ===

/// Type marker for the SAM protocol
public struct SAM has drop {}

// === Initializer ===

fun init(otw: SAM, ctx: &mut TxContext) {
    // Set up admin access control
    acl::new<SAM>(ctx);

    // Transfer publisher to sender
    let publisher = package::claim(otw, ctx);
    transfer::public_transfer(publisher, tx_context::sender(ctx));
}

// === Test Only Functions ===

#[test_only]
public fun init_for_test(ctx: &mut TxContext) {
    init(SAM {}, ctx);
}
