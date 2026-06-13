/**************************************************************
 * THIS FILE IS GENERATED AND SHOULD NOT BE MANUALLY MODIFIED *
 **************************************************************/


/**
 * Package-version gating. The shared `AV` object holds the set of package versions
 * currently allowed to serve; every entry point exchanges it for an
 * `AllowedVersions` snapshot and asserts its own compiled `PACKAGE_VERSION` is in
 * the set, so superseded packages stop working the moment the admin removes their
 * version after an upgrade.
 */

import { MoveStruct, MoveTuple, normalizeMoveArguments, type RawTransactionArgument } from '../utils/index.js';
import { bcs } from '@mysten/sui/bcs';
import { type Transaction, type TransactionArgument } from '@mysten/sui/transactions';
import * as vec_set from './deps/sui/vec_set.js';
const $moduleName = '@local-pkg/sam::sam_allowed_versions';
export const AV = new MoveStruct({ name: `${$moduleName}::AV`, fields: {
        id: bcs.Address,
        allowed_versions: vec_set.VecSet(bcs.u64())
    } });
export const AllowedVersions = new MoveTuple({ name: `${$moduleName}::AllowedVersions`, fields: [bcs.vector(bcs.u64())] });
export interface GetAllowedVersionsArguments {
    self: RawTransactionArgument<string>;
}
export interface GetAllowedVersionsOptions {
    package?: string;
    arguments: GetAllowedVersionsArguments | [
        self: RawTransactionArgument<string>
    ];
}
export function getAllowedVersions(options: GetAllowedVersionsOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam';
    const argumentsTypes = [
        null
    ] satisfies (string | null)[];
    const parameterNames = ["self"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'sam_allowed_versions',
        function: 'get_allowed_versions',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
    });
}
export interface AddArguments {
    self: RawTransactionArgument<string>;
    _: TransactionArgument;
    version: RawTransactionArgument<number | bigint>;
}
export interface AddOptions {
    package?: string;
    arguments: AddArguments | [
        self: RawTransactionArgument<string>,
        _: TransactionArgument,
        version: RawTransactionArgument<number | bigint>
    ];
}
export function add(options: AddOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam';
    const argumentsTypes = [
        null,
        null,
        'u64'
    ] satisfies (string | null)[];
    const parameterNames = ["self", "_", "version"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'sam_allowed_versions',
        function: 'add',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
    });
}
export interface RemoveArguments {
    self: RawTransactionArgument<string>;
    _: TransactionArgument;
    version: RawTransactionArgument<number | bigint>;
}
export interface RemoveOptions {
    package?: string;
    arguments: RemoveArguments | [
        self: RawTransactionArgument<string>,
        _: TransactionArgument,
        version: RawTransactionArgument<number | bigint>
    ];
}
export function remove(options: RemoveOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam';
    const argumentsTypes = [
        null,
        null,
        'u64'
    ] satisfies (string | null)[];
    const parameterNames = ["self", "_", "version"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'sam_allowed_versions',
        function: 'remove',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
    });
}