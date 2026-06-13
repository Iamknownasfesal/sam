/**************************************************************
 * THIS FILE IS GENERATED AND SHOULD NOT BE MANUALLY MODIFIED *
 **************************************************************/


/**
 * Scallop lending adapter. Holds the vault's position as a `MarketCoin<CoinIn>`
 * balance directly on the adapter (Scallop's share token), with the deposited
 * principal tracked in `coin_in` so harvests pull only the interest above it.
 * Scallop pays no separate reward emissions here, so the approve cycle is a single
 * call (`approve_protocol_request`) rather than the begin/harvest/end split the
 * other adapters need.
 */

import { MoveTuple, MoveStruct, normalizeMoveArguments, type RawTransactionArgument } from '../utils/index.js';
import { bcs } from '@mysten/sui/bcs';
import { type Transaction, type TransactionArgument } from '@mysten/sui/transactions';
import * as balance from './deps/sui/balance.js';
import * as apr from './deps/sam_apr/apr.js';
const $moduleName = '@local-pkg/sam-scallop::scallop_adapter';
export const ScallopWitness = new MoveTuple({ name: `${$moduleName}::ScallopWitness<phantom SamCoin>`, fields: [bcs.bool()] });
export const ScallopAdapter = new MoveStruct({ name: `${$moduleName}::ScallopAdapter<phantom Pool, phantom CoinIn, phantom SamCoin>`, fields: {
        id: bcs.Address,
        /** Tracked principal in underlying units; harvests pull only the interest above it. */
        coin_in: bcs.u64(),
        balance: balance.Balance,
        apr: apr.AprState,
        dust: balance.Balance
    } });
