/**************************************************************
 * THIS FILE IS GENERATED AND SHOULD NOT BE MANUALLY MODIFIED *
 **************************************************************/


/**
 * Withdraw request hot potato: the protocol-sourced part of one user redemption.
 * `state::withdraw` issues one per protocol that must contribute, the adapter
 * named by `witness` `fill`s it, and `state::consume_withdraw_request` settles it
 * into the payout; having no abilities it cannot be dropped half-way.
 */

import { MoveStruct, normalizeMoveArguments } from '../utils/index.js';
import { bcs } from '@mysten/sui/bcs';
import { type Transaction, type TransactionArgument } from '@mysten/sui/transactions';
import * as balance from './deps/sui/balance.js';
import * as type_name from './deps/std/type_name.js';
const $moduleName = '@local-pkg/sam::wdr';
export const WithdrawRequest = new MoveStruct({ name: `${$moduleName}::WithdrawRequest<phantom CoinIn, phantom SamCoin>`, fields: {
        coin_amount: bcs.u64(),
        balance: balance.Balance,
        witness: type_name.TypeName
    } });
export interface GetCoinAmountArguments {
    request: TransactionArgument;
}
export interface GetCoinAmountOptions {
    package?: string;
    arguments: GetCoinAmountArguments | [
        request: TransactionArgument
    ];
    typeArguments: [
        string,
        string
    ];
}
export function getCoinAmount(options: GetCoinAmountOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam';
    const argumentsTypes = [
        null
    ] satisfies (string | null)[];
    const parameterNames = ["request"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'wdr',
        function: 'get_coin_amount',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface GetWitnessArguments {
    request: TransactionArgument;
}
export interface GetWitnessOptions {
    package?: string;
    arguments: GetWitnessArguments | [
        request: TransactionArgument
    ];
    typeArguments: [
        string,
        string
    ];
}
export function getWitness(options: GetWitnessOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam';
    const argumentsTypes = [
        null
    ] satisfies (string | null)[];
    const parameterNames = ["request"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'wdr',
        function: 'get_witness',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}