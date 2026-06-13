/**************************************************************
 * THIS FILE IS GENERATED AND SHOULD NOT BE MANUALLY MODIFIED *
 **************************************************************/


/**
 * Suilend lending adapter. One shared `SuilendAdapter<Pool, CoinIn, SamCoin>`
 * exists per Suilend market a vault uses (the main reserve plus isolated markets);
 * it owns the vault's position there through its `ObligationOwnerCap` and tracks
 * the deposited principal in `coin_in` so harvests pull only the growth above it.
 * 
 * The adapter has two withdrawal shapes: the plain cToken redeem for ordinary
 * reserves, and the unstake flow (`SuiSystemState`) for the staked SUI reserve,
 * whose deposits are liquid-staked and so hold no plain liquidity. Reward
 * emissions are claimed against the live reward slots (Suilend rotates and reuses
 * slot indices, so nothing is pinned statically), buffered per coin, and swapped
 * to `CoinIn` through admin-pinned Cetus pools once they cross the redeem floor.
 */

import { MoveTuple, MoveStruct, normalizeMoveArguments, type RawTransactionArgument } from '../utils/index.js';
import { bcs } from '@mysten/sui/bcs';
import { type Transaction, type TransactionArgument } from '@mysten/sui/transactions';
import * as lending_market from './deps/suilend/lending_market.js';
import * as table from './deps/sui/table.js';
import * as apr from './deps/sam_apr/apr.js';
import * as reward_apr from './deps/sam_apr/reward_apr.js';
import * as balance from './deps/sui/balance.js';
import * as fixed18 from './deps/interest_math/fixed18.js';
const $moduleName = '@local-pkg/sam-suilend::suilend_adapter';
export const SuilendWitness = new MoveTuple({ name: `${$moduleName}::SuilendWitness<phantom Pool, phantom SamCoin>`, fields: [bcs.bool()] });
export const SuilendAdapter = new MoveStruct({ name: `${$moduleName}::SuilendAdapter<phantom Pool, phantom CoinIn, phantom SamCoin>`, fields: {
        id: bcs.Address,
        /** Tracked principal in underlying units; harvests pull only the growth above it. */
        coin_in: bcs.u64(),
        obligation_owner_cap: lending_market.ObligationOwnerCap,
        reserve_array_index: bcs.u64(),
        reward_pool_table: table.Table,
        mid_pool: bcs.Address,
        min_reward_redeem: bcs.u64(),
        apr: apr.AprState,
        reward: reward_apr.RewardAprState
    } });
export const RewardHarvest = new MoveStruct({ name: `${$moduleName}::RewardHarvest<phantom Pool, phantom CoinIn, phantom SamCoin>`, fields: {
        earnings: balance.Balance,
        available: fixed18.Fixed18,
        apr: fixed18.Fixed18,
        depth: fixed18.Fixed18
    } });
export interface NewArguments {
    lendingMarket: RawTransactionArgument<string>;
    reserveArrayIndex: RawTransactionArgument<number | bigint>;
    midPool: RawTransactionArgument<string>;
    _: TransactionArgument;
}
export interface NewOptions {
    package?: string;
    arguments: NewArguments | [
        lendingMarket: RawTransactionArgument<string>,
        reserveArrayIndex: RawTransactionArgument<number | bigint>,
        midPool: RawTransactionArgument<string>,
        _: TransactionArgument
    ];
    typeArguments: [
        string,
        string,
        string
    ];
}
/**
 * Create and share the adapter for one Suilend market, opening a fresh obligation
 * for the vault. Reward coins are configured afterwards via `set_reward_pool`.
 */
