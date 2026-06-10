// Copyright (c) 2026 Fesal
// SPDX-License-Identifier: LicenseRef-SAM-1.0

module sam::sam_errors;

#[test_only]
const EInvalidSuperAdminTransferEpoch: u64 = 0;

public(package) macro fun invalid_super_admin_transfer_epoch(): u64 {
    0
}

#[test_only]
const EInvalidNewSuperAdmin: u64 = 1;

public(package) macro fun invalid_new_super_admin(): u64 {
    1
}

#[test_only]
const EInvalidAdmin: u64 = 2;

public(package) macro fun invalid_admin(): u64 {
    2
}

#[test_only]
const EOutdatedPackageVersion: u64 = 3;

public(package) macro fun outdated_package_version(): u64 {
    3
}

#[test_only]
const ERemoveCurrentVersionNotAllowed: u64 = 4;

public(package) macro fun remove_current_version_not_allowed(): u64 {
    4
}

#[test_only]
const ETreasuryMustHaveNoSupply: u64 = 5;

public(package) macro fun treasury_must_have_no_supply(): u64 {
    5
}

// === Protocol Request Module Errors ===

#[test_only]
const EProtocolApprovalsMismatch: u64 = 6;

public(package) macro fun protocol_approvals_mismatch(): u64 {
    6
}

// === Rebalance Request Module Errors ===

#[test_only]
const ERebalanceWitnessMismatch: u64 = 7;

public(package) macro fun rebalance_witness_mismatch(): u64 {
    7
}

#[test_only]
const ECoinValueMismatch: u64 = 8;

public(package) macro fun coin_value_mismatch(): u64 {
    8
}

// === Withdraw Request Module Errors ===

#[test_only]
const EWithdrawWitnessMismatch: u64 = 9;

public(package) macro fun withdraw_witness_mismatch(): u64 {
    9
}

#[test_only]
const EWithdrawAmountMismatch: u64 = 10;

public(package) macro fun withdraw_amount_mismatch(): u64 {
    10
}

// === Inner Module Errors ===

#[test_only]
const EProtocolPaused: u64 = 11;

public(package) macro fun protocol_paused(): u64 {
    11
}

#[test_only]
const EZeroCoinValue: u64 = 12;

public(package) macro fun zero_coin_value(): u64 {
    12
}

#[test_only]
const EInsufficientLiquidity: u64 = 13;

public(package) macro fun insufficient_liquidity(): u64 {
    13
}

// === Vector Errors ===

#[test_only]
const EVectorLengthMismatch: u64 = 14;

public(package) macro fun vector_length_mismatch(): u64 {
    14
}

// 15 retired — do not reuse.

#[test_only]
const EInvalidAllocationConfig: u64 = 16;

public(package) macro fun invalid_allocation_config(): u64 {
    16
}

#[test_only]
const EZeroSharesMinted: u64 = 17;

public(package) macro fun zero_shares_minted(): u64 {
    17
}

#[test_only]
const EFeeExceedsMaximum: u64 = 18;

public(package) macro fun fee_exceeds_maximum(): u64 {
    18
}

#[test_only]
const EProtocolStillFunded: u64 = 19;

public(package) macro fun protocol_still_funded(): u64 {
    19
}

#[test_only]
const ERebalanceSameProtocol: u64 = 20;

public(package) macro fun rebalance_same_protocol(): u64 {
    20
}
