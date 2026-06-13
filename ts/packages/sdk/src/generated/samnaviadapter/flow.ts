/**************************************************************
 * THIS FILE IS GENERATED AND SHOULD NOT BE MANUALLY MODIFIED *
 **************************************************************/


/**
 * PTB-composable NAVI half of the deposit/withdraw/rebalance flow. Consumes the
 * leftover requests the Scallop/Suilend `flow` left behind (which target NAVI) and
 * finishes them.
 */

import { type Transaction, type TransactionArgument } from '@mysten/sui/transactions';
import { normalizeMoveArguments, type RawTransactionArgument } from '../utils/index.js';
export interface ApproveNaviArguments {
    state: RawTransactionArgument<string>;
    ptr: TransactionArgument;
    navi: RawTransactionArgument<string>;
    oracle: RawTransactionArgument<string>;
    storage: RawTransactionArgument<string>;
    pool: RawTransactionArgument<string>;
    incentiveV2: RawTransactionArgument<string>;
    incentiveV3: RawTransactionArgument<string>;
    av: TransactionArgument;
}
export interface ApproveNaviOptions {
    package?: string;
    arguments: ApproveNaviArguments | [
        state: RawTransactionArgument<string>,
        ptr: TransactionArgument,
        navi: RawTransactionArgument<string>,
        oracle: RawTransactionArgument<string>,
        storage: RawTransactionArgument<string>,
        pool: RawTransactionArgument<string>,
        incentiveV2: RawTransactionArgument<string>,
        incentiveV3: RawTransactionArgument<string>,
        av: TransactionArgument
    ];
    typeArguments: [
        string,
        string
    ];
}
/**
 * Approve a non-staked NAVI reserve that pays no rewards: harvest base growth,
 * snapshot, and report.
 */