export function _new(options: NewOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-suilend';
    const argumentsTypes = [
        null,
        'u64',
        '0x2::object::ID',
        null
    ] satisfies (string | null)[];
    const parameterNames = ["lendingMarket", "reserveArrayIndex", "midPool", "_"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'suilend_adapter',
        function: 'new',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface SetRewardPoolArguments {
    self: RawTransactionArgument<string>;
    rewardPool: RawTransactionArgument<string>;
    _: TransactionArgument;
}
export interface SetRewardPoolOptions {
    package?: string;
    arguments: SetRewardPoolArguments | [
        self: RawTransactionArgument<string>,
        rewardPool: RawTransactionArgument<string>,
        _: TransactionArgument
    ];
    typeArguments: [
        string,
        string,
        string,
        string
    ];
}
/**
 * Pin the canonical `RewardCoin/Mid` Cetus pool for one reward coin
 * (insert-or-replace). A harvest passing any other pool aborts, so funds cannot be
 * routed through an attacker's pool.
 */
export function setRewardPool(options: SetRewardPoolOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-suilend';
    const argumentsTypes = [
        null,
        '0x2::object::ID',
        null
    ] satisfies (string | null)[];
    const parameterNames = ["self", "rewardPool", "_"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'suilend_adapter',
        function: 'set_reward_pool',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface DropRewardPoolArguments {
    self: RawTransactionArgument<string>;
    _: TransactionArgument;
}
export interface DropRewardPoolOptions {
    package?: string;
    arguments: DropRewardPoolArguments | [
        self: RawTransactionArgument<string>,
        _: TransactionArgument
    ];
    typeArguments: [
        string,
        string,
        string,
        string
    ];
}
/** Remove a reward coin's pinned pool so it can no longer be harvested. */
export function dropRewardPool(options: DropRewardPoolOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-suilend';
    const argumentsTypes = [
        null,
        null
    ] satisfies (string | null)[];
    const parameterNames = ["self", "_"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'suilend_adapter',
        function: 'drop_reward_pool',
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
        string,
        string
    ];
}
/**
 * Set the canonical `CoinIn/Mid` Cetus pool id used as the second hop of every
 * reward swap.
 */
export function setMidPool(options: SetMidPoolOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-suilend';
    const argumentsTypes = [
        null,
        '0x2::object::ID',
        null
    ] satisfies (string | null)[];
    const parameterNames = ["self", "midPool", "_"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'suilend_adapter',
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
        string,
        string
    ];
}
/** Admin: set the minimum accumulated reward required before redeeming + swapping. */
export function setMinRewardRedeem(options: SetMinRewardRedeemOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-suilend';
    const argumentsTypes = [
        null,
        'u64',
        null
    ] satisfies (string | null)[];
    const parameterNames = ["self", "value", "_"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'suilend_adapter',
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
        string,
        string
    ];
}
/**
 * Admin: seed the learned APR (routing weight only; the on-chain learning keeps
 * running on top).
 */
export function updateApr(options: UpdateAprOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-suilend';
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
        string,
        string
    ];
}
/**
 * Admin: seed the reward buffer for `RewardCoin`. The next `harvest_reward*` for
 * this coin swaps the whole accumulated buffer once it crosses the floor, so this
 * lets the reward swap path be exercised on demand without waiting for protocol
 * emissions to accrue.
 */
export function injectReward(options: InjectRewardOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-suilend';
    const argumentsTypes = [
        null,
        null,
        null
    ] satisfies (string | null)[];
    const parameterNames = ["self", "reward", "_"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'suilend_adapter',
        function: 'inject_reward',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface BeginApproveArguments {
    self: RawTransactionArgument<string>;
    state: RawTransactionArgument<string>;
    lendingMarket: RawTransactionArgument<string>;
    rateLimiterExemption: TransactionArgument;
}
export interface BeginApproveOptions {
    package?: string;
    arguments: BeginApproveArguments | [
        self: RawTransactionArgument<string>,
        state: RawTransactionArgument<string>,
        lendingMarket: RawTransactionArgument<string>,
        rateLimiterExemption: TransactionArgument
    ];
    typeArguments: [
        string,
        string,
        string
    ];
}
/**
 * Open an approval for a non-staked reserve: learn the realized APR on-chain from
 * the cToken ratio, harvest the accrued base growth, and snapshot the reserve's
 * available liquidity + depth. Fold in rewards with `harvest_reward*`, then
 * finalize with `end_approve`.
 */
export function beginApprove(options: BeginApproveOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-suilend';
    const argumentsTypes = [
        null,
        null,
        null,
        '0x2::clock::Clock',
        null
    ] satisfies (string | null)[];
    const parameterNames = ["self", "state", "lendingMarket", "rateLimiterExemption"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'suilend_adapter',
        function: 'begin_approve',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface BeginApproveSuiArguments {
    self: RawTransactionArgument<string>;
    state: RawTransactionArgument<string>;
    lendingMarket: RawTransactionArgument<string>;
    rateLimiterExemption: TransactionArgument;
}
export interface BeginApproveSuiOptions {
    package?: string;
    arguments: BeginApproveSuiArguments | [
        self: RawTransactionArgument<string>,
        state: RawTransactionArgument<string>,
        lendingMarket: RawTransactionArgument<string>,
        rateLimiterExemption: TransactionArgument
    ];
    typeArguments: [
        string,
        string
    ];
}
/**
 * Open an approval for the staked SUI reserve: learns the realized APR on-chain
 * and harvests the accrued growth through the unstake flow. Fold in any reserve
 * rewards with `harvest_reward*`, then `end_approve` (the staked reserve's base
 * yield needs no swap).
 */
export function beginApproveSui(options: BeginApproveSuiOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-suilend';
    const argumentsTypes = [
        null,
        null,
        null,
        '0x2::clock::Clock',
        null,
        '0x3::sui_system::SuiSystemState'
    ] satisfies (string | null)[];
    const parameterNames = ["self", "state", "lendingMarket", "rateLimiterExemption"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'suilend_adapter',
        function: 'begin_approve_sui',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface HarvestRewardArguments {
    self: RawTransactionArgument<string>;
    harvest: TransactionArgument;
    lendingMarket: RawTransactionArgument<string>;
    globalConfig: RawTransactionArgument<string>;
    rewardPool: RawTransactionArgument<string>;
    midPool: RawTransactionArgument<string>;
}
export interface HarvestRewardOptions {
    package?: string;
    arguments: HarvestRewardArguments | [
        self: RawTransactionArgument<string>,
        harvest: TransactionArgument,
        lendingMarket: RawTransactionArgument<string>,
        globalConfig: RawTransactionArgument<string>,
        rewardPool: RawTransactionArgument<string>,
        midPool: RawTransactionArgument<string>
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
 * Fold one liquidity-mining reward into the harvest, swapped to `CoinIn` via the
 * 2-hop Cetus route `RewardCoin -> Mid -> CoinIn`. `reward_pool` is the
 * `RewardCoin/Mid` pool and `mid_pool` the `CoinIn/Mid` pool. Call once per reward
 * token the reserve emits.
 */
export function harvestReward(options: HarvestRewardOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-suilend';
    const argumentsTypes = [
        null,
        null,
        null,
        null,
        null,
        null,
        '0x2::clock::Clock'
    ] satisfies (string | null)[];
    const parameterNames = ["self", "harvest", "lendingMarket", "globalConfig", "rewardPool", "midPool"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'suilend_adapter',
        function: 'harvest_reward',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface HarvestRewardDirectArguments {
    self: RawTransactionArgument<string>;
    harvest: TransactionArgument;
    lendingMarket: RawTransactionArgument<string>;
    globalConfig: RawTransactionArgument<string>;
    rewardPool: RawTransactionArgument<string>;
}
export interface HarvestRewardDirectOptions {
    package?: string;
    arguments: HarvestRewardDirectArguments | [
        self: RawTransactionArgument<string>,
        harvest: TransactionArgument,
        lendingMarket: RawTransactionArgument<string>,
        globalConfig: RawTransactionArgument<string>,
        rewardPool: RawTransactionArgument<string>
    ];
    typeArguments: [
        string,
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
    const packageAddress = options.package ?? '@local-pkg/sam-suilend';
    const argumentsTypes = [
        null,
        null,
        null,
        null,
        null,
        '0x2::clock::Clock'
    ] satisfies (string | null)[];
    const parameterNames = ["self", "harvest", "lendingMarket", "globalConfig", "rewardPool"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'suilend_adapter',
        function: 'harvest_reward_direct',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface HarvestRewardLstArguments {
    self: RawTransactionArgument<string>;
    harvest: TransactionArgument;
    lendingMarket: RawTransactionArgument<string>;
    globalConfig: RawTransactionArgument<string>;
    lstInfo: RawTransactionArgument<string>;
    midPool: RawTransactionArgument<string>;
}
export interface HarvestRewardLstOptions {
    package?: string;
    arguments: HarvestRewardLstArguments | [
        self: RawTransactionArgument<string>,
        harvest: TransactionArgument,
        lendingMarket: RawTransactionArgument<string>,
        globalConfig: RawTransactionArgument<string>,
        lstInfo: RawTransactionArgument<string>,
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
 * Fold an LST reward into the harvest via the redeem route: claim `RewardCoin` (a
 * SUI liquid-staking token), accumulate it in the per-coin buffer, and once the
 * buffer crosses the floor redeem it back to SUI (1:1 unstake, no thin-pool
 * dependency or dust abort) and swap SUI -> CoinIn via Cetus. Below the floor it
 * stays buffered to compound into the next harvest. `lst_info` is the
 * liquid-staking object for `RewardCoin`; `mid_pool` is the CoinIn/SUI pool.
 */
export function harvestRewardLst(options: HarvestRewardLstOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-suilend';
    const argumentsTypes = [
        null,
        null,
        null,
        null,
        null,
        '0x3::sui_system::SuiSystemState',
        null,
        '0x2::clock::Clock'
    ] satisfies (string | null)[];
    const parameterNames = ["self", "harvest", "lendingMarket", "globalConfig", "lstInfo", "midPool"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'suilend_adapter',
        function: 'harvest_reward_lst',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface HarvestRewardLstNativeArguments {
    self: RawTransactionArgument<string>;
    harvest: TransactionArgument;
    lendingMarket: RawTransactionArgument<string>;
    lstInfo: RawTransactionArgument<string>;
}
export interface HarvestRewardLstNativeOptions {
    package?: string;
    arguments: HarvestRewardLstNativeArguments | [
        self: RawTransactionArgument<string>,
        harvest: TransactionArgument,
        lendingMarket: RawTransactionArgument<string>,
        lstInfo: RawTransactionArgument<string>
    ];
    typeArguments: [
        string,
        string,
        string
    ];
}
/**
 * Staked-SUI variant of `harvest_reward_lst`: claim the LST reward (e.g. sSUI) on
 * the staked SUI reserve, redeem it back to SUI (1:1 unstake) and fold it
 * directly, since the vault coin is already SUI so no Cetus swap is needed.
 * Buffered below the floor to compound into the next harvest. This captures the
 * samSUI Suilend reserve's sSUI emission, which the plain staked approve leaves
 * unharvested.
 */
export function harvestRewardLstNative(options: HarvestRewardLstNativeOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-suilend';
    const argumentsTypes = [
        null,
        null,
        null,
        null,
        '0x3::sui_system::SuiSystemState',
        '0x2::clock::Clock'
    ] satisfies (string | null)[];
    const parameterNames = ["self", "harvest", "lendingMarket", "lstInfo"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'suilend_adapter',
        function: 'harvest_reward_lst_native',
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
        string,
        string
    ];
}
/**
 * Finalize the approval: fold this cycle's realized reward emissions into the base
 * ratio APR, report the reserve's available liquidity + accumulated earnings onto
 * the shared request, and record the (apr, depth) routing point so
 * `rebalance_optimal` weights this reserve by its total APY (base + rewards).
 */
export function endApprove(options: EndApproveOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-suilend';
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
        module: 'suilend_adapter',
        function: 'end_approve',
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
/**
 * Consume a rebalance request bound for this market and deposit its funds into the
 * vault's obligation.
 */
export function allocateToProtocol(options: AllocateToProtocolOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-suilend';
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
/** Fill a user withdraw request from a non-staked reserve. */
export function withdrawWdr(options: WithdrawWdrOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-suilend';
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
/**
 * Fill the from-side of a rebalance request from a non-staked reserve, so funds
 * can be moved from this market to another protocol or back to idle.
 */
export function withdrawRbr(options: WithdrawRbrOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-suilend';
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
/**
 * Staked-reserve variant of `withdraw_wdr` for SUI. The Suilend SUI reserve
 * liquid-stakes its deposits, so its plain liquidity balance is zero; withdrawing
 * goes through the request -> unstake -> fulfill flow with the `SuiSystemState`.
 */
export function withdrawWdrSui(options: WithdrawWdrSuiOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-suilend';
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
    const packageAddress = options.package ?? '@local-pkg/sam-suilend';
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
export interface WitnessTypeOptions {
    package?: string;
    arguments?: [
    ];
    typeArguments: [
        string,
        string
    ];
}
/** The witness type this adapter approves and consumes requests with. */
export function witnessType(options: WitnessTypeOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-suilend';
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'suilend_adapter',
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
        string,
        string
    ];
}
/** The configured minimum reward buffer required before redeeming + swapping. */
export function minRewardRedeem(options: MinRewardRedeemOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam-suilend';
    const argumentsTypes = [
        null
    ] satisfies (string | null)[];
    const parameterNames = ["self"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'suilend_adapter',
        function: 'min_reward_redeem',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}