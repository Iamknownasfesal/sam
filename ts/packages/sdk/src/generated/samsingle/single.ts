/**************************************************************
 * THIS FILE IS GENERATED AND SHOULD NOT BE MANUALLY MODIFIED *
 **************************************************************/


/**
 * Production entry point for the samSUI vault (CoinIn = SUI, SamCoin = SAMSUI)
 * over Scallop + Suilend. Uses the on-chain-harvest approvals (no reward oracle),
 * the staked-SUI Suilend flow, and the permissionless score-based
 * `rebalance_optimal`.
 */

import { type Transaction } from '@mysten/sui/transactions';
import { normalizeMoveArguments, type RawTransactionArgument } from '../utils/index.js';
export interface DepositArguments {
    state: RawTransactionArgument<string>;
    coinIn: RawTransactionArgument<string>;
    scallopAdapter: RawTransactionArgument<string>;
    suilendAdapter: RawTransactionArgument<string>;
    market: RawTransactionArgument<string>;
    scaVersion: RawTransactionArgument<string>;
    lendingMarket: RawTransactionArgument<string>;
    av: RawTransactionArgument<string>;
}
export interface DepositOptions {
    package?: string;
    arguments: DepositArguments | [
        state: RawTransactionArgument<string>,
        coinIn: RawTransactionArgument<string>,
        scallopAdapter: RawTransactionArgument<string>,
        suilendAdapter: RawTransactionArgument<string>,
        market: RawTransactionArgument<string>,
        scaVersion: RawTransactionArgument<string>,
        lendingMarket: RawTransactionArgument<string>,
        av: RawTransactionArgument<string>
    ];
    typeArguments: [
        string,
        string
    ];
}
export function deposit(options: DepositOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-single';
    const argumentsTypes = [
        null,
        null,
        null,
        null,
        null,
        null,
        null,
        '0x3::sui_system::SuiSystemState',
        '0x2::clock::Clock',
        null
    ] satisfies (string | null)[];
    const parameterNames = ["state", "coinIn", "scallopAdapter", "suilendAdapter", "market", "scaVersion", "lendingMarket", "av"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'single',
        function: 'deposit',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface WithdrawArguments {
    state: RawTransactionArgument<string>;
    samCoin: RawTransactionArgument<string>;
    scallopAdapter: RawTransactionArgument<string>;
    suilendAdapter: RawTransactionArgument<string>;
    market: RawTransactionArgument<string>;
    scaVersion: RawTransactionArgument<string>;
    lendingMarket: RawTransactionArgument<string>;
    av: RawTransactionArgument<string>;
}
export interface WithdrawOptions {
    package?: string;
    arguments: WithdrawArguments | [
        state: RawTransactionArgument<string>,
        samCoin: RawTransactionArgument<string>,
        scallopAdapter: RawTransactionArgument<string>,
        suilendAdapter: RawTransactionArgument<string>,
        market: RawTransactionArgument<string>,
        scaVersion: RawTransactionArgument<string>,
        lendingMarket: RawTransactionArgument<string>,
        av: RawTransactionArgument<string>
    ];
    typeArguments: [
        string,
        string
    ];
}
export function withdraw(options: WithdrawOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-single';
    const argumentsTypes = [
        null,
        null,
        null,
        null,
        null,
        null,
        null,
        '0x3::sui_system::SuiSystemState',
        '0x2::clock::Clock',
        null
    ] satisfies (string | null)[];
    const parameterNames = ["state", "samCoin", "scallopAdapter", "suilendAdapter", "market", "scaVersion", "lendingMarket", "av"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'single',
        function: 'withdraw',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface RebalanceArguments {
    state: RawTransactionArgument<string>;
    scallopAdapter: RawTransactionArgument<string>;
    suilendAdapter: RawTransactionArgument<string>;
    market: RawTransactionArgument<string>;
    scaVersion: RawTransactionArgument<string>;
    lendingMarket: RawTransactionArgument<string>;
    av: RawTransactionArgument<string>;
}
export interface RebalanceOptions {
    package?: string;
    arguments: RebalanceArguments | [
        state: RawTransactionArgument<string>,
        scallopAdapter: RawTransactionArgument<string>,
        suilendAdapter: RawTransactionArgument<string>,
        market: RawTransactionArgument<string>,
        scaVersion: RawTransactionArgument<string>,
        lendingMarket: RawTransactionArgument<string>,
        av: RawTransactionArgument<string>
    ];
    typeArguments: [
        string,
        string
    ];
}
/**
 * Permissionless: distributes the vault's idle balance across Scallop + Suilend by
 * score = apr x depth.
 */
export function rebalance(options: RebalanceOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-single';
    const argumentsTypes = [
        null,
        null,
        null,
        null,
        null,
        null,
        '0x3::sui_system::SuiSystemState',
        '0x2::clock::Clock',
        null
    ] satisfies (string | null)[];
    const parameterNames = ["state", "scallopAdapter", "suilendAdapter", "market", "scaVersion", "lendingMarket", "av"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'single',
        function: 'rebalance',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}