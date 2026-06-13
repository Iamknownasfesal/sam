/**************************************************************
 * THIS FILE IS GENERATED AND SHOULD NOT BE MANUALLY MODIFIED *
 **************************************************************/


/**
 * On-chain, oracle-free base-APR learning, shared across adapter packages.
 * 
 * Each adapter measures the realized yield its own position earned between two
 * points in time (the protocol-reported per-share ratio) and annualizes it. The
 * result is stored on the adapter and used purely as a routing weight; it never
 * affects valuation. The module is `public` because adapters live in separate
 * packages (Scallop/Suilend vs NAVI) that cannot depend on each other; each
 * adapter embeds an `AprState` in its own struct and calls `observe_ratio`
 * whenever it reads the protocol's ratio.
 * 
 * All APR values are Fixed18 raw u256 (1e18 = 100%).
 */

import { MoveStruct, normalizeMoveArguments, type RawTransactionArgument } from '../utils/index.js';
import { bcs } from '@mysten/sui/bcs';
import { type Transaction, type TransactionArgument } from '@mysten/sui/transactions';
const $moduleName = '@local-pkg/sam-apr::apr';
export const AprState = new MoveStruct({ name: `${$moduleName}::AprState`, fields: {
        apr: bcs.u256(),
        last_ratio: bcs.u256(),
        last_sync_ms: bcs.u64()
    } });
export interface NewOptions {
    package?: string;
    arguments?: [
    ];
}
/**
 * A fresh, unlearned state (APR 0; the first `observe_ratio` only records the
 * baseline).
 */
export function _new(options: NewOptions = {}) {
    const packageAddress = options.package ?? '@local-pkg/sam-apr';
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'apr',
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
/** The learned APR (Fixed18 raw). */
export function value(options: ValueOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-apr';
    const argumentsTypes = [
        null
    ] satisfies (string | null)[];
    const parameterNames = ["self"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'apr',
        function: 'value',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
    });
}
export interface SetArguments {
    self: TransactionArgument;
    apr: RawTransactionArgument<number | bigint>;
}
export interface SetOptions {
    package?: string;
    arguments: SetArguments | [
        self: TransactionArgument,
        apr: RawTransactionArgument<number | bigint>
    ];
}
/**
 * Override the learned APR (admin seeding); the learning baseline is left
 * untouched.
 */
export function set(options: SetOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-apr';
    const argumentsTypes = [
        null,
        'u256'
    ] satisfies (string | null)[];
    const parameterNames = ["self", "apr"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'apr',
        function: 'set',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
    });
}
export interface ObserveRatioArguments {
    self: TransactionArgument;
    currentRatio: RawTransactionArgument<number | bigint>;
    nowMs: RawTransactionArgument<number | bigint>;
}
export interface ObserveRatioOptions {
    package?: string;
    arguments: ObserveRatioArguments | [
        self: TransactionArgument,
        currentRatio: RawTransactionArgument<number | bigint>,
        nowMs: RawTransactionArgument<number | bigint>
    ];
}
/**
 * Learn the APR from the protocol's own per-share ratio growth. The ratio's own
 * scale cancels in the growth fraction, so any consistent fixed-point scale works.
 * The baseline ratio + sync time advance only on the first observation or once the
 * minimum window has elapsed; in between, the previously learned APR is kept.
 */
export function observeRatio(options: ObserveRatioOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-apr';
    const argumentsTypes = [
        null,
        'u256',
        'u64'
    ] satisfies (string | null)[];
    const parameterNames = ["self", "currentRatio", "nowMs"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'apr',
        function: 'observe_ratio',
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
/**
 * Per-share ratio (Fixed18 raw) from an underlying `value` and `shares` count, for
 * protocols that report amounts rather than a ratio.
 */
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