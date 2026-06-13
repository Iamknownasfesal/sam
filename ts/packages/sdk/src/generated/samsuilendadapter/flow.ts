/**************************************************************
 * THIS FILE IS GENERATED AND SHOULD NOT BE MANUALLY MODIFIED *
 **************************************************************/


/**
 * PTB-composable Suilend half of the deposit/withdraw/rebalance flow. A vault can
 * hold any number of Suilend markets (the main reserve plus isolated markets),
 * each its own `LendingMarket<P>` with a distinct `SuilendWitness<P, SamCoin>`.
 * `allocate_suilend` deploys one market's matching rebalance requests and returns
 * the rest; `fill_suilend` / `fill_suilend_sui` settle one market's matching
 * withdraw requests in place and pass the vector through. Approval is opened
 * directly on the adapter via `begin_approve` / `harvest_reward` / `end_approve`.
 * The caller chains one call per market.
 */

import { type Transaction, type TransactionArgument } from '@mysten/sui/transactions';
import { normalizeMoveArguments, type RawTransactionArgument } from '../utils/index.js';
export interface ApproveSuilendArguments {
    state: RawTransactionArgument<string>;
    ptr: TransactionArgument;
    suilend: RawTransactionArgument<string>;
    lendingMarket: RawTransactionArgument<string>;
    av: TransactionArgument;
}
export interface ApproveSuilendOptions {
    package?: string;
    arguments: ApproveSuilendArguments | [
        state: RawTransactionArgument<string>,
        ptr: TransactionArgument,
        suilend: RawTransactionArgument<string>,
        lendingMarket: RawTransactionArgument<string>,
        av: TransactionArgument
    ];
    typeArguments: [
        string,
        string,
        string
    ];
}
/**
 * Approve a non-staked Suilend reserve that pays no rewards: snapshot liquidity +
 * base growth and report.
 */
