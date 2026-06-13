// Copyright (c) 2026 Fesal
// SPDX-License-Identifier: LicenseRef-SAM-1.0

/// Abort codes for the whole package, one macro per code so call sites read as named errors while the
/// constants stay inlined (no cross-module const access needed). The `#[test_only]` consts exist so
/// `#[expected_failure(abort_code = ...)]` tests can reference the same values by name. Codes are
/// append-only: a retired code is never reused, so historical aborts stay unambiguous.
module sam::sam_errors;

// === ACL ===

/// A super-admin transfer was finalized before its 3-epoch delay elapsed (or none was pending).
#[test_only]
const EInvalidSuperAdminTransferEpoch: u64 = 0;

public(package) macro fun invalid_super_admin_transfer_epoch(): u64 {
    0
}

/// The proposed super admin is the zero address or the current sender.
#[test_only]
const EInvalidNewSuperAdmin: u64 = 1;

public(package) macro fun invalid_new_super_admin(): u64 {
    1
}

/// `sign_in` with an `Admin` object that is not (or no longer) in the ACL.
#[test_only]
const EInvalidAdmin: u64 = 2;

public(package) macro fun invalid_admin(): u64 {
    2
}

// === Versioning ===

/// The calling package version is not in the shared `AllowedVersions` set (superseded by an upgrade).
#[test_only]
const EOutdatedPackageVersion: u64 = 3;

public(package) macro fun outdated_package_version(): u64 {
    3
}

/// Attempted to remove the current package version from the allowed set, which would brick the package.
#[test_only]
const ERemoveCurrentVersionNotAllowed: u64 = 4;

public(package) macro fun remove_current_version_not_allowed(): u64 {
    4
}

// === Treasury ===

/// A vault was created with a treasury cap that already minted supply; the share price would be wrong.
#[test_only]
const ETreasuryMustHaveNoSupply: u64 = 5;

public(package) macro fun treasury_must_have_no_supply(): u64 {
    5
}

// === Protocol Request (ptr) ===

/// The approval set does not exactly match the registry: an unregistered protocol approved, a
/// registered one is missing, or `available_of` was asked about a protocol absent from the request.
#[test_only]
const EProtocolApprovalsMismatch: u64 = 6;

public(package) macro fun protocol_approvals_mismatch(): u64 {
    6
}

// === Rebalance Request (rbr) ===

/// A rebalance request was filled/consumed by a witness that is not its source/sink (or an idle-bound
/// request was routed into a protocol consume, and vice versa), or an unregistered protocol was named.
#[test_only]
const ERebalanceWitnessMismatch: u64 = 7;

public(package) macro fun rebalance_witness_mismatch(): u64 {
    7
}

/// A rebalance request was over-filled past its amount, or consumed under-filled beyond the dust
/// tolerance (its source leg never ran).
#[test_only]
const ECoinValueMismatch: u64 = 8;

public(package) macro fun coin_value_mismatch(): u64 {
    8
}

// === Withdraw Request (wdr) ===

/// A withdraw request was filled by a witness other than the protocol it was issued for.
#[test_only]
const EWithdrawWitnessMismatch: u64 = 9;

public(package) macro fun withdraw_witness_mismatch(): u64 {
    9
}

/// A withdraw request was over-filled past its amount, or consumed under-filled beyond the dust
/// tolerance (its adapter fill never ran).
#[test_only]
const EWithdrawAmountMismatch: u64 = 10;

public(package) macro fun withdraw_amount_mismatch(): u64 {
    10
}

// === Vault State ===

/// The vault is paused; user actions and rebalances are rejected.
#[test_only]
const EProtocolPaused: u64 = 11;

public(package) macro fun protocol_paused(): u64 {
    11
}

/// A zero-value coin/amount was passed where funds are required.
#[test_only]
const EZeroCoinValue: u64 = 12;

public(package) macro fun zero_coin_value(): u64 {
    12
}

/// A withdrawal needs more than idle + all protocols' withdrawable liquidity can provide (beyond the
/// rounding-dust tolerance).
#[test_only]
const EInsufficientLiquidity: u64 = 13;

public(package) macro fun insufficient_liquidity(): u64 {
    13
}

/// Parallel vectors passed to `rebalance` differ in length.
#[test_only]
const EVectorLengthMismatch: u64 = 14;

public(package) macro fun vector_length_mismatch(): u64 {
    14
}

// 15 retired — do not reuse.

/// An allocation parameter exceeds 10_000 bps.
#[test_only]
const EInvalidAllocationConfig: u64 = 16;

public(package) macro fun invalid_allocation_config(): u64 {
    16
}

/// A deposit too small to mint a single share (it would be donated to existing holders).
#[test_only]
const EZeroSharesMinted: u64 = 17;

public(package) macro fun zero_shares_minted(): u64 {
    17
}

/// A configured fee exceeds the hard cap (`fee_config::MAX_FEE_BPS`).
#[test_only]
const EFeeExceedsMaximum: u64 = 18;

public(package) macro fun fee_exceeds_maximum(): u64 {
    18
}

/// `unregister_protocol` on a protocol that still reports withdrawable liquidity (its funds would be
/// stranded outside the registry).
#[test_only]
const EProtocolStillFunded: u64 = 19;

public(package) macro fun protocol_still_funded(): u64 {
    19
}

/// A rebalance leg whose source equals its sink (including idle -> idle): it moves nothing but would
/// still pay the protocol's withdraw/deposit rounding.
#[test_only]
const ERebalanceSameProtocol: u64 = 20;

public(package) macro fun rebalance_same_protocol(): u64 {
    20
}