export interface NewArguments {
    _: TransactionArgument;
}
export interface NewOptions {
    package?: string;
    arguments: NewArguments | [
        _: TransactionArgument
    ];
    typeArguments: [
        string,
        string,
        string
    ];
}
/** Create and share the adapter for one Scallop market. */
export function _new(options: NewOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-scallop';
    const argumentsTypes = [
        null
    ] satisfies (string | null)[];
    const parameterNames = ["_"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'scallop_adapter',
        function: 'new',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface UpdateAprArguments {
    self: RawTransactionArgument<string>;
    apr: RawTransactionArgument<number | bigint>;
    _: TransactionArgument;
}
export interface UpdateAprOptions {
    package?: string;
    arguments: UpdateAprArguments | [
        self: RawTransactionArgument<string>,
        apr: RawTransactionArgument<number | bigint>,
        _: TransactionArgument
    ];
    typeArguments: [
        string,
        string,
        string
    ];
}
/**
 * Admin: seed the learned APR (routing weight only; the on-chain learning keeps
 * running on top).
 */
export function updateApr(options: UpdateAprOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-scallop';
    const argumentsTypes = [
        null,
        'u256',
        null
    ] satisfies (string | null)[];
    const parameterNames = ["self", "apr", "_"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'scallop_adapter',
        function: 'update_apr',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface ApproveProtocolRequestArguments {
    self: RawTransactionArgument<string>;
    state: RawTransactionArgument<string>;
    market: RawTransactionArgument<string>;
    scaVersion: RawTransactionArgument<string>;
    protocolRequest: TransactionArgument;
    av: TransactionArgument;
}
export interface ApproveProtocolRequestOptions {
    package?: string;
    arguments: ApproveProtocolRequestArguments | [
        self: RawTransactionArgument<string>,
        state: RawTransactionArgument<string>,
        market: RawTransactionArgument<string>,
        scaVersion: RawTransactionArgument<string>,
        protocolRequest: TransactionArgument,
        av: TransactionArgument
    ];
    typeArguments: [
        string,
        string,
        string
    ];
}
/**
 * Approve this reserve onto the shared request: learn the realized APR on-chain
 * from Scallop's market-coin price, harvest the accrued interest, and report the
 * reserve's available liquidity, depth, and routing APR.
 */
export function approveProtocolRequest(options: ApproveProtocolRequestOptions) {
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
    const parameterNames = ["self", "state", "market", "scaVersion", "protocolRequest", "av"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'scallop_adapter',
        function: 'approve_protocol_request',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface AllocateToProtocolArguments {
    self: RawTransactionArgument<string>;
    state: RawTransactionArgument<string>;
    market: RawTransactionArgument<string>;
    scaVersion: RawTransactionArgument<string>;
    rebalanceRequest: TransactionArgument;
    av: TransactionArgument;
}
export interface AllocateToProtocolOptions {
    package?: string;
    arguments: AllocateToProtocolArguments | [
        self: RawTransactionArgument<string>,
        state: RawTransactionArgument<string>,
        market: RawTransactionArgument<string>,
        scaVersion: RawTransactionArgument<string>,
        rebalanceRequest: TransactionArgument,
        av: TransactionArgument
    ];
    typeArguments: [
        string,
        string,
        string
    ];
}
/**
 * Consume a rebalance request bound for Scallop and mint its funds into the market
 * position.
 */
export function allocateToProtocol(options: AllocateToProtocolOptions) {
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
    const parameterNames = ["self", "state", "market", "scaVersion", "rebalanceRequest", "av"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'scallop_adapter',
        function: 'allocate_to_protocol',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface WithdrawWdrArguments {
    self: RawTransactionArgument<string>;
    state: RawTransactionArgument<string>;
    market: RawTransactionArgument<string>;
    scaVersion: RawTransactionArgument<string>;
    withdrawRequest: TransactionArgument;
    av: TransactionArgument;
}
export interface WithdrawWdrOptions {
    package?: string;
    arguments: WithdrawWdrArguments | [
        self: RawTransactionArgument<string>,
        state: RawTransactionArgument<string>,
        market: RawTransactionArgument<string>,
        scaVersion: RawTransactionArgument<string>,
        withdrawRequest: TransactionArgument,
        av: TransactionArgument
    ];
    typeArguments: [
        string,
        string,
        string
    ];
}
/** Fill a user withdraw request from the Scallop market. */
export function withdrawWdr(options: WithdrawWdrOptions) {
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
    const parameterNames = ["self", "state", "market", "scaVersion", "withdrawRequest", "av"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'scallop_adapter',
        function: 'withdraw_wdr',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface WithdrawRbrArguments {
    self: RawTransactionArgument<string>;
    state: RawTransactionArgument<string>;
    market: RawTransactionArgument<string>;
    scaVersion: RawTransactionArgument<string>;
    rebalanceRequest: TransactionArgument;
    av: TransactionArgument;
}
export interface WithdrawRbrOptions {
    package?: string;
    arguments: WithdrawRbrArguments | [
        self: RawTransactionArgument<string>,
        state: RawTransactionArgument<string>,
        market: RawTransactionArgument<string>,
        scaVersion: RawTransactionArgument<string>,
        rebalanceRequest: TransactionArgument,
        av: TransactionArgument
    ];
    typeArguments: [
        string,
        string,
        string
    ];
}
/**
 * Fill the from-side of a rebalance request from the Scallop market, so funds can
 * be moved from Scallop to another protocol or back to idle. Mirrors
 * `withdraw_wdr` but settles a `RebalanceRequest`.
 */
export function withdrawRbr(options: WithdrawRbrOptions) {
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
    const parameterNames = ["self", "state", "market", "scaVersion", "rebalanceRequest", "av"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'scallop_adapter',
        function: 'withdraw_rbr',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface WitnessTypeOptions {
    package?: string;
    arguments?: [
    ];
    typeArguments: [
        string
    ];
}
/** The witness type this adapter approves and consumes requests with. */
export function witnessType(options: WitnessTypeOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-scallop';
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'scallop_adapter',
        function: 'witness_type',
        typeArguments: options.typeArguments
    });
}