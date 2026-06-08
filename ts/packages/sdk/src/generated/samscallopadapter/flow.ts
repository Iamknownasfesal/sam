/**************************************************************
 * THIS FILE IS GENERATED AND SHOULD NOT BE MANUALLY MODIFIED *
 **************************************************************/


/**
 * PTB-composable Scallop half of the deposit/withdraw/rebalance flow.
 * `approve_scallop` reports the reserve onto the shared request;
 * `allocate_scallop` deploys the matching rebalance requests and returns the rest
 * as a leftover vector; `fill_scallop` settles the matching withdraw requests in
 * place and passes the vector through. The caller chains one call per protocol and
 * hands the final leftover to the next adapter package.
 */

import { type Transaction, type TransactionArgument } from '@mysten/sui/transactions';
import { normalizeMoveArguments, type RawTransactionArgument } from '../utils/index.js';
export interface ApproveScallopArguments {
    state: RawTransactionArgument<string>;
    ptr: TransactionArgument;
    scallop: RawTransactionArgument<string>;
    market: RawTransactionArgument<string>;
    scaVersion: RawTransactionArgument<string>;
    av: TransactionArgument;
}
export interface ApproveScallopOptions {
    package?: string;
    arguments: ApproveScallopArguments | [
        state: RawTransactionArgument<string>,
        ptr: TransactionArgument,
        scallop: RawTransactionArgument<string>,
        market: RawTransactionArgument<string>,
        scaVersion: RawTransactionArgument<string>,
        av: TransactionArgument
    ];
    typeArguments: [
        string,
        string,
        string
    ];
}
/** Approve the Scallop reserve onto the shared request. */
export function approveScallop(options: ApproveScallopOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-scallop';
    const argumentsTypes = [
        null,
        null,
        null,
        null,
        null,
        '0x2::clock::Clock',
        null
    ] satisfies (string | null)[];
    const parameterNames = ["state", "ptr", "scallop", "market", "scaVersion", "av"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'flow',
        function: 'approve_scallop',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface AllocateScallopArguments {
    state: RawTransactionArgument<string>;
    requests: TransactionArgument;
    scallop: RawTransactionArgument<string>;
    market: RawTransactionArgument<string>;
    scaVersion: RawTransactionArgument<string>;
    av: TransactionArgument;
}
export interface AllocateScallopOptions {
    package?: string;
    arguments: AllocateScallopArguments | [
        state: RawTransactionArgument<string>,
        requests: TransactionArgument,
        scallop: RawTransactionArgument<string>,
        market: RawTransactionArgument<string>,
        scaVersion: RawTransactionArgument<string>,
        av: TransactionArgument
    ];
    typeArguments: [
        string,
        string,
        string
    ];
}
/** Deploy the Scallop share of the rebalance requests; return the rest untouched. */
export function allocateScallop(options: AllocateScallopOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-scallop';
    const argumentsTypes = [
        null,
        'vector<null>',
        null,
        null,
        null,
        '0x2::clock::Clock',
        null
    ] satisfies (string | null)[];
    const parameterNames = ["state", "requests", "scallop", "market", "scaVersion", "av"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'flow',
        function: 'allocate_scallop',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface FillRebalanceScallopArguments {
    state: RawTransactionArgument<string>;
    requests: TransactionArgument;
    scallop: RawTransactionArgument<string>;
    market: RawTransactionArgument<string>;
    scaVersion: RawTransactionArgument<string>;
    av: TransactionArgument;
}
export interface FillRebalanceScallopOptions {
    package?: string;
    arguments: FillRebalanceScallopArguments | [
        state: RawTransactionArgument<string>,
        requests: TransactionArgument,
        scallop: RawTransactionArgument<string>,
        market: RawTransactionArgument<string>,
        scaVersion: RawTransactionArgument<string>,
        av: TransactionArgument
    ];
    typeArguments: [
        string,
        string,
        string
    ];
}
/**
 * Fill the Scallop from-side of the rebalance requests: withdraw the requested
 * amount and settle it into each request whose source is Scallop (moves and
 * reclaims). Passes the rest through.
 */
export function fillRebalanceScallop(options: FillRebalanceScallopOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-scallop';
    const argumentsTypes = [
        null,
        'vector<null>',
        null,
        null,
        null,
        '0x2::clock::Clock',
        null
    ] satisfies (string | null)[];
    const parameterNames = ["state", "requests", "scallop", "market", "scaVersion", "av"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'flow',
        function: 'fill_rebalance_scallop',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface FillScallopArguments {
    state: RawTransactionArgument<string>;
    requests: TransactionArgument;
    scallop: RawTransactionArgument<string>;
    market: RawTransactionArgument<string>;
    scaVersion: RawTransactionArgument<string>;
    av: TransactionArgument;
}
export interface FillScallopOptions {
    package?: string;
    arguments: FillScallopArguments | [
        state: RawTransactionArgument<string>,
        requests: TransactionArgument,
        scallop: RawTransactionArgument<string>,
        market: RawTransactionArgument<string>,
        scaVersion: RawTransactionArgument<string>,
        av: TransactionArgument
    ];
    typeArguments: [
        string,
        string,
        string
    ];
}
/** Fill the Scallop withdraw requests; leave the rest for the next protocol. */
export function fillScallop(options: FillScallopOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-scallop';
    const argumentsTypes = [
        null,
        'vector<null>',
        null,
        null,
        null,
        '0x2::clock::Clock',
        null
    ] satisfies (string | null)[];
    const parameterNames = ["state", "requests", "scallop", "market", "scaVersion", "av"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'flow',
        function: 'fill_scallop',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}