export function approveNavi(options: ApproveNaviOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-navi';
    const argumentsTypes = [
        null,
        null,
        null,
        '0x2::clock::Clock',
        null,
        null,
        null,
        null,
        null,
        null
    ] satisfies (string | null)[];
    const parameterNames = ["state", "ptr", "navi", "oracle", "storage", "pool", "incentiveV2", "incentiveV3", "av"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'flow',
        function: 'approve_navi',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface ApproveNaviRewardArguments {
    state: RawTransactionArgument<string>;
    ptr: TransactionArgument;
    navi: RawTransactionArgument<string>;
    oracle: RawTransactionArgument<string>;
    storage: RawTransactionArgument<string>;
    pool: RawTransactionArgument<string>;
    incentiveV2: RawTransactionArgument<string>;
    incentiveV3: RawTransactionArgument<string>;
    rewardFund: RawTransactionArgument<string>;
    globalConfig: RawTransactionArgument<string>;
    rewardPool: RawTransactionArgument<string>;
    midPool: RawTransactionArgument<string>;
    av: TransactionArgument;
}
export interface ApproveNaviRewardOptions {
    package?: string;
    arguments: ApproveNaviRewardArguments | [
        state: RawTransactionArgument<string>,
        ptr: TransactionArgument,
        navi: RawTransactionArgument<string>,
        oracle: RawTransactionArgument<string>,
        storage: RawTransactionArgument<string>,
        pool: RawTransactionArgument<string>,
        incentiveV2: RawTransactionArgument<string>,
        incentiveV3: RawTransactionArgument<string>,
        rewardFund: RawTransactionArgument<string>,
        globalConfig: RawTransactionArgument<string>,
        rewardPool: RawTransactionArgument<string>,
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
 * Approve a non-staked NAVI reserve that pays one reward token: harvest base
 * growth, then claim `RewardCoin` and swap it to `CoinIn` via the 2-hop Cetus
 * route `RewardCoin -> Mid -> CoinIn`.
 */
export function approveNaviReward(options: ApproveNaviRewardOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-navi';
    const argumentsTypes = [
        null,
        null,
        null,
        '0x2::clock::Clock',
        null,
        null,
        null,
        null,
        null,
        null,
        null,
        null,
        null,
        null
    ] satisfies (string | null)[];
    const parameterNames = ["state", "ptr", "navi", "oracle", "storage", "pool", "incentiveV2", "incentiveV3", "rewardFund", "globalConfig", "rewardPool", "midPool", "av"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'flow',
        function: 'approve_navi_reward',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface ApproveNaviRewardDirectArguments {
    state: RawTransactionArgument<string>;
    ptr: TransactionArgument;
    navi: RawTransactionArgument<string>;
    oracle: RawTransactionArgument<string>;
    storage: RawTransactionArgument<string>;
    pool: RawTransactionArgument<string>;
    incentiveV2: RawTransactionArgument<string>;
    incentiveV3: RawTransactionArgument<string>;
    rewardFund: RawTransactionArgument<string>;
    globalConfig: RawTransactionArgument<string>;
    rewardPool: RawTransactionArgument<string>;
    av: TransactionArgument;
}
export interface ApproveNaviRewardDirectOptions {
    package?: string;
    arguments: ApproveNaviRewardDirectArguments | [
        state: RawTransactionArgument<string>,
        ptr: TransactionArgument,
        navi: RawTransactionArgument<string>,
        oracle: RawTransactionArgument<string>,
        storage: RawTransactionArgument<string>,
        pool: RawTransactionArgument<string>,
        incentiveV2: RawTransactionArgument<string>,
        incentiveV3: RawTransactionArgument<string>,
        rewardFund: RawTransactionArgument<string>,
        globalConfig: RawTransactionArgument<string>,
        rewardPool: RawTransactionArgument<string>,
        av: TransactionArgument
    ];
    typeArguments: [
        string,
        string,
        string
    ];
}
/**
 * Approve a non-staked NAVI reserve whose reward token is paired directly with
 * `CoinIn` on Cetus: harvest base growth, then claim `RewardCoin` and swap it in a
 * single hop on the `CoinIn/RewardCoin` pool (e.g. a raw SUI emission on a USDC
 * vault, where no two-hop route exists).
 */
export function approveNaviRewardDirect(options: ApproveNaviRewardDirectOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-navi';
    const argumentsTypes = [
        null,
        null,
        null,
        '0x2::clock::Clock',
        null,
        null,
        null,
        null,
        null,
        null,
        null,
        null,
        null
    ] satisfies (string | null)[];
    const parameterNames = ["state", "ptr", "navi", "oracle", "storage", "pool", "incentiveV2", "incentiveV3", "rewardFund", "globalConfig", "rewardPool", "av"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'flow',
        function: 'approve_navi_reward_direct',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface ApproveNaviSuiArguments {
    state: RawTransactionArgument<string>;
    ptr: TransactionArgument;
    navi: RawTransactionArgument<string>;
    oracle: RawTransactionArgument<string>;
    storage: RawTransactionArgument<string>;
    pool: RawTransactionArgument<string>;
    incentiveV2: RawTransactionArgument<string>;
    incentiveV3: RawTransactionArgument<string>;
    av: TransactionArgument;
}
export interface ApproveNaviSuiOptions {
    package?: string;
    arguments: ApproveNaviSuiArguments | [
        state: RawTransactionArgument<string>,
        ptr: TransactionArgument,
        navi: RawTransactionArgument<string>,
        oracle: RawTransactionArgument<string>,
        storage: RawTransactionArgument<string>,
        pool: RawTransactionArgument<string>,
        incentiveV2: RawTransactionArgument<string>,
        incentiveV3: RawTransactionArgument<string>,
        av: TransactionArgument
    ];
    typeArguments: [
        string,
        string
    ];
}
/**
 * Approve the staked-SUI NAVI reserve (no rewards): harvest base growth through
 * the unstake flow, snapshot, and report.
 */
export function approveNaviSui(options: ApproveNaviSuiOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-navi';
    const argumentsTypes = [
        null,
        null,
        null,
        '0x2::clock::Clock',
        null,
        null,
        null,
        null,
        null,
        '0x3::sui_system::SuiSystemState',
        null
    ] satisfies (string | null)[];
    const parameterNames = ["state", "ptr", "navi", "oracle", "storage", "pool", "incentiveV2", "incentiveV3", "av"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'flow',
        function: 'approve_navi_sui',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface ApproveNaviSuiRewardArguments {
    state: RawTransactionArgument<string>;
    ptr: TransactionArgument;
    navi: RawTransactionArgument<string>;
    oracle: RawTransactionArgument<string>;
    storage: RawTransactionArgument<string>;
    pool: RawTransactionArgument<string>;
    incentiveV2: RawTransactionArgument<string>;
    incentiveV3: RawTransactionArgument<string>;
    rewardFund: RawTransactionArgument<string>;
    globalConfig: RawTransactionArgument<string>;
    rewardPool: RawTransactionArgument<string>;
    av: TransactionArgument;
}
export interface ApproveNaviSuiRewardOptions {
    package?: string;
    arguments: ApproveNaviSuiRewardArguments | [
        state: RawTransactionArgument<string>,
        ptr: TransactionArgument,
        navi: RawTransactionArgument<string>,
        oracle: RawTransactionArgument<string>,
        storage: RawTransactionArgument<string>,
        pool: RawTransactionArgument<string>,
        incentiveV2: RawTransactionArgument<string>,
        incentiveV3: RawTransactionArgument<string>,
        rewardFund: RawTransactionArgument<string>,
        globalConfig: RawTransactionArgument<string>,
        rewardPool: RawTransactionArgument<string>,
        av: TransactionArgument
    ];
    typeArguments: [
        string,
        string,
        string
    ];
}
/**
 * Staked-SUI approve that also harvests a reward paired directly with `CoinIn` as
 * coin A of the pinned `RewardCoin/CoinIn` pool (e.g. the SUI reserve's vSUI
 * emission on a samSUI vault, swapped vSUI -> SUI).
 */
export function approveNaviSuiReward(options: ApproveNaviSuiRewardOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-navi';
    const argumentsTypes = [
        null,
        null,
        null,
        '0x2::clock::Clock',
        null,
        null,
        null,
        null,
        null,
        '0x3::sui_system::SuiSystemState',
        null,
        null,
        null,
        null
    ] satisfies (string | null)[];
    const parameterNames = ["state", "ptr", "navi", "oracle", "storage", "pool", "incentiveV2", "incentiveV3", "rewardFund", "globalConfig", "rewardPool", "av"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'flow',
        function: 'approve_navi_sui_reward',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface AllocateArguments {
    state: RawTransactionArgument<string>;
    requests: TransactionArgument;
    navi: RawTransactionArgument<string>;
    storage: RawTransactionArgument<string>;
    pool: RawTransactionArgument<string>;
    incentiveV2: RawTransactionArgument<string>;
    incentiveV3: RawTransactionArgument<string>;
    av: TransactionArgument;
}
export interface AllocateOptions {
    package?: string;
    arguments: AllocateArguments | [
        state: RawTransactionArgument<string>,
        requests: TransactionArgument,
        navi: RawTransactionArgument<string>,
        storage: RawTransactionArgument<string>,
        pool: RawTransactionArgument<string>,
        incentiveV2: RawTransactionArgument<string>,
        incentiveV3: RawTransactionArgument<string>,
        av: TransactionArgument
    ];
    typeArguments: [
        string,
        string
    ];
}
/**
 * Deploy the NAVI share of the rebalance requests; return the rest (other
 * protocols' deploys/moves and idle-bound reclaims) untouched for the next leg /
 * the terminal reclaim step.
 */
export function allocate(options: AllocateOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-navi';
    const argumentsTypes = [
        null,
        'vector<null>',
        null,
        '0x2::clock::Clock',
        null,
        null,
        null,
        null,
        null
    ] satisfies (string | null)[];
    const parameterNames = ["state", "requests", "navi", "storage", "pool", "incentiveV2", "incentiveV3", "av"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'flow',
        function: 'allocate',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface FillRebalanceArguments {
    state: RawTransactionArgument<string>;
    requests: TransactionArgument;
    navi: RawTransactionArgument<string>;
    oracle: RawTransactionArgument<string>;
    storage: RawTransactionArgument<string>;
    pool: RawTransactionArgument<string>;
    incentiveV2: RawTransactionArgument<string>;
    incentiveV3: RawTransactionArgument<string>;
    av: TransactionArgument;
}
export interface FillRebalanceOptions {
    package?: string;
    arguments: FillRebalanceArguments | [
        state: RawTransactionArgument<string>,
        requests: TransactionArgument,
        navi: RawTransactionArgument<string>,
        oracle: RawTransactionArgument<string>,
        storage: RawTransactionArgument<string>,
        pool: RawTransactionArgument<string>,
        incentiveV2: RawTransactionArgument<string>,
        incentiveV3: RawTransactionArgument<string>,
        av: TransactionArgument
    ];
    typeArguments: [
        string,
        string
    ];
}
/**
 * Fill the NAVI from-side of the rebalance requests: withdraw the requested amount
 * and settle it into each request whose source is NAVI (moves and reclaims).
 * Passes the rest through.
 */
export function fillRebalance(options: FillRebalanceOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-navi';
    const argumentsTypes = [
        null,
        'vector<null>',
        null,
        '0x2::clock::Clock',
        null,
        null,
        null,
        null,
        null,
        null
    ] satisfies (string | null)[];
    const parameterNames = ["state", "requests", "navi", "oracle", "storage", "pool", "incentiveV2", "incentiveV3", "av"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'flow',
        function: 'fill_rebalance',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface FillRebalanceSuiArguments {
    state: RawTransactionArgument<string>;
    requests: TransactionArgument;
    navi: RawTransactionArgument<string>;
    oracle: RawTransactionArgument<string>;
    storage: RawTransactionArgument<string>;
    pool: RawTransactionArgument<string>;
    incentiveV2: RawTransactionArgument<string>;
    incentiveV3: RawTransactionArgument<string>;
    av: TransactionArgument;
}
export interface FillRebalanceSuiOptions {
    package?: string;
    arguments: FillRebalanceSuiArguments | [
        state: RawTransactionArgument<string>,
        requests: TransactionArgument,
        navi: RawTransactionArgument<string>,
        oracle: RawTransactionArgument<string>,
        storage: RawTransactionArgument<string>,
        pool: RawTransactionArgument<string>,
        incentiveV2: RawTransactionArgument<string>,
        incentiveV3: RawTransactionArgument<string>,
        av: TransactionArgument
    ];
    typeArguments: [
        string,
        string
    ];
}
/** Staked-SUI variant of `fill_rebalance`: withdraws through the unstake flow. */
export function fillRebalanceSui(options: FillRebalanceSuiOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-navi';
    const argumentsTypes = [
        null,
        'vector<null>',
        null,
        '0x2::clock::Clock',
        null,
        null,
        null,
        null,
        null,
        '0x3::sui_system::SuiSystemState',
        null
    ] satisfies (string | null)[];
    const parameterNames = ["state", "requests", "navi", "oracle", "storage", "pool", "incentiveV2", "incentiveV3", "av"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'flow',
        function: 'fill_rebalance_sui',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface FillSuiArguments {
    state: RawTransactionArgument<string>;
    requests: TransactionArgument;
    navi: RawTransactionArgument<string>;
    oracle: RawTransactionArgument<string>;
    storage: RawTransactionArgument<string>;
    pool: RawTransactionArgument<string>;
    incentiveV2: RawTransactionArgument<string>;
    incentiveV3: RawTransactionArgument<string>;
    av: TransactionArgument;
}
export interface FillSuiOptions {
    package?: string;
    arguments: FillSuiArguments | [
        state: RawTransactionArgument<string>,
        requests: TransactionArgument,
        navi: RawTransactionArgument<string>,
        oracle: RawTransactionArgument<string>,
        storage: RawTransactionArgument<string>,
        pool: RawTransactionArgument<string>,
        incentiveV2: RawTransactionArgument<string>,
        incentiveV3: RawTransactionArgument<string>,
        av: TransactionArgument
    ];
    typeArguments: [
        string,
        string
    ];
}
/**
 * Fill the NAVI withdraw requests for the staked-SUI vault, returning the (now
 * fully-filled) vector to be consumed by `state::consume_withdraw_request`.
 */
export function fillSui(options: FillSuiOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-navi';
    const argumentsTypes = [
        null,
        'vector<null>',
        null,
        '0x2::clock::Clock',
        null,
        null,
        null,
        null,
        null,
        '0x3::sui_system::SuiSystemState',
        null
    ] satisfies (string | null)[];
    const parameterNames = ["state", "requests", "navi", "oracle", "storage", "pool", "incentiveV2", "incentiveV3", "av"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'flow',
        function: 'fill_sui',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface FillArguments {
    state: RawTransactionArgument<string>;
    requests: TransactionArgument;
    navi: RawTransactionArgument<string>;
    oracle: RawTransactionArgument<string>;
    storage: RawTransactionArgument<string>;
    pool: RawTransactionArgument<string>;
    incentiveV2: RawTransactionArgument<string>;
    incentiveV3: RawTransactionArgument<string>;
    av: TransactionArgument;
}
export interface FillOptions {
    package?: string;
    arguments: FillArguments | [
        state: RawTransactionArgument<string>,
        requests: TransactionArgument,
        navi: RawTransactionArgument<string>,
        oracle: RawTransactionArgument<string>,
        storage: RawTransactionArgument<string>,
        pool: RawTransactionArgument<string>,
        incentiveV2: RawTransactionArgument<string>,
        incentiveV3: RawTransactionArgument<string>,
        av: TransactionArgument
    ];
    typeArguments: [
        string,
        string
    ];
}
/** Fill the NAVI withdraw requests for a non-staked vault (e.g. USDC). */
export function fill(options: FillOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-navi';
    const argumentsTypes = [
        null,
        'vector<null>',
        null,
        '0x2::clock::Clock',
        null,
        null,
        null,
        null,
        null,
        null
    ] satisfies (string | null)[];
    const parameterNames = ["state", "requests", "navi", "oracle", "storage", "pool", "incentiveV2", "incentiveV3", "av"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'flow',
        function: 'fill',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}