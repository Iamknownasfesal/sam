/**************************************************************
 * THIS FILE IS GENERATED AND SHOULD NOT BE MANUALLY MODIFIED *
 **************************************************************/


/**
 * Reward-emission APR learning, the companion of `sam_apr::apr`.
 * 
 * The base APR is learned from the protocol's own per-share ratio and so captures
 * only the lending interest. Liquidity-mining rewards are paid as separate tokens
 * that never move that ratio, so an adapter that harvests and swaps rewards to
 * `CoinIn` records their realized value separately via `record` (a reward below
 * the swap floor stays buffered, contributing 0 to a cycle), and `accrue`
 * annualizes the accumulated flow against the deposited principal once enough time
 * has elapsed. A cycle with no realized reward keeps the previously learned value
 * rather than zeroing it, so buffering does not make the weight flap. The result
 * is added to the base APR to form the routing weight; it never affects valuation.
 * 
 * All APR values are Fixed18 raw u256 (1e18 = 100%).
 */

import { MoveStruct, normalizeMoveArguments, type RawTransactionArgument } from '../utils/index.js';
import { bcs } from '@mysten/sui/bcs';
import { type Transaction, type TransactionArgument } from '@mysten/sui/transactions';
const $moduleName = '@local-pkg/sam-apr::reward_apr';
export const RewardAprState = new MoveStruct({ name: `${$moduleName}::RewardAprState`, fields: {
        apr: bcs.u256(),
        flow: bcs.u64(),
        last_sync_ms: bcs.u64()
    } });
export interface NewOptions {
    package?: string;
    arguments?: [
    ];
}
/** A fresh state (APR 0, no flow; the first `accrue` only starts the clock). */
export function _new(options: NewOptions = {}) {
    const packageAddress = options.package ?? '@local-pkg/sam-apr';
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'reward_apr',
        function: 'new',
    });
}
export interface ValueArguments {
    self: TransactionArgument;
}
export interface ValueOptions {
    package?: string;
    arguments: ValueArguments | [
        self: TransactionArgument
    ];
}
/** The learned reward APR (Fixed18 raw). */
export function value(options: ValueOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-apr';
    const argumentsTypes = [
        null
    ] satisfies (string | null)[];
    const parameterNames = ["self"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'reward_apr',
        function: 'value',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
    });
}
export interface RecordArguments {
    self: TransactionArgument;
    value: RawTransactionArgument<number | bigint>;
}
export interface RecordOptions {
    package?: string;
    arguments: RecordArguments | [
        self: TransactionArgument,
        value: RawTransactionArgument<number | bigint>
    ];
}
/**
 * Record the realized `CoinIn` value of one harvested-and-swapped reward into the
 * open window.
 */
export function record(options: RecordOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-apr';
    const argumentsTypes = [
        null,
        'u64'
    ] satisfies (string | null)[];
    const parameterNames = ["self", "value"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'reward_apr',
        function: 'record',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
    });
}
export interface AccrueArguments {
    self: TransactionArgument;
    principal: RawTransactionArgument<number | bigint>;
    nowMs: RawTransactionArgument<number | bigint>;
}
export interface AccrueOptions {
    package?: string;
    arguments: AccrueArguments | [
        self: TransactionArgument,
        principal: RawTransactionArgument<number | bigint>,
        nowMs: RawTransactionArgument<number | bigint>
    ];
}
/**
 * Annualize the accumulated flow against `principal`. Re-learns the APR and opens
 * a new window only once the minimum window has elapsed; otherwise the flow keeps
 * accumulating and the previously learned APR is retained.
 */
export function accrue(options: AccrueOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-apr';
    const argumentsTypes = [
        null,
        'u64',
        'u64'
    ] satisfies (string | null)[];
    const parameterNames = ["self", "principal", "nowMs"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'reward_apr',
        function: 'accrue',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
    });
}