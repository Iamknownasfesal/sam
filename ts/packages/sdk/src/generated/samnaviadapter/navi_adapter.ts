/**************************************************************
 * THIS FILE IS GENERATED AND SHOULD NOT BE MANUALLY MODIFIED *
 **************************************************************/


/**
 * NAVI lending adapter. Lives in its own package because NAVI and Suilend pin
 * incompatible Switchboard oracle versions and so cannot share a Move package's
 * linkage; the deposit/withdraw/rebalance flow is composed across packages at the
 * PTB level.
 * 
 * NAVI tracks deposits internally in `Storage` keyed by the `AccountCap`'s
 * address, so the adapter owns the vault's position by owning the cap and tracks
 * the deposited principal in `coin_in` so harvests pull only the growth above it.
 * The SUI reserve liquid-stakes idle deposits, so its withdrawals go through the
 * unstake flow (`withdraw_with_account_cap_v2` + `SuiSystemState`); deposits and
 * reads are identical for staked and non-staked reserves. Reward emissions are
 * claimed with admin-configured selectors, buffered per coin, and swapped to
 * `CoinIn` through admin-pinned Cetus pools once they cross the redeem floor.
 */

import { MoveTuple, MoveStruct, normalizeMoveArguments, type RawTransactionArgument } from '../utils/index.js';
import { bcs } from '@mysten/sui/bcs';
import { type Transaction, type TransactionArgument } from '@mysten/sui/transactions';
import * as balance from './deps/sui/balance.js';
import * as account from './deps/lending_core/account.js';
import * as table from './deps/sui/table.js';
import * as apr from './deps/sam_apr/apr.js';
import * as reward_apr from './deps/sam_apr/reward_apr.js';
import * as fixed18 from './deps/interest_math/fixed18.js';
const $moduleName = '@local-pkg/sam-navi::navi_adapter';
export const NaviWitness = new MoveTuple({ name: `${$moduleName}::NaviWitness<phantom SamCoin>`, fields: [bcs.bool()] });
export const NaviAdapter = new MoveStruct({ name: `${$moduleName}::NaviAdapter<phantom CoinIn, phantom SamCoin>`, fields: {
        id: bcs.Address,
        /** Tracked principal in underlying units; harvests pull only the growth above it. */
        coin_in: bcs.u64(),
        dust: balance.Balance,
        account_cap: account.AccountCap,
        /** NAVI reserve asset id (native USDC = 10, SUI = 0). */
        asset: bcs.u8(),
        reward_pool_table: table.Table,
        reward_asset_table: table.Table,
        reward_rule_table: table.Table,
        mid_pool: bcs.Address,
        min_reward_redeem: bcs.u64(),
        apr: apr.AprState,
        reward: reward_apr.RewardAprState
    } });
export const RewardHarvest = new MoveStruct({ name: `${$moduleName}::RewardHarvest<phantom CoinIn, phantom SamCoin>`, fields: {
        earnings: balance.Balance,
        available: fixed18.Fixed18,
        apr: fixed18.Fixed18,
        depth: fixed18.Fixed18
    } });
export interface NewArguments {
    asset: RawTransactionArgument<number>;
    midPool: RawTransactionArgument<string>;
    _: TransactionArgument;
}
export interface NewOptions {
    package?: string;
    arguments: NewArguments | [
        asset: RawTransactionArgument<number>,
        midPool: RawTransactionArgument<string>,
        _: TransactionArgument
    ];
    typeArguments: [
        string,
        string
    ];
}
/**
 * Create and share the adapter for one NAVI reserve, opening a fresh NAVI account
 * for the vault. Reward coins are configured afterwards via `set_reward_config`.
 */
