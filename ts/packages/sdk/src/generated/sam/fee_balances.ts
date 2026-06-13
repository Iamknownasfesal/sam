/**************************************************************
 * THIS FILE IS GENERATED AND SHOULD NOT BE MANUALLY MODIFIED *
 **************************************************************/


/**
 * Accrued-fee custody, split by source (deposit / withdraw / protocol) so each
 * stream is separately observable on-chain; withdrawn together by the admin.
 */

import { MoveStruct, normalizeMoveArguments } from '../utils/index.js';
import { type Transaction, type TransactionArgument } from '@mysten/sui/transactions';
import * as balance from './deps/sui/balance.js';
const $moduleName = '@local-pkg/sam::fee_balances';
export const FeeBalances = new MoveStruct({ name: `${$moduleName}::FeeBalances<phantom T>`, fields: {
        deposit: balance.Balance,
        withdraw: balance.Balance,
        protocol: balance.Balance
    } });
export interface DepositArguments {
    self: TransactionArgument;
}
export interface DepositOptions {
    package?: string;
    arguments: DepositArguments | [
        self: TransactionArgument
    ];
    typeArguments: [
        string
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
        module: 'fee_balances',
        function: 'deposit',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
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
    typeArguments: [
        string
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
        module: 'fee_balances',
        function: 'withdraw',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface ProtocolArguments {
    self: TransactionArgument;
}
export interface ProtocolOptions {
    package?: string;
    arguments: ProtocolArguments | [
        self: TransactionArgument
    ];
    typeArguments: [
        string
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
        module: 'fee_balances',
        function: 'protocol',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}