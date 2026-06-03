/**************************************************************
 * THIS FILE IS GENERATED AND SHOULD NOT BE MANUALLY MODIFIED *
 **************************************************************/
import { MoveTuple, MoveStruct, normalizeMoveArguments, type RawTransactionArgument } from '../utils/index.js';
import { bcs } from '@mysten/sui/bcs';
import { type Transaction } from '@mysten/sui/transactions';
import * as vec_set from './deps/sui/vec_set.js';
const $moduleName = '@local-pkg/sam::acl';
export const AdminWitness = new MoveTuple({ name: `${$moduleName}::AdminWitness<phantom T>`, fields: [bcs.bool()] });
export const SuperAdmin = new MoveStruct({ name: `${$moduleName}::SuperAdmin<phantom T>`, fields: {
        id: bcs.Address,
        new_admin: bcs.Address,
        start: bcs.u64()
    } });
export const Admin = new MoveStruct({ name: `${$moduleName}::Admin<phantom T>`, fields: {
        id: bcs.Address
    } });
export const ACL = new MoveStruct({ name: `${$moduleName}::ACL<phantom T>`, fields: {
        id: bcs.Address,
        admins: vec_set.VecSet(bcs.Address)
    } });
export interface NewAdminArguments {
    acl: RawTransactionArgument<string>;
    _: RawTransactionArgument<string>;
}
export interface NewAdminOptions {
    package?: string;
    arguments: NewAdminArguments | [
        acl: RawTransactionArgument<string>,
        _: RawTransactionArgument<string>
    ];
    typeArguments: [
        string
    ];
}
export function newAdmin(options: NewAdminOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam';
    const argumentsTypes = [
        null,
        null
    ] satisfies (string | null)[];
    const parameterNames = ["acl", "_"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'acl',
        function: 'new_admin',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface NewAndTransferArguments {
    acl: RawTransactionArgument<string>;
    superAdmin: RawTransactionArgument<string>;
    newAdmin: RawTransactionArgument<string>;
}
export interface NewAndTransferOptions {
    package?: string;
    arguments: NewAndTransferArguments | [
        acl: RawTransactionArgument<string>,
        superAdmin: RawTransactionArgument<string>,
        newAdmin: RawTransactionArgument<string>
    ];
    typeArguments: [
        string
    ];
}
export function newAndTransfer(options: NewAndTransferOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam';
    const argumentsTypes = [
        null,
        null,
        'address'
    ] satisfies (string | null)[];
    const parameterNames = ["acl", "superAdmin", "newAdmin"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'acl',
        function: 'new_and_transfer',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface RevokeArguments {
    acl: RawTransactionArgument<string>;
    _: RawTransactionArgument<string>;
    oldAdmin: RawTransactionArgument<string>;
}
export interface RevokeOptions {
    package?: string;
    arguments: RevokeArguments | [
        acl: RawTransactionArgument<string>,
        _: RawTransactionArgument<string>,
        oldAdmin: RawTransactionArgument<string>
    ];
    typeArguments: [
        string
    ];
}
export function revoke(options: RevokeOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam';
    const argumentsTypes = [
        null,
        null,
        'address'
    ] satisfies (string | null)[];
    const parameterNames = ["acl", "_", "oldAdmin"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'acl',
        function: 'revoke',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface IsAdminArguments {
    acl: RawTransactionArgument<string>;
    admin: RawTransactionArgument<string>;
}
export interface IsAdminOptions {
    package?: string;
    arguments: IsAdminArguments | [
        acl: RawTransactionArgument<string>,
        admin: RawTransactionArgument<string>
    ];
    typeArguments: [
        string
    ];
}
export function isAdmin(options: IsAdminOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam';
    const argumentsTypes = [
        null,
        'address'
    ] satisfies (string | null)[];
    const parameterNames = ["acl", "admin"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'acl',
        function: 'is_admin',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface SignInArguments {
    acl: RawTransactionArgument<string>;
    admin: RawTransactionArgument<string>;
}
export interface SignInOptions {
    package?: string;
    arguments: SignInArguments | [
        acl: RawTransactionArgument<string>,
        admin: RawTransactionArgument<string>
    ];
    typeArguments: [
        string
    ];
}
export function signIn(options: SignInOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam';
    const argumentsTypes = [
        null,
        null
    ] satisfies (string | null)[];
    const parameterNames = ["acl", "admin"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'acl',
        function: 'sign_in',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface DestroyAdminArguments {
    acl: RawTransactionArgument<string>;
    admin: RawTransactionArgument<string>;
}
export interface DestroyAdminOptions {
    package?: string;
    arguments: DestroyAdminArguments | [
        acl: RawTransactionArgument<string>,
        admin: RawTransactionArgument<string>
    ];
    typeArguments: [
        string
    ];
}
export function destroyAdmin(options: DestroyAdminOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam';
    const argumentsTypes = [
        null,
        null
    ] satisfies (string | null)[];
    const parameterNames = ["acl", "admin"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'acl',
        function: 'destroy_admin',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface StartTransferArguments {
    superAdmin: RawTransactionArgument<string>;
    newAdmin: RawTransactionArgument<string>;
}
export interface StartTransferOptions {
    package?: string;
    arguments: StartTransferArguments | [
        superAdmin: RawTransactionArgument<string>,
        newAdmin: RawTransactionArgument<string>
    ];
    typeArguments: [
        string
    ];
}
export function startTransfer(options: StartTransferOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam';
    const argumentsTypes = [
        null,
        'address'
    ] satisfies (string | null)[];
    const parameterNames = ["superAdmin", "newAdmin"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'acl',
        function: 'start_transfer',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface FinishTransferArguments {
    superAdmin: RawTransactionArgument<string>;
}
export interface FinishTransferOptions {
    package?: string;
    arguments: FinishTransferArguments | [
        superAdmin: RawTransactionArgument<string>
    ];
    typeArguments: [
        string
    ];
}
export function finishTransfer(options: FinishTransferOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam';
    const argumentsTypes = [
        null
    ] satisfies (string | null)[];
    const parameterNames = ["superAdmin"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'acl',
        function: 'finish_transfer',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface DestroyArguments {
    superAdmin: RawTransactionArgument<string>;
}
export interface DestroyOptions {
    package?: string;
    arguments: DestroyArguments | [
        superAdmin: RawTransactionArgument<string>
    ];
    typeArguments: [
        string
    ];
}
export function destroy(options: DestroyOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam';
    const argumentsTypes = [
        null
    ] satisfies (string | null)[];
    const parameterNames = ["superAdmin"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'acl',
        function: 'destroy',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}