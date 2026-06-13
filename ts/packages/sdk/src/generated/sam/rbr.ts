/**************************************************************
 * THIS FILE IS GENERATED AND SHOULD NOT BE MANUALLY MODIFIED *
 **************************************************************/


/**
 * Rebalance request hot potato: one funds movement of `amount` between a source
 * (`from_witness`; idle when none) and a sink (`to_witness`; idle when none). The
 * source adapter `fill`s it, the sink adapter `consume`s it (or `consume_idle`
 * credits idle), and having no abilities it cannot be dropped half-way.
 */

import { MoveStruct, normalizeMoveArguments } from '../utils/index.js';
import { bcs } from '@mysten/sui/bcs';
import { type Transaction, type TransactionArgument } from '@mysten/sui/transactions';
import * as type_name from './deps/std/type_name.js';
import * as balance from './deps/sui/balance.js';
const $moduleName = '@local-pkg/sam::rbr';
export const RebalanceRequest = new MoveStruct({ name: `${$moduleName}::RebalanceRequest<phantom CoinIn, phantom SamCoin>`, fields: {
        amount: bcs.u64(),
        from_witness: bcs.option(type_name.TypeName),
        from_balance: balance.Balance,
        to_witness: bcs.option(type_name.TypeName)
    } });
export interface FromWitnessArguments {
    request: TransactionArgument;
}
export interface FromWitnessOptions {
    package?: string;
    arguments: FromWitnessArguments | [
        request: TransactionArgument
    ];
    typeArguments: [
        string,
        string
    ];
}
export function fromWitness(options: FromWitnessOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam';
    const argumentsTypes = [
        null
    ] satisfies (string | null)[];
    const parameterNames = ["request"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'rbr',
        function: 'from_witness',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface ToWitnessArguments {
    request: TransactionArgument;
}
export interface ToWitnessOptions {
    package?: string;
    arguments: ToWitnessArguments | [
        request: TransactionArgument
    ];
    typeArguments: [
        string,
        string
    ];
}
export function toWitness(options: ToWitnessOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam';
    const argumentsTypes = [
        null
    ] satisfies (string | null)[];
    const parameterNames = ["request"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'rbr',
        function: 'to_witness',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface AmountArguments {
    request: TransactionArgument;
}
export interface AmountOptions {
    package?: string;
    arguments: AmountArguments | [
        request: TransactionArgument
    ];
    typeArguments: [
        string,
        string
    ];
}
export function amount(options: AmountOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam';
    const argumentsTypes = [
        null
    ] satisfies (string | null)[];
    const parameterNames = ["request"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'rbr',
        function: 'amount',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}