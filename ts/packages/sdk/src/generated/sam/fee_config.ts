/**************************************************************
 * THIS FILE IS GENERATED AND SHOULD NOT BE MANUALLY MODIFIED *
 **************************************************************/


/**
 * The vault's fee schedule in basis points: `deposit` and `withdraw` are taken
 * from user flows, `protocol` from harvested earnings. All start at zero and are
 * hard-capped at `MAX_FEE_BPS`.
 */

import { MoveStruct, normalizeMoveArguments } from '../utils/index.js';
import { type Transaction, type TransactionArgument } from '@mysten/sui/transactions';
import * as bps from './deps/interest_bps/bps.js';
const $moduleName = '@local-pkg/sam::fee_config';
export const FeeConfig = new MoveStruct({ name: `${$moduleName}::FeeConfig`, fields: {
        protocol: bps.BPS,
        deposit: bps.BPS,
        withdraw: bps.BPS
    } });
export interface ProtocolArguments {
    self: TransactionArgument;
}
export interface ProtocolOptions {
    package?: string;
    arguments: ProtocolArguments | [
        self: TransactionArgument
    ];
}
export function protocol(options: ProtocolOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam';
    const argumentsTypes = [
        null
    ] satisfies (string | null)[];
    const parameterNames = ["self"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'fee_config',
        function: 'protocol',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
    });
}
export interface WithdrawArguments {
    self: TransactionArgument;
}
export interface WithdrawOptions {
    package?: string;
    arguments: WithdrawArguments | [
        self: TransactionArgument
    ];
}
export function withdraw(options: WithdrawOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam';
    const argumentsTypes = [
        null
    ] satisfies (string | null)[];
    const parameterNames = ["self"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'fee_config',
        function: 'withdraw',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
    });
}
export interface DepositArguments {
    self: TransactionArgument;
}
export interface DepositOptions {
    package?: string;
    arguments: DepositArguments | [
        self: TransactionArgument
    ];
}
export function deposit(options: DepositOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam';
    const argumentsTypes = [
        null
    ] satisfies (string | null)[];
    const parameterNames = ["self"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'fee_config',
        function: 'deposit',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
    });
}