export function approveSuilend(options: ApproveSuilendOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-suilend';
    const argumentsTypes = [
        null,
        null,
        null,
        null,
        '0x2::clock::Clock',
        null
    ] satisfies (string | null)[];
    const parameterNames = ["state", "ptr", "suilend", "lendingMarket", "av"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'flow',
        function: 'approve_suilend',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface ApproveSuilendLstArguments {
    state: RawTransactionArgument<string>;
    ptr: TransactionArgument;
    suilend: RawTransactionArgument<string>;
    lendingMarket: RawTransactionArgument<string>;
    globalConfig: RawTransactionArgument<string>;
    lstInfo: RawTransactionArgument<string>;
    midPool: RawTransactionArgument<string>;
    av: TransactionArgument;
}
export interface ApproveSuilendLstOptions {
    package?: string;
    arguments: ApproveSuilendLstArguments | [
        state: RawTransactionArgument<string>,
        ptr: TransactionArgument,
        suilend: RawTransactionArgument<string>,
        lendingMarket: RawTransactionArgument<string>,
        globalConfig: RawTransactionArgument<string>,
        lstInfo: RawTransactionArgument<string>,
        midPool: RawTransactionArgument<string>,
        av: TransactionArgument
    ];
    typeArguments: [
        string,
        string,
        string,
        string
    ];
}
/**
 * Approve a non-staked Suilend reserve that pays one liquid-staking-token reward:
 * snapshot, then redeem `RewardCoin` (an LST) back to SUI and swap SUI to `CoinIn`
 * on Cetus before reporting.
 */
export function approveSuilendLst(options: ApproveSuilendLstOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-suilend';
    const argumentsTypes = [
        null,
        null,
        null,
        null,
        null,
        null,
        '0x3::sui_system::SuiSystemState',
        null,
        '0x2::clock::Clock',
        null
    ] satisfies (string | null)[];
    const parameterNames = ["state", "ptr", "suilend", "lendingMarket", "globalConfig", "lstInfo", "midPool", "av"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'flow',
        function: 'approve_suilend_lst',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface ApproveSuilendRewardArguments {
    state: RawTransactionArgument<string>;
    ptr: TransactionArgument;
    suilend: RawTransactionArgument<string>;
    lendingMarket: RawTransactionArgument<string>;
    globalConfig: RawTransactionArgument<string>;
    rewardPool: RawTransactionArgument<string>;
    midPool: RawTransactionArgument<string>;
    av: TransactionArgument;
}
export interface ApproveSuilendRewardOptions {
    package?: string;
    arguments: ApproveSuilendRewardArguments | [
        state: RawTransactionArgument<string>,
        ptr: TransactionArgument,
        suilend: RawTransactionArgument<string>,
        lendingMarket: RawTransactionArgument<string>,
        globalConfig: RawTransactionArgument<string>,
        rewardPool: RawTransactionArgument<string>,
        midPool: RawTransactionArgument<string>,
        av: TransactionArgument
    ];
    typeArguments: [
        string,
        string,
        string,
        string,
        string
    ];
}
/**
 * Approve a non-staked Suilend reserve that pays one reward token: snapshot, then
 * claim `RewardCoin` and swap it to `CoinIn` via the 2-hop Cetus route
 * `RewardCoin -> Mid -> CoinIn` (e.g. an isolated market paying BLUE or DEEP,
 * routed Reward -> SUI -> USDC).
 */
export function approveSuilendReward(options: ApproveSuilendRewardOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-suilend';
    const argumentsTypes = [
        null,
        null,
        null,
        null,
        null,
        null,
        null,
        '0x2::clock::Clock',
        null
    ] satisfies (string | null)[];
    const parameterNames = ["state", "ptr", "suilend", "lendingMarket", "globalConfig", "rewardPool", "midPool", "av"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'flow',
        function: 'approve_suilend_reward',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface ApproveSuilendRewardDirectArguments {
    state: RawTransactionArgument<string>;
    ptr: TransactionArgument;
    suilend: RawTransactionArgument<string>;
    lendingMarket: RawTransactionArgument<string>;
    globalConfig: RawTransactionArgument<string>;
    rewardPool: RawTransactionArgument<string>;
    av: TransactionArgument;
}
export interface ApproveSuilendRewardDirectOptions {
    package?: string;
    arguments: ApproveSuilendRewardDirectArguments | [
        state: RawTransactionArgument<string>,
        ptr: TransactionArgument,
        suilend: RawTransactionArgument<string>,
        lendingMarket: RawTransactionArgument<string>,
        globalConfig: RawTransactionArgument<string>,
        rewardPool: RawTransactionArgument<string>,
        av: TransactionArgument
    ];
    typeArguments: [
        string,
        string,
        string,
        string
    ];
}
/**
 * Approve a non-staked Suilend reserve whose reward token is paired directly with
 * `CoinIn` on Cetus: snapshot, then claim `RewardCoin` and swap it in a single hop
 * on the `CoinIn/RewardCoin` pool (e.g. a raw SUI emission on a USDC vault, where
 * no two-hop route exists).
 */
export function approveSuilendRewardDirect(options: ApproveSuilendRewardDirectOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-suilend';
    const argumentsTypes = [
        null,
        null,
        null,
        null,
        null,
        null,
        '0x2::clock::Clock',
        null
    ] satisfies (string | null)[];
    const parameterNames = ["state", "ptr", "suilend", "lendingMarket", "globalConfig", "rewardPool", "av"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'flow',
        function: 'approve_suilend_reward_direct',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface ApproveSuilendSuiArguments {
    state: RawTransactionArgument<string>;
    ptr: TransactionArgument;
    suilend: RawTransactionArgument<string>;
    lendingMarket: RawTransactionArgument<string>;
    av: TransactionArgument;
}
export interface ApproveSuilendSuiOptions {
    package?: string;
    arguments: ApproveSuilendSuiArguments | [
        state: RawTransactionArgument<string>,
        ptr: TransactionArgument,
        suilend: RawTransactionArgument<string>,
        lendingMarket: RawTransactionArgument<string>,
        av: TransactionArgument
    ];
    typeArguments: [
        string,
        string
    ];
}
/**
 * Approve the staked-SUI Suilend reserve (no rewards): snapshot liquidity + base
 * growth and report.
 */
export function approveSuilendSui(options: ApproveSuilendSuiOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-suilend';
    const argumentsTypes = [
        null,
        null,
        null,
        null,
        '0x3::sui_system::SuiSystemState',
        '0x2::clock::Clock',
        null
    ] satisfies (string | null)[];
    const parameterNames = ["state", "ptr", "suilend", "lendingMarket", "av"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'flow',
        function: 'approve_suilend_sui',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface ApproveSuilendSuiLstArguments {
    state: RawTransactionArgument<string>;
    ptr: TransactionArgument;
    suilend: RawTransactionArgument<string>;
    lendingMarket: RawTransactionArgument<string>;
    lstInfo: RawTransactionArgument<string>;
    av: TransactionArgument;
}
export interface ApproveSuilendSuiLstOptions {
    package?: string;
    arguments: ApproveSuilendSuiLstArguments | [
        state: RawTransactionArgument<string>,
        ptr: TransactionArgument,
        suilend: RawTransactionArgument<string>,
        lendingMarket: RawTransactionArgument<string>,
        lstInfo: RawTransactionArgument<string>,
        av: TransactionArgument
    ];
    typeArguments: [
        string,
        string,
        string
    ];
}
/**
 * Approve the staked-SUI Suilend reserve and harvest its LST emission (e.g. sSUI):
 * snapshot + base growth, then claim the reward, redeem it to SUI and fold it
 * directly (no swap, the vault coin is SUI).
 */
export function approveSuilendSuiLst(options: ApproveSuilendSuiLstOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-suilend';
    const argumentsTypes = [
        null,
        null,
        null,
        null,
        null,
        '0x3::sui_system::SuiSystemState',
        '0x2::clock::Clock',
        null
    ] satisfies (string | null)[];
    const parameterNames = ["state", "ptr", "suilend", "lendingMarket", "lstInfo", "av"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'flow',
        function: 'approve_suilend_sui_lst',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface AllocateSuilendArguments {
    state: RawTransactionArgument<string>;
    requests: TransactionArgument;
    suilend: RawTransactionArgument<string>;
    lendingMarket: RawTransactionArgument<string>;
    av: TransactionArgument;
}
export interface AllocateSuilendOptions {
    package?: string;
    arguments: AllocateSuilendArguments | [
        state: RawTransactionArgument<string>,
        requests: TransactionArgument,
        suilend: RawTransactionArgument<string>,
        lendingMarket: RawTransactionArgument<string>,
        av: TransactionArgument
    ];
    typeArguments: [
        string,
        string,
        string
    ];
}
/**
 * Deploy one Suilend market's share of the rebalance requests; return the rest
 * untouched. Allocation is deposit-side, so it is identical for staked and
 * non-staked reserves.
 */
export function allocateSuilend(options: AllocateSuilendOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-suilend';
    const argumentsTypes = [
        null,
        'vector<null>',
        null,
        null,
        '0x2::clock::Clock',
        null
    ] satisfies (string | null)[];
    const parameterNames = ["state", "requests", "suilend", "lendingMarket", "av"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'flow',
        function: 'allocate_suilend',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface FillRebalanceSuilendArguments {
    state: RawTransactionArgument<string>;
    requests: TransactionArgument;
    suilend: RawTransactionArgument<string>;
    lendingMarket: RawTransactionArgument<string>;
    av: TransactionArgument;
}
export interface FillRebalanceSuilendOptions {
    package?: string;
    arguments: FillRebalanceSuilendArguments | [
        state: RawTransactionArgument<string>,
        requests: TransactionArgument,
        suilend: RawTransactionArgument<string>,
        lendingMarket: RawTransactionArgument<string>,
        av: TransactionArgument
    ];
    typeArguments: [
        string,
        string,
        string
    ];
}
/**
 * Fill one non-staked Suilend market's rebalance requests on the from-side:
 * withdraw the requested amount and settle it into each request whose source is
 * this market (moves and reclaims). Passes the rest through unchanged.
 */
export function fillRebalanceSuilend(options: FillRebalanceSuilendOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-suilend';
    const argumentsTypes = [
        null,
        'vector<null>',
        null,
        null,
        '0x2::clock::Clock',
        null
    ] satisfies (string | null)[];
    const parameterNames = ["state", "requests", "suilend", "lendingMarket", "av"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'flow',
        function: 'fill_rebalance_suilend',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface FillRebalanceSuilendSuiArguments {
    state: RawTransactionArgument<string>;
    requests: TransactionArgument;
    suilend: RawTransactionArgument<string>;
    lendingMarket: RawTransactionArgument<string>;
    av: TransactionArgument;
}
export interface FillRebalanceSuilendSuiOptions {
    package?: string;
    arguments: FillRebalanceSuilendSuiArguments | [
        state: RawTransactionArgument<string>,
        requests: TransactionArgument,
        suilend: RawTransactionArgument<string>,
        lendingMarket: RawTransactionArgument<string>,
        av: TransactionArgument
    ];
    typeArguments: [
        string,
        string
    ];
}
/**
 * Staked-SUI variant of `fill_rebalance_suilend`: withdraws through the unstake
 * flow.
 */
export function fillRebalanceSuilendSui(options: FillRebalanceSuilendSuiOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-suilend';
    const argumentsTypes = [
        null,
        'vector<null>',
        null,
        null,
        '0x3::sui_system::SuiSystemState',
        '0x2::clock::Clock',
        null
    ] satisfies (string | null)[];
    const parameterNames = ["state", "requests", "suilend", "lendingMarket", "av"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'flow',
        function: 'fill_rebalance_suilend_sui',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface FillSuilendArguments {
    state: RawTransactionArgument<string>;
    requests: TransactionArgument;
    suilend: RawTransactionArgument<string>;
    lendingMarket: RawTransactionArgument<string>;
    av: TransactionArgument;
}
export interface FillSuilendOptions {
    package?: string;
    arguments: FillSuilendArguments | [
        state: RawTransactionArgument<string>,
        requests: TransactionArgument,
        suilend: RawTransactionArgument<string>,
        lendingMarket: RawTransactionArgument<string>,
        av: TransactionArgument
    ];
    typeArguments: [
        string,
        string,
        string
    ];
}
/** Fill one non-staked Suilend market's withdraw requests; leave the rest. */
export function fillSuilend(options: FillSuilendOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-suilend';
    const argumentsTypes = [
        null,
        'vector<null>',
        null,
        null,
        '0x2::clock::Clock',
        null
    ] satisfies (string | null)[];
    const parameterNames = ["state", "requests", "suilend", "lendingMarket", "av"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'flow',
        function: 'fill_suilend',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface FillSuilendSuiArguments {
    state: RawTransactionArgument<string>;
    requests: TransactionArgument;
    suilend: RawTransactionArgument<string>;
    lendingMarket: RawTransactionArgument<string>;
    av: TransactionArgument;
}
export interface FillSuilendSuiOptions {
    package?: string;
    arguments: FillSuilendSuiArguments | [
        state: RawTransactionArgument<string>,
        requests: TransactionArgument,
        suilend: RawTransactionArgument<string>,
        lendingMarket: RawTransactionArgument<string>,
        av: TransactionArgument
    ];
    typeArguments: [
        string,
        string
    ];
}
/**
 * Fill the staked-SUI Suilend market's withdraw requests via the unstake flow;
 * leave the rest.
 */
export function fillSuilendSui(options: FillSuilendSuiOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-suilend';
    const argumentsTypes = [
        null,
        'vector<null>',
        null,
        null,
        '0x3::sui_system::SuiSystemState',
        '0x2::clock::Clock',
        null
    ] satisfies (string | null)[];
    const parameterNames = ["state", "requests", "suilend", "lendingMarket", "av"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'flow',
        function: 'fill_suilend_sui',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}