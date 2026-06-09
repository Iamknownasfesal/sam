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
 * packages (Scallop/Suilend vs NAVI) that cannot depend on each other; all
 * functions are pure — each adapter holds the `(apr, last_ratio, last_sync_ms)`
 * state in its own struct fields and threads it through.
 */

import { type Transaction } from '@mysten/sui/transactions';
import { normalizeMoveArguments, type RawTransactionArgument } from '../utils/index.js';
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
    prevApr: RawTransactionArgument<number | bigint>;
    lastRatio: RawTransactionArgument<number | bigint>;
    lastSyncMs: RawTransactionArgument<number | bigint>;
    currentRatio: RawTransactionArgument<number | bigint>;
    nowMs: RawTransactionArgument<number | bigint>;
}
export interface UpdateAprFromRatioOptions {
    package?: string;
    arguments: UpdateAprFromRatioArguments | [
        prevApr: RawTransactionArgument<number | bigint>,
        lastRatio: RawTransactionArgument<number | bigint>,
        lastSyncMs: RawTransactionArgument<number | bigint>,
        currentRatio: RawTransactionArgument<number | bigint>,
        nowMs: RawTransactionArgument<number | bigint>
    ];
}
/**
 * Update the APR from the protocol's own per-share ratio growth. The ratio's own
 * scale cancels in the growth fraction, so any consistent fixed-point scale works.
 * Returns the `(apr, last_ratio,  last_sync_ms)` the adapter should store next:
 * the baseline ratio + sync time advance only on the first observation or once the
 * minimum window has elapsed.
 */
export function updateAprFromRatio(options: UpdateAprFromRatioOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-apr';
    const argumentsTypes = [
        'u256',
        'u256',
        'u64',
        'u256',
        'u64'
    ] satisfies (string | null)[];
    const parameterNames = ["prevApr", "lastRatio", "lastSyncMs", "currentRatio", "nowMs"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'apr',
        function: 'update_apr_from_ratio',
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