/**************************************************************
 * THIS FILE IS GENERATED AND SHOULD NOT BE MANUALLY MODIFIED *
 **************************************************************/


/**
 * On-chain, oracle-free APR learning, shared across adapter packages.
 * 
 * Each adapter measures the realized yield its own position earned between two
 * points in time (the protocol-reported per-share ratio) and annualizes it. The
 * result is stored on the adapter and used purely as a routing weight; it never
 * affects valuation. Functions are `public` because adapters live in separate
 * packages (Scallop/Suilend vs NAVI) that cannot depend on each other; each only
 * ever passes its own `&mut UID`.
 */

import { MoveTuple, normalizeMoveArguments, type RawTransactionArgument } from '../utils/index.js';
import { bcs } from '@mysten/sui/bcs';
import { type Transaction } from '@mysten/sui/transactions';
const $moduleName = '@local-pkg/sam-apr::apr';
export const SyncKey = new MoveTuple({ name: `${$moduleName}::SyncKey`, fields: [bcs.bool()] });
export const RatioKey = new MoveTuple({ name: `${$moduleName}::RatioKey`, fields: [bcs.bool()] });
export interface LastRatioArguments {
    id: RawTransactionArgument<string>;
}
export interface LastRatioOptions {
    package?: string;
    arguments: LastRatioArguments | [
        id: RawTransactionArgument<string>
    ];
}
export function lastRatio(options: LastRatioOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-apr';
    const argumentsTypes = [
        '0x2::object::ID'
    ] satisfies (string | null)[];
    const parameterNames = ["id"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'apr',
        function: 'last_ratio',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
    });
}
export interface RatioFromAmountsArguments {
    value: RawTransactionArgument<number | bigint>;
    shares: RawTransactionArgument<number | bigint>;
}
export interface RatioFromAmountsOptions {
    package?: string;
    arguments: RatioFromAmountsArguments | [
        value: RawTransactionArgument<number | bigint>,
        shares: RawTransactionArgument<number | bigint>
    ];
}
/** Per-share ratio (Fixed18 raw) from an underlying `value` and `shares` count. */
export function ratioFromAmounts(options: RatioFromAmountsOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-apr';
    const argumentsTypes = [
        'u64',
        'u64'
    ] satisfies (string | null)[];
    const parameterNames = ["value", "shares"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'apr',
        function: 'ratio_from_amounts',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
    });
}
export interface UpdateAprFromRatioArguments {
    id: RawTransactionArgument<string>;
    prevApr: RawTransactionArgument<number | bigint>;
    currentRatio: RawTransactionArgument<number | bigint>;
    nowMs: RawTransactionArgument<number | bigint>;
}
export interface UpdateAprFromRatioOptions {
    package?: string;
    arguments: UpdateAprFromRatioArguments | [
        id: RawTransactionArgument<string>,
        prevApr: RawTransactionArgument<number | bigint>,
        currentRatio: RawTransactionArgument<number | bigint>,
        nowMs: RawTransactionArgument<number | bigint>
    ];
}
/**
 * Update the stored APR from the protocol's own per-share ratio growth. The
 * ratio's own scale cancels in the growth fraction, so any consistent fixed-point
 * scale works.
 */
export function updateAprFromRatio(options: UpdateAprFromRatioOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-apr';
    const argumentsTypes = [
        '0x2::object::ID',
        'u256',
        'u256',
        'u64'
    ] satisfies (string | null)[];
    const parameterNames = ["id", "prevApr", "currentRatio", "nowMs"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'apr',
        function: 'update_apr_from_ratio',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
    });
}
export interface LastSyncMsArguments {
    id: RawTransactionArgument<string>;
}
export interface LastSyncMsOptions {
    package?: string;
    arguments: LastSyncMsArguments | [
        id: RawTransactionArgument<string>
    ];
}
export function lastSyncMs(options: LastSyncMsOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-apr';
    const argumentsTypes = [
        '0x2::object::ID'
    ] satisfies (string | null)[];
    const parameterNames = ["id"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'apr',
        function: 'last_sync_ms',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
    });
}
export interface SetSyncMsArguments {
    id: RawTransactionArgument<string>;
    nowMs: RawTransactionArgument<number | bigint>;
}
export interface SetSyncMsOptions {
    package?: string;
    arguments: SetSyncMsArguments | [
        id: RawTransactionArgument<string>,
        nowMs: RawTransactionArgument<number | bigint>
    ];
}
export function setSyncMs(options: SetSyncMsOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-apr';
    const argumentsTypes = [
        '0x2::object::ID',
        'u64'
    ] satisfies (string | null)[];
    const parameterNames = ["id", "nowMs"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'apr',
        function: 'set_sync_ms',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
    });
}
export interface RealizedArguments {
    prevApr: RawTransactionArgument<number | bigint>;
    coinIn: RawTransactionArgument<number | bigint>;
    currentValue: RawTransactionArgument<number | bigint>;
    lastMs: RawTransactionArgument<number | bigint>;
    nowMs: RawTransactionArgument<number | bigint>;
}
export interface RealizedOptions {
    package?: string;
    arguments: RealizedArguments | [
        prevApr: RawTransactionArgument<number | bigint>,
        coinIn: RawTransactionArgument<number | bigint>,
        currentValue: RawTransactionArgument<number | bigint>,
        lastMs: RawTransactionArgument<number | bigint>,
        nowMs: RawTransactionArgument<number | bigint>
    ];
}
export function realized(options: RealizedOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-apr';
    const argumentsTypes = [
        'u256',
        'u64',
        'u64',
        'u64',
        'u64'
    ] satisfies (string | null)[];
    const parameterNames = ["prevApr", "coinIn", "currentValue", "lastMs", "nowMs"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'apr',
        function: 'realized',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
    });
}
export interface AccrueRewardArguments {
    prevApr: RawTransactionArgument<number | bigint>;
    flow: RawTransactionArgument<number | bigint>;
    principal: RawTransactionArgument<number | bigint>;
    lastMs: RawTransactionArgument<number | bigint>;
    nowMs: RawTransactionArgument<number | bigint>;
}
export interface AccrueRewardOptions {
    package?: string;
    arguments: AccrueRewardArguments | [
        prevApr: RawTransactionArgument<number | bigint>,
        flow: RawTransactionArgument<number | bigint>,
        principal: RawTransactionArgument<number | bigint>,
        lastMs: RawTransactionArgument<number | bigint>,
        nowMs: RawTransactionArgument<number | bigint>
    ];
}
/**
 * Annualize accumulated reward `flow` (CoinIn value) against `principal` since
 * `last_ms`. Returns the `(reward_apr, flow, sync_ms)` the adapter should store
 * next: it advances and zeroes the flow only when it computes a fresh value,
 * otherwise it keeps accumulating and retains `prev_apr`. This is pure: the
 * adapter holds the state in struct fields and threads it through.
 */
export function accrueReward(options: AccrueRewardOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-apr';
    const argumentsTypes = [
        'u256',
        'u64',
        'u64',
        'u64',
        'u64'
    ] satisfies (string | null)[];
    const parameterNames = ["prevApr", "flow", "principal", "lastMs", "nowMs"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'apr',
        function: 'accrue_reward',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
    });
}