export function _new(options: NewOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-navi';
    const argumentsTypes = [
        'u8',
        '0x2::object::ID',
        null
    ] satisfies (string | null)[];
    const parameterNames = ["asset", "midPool", "_"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'navi_adapter',
        function: 'new',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface SetRewardConfigArguments {
    self: RawTransactionArgument<string>;
    rewardPool: RawTransactionArgument<string>;
    assetCoinTypes: RawTransactionArgument<Array<string>>;
    ruleIds: RawTransactionArgument<Array<string>>;
    _: TransactionArgument;
}
export interface SetRewardConfigOptions {
    package?: string;
    arguments: SetRewardConfigArguments | [
        self: RawTransactionArgument<string>,
        rewardPool: RawTransactionArgument<string>,
        assetCoinTypes: RawTransactionArgument<Array<string>>,
        ruleIds: RawTransactionArgument<Array<string>>,
        _: TransactionArgument
    ];
    typeArguments: [
        string,
        string,
        string
    ];
}
/**
 * Configure one reward coin: its Cetus `RewardCoin/Mid` pool id and the NAVI claim
 * selectors (`asset_coin_types` paired with `rule_ids`). Re-calling overwrites the
 * prior config for `RewardCoin`.
 */
export function setRewardConfig(options: SetRewardConfigOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-navi';
    const argumentsTypes = [
        null,
        '0x2::object::ID',
        'vector<0x1::string::String>',
        'vector<address>',
        null
    ] satisfies (string | null)[];
    const parameterNames = ["self", "rewardPool", "assetCoinTypes", "ruleIds", "_"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'navi_adapter',
        function: 'set_reward_config',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface DropRewardConfigArguments {
    self: RawTransactionArgument<string>;
    _: TransactionArgument;
}
export interface DropRewardConfigOptions {
    package?: string;
    arguments: DropRewardConfigArguments | [
        self: RawTransactionArgument<string>,
        _: TransactionArgument
    ];
    typeArguments: [
        string,
        string,
        string
    ];
}
/** Remove a reward coin's config so it can no longer be harvested. */
export function dropRewardConfig(options: DropRewardConfigOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-navi';
    const argumentsTypes = [
        null,
        null
    ] satisfies (string | null)[];
    const parameterNames = ["self", "_"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'navi_adapter',
        function: 'drop_reward_config',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface SetMidPoolArguments {
    self: RawTransactionArgument<string>;
    midPool: RawTransactionArgument<string>;
    _: TransactionArgument;
}
export interface SetMidPoolOptions {
    package?: string;
    arguments: SetMidPoolArguments | [
        self: RawTransactionArgument<string>,
        midPool: RawTransactionArgument<string>,
        _: TransactionArgument
    ];
    typeArguments: [
        string,
        string
    ];
}
/**
 * Set the canonical `CoinIn/Mid` Cetus pool id used as the second hop of every
 * reward swap.
 */
export function setMidPool(options: SetMidPoolOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-navi';
    const argumentsTypes = [
        null,
        '0x2::object::ID',
        null
    ] satisfies (string | null)[];
    const parameterNames = ["self", "midPool", "_"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'navi_adapter',
        function: 'set_mid_pool',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface SetMinRewardRedeemArguments {
    self: RawTransactionArgument<string>;
    value: RawTransactionArgument<number | bigint>;
    _: TransactionArgument;
}
export interface SetMinRewardRedeemOptions {
    package?: string;
    arguments: SetMinRewardRedeemArguments | [
        self: RawTransactionArgument<string>,
        value: RawTransactionArgument<number | bigint>,
        _: TransactionArgument
    ];
    typeArguments: [
        string,
        string
    ];
}
/** Admin: set the minimum accumulated reward required before redeeming + swapping. */
export function setMinRewardRedeem(options: SetMinRewardRedeemOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-navi';
    const argumentsTypes = [
        null,
        'u64',
        null
    ] satisfies (string | null)[];
    const parameterNames = ["self", "value", "_"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'navi_adapter',
        function: 'set_min_reward_redeem',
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
        string
    ];
}
/**
 * Admin: seed the learned APR (routing weight only; the on-chain learning keeps
 * running on top).
 */
export function updateApr(options: UpdateAprOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-navi';
    const argumentsTypes = [
        null,
        'u256',
        null
    ] satisfies (string | null)[];
    const parameterNames = ["self", "apr", "_"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'navi_adapter',
        function: 'update_apr',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface InjectRewardArguments {
    self: RawTransactionArgument<string>;
    reward: RawTransactionArgument<string>;
    _: TransactionArgument;
}
export interface InjectRewardOptions {
    package?: string;
    arguments: InjectRewardArguments | [
        self: RawTransactionArgument<string>,
        reward: RawTransactionArgument<string>,
        _: TransactionArgument
    ];
    typeArguments: [
        string,
        string,
        string
    ];
}
/**
 * Admin: seed the reward buffer for `RewardCoin`. The next `harvest_reward` for
 * this coin swaps the whole accumulated buffer once it crosses the floor, so this
 * lets the reward swap path be exercised on demand without waiting for protocol
 * emissions to accrue.
 */
export function injectReward(options: InjectRewardOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-navi';
    const argumentsTypes = [
        null,
        null,
        null
    ] satisfies (string | null)[];
    const parameterNames = ["self", "reward", "_"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'navi_adapter',
        function: 'inject_reward',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface BeginApproveArguments {
    self: RawTransactionArgument<string>;
    state: RawTransactionArgument<string>;
    oracle: RawTransactionArgument<string>;
    storage: RawTransactionArgument<string>;
    pool: RawTransactionArgument<string>;
    incentiveV2: RawTransactionArgument<string>;
    incentiveV3: RawTransactionArgument<string>;
}
export interface BeginApproveOptions {
    package?: string;
    arguments: BeginApproveArguments | [
        self: RawTransactionArgument<string>,
        state: RawTransactionArgument<string>,
        oracle: RawTransactionArgument<string>,
        storage: RawTransactionArgument<string>,
        pool: RawTransactionArgument<string>,
        incentiveV2: RawTransactionArgument<string>,
        incentiveV3: RawTransactionArgument<string>
    ];
    typeArguments: [
        string,
        string
    ];
}
/**
 * Open an approval for a non-staked reserve: learn the realized APR on-chain from
 * NAVI's supply index, harvest the accrued base growth, and snapshot the reserve's
 * available liquidity + depth. Fold in any rewards with `harvest_reward*`, then
 * finalize with `end_approve`.
 */
export function beginApprove(options: BeginApproveOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-navi';
    const argumentsTypes = [
        null,
        null,
        '0x2::clock::Clock',
        null,
        null,
        null,
        null,
        null
    ] satisfies (string | null)[];
    const parameterNames = ["self", "state", "oracle", "storage", "pool", "incentiveV2", "incentiveV3"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'navi_adapter',
        function: 'begin_approve',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface BeginApproveSuiArguments {
    self: RawTransactionArgument<string>;
    state: RawTransactionArgument<string>;
    oracle: RawTransactionArgument<string>;
    storage: RawTransactionArgument<string>;
    pool: RawTransactionArgument<string>;
    incentiveV2: RawTransactionArgument<string>;
    incentiveV3: RawTransactionArgument<string>;
}
export interface BeginApproveSuiOptions {
    package?: string;
    arguments: BeginApproveSuiArguments | [
        self: RawTransactionArgument<string>,
        state: RawTransactionArgument<string>,
        oracle: RawTransactionArgument<string>,
        storage: RawTransactionArgument<string>,
        pool: RawTransactionArgument<string>,
        incentiveV2: RawTransactionArgument<string>,
        incentiveV3: RawTransactionArgument<string>
    ];
    typeArguments: [
        string,
        string
    ];
}
/**
 * Open an approval for the staked SUI reserve: learns the realized APR on-chain
 * and harvests the accrued growth through the unstake flow. Fold in any reserve
 * rewards with `harvest_reward*`, then `end_approve`.
 */
export function beginApproveSui(options: BeginApproveSuiOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-navi';
    const argumentsTypes = [
        null,
        null,
        '0x2::clock::Clock',
        null,
        null,
        null,
        null,
        null,
        '0x3::sui_system::SuiSystemState'
    ] satisfies (string | null)[];
    const parameterNames = ["self", "state", "oracle", "storage", "pool", "incentiveV2", "incentiveV3"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'navi_adapter',
        function: 'begin_approve_sui',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface HarvestRewardArguments {
    self: RawTransactionArgument<string>;
    harvest: TransactionArgument;
    storage: RawTransactionArgument<string>;
    incentiveV3: RawTransactionArgument<string>;
    rewardFund: RawTransactionArgument<string>;
    globalConfig: RawTransactionArgument<string>;
    rewardPool: RawTransactionArgument<string>;
    midPool: RawTransactionArgument<string>;
}
export interface HarvestRewardOptions {
    package?: string;
    arguments: HarvestRewardArguments | [
        self: RawTransactionArgument<string>,
        harvest: TransactionArgument,
        storage: RawTransactionArgument<string>,
        incentiveV3: RawTransactionArgument<string>,
        rewardFund: RawTransactionArgument<string>,
        globalConfig: RawTransactionArgument<string>,
        rewardPool: RawTransactionArgument<string>,
        midPool: RawTransactionArgument<string>
    ];
    typeArguments: [
        string,
        string,
        string,
        string
    ];
}
/**
 * Fold one liquidity-mining reward into the harvest, swapped to `CoinIn` via the
 * 2-hop Cetus route `RewardCoin -> Mid -> CoinIn`. `reward_pool` is the
 * `RewardCoin/Mid` pool, `mid_pool` the `CoinIn/Mid` pool, and `reward_fund` the
 * NAVI fund paying `RewardCoin`. Call once per reward token the reserve emits.
 */
export function harvestReward(options: HarvestRewardOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-navi';
    const argumentsTypes = [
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
    const parameterNames = ["self", "harvest", "storage", "incentiveV3", "rewardFund", "globalConfig", "rewardPool", "midPool"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'navi_adapter',
        function: 'harvest_reward',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface HarvestRewardDirectArguments {
    self: RawTransactionArgument<string>;
    harvest: TransactionArgument;
    storage: RawTransactionArgument<string>;
    incentiveV3: RawTransactionArgument<string>;
    rewardFund: RawTransactionArgument<string>;
    globalConfig: RawTransactionArgument<string>;
    rewardPool: RawTransactionArgument<string>;
}
export interface HarvestRewardDirectOptions {
    package?: string;
    arguments: HarvestRewardDirectArguments | [
        self: RawTransactionArgument<string>,
        harvest: TransactionArgument,
        storage: RawTransactionArgument<string>,
        incentiveV3: RawTransactionArgument<string>,
        rewardFund: RawTransactionArgument<string>,
        globalConfig: RawTransactionArgument<string>,
        rewardPool: RawTransactionArgument<string>
    ];
    typeArguments: [
        string,
        string,
        string
    ];
}
/**
 * Fold one liquidity-mining reward that is paired directly with `CoinIn` on Cetus
 * into the harvest, swapped in a single hop on the admin-pinned
 * `CoinIn/RewardCoin` pool (e.g. a raw SUI emission on a USDC vault, where the
 * canonical pool is `CoinIn/SUI` and the two-hop route would need an impossible
 * `Mid/Mid` pool). Buffered below the redeem floor like the two-hop route.
 */
export function harvestRewardDirect(options: HarvestRewardDirectOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-navi';
    const argumentsTypes = [
        null,
        null,
        '0x2::clock::Clock',
        null,
        null,
        null,
        null,
        null
    ] satisfies (string | null)[];
    const parameterNames = ["self", "harvest", "storage", "incentiveV3", "rewardFund", "globalConfig", "rewardPool"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'navi_adapter',
        function: 'harvest_reward_direct',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface HarvestRewardDirectAArguments {
    self: RawTransactionArgument<string>;
    harvest: TransactionArgument;
    storage: RawTransactionArgument<string>;
    incentiveV3: RawTransactionArgument<string>;
    rewardFund: RawTransactionArgument<string>;
    globalConfig: RawTransactionArgument<string>;
    rewardPool: RawTransactionArgument<string>;
}
export interface HarvestRewardDirectAOptions {
    package?: string;
    arguments: HarvestRewardDirectAArguments | [
        self: RawTransactionArgument<string>,
        harvest: TransactionArgument,
        storage: RawTransactionArgument<string>,
        incentiveV3: RawTransactionArgument<string>,
        rewardFund: RawTransactionArgument<string>,
        globalConfig: RawTransactionArgument<string>,
        rewardPool: RawTransactionArgument<string>
    ];
    typeArguments: [
        string,
        string,
        string
    ];
}
/**
 * Like `harvest_reward_direct` but for a reward that is coin A of the pinned
 * `RewardCoin/CoinIn` pool (e.g. a vSUI emission on a SUI vault, where the
 * canonical pool is `vSUI/SUI`, so the reward is A and CoinIn is B). Single hop A
 * -> B; buffered below the redeem floor like the other routes.
 */
export function harvestRewardDirectA(options: HarvestRewardDirectAOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-navi';
    const argumentsTypes = [
        null,
        null,
        '0x2::clock::Clock',
        null,
        null,
        null,
        null,
        null
    ] satisfies (string | null)[];
    const parameterNames = ["self", "harvest", "storage", "incentiveV3", "rewardFund", "globalConfig", "rewardPool"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'navi_adapter',
        function: 'harvest_reward_direct_a',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface EndApproveArguments {
    self: RawTransactionArgument<string>;
    state: RawTransactionArgument<string>;
    protocolRequest: TransactionArgument;
    harvest: TransactionArgument;
    av: TransactionArgument;
}
export interface EndApproveOptions {
    package?: string;
    arguments: EndApproveArguments | [
        self: RawTransactionArgument<string>,
        state: RawTransactionArgument<string>,
        protocolRequest: TransactionArgument,
        harvest: TransactionArgument,
        av: TransactionArgument
    ];
    typeArguments: [
        string,
        string
    ];
}
/**
 * Finalize the approval: fold this cycle's realized reward emissions into the base
 * APR, report the reserve's available liquidity + accumulated earnings onto the
 * shared request, and record the (apr, depth) routing point so `rebalance_optimal`
 * weights this reserve by its total APY (base + rewards).
 */
export function endApprove(options: EndApproveOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-navi';
    const argumentsTypes = [
        null,
        null,
        null,
        null,
        '0x2::clock::Clock',
        null
    ] satisfies (string | null)[];
    const parameterNames = ["self", "state", "protocolRequest", "harvest", "av"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'navi_adapter',
        function: 'end_approve',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface AllocateToProtocolArguments {
    self: RawTransactionArgument<string>;
    state: RawTransactionArgument<string>;
    storage: RawTransactionArgument<string>;
    pool: RawTransactionArgument<string>;
    incentiveV2: RawTransactionArgument<string>;
    incentiveV3: RawTransactionArgument<string>;
    rebalanceRequest: TransactionArgument;
    av: TransactionArgument;
}
export interface AllocateToProtocolOptions {
    package?: string;
    arguments: AllocateToProtocolArguments | [
        self: RawTransactionArgument<string>,
        state: RawTransactionArgument<string>,
        storage: RawTransactionArgument<string>,
        pool: RawTransactionArgument<string>,
        incentiveV2: RawTransactionArgument<string>,
        incentiveV3: RawTransactionArgument<string>,
        rebalanceRequest: TransactionArgument,
        av: TransactionArgument
    ];
    typeArguments: [
        string,
        string
    ];
}
/**
 * Consume a rebalance request bound for NAVI and deposit its funds into the
 * vault's account. Deposits are identical for staked and non-staked reserves.
 */
export function allocateToProtocol(options: AllocateToProtocolOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-navi';
    const argumentsTypes = [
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
    const parameterNames = ["self", "state", "storage", "pool", "incentiveV2", "incentiveV3", "rebalanceRequest", "av"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'navi_adapter',
        function: 'allocate_to_protocol',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface WithdrawWdrArguments {
    self: RawTransactionArgument<string>;
    state: RawTransactionArgument<string>;
    oracle: RawTransactionArgument<string>;
    storage: RawTransactionArgument<string>;
    pool: RawTransactionArgument<string>;
    incentiveV2: RawTransactionArgument<string>;
    incentiveV3: RawTransactionArgument<string>;
    withdrawRequest: TransactionArgument;
    av: TransactionArgument;
}
export interface WithdrawWdrOptions {
    package?: string;
    arguments: WithdrawWdrArguments | [
        self: RawTransactionArgument<string>,
        state: RawTransactionArgument<string>,
        oracle: RawTransactionArgument<string>,
        storage: RawTransactionArgument<string>,
        pool: RawTransactionArgument<string>,
        incentiveV2: RawTransactionArgument<string>,
        incentiveV3: RawTransactionArgument<string>,
        withdrawRequest: TransactionArgument,
        av: TransactionArgument
    ];
    typeArguments: [
        string,
        string
    ];
}
/** Fill a user withdraw request from a non-staked reserve (e.g. USDC). */
export function withdrawWdr(options: WithdrawWdrOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-navi';
    const argumentsTypes = [
        null,
        null,
        '0x2::clock::Clock',
        null,
        null,
        null,
        null,
        null,
        null,
        null
    ] satisfies (string | null)[];
    const parameterNames = ["self", "state", "oracle", "storage", "pool", "incentiveV2", "incentiveV3", "withdrawRequest", "av"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'navi_adapter',
        function: 'withdraw_wdr',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface WithdrawRbrArguments {
    self: RawTransactionArgument<string>;
    state: RawTransactionArgument<string>;
    oracle: RawTransactionArgument<string>;
    storage: RawTransactionArgument<string>;
    pool: RawTransactionArgument<string>;
    incentiveV2: RawTransactionArgument<string>;
    incentiveV3: RawTransactionArgument<string>;
    rebalanceRequest: TransactionArgument;
    av: TransactionArgument;
}
export interface WithdrawRbrOptions {
    package?: string;
    arguments: WithdrawRbrArguments | [
        self: RawTransactionArgument<string>,
        state: RawTransactionArgument<string>,
        oracle: RawTransactionArgument<string>,
        storage: RawTransactionArgument<string>,
        pool: RawTransactionArgument<string>,
        incentiveV2: RawTransactionArgument<string>,
        incentiveV3: RawTransactionArgument<string>,
        rebalanceRequest: TransactionArgument,
        av: TransactionArgument
    ];
    typeArguments: [
        string,
        string
    ];
}
/**
 * Withdraw the requested amount from the NAVI reserve to fill a rebalance request,
 * so funds can be moved from NAVI to another protocol (protocol->protocol and
 * protocol->idle rebalances). Mirrors `withdraw_wdr` but settles a
 * `RebalanceRequest`.
 */
export function withdrawRbr(options: WithdrawRbrOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-navi';
    const argumentsTypes = [
        null,
        null,
        '0x2::clock::Clock',
        null,
        null,
        null,
        null,
        null,
        null,
        null
    ] satisfies (string | null)[];
    const parameterNames = ["self", "state", "oracle", "storage", "pool", "incentiveV2", "incentiveV3", "rebalanceRequest", "av"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'navi_adapter',
        function: 'withdraw_rbr',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface WithdrawWdrSuiArguments {
    self: RawTransactionArgument<string>;
    state: RawTransactionArgument<string>;
    oracle: RawTransactionArgument<string>;
    storage: RawTransactionArgument<string>;
    pool: RawTransactionArgument<string>;
    incentiveV2: RawTransactionArgument<string>;
    incentiveV3: RawTransactionArgument<string>;
    withdrawRequest: TransactionArgument;
    av: TransactionArgument;
}
export interface WithdrawWdrSuiOptions {
    package?: string;
    arguments: WithdrawWdrSuiArguments | [
        self: RawTransactionArgument<string>,
        state: RawTransactionArgument<string>,
        oracle: RawTransactionArgument<string>,
        storage: RawTransactionArgument<string>,
        pool: RawTransactionArgument<string>,
        incentiveV2: RawTransactionArgument<string>,
        incentiveV3: RawTransactionArgument<string>,
        withdrawRequest: TransactionArgument,
        av: TransactionArgument
    ];
    typeArguments: [
        string,
        string
    ];
}
/**
 * Staked-reserve variant of `withdraw_wdr` for SUI: withdraws through the unstake
 * flow.
 */
export function withdrawWdrSui(options: WithdrawWdrSuiOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-navi';
    const argumentsTypes = [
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
        null
    ] satisfies (string | null)[];
    const parameterNames = ["self", "state", "oracle", "storage", "pool", "incentiveV2", "incentiveV3", "withdrawRequest", "av"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'navi_adapter',
        function: 'withdraw_wdr_sui',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface WithdrawRbrSuiArguments {
    self: RawTransactionArgument<string>;
    state: RawTransactionArgument<string>;
    oracle: RawTransactionArgument<string>;
    storage: RawTransactionArgument<string>;
    pool: RawTransactionArgument<string>;
    incentiveV2: RawTransactionArgument<string>;
    incentiveV3: RawTransactionArgument<string>;
    rebalanceRequest: TransactionArgument;
    av: TransactionArgument;
}
export interface WithdrawRbrSuiOptions {
    package?: string;
    arguments: WithdrawRbrSuiArguments | [
        self: RawTransactionArgument<string>,
        state: RawTransactionArgument<string>,
        oracle: RawTransactionArgument<string>,
        storage: RawTransactionArgument<string>,
        pool: RawTransactionArgument<string>,
        incentiveV2: RawTransactionArgument<string>,
        incentiveV3: RawTransactionArgument<string>,
        rebalanceRequest: TransactionArgument,
        av: TransactionArgument
    ];
    typeArguments: [
        string,
        string
    ];
}
/**
 * Staked-reserve variant of `withdraw_rbr` for SUI: withdraws through the unstake
 * flow so NAVI's staked SUI reserve can also be rebalanced to another protocol or
 * to idle. Mirrors `withdraw_wdr_sui` but settles a `RebalanceRequest`.
 */
export function withdrawRbrSui(options: WithdrawRbrSuiOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-navi';
    const argumentsTypes = [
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
        null
    ] satisfies (string | null)[];
    const parameterNames = ["self", "state", "oracle", "storage", "pool", "incentiveV2", "incentiveV3", "rebalanceRequest", "av"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'navi_adapter',
        function: 'withdraw_rbr_sui',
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
    const packageAddress = options.package ?? '@local-pkg/sam-navi';
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'navi_adapter',
        function: 'witness_type',
        typeArguments: options.typeArguments
    });
}
export interface MinRewardRedeemArguments {
    self: RawTransactionArgument<string>;
}
export interface MinRewardRedeemOptions {
    package?: string;
    arguments: MinRewardRedeemArguments | [
        self: RawTransactionArgument<string>
    ];
    typeArguments: [
        string,
        string
    ];
}
/** The configured minimum reward buffer required before redeeming + swapping. */
export function minRewardRedeem(options: MinRewardRedeemOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-navi';
    const argumentsTypes = [
        null
    ] satisfies (string | null)[];
    const parameterNames = ["self"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'navi_adapter',
        function: 'min_reward_redeem',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}