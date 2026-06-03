/**************************************************************
 * THIS FILE IS GENERATED AND SHOULD NOT BE MANUALLY MODIFIED *
 **************************************************************/
import { MoveTuple, MoveStruct, normalizeMoveArguments, type RawTransactionArgument } from '../utils/index.js';
import { bcs } from '@mysten/sui/bcs';
import { type Transaction, type TransactionArgument } from '@mysten/sui/transactions';
import * as lending_market from './deps/suilend/lending_market.js';
import * as table from './deps/sui/table.js';
const $moduleName = '@local-pkg/sam-adapters::suilend_adapter';
export const SuilendWitness = new MoveTuple({ name: `${$moduleName}::SuilendWitness<phantom SamCoin>`, fields: [bcs.bool()] });
export const SuilendAdapter = new MoveStruct({ name: `${$moduleName}::SuilendAdapter<phantom Pool, phantom CoinIn, phantom SamCoin>`, fields: {
        id: bcs.Address,
        coin_in: bcs.u64(),
        obligation_owner_cap: lending_market.ObligationOwnerCap,
        reserve_array_index: bcs.u64(),
        reward_index_table: table.Table,
        reward_pool_table: table.Table,
        apr: bcs.u256()
    } });
export interface NewArguments {
    lendingMarket: RawTransactionArgument<string>;
    reserveArrayIndex: RawTransactionArgument<number | bigint>;
    rewardIndexTableKeys: TransactionArgument;
    rewardIndexTableValues: RawTransactionArgument<Array<number | bigint>>;
    rewardPoolTableKeys: TransactionArgument;
    rewardPoolTableValues: RawTransactionArgument<Array<string>>;
    _: TransactionArgument;
}
export interface NewOptions {
    package?: string;
    arguments: NewArguments | [
        lendingMarket: RawTransactionArgument<string>,
        reserveArrayIndex: RawTransactionArgument<number | bigint>,
        rewardIndexTableKeys: TransactionArgument,
        rewardIndexTableValues: RawTransactionArgument<Array<number | bigint>>,
        rewardPoolTableKeys: TransactionArgument,
        rewardPoolTableValues: RawTransactionArgument<Array<string>>,
        _: TransactionArgument
    ];
    typeArguments: [
        string,
        string,
        string
    ];
}
export function _new(options: NewOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-adapters';
    const argumentsTypes = [
        null,
        'u64',
        'vector<null>',
        'vector<u64>',
        'vector<null>',
        'vector<0x2::object::ID>',
        null
    ] satisfies (string | null)[];
    const parameterNames = ["lendingMarket", "reserveArrayIndex", "rewardIndexTableKeys", "rewardIndexTableValues", "rewardPoolTableKeys", "rewardPoolTableValues", "_"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'suilend_adapter',
        function: 'new',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface SetRewardIndexTableArguments {
    self: RawTransactionArgument<string>;
    oldTypeNamesToDrop: TransactionArgument;
    rewardIndexTableKeys: TransactionArgument;
    rewardIndexTableValues: RawTransactionArgument<Array<number | bigint>>;
    _: TransactionArgument;
}
export interface SetRewardIndexTableOptions {
    package?: string;
    arguments: SetRewardIndexTableArguments | [
        self: RawTransactionArgument<string>,
        oldTypeNamesToDrop: TransactionArgument,
        rewardIndexTableKeys: TransactionArgument,
        rewardIndexTableValues: RawTransactionArgument<Array<number | bigint>>,
        _: TransactionArgument
    ];
    typeArguments: [
        string,
        string,
        string
    ];
}
export function setRewardIndexTable(options: SetRewardIndexTableOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-adapters';
    const argumentsTypes = [
        null,
        'vector<null>',
        'vector<null>',
        'vector<u64>',
        null
    ] satisfies (string | null)[];
    const parameterNames = ["self", "oldTypeNamesToDrop", "rewardIndexTableKeys", "rewardIndexTableValues", "_"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'suilend_adapter',
        function: 'set_reward_index_table',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface SetRewardPoolTableArguments {
    self: RawTransactionArgument<string>;
    oldTypeNamesToDrop: TransactionArgument;
    rewardPoolTableKeys: TransactionArgument;
    rewardPoolTableValues: RawTransactionArgument<Array<string>>;
    _: TransactionArgument;
}
export interface SetRewardPoolTableOptions {
    package?: string;
    arguments: SetRewardPoolTableArguments | [
        self: RawTransactionArgument<string>,
        oldTypeNamesToDrop: TransactionArgument,
        rewardPoolTableKeys: TransactionArgument,
        rewardPoolTableValues: RawTransactionArgument<Array<string>>,
        _: TransactionArgument
    ];
    typeArguments: [
        string,
        string,
        string
    ];
}
export function setRewardPoolTable(options: SetRewardPoolTableOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-adapters';
    const argumentsTypes = [
        null,
        'vector<null>',
        'vector<null>',
        'vector<0x2::object::ID>',
        null
    ] satisfies (string | null)[];
    const parameterNames = ["self", "oldTypeNamesToDrop", "rewardPoolTableKeys", "rewardPoolTableValues", "_"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'suilend_adapter',
        function: 'set_reward_pool_table',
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
export function updateApr(options: UpdateAprOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-adapters';
    const argumentsTypes = [
        null,
        'u256',
        null
    ] satisfies (string | null)[];
    const parameterNames = ["self", "apr", "_"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'suilend_adapter',
        function: 'update_apr',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface WithdrawWdrArguments {
    self: RawTransactionArgument<string>;
    state: RawTransactionArgument<string>;
    lendingMarket: RawTransactionArgument<string>;
    withdrawRequest: TransactionArgument;
    rateLimiterExemption: TransactionArgument;
    av: TransactionArgument;
}
export interface WithdrawWdrOptions {
    package?: string;
    arguments: WithdrawWdrArguments | [
        self: RawTransactionArgument<string>,
        state: RawTransactionArgument<string>,
        lendingMarket: RawTransactionArgument<string>,
        withdrawRequest: TransactionArgument,
        rateLimiterExemption: TransactionArgument,
        av: TransactionArgument
    ];
    typeArguments: [
        string,
        string,
        string
    ];
}
export function withdrawWdr(options: WithdrawWdrOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-adapters';
    const argumentsTypes = [
        null,
        null,
        null,
        null,
        '0x2::clock::Clock',
        null,
        null
    ] satisfies (string | null)[];
    const parameterNames = ["self", "state", "lendingMarket", "withdrawRequest", "rateLimiterExemption", "av"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'suilend_adapter',
        function: 'withdraw_wdr',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface WithdrawRbrArguments {
    self: RawTransactionArgument<string>;
    state: RawTransactionArgument<string>;
    lendingMarket: RawTransactionArgument<string>;
    rebalanceRequest: TransactionArgument;
    rateLimiterExemption: TransactionArgument;
    av: TransactionArgument;
}
export interface WithdrawRbrOptions {
    package?: string;
    arguments: WithdrawRbrArguments | [
        self: RawTransactionArgument<string>,
        state: RawTransactionArgument<string>,
        lendingMarket: RawTransactionArgument<string>,
        rebalanceRequest: TransactionArgument,
        rateLimiterExemption: TransactionArgument,
        av: TransactionArgument
    ];
    typeArguments: [
        string,
        string,
        string
    ];
}
export function withdrawRbr(options: WithdrawRbrOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-adapters';
    const argumentsTypes = [
        null,
        null,
        null,
        null,
        '0x2::clock::Clock',
        null,
        null
    ] satisfies (string | null)[];
    const parameterNames = ["self", "state", "lendingMarket", "rebalanceRequest", "rateLimiterExemption", "av"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'suilend_adapter',
        function: 'withdraw_rbr',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface WithdrawRbrSuiArguments {
    self: RawTransactionArgument<string>;
    state: RawTransactionArgument<string>;
    lendingMarket: RawTransactionArgument<string>;
    rebalanceRequest: TransactionArgument;
    rateLimiterExemption: TransactionArgument;
    av: TransactionArgument;
}
export interface WithdrawRbrSuiOptions {
    package?: string;
    arguments: WithdrawRbrSuiArguments | [
        self: RawTransactionArgument<string>,
        state: RawTransactionArgument<string>,
        lendingMarket: RawTransactionArgument<string>,
        rebalanceRequest: TransactionArgument,
        rateLimiterExemption: TransactionArgument,
        av: TransactionArgument
    ];
    typeArguments: [
        string,
        string
    ];
}
/**
 * Staked-reserve variant of `withdraw_rbr` for SUI: pulls funds out of the Suilend
 * SUI reserve through the unstake flow, so protocol->protocol (and protocol->idle)
 * rebalances work for the staked reserve.
 */
export function withdrawRbrSui(options: WithdrawRbrSuiOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-adapters';
    const argumentsTypes = [
        null,
        null,
        null,
        null,
        '0x2::clock::Clock',
        null,
        '0x3::sui_system::SuiSystemState',
        null
    ] satisfies (string | null)[];
    const parameterNames = ["self", "state", "lendingMarket", "rebalanceRequest", "rateLimiterExemption", "av"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'suilend_adapter',
        function: 'withdraw_rbr_sui',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface AllocateToProtocolArguments {
    self: RawTransactionArgument<string>;
    state: RawTransactionArgument<string>;
    lendingMarket: RawTransactionArgument<string>;
    rebalanceRequest: TransactionArgument;
    av: TransactionArgument;
}
export interface AllocateToProtocolOptions {
    package?: string;
    arguments: AllocateToProtocolArguments | [
        self: RawTransactionArgument<string>,
        state: RawTransactionArgument<string>,
        lendingMarket: RawTransactionArgument<string>,
        rebalanceRequest: TransactionArgument,
        av: TransactionArgument
    ];
    typeArguments: [
        string,
        string,
        string
    ];
}
export function allocateToProtocol(options: AllocateToProtocolOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-adapters';
    const argumentsTypes = [
        null,
        null,
        null,
        null,
        '0x2::clock::Clock',
        null
    ] satisfies (string | null)[];
    const parameterNames = ["self", "state", "lendingMarket", "rebalanceRequest", "av"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'suilend_adapter',
        function: 'allocate_to_protocol',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface ApproveProtocolRequestArguments {
    self: RawTransactionArgument<string>;
    state: RawTransactionArgument<string>;
    lendingMarket: RawTransactionArgument<string>;
    protocolRequest: TransactionArgument;
    globalConfig: RawTransactionArgument<string>;
    pool: RawTransactionArgument<string>;
    rateLimiterExemption: TransactionArgument;
    av: TransactionArgument;
}
export interface ApproveProtocolRequestOptions {
    package?: string;
    arguments: ApproveProtocolRequestArguments | [
        self: RawTransactionArgument<string>,
        state: RawTransactionArgument<string>,
        lendingMarket: RawTransactionArgument<string>,
        protocolRequest: TransactionArgument,
        globalConfig: RawTransactionArgument<string>,
        pool: RawTransactionArgument<string>,
        rateLimiterExemption: TransactionArgument,
        av: TransactionArgument
    ];
    typeArguments: [
        string,
        string,
        string,
        string
    ];
}
export function approveProtocolRequest(options: ApproveProtocolRequestOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-adapters';
    const argumentsTypes = [
        null,
        null,
        null,
        null,
        null,
        null,
        '0x2::clock::Clock',
        null,
        null
    ] satisfies (string | null)[];
    const parameterNames = ["self", "state", "lendingMarket", "protocolRequest", "globalConfig", "pool", "rateLimiterExemption", "av"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'suilend_adapter',
        function: 'approve_protocol_request',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface ApproveProtocolRequestNoRewardsArguments {
    self: RawTransactionArgument<string>;
    state: RawTransactionArgument<string>;
    lendingMarket: RawTransactionArgument<string>;
    protocolRequest: TransactionArgument;
    rateLimiterExemption: TransactionArgument;
    av: TransactionArgument;
}
export interface ApproveProtocolRequestNoRewardsOptions {
    package?: string;
    arguments: ApproveProtocolRequestNoRewardsArguments | [
        self: RawTransactionArgument<string>,
        state: RawTransactionArgument<string>,
        lendingMarket: RawTransactionArgument<string>,
        protocolRequest: TransactionArgument,
        rateLimiterExemption: TransactionArgument,
        av: TransactionArgument
    ];
    typeArguments: [
        string,
        string,
        string
    ];
}
export function approveProtocolRequestNoRewards(options: ApproveProtocolRequestNoRewardsOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-adapters';
    const argumentsTypes = [
        null,
        null,
        null,
        null,
        '0x2::clock::Clock',
        null,
        null
    ] satisfies (string | null)[];
    const parameterNames = ["self", "state", "lendingMarket", "protocolRequest", "rateLimiterExemption", "av"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'suilend_adapter',
        function: 'approve_protocol_request_no_rewards',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface ApproveProtocolRequestZeroArguments {
    self: RawTransactionArgument<string>;
    state: RawTransactionArgument<string>;
    lendingMarket: RawTransactionArgument<string>;
    protocolRequest: TransactionArgument;
    av: TransactionArgument;
}
export interface ApproveProtocolRequestZeroOptions {
    package?: string;
    arguments: ApproveProtocolRequestZeroArguments | [
        self: RawTransactionArgument<string>,
        state: RawTransactionArgument<string>,
        lendingMarket: RawTransactionArgument<string>,
        protocolRequest: TransactionArgument,
        av: TransactionArgument
    ];
    typeArguments: [
        string,
        string,
        string
    ];
}
export function approveProtocolRequestZero(options: ApproveProtocolRequestZeroOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-adapters';
    const argumentsTypes = [
        null,
        null,
        null,
        null,
        null
    ] satisfies (string | null)[];
    const parameterNames = ["self", "state", "lendingMarket", "protocolRequest", "av"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'suilend_adapter',
        function: 'approve_protocol_request_zero',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface ApproveProtocolRequestSuiArguments {
    self: RawTransactionArgument<string>;
    state: RawTransactionArgument<string>;
    lendingMarket: RawTransactionArgument<string>;
    protocolRequest: TransactionArgument;
    rateLimiterExemption: TransactionArgument;
    av: TransactionArgument;
}
export interface ApproveProtocolRequestSuiOptions {
    package?: string;
    arguments: ApproveProtocolRequestSuiArguments | [
        self: RawTransactionArgument<string>,
        state: RawTransactionArgument<string>,
        lendingMarket: RawTransactionArgument<string>,
        protocolRequest: TransactionArgument,
        rateLimiterExemption: TransactionArgument,
        av: TransactionArgument
    ];
    typeArguments: [
        string,
        string
    ];
}
/**
 * Approve for the staked SUI reserve: learns the realized APR on-chain, harvests
 * the accrued growth through the unstake flow, and reports it as earnings. No
 * admin oracle, no reward swap.
 */
export function approveProtocolRequestSui(options: ApproveProtocolRequestSuiOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-adapters';
    const argumentsTypes = [
        null,
        null,
        null,
        null,
        '0x2::clock::Clock',
        null,
        '0x3::sui_system::SuiSystemState',
        null
    ] satisfies (string | null)[];
    const parameterNames = ["self", "state", "lendingMarket", "protocolRequest", "rateLimiterExemption", "av"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'suilend_adapter',
        function: 'approve_protocol_request_sui',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface ApproveProtocolRequestTwoRewardsArguments {
    self: RawTransactionArgument<string>;
    state: RawTransactionArgument<string>;
    lendingMarket: RawTransactionArgument<string>;
    protocolRequest: TransactionArgument;
    globalConfig: RawTransactionArgument<string>;
    pool_1: RawTransactionArgument<string>;
    pool_2: RawTransactionArgument<string>;
    rateLimiterExemption: TransactionArgument;
    av: TransactionArgument;
}
export interface ApproveProtocolRequestTwoRewardsOptions {
    package?: string;
    arguments: ApproveProtocolRequestTwoRewardsArguments | [
        self: RawTransactionArgument<string>,
        state: RawTransactionArgument<string>,
        lendingMarket: RawTransactionArgument<string>,
        protocolRequest: TransactionArgument,
        globalConfig: RawTransactionArgument<string>,
        pool_1: RawTransactionArgument<string>,
        pool_2: RawTransactionArgument<string>,
        rateLimiterExemption: TransactionArgument,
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
export function approveProtocolRequestTwoRewards(options: ApproveProtocolRequestTwoRewardsOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-adapters';
    const argumentsTypes = [
        null,
        null,
        null,
        null,
        null,
        null,
        null,
        '0x2::clock::Clock',
        null,
        null
    ] satisfies (string | null)[];
    const parameterNames = ["self", "state", "lendingMarket", "protocolRequest", "globalConfig", "pool_1", "pool_2", "rateLimiterExemption", "av"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'suilend_adapter',
        function: 'approve_protocol_request_two_rewards',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface ApproveProtocolRequestThreeRewardsArguments {
    self: RawTransactionArgument<string>;
    state: RawTransactionArgument<string>;
    lendingMarket: RawTransactionArgument<string>;
    protocolRequest: TransactionArgument;
    globalConfig: RawTransactionArgument<string>;
    pool_1: RawTransactionArgument<string>;
    pool_2: RawTransactionArgument<string>;
    pool_3: RawTransactionArgument<string>;
    rateLimiterExemption: TransactionArgument;
    av: TransactionArgument;
}
export interface ApproveProtocolRequestThreeRewardsOptions {
    package?: string;
    arguments: ApproveProtocolRequestThreeRewardsArguments | [
        self: RawTransactionArgument<string>,
        state: RawTransactionArgument<string>,
        lendingMarket: RawTransactionArgument<string>,
        protocolRequest: TransactionArgument,
        globalConfig: RawTransactionArgument<string>,
        pool_1: RawTransactionArgument<string>,
        pool_2: RawTransactionArgument<string>,
        pool_3: RawTransactionArgument<string>,
        rateLimiterExemption: TransactionArgument,
        av: TransactionArgument
    ];
    typeArguments: [
        string,
        string,
        string,
        string,
        string,
        string
    ];
}
export function approveProtocolRequestThreeRewards(options: ApproveProtocolRequestThreeRewardsOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-adapters';
    const argumentsTypes = [
        null,
        null,
        null,
        null,
        null,
        null,
        null,
        null,
        '0x2::clock::Clock',
        null,
        null
    ] satisfies (string | null)[];
    const parameterNames = ["self", "state", "lendingMarket", "protocolRequest", "globalConfig", "pool_1", "pool_2", "pool_3", "rateLimiterExemption", "av"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'suilend_adapter',
        function: 'approve_protocol_request_three_rewards',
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
export function witnessType(options: WitnessTypeOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-adapters';
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'suilend_adapter',
        function: 'witness_type',
        typeArguments: options.typeArguments
    });
}
export interface WithdrawWdrSuiArguments {
    self: RawTransactionArgument<string>;
    state: RawTransactionArgument<string>;
    lendingMarket: RawTransactionArgument<string>;
    withdrawRequest: TransactionArgument;
    rateLimiterExemption: TransactionArgument;
    av: TransactionArgument;
}
export interface WithdrawWdrSuiOptions {
    package?: string;
    arguments: WithdrawWdrSuiArguments | [
        self: RawTransactionArgument<string>,
        state: RawTransactionArgument<string>,
        lendingMarket: RawTransactionArgument<string>,
        withdrawRequest: TransactionArgument,
        rateLimiterExemption: TransactionArgument,
        av: TransactionArgument
    ];
    typeArguments: [
        string,
        string
    ];
}
export function withdrawWdrSui(options: WithdrawWdrSuiOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-adapters';
    const argumentsTypes = [
        null,
        null,
        null,
        null,
        '0x2::clock::Clock',
        null,
        '0x3::sui_system::SuiSystemState',
        null
    ] satisfies (string | null)[];
    const parameterNames = ["self", "state", "lendingMarket", "withdrawRequest", "rateLimiterExemption", "av"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'suilend_adapter',
        function: 'withdraw_wdr_sui',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}