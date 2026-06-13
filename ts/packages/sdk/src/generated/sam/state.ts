/**************************************************************
 * THIS FILE IS GENERATED AND SHOULD NOT BE MANUALLY MODIFIED *
 **************************************************************/


/**
 * Public entry surface of a SAM vault. A `SAMState<CoinIn, SamCoin>` is the shared
 * object users and adapters interact with; the actual accounting lives in a
 * `SamStateV1` held as a dynamic object field (`Key`), so an upgrade can swap the
 * whole inner implementation without migrating the outer object.
 * 
 * Every user action runs one approval cycle: `new_protocol_request` opens a
 * `ProtocolRequest` hot potato, each registered adapter approves it (reporting
 * liquidity, depth, APR, and harvested earnings), and the action consumes it — so
 * balances, prices, and earnings are always settled across ALL protocols before
 * any funds move. Withdrawals and rebalances likewise hand out hot-potato requests
 * (`WithdrawRequest` / `RebalanceRequest`) that the adapters fill in the same PTB;
 * the type-level `(CoinIn, SamCoin)` pair binds every request to the one vault
 * that issued it.
 * 
 * Admin entry points are gated by `AdminWitness<SAM>` (see `sam::acl`) and every
 * function checks the package version against the shared `AllowedVersions` object,
 * so superseded packages stop serving.
 */

import { MoveTuple, MoveStruct, normalizeMoveArguments, type RawTransactionArgument } from '../utils/index.js';
import { bcs, type BcsType } from '@mysten/sui/bcs';
import { type Transaction, type TransactionArgument } from '@mysten/sui/transactions';
const $moduleName = '@local-pkg/sam::state';
export const Key = new MoveTuple({ name: `${$moduleName}::Key`, fields: [bcs.bool()] });
export const SAMState = new MoveStruct({ name: `${$moduleName}::SAMState<phantom CoinIn, phantom SamCoin>`, fields: {
        id: bcs.Address
    } });
export interface NewArguments {
    treasuryCap: RawTransactionArgument<string>;
    currency: RawTransactionArgument<string>;
    av: TransactionArgument;
    _: TransactionArgument;
}
export interface NewOptions {
    package?: string;
    arguments: NewArguments | [
        treasuryCap: RawTransactionArgument<string>,
        currency: RawTransactionArgument<string>,
        av: TransactionArgument,
        _: TransactionArgument
    ];
    typeArguments: [
        string,
        string
    ];
}
/**
 * Create and share a vault for `CoinIn`, minting shares as `SamCoin`. The treasury
 * cap must have zero supply (the vault must be the only minter for the share price
 * to be meaningful).
 */
export function _new(options: NewOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam';
    const argumentsTypes = [
        null,
        null,
        null,
        null
    ] satisfies (string | null)[];
    const parameterNames = ["treasuryCap", "currency", "av", "_"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'state',
        function: 'new',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface DepositArguments {
    self: RawTransactionArgument<string>;
    coinIn: RawTransactionArgument<string>;
    protocolRequest: TransactionArgument;
    av: TransactionArgument;
}
export interface DepositOptions {
    package?: string;
    arguments: DepositArguments | [
        self: RawTransactionArgument<string>,
        coinIn: RawTransactionArgument<string>,
        protocolRequest: TransactionArgument,
        av: TransactionArgument
    ];
    typeArguments: [
        string,
        string
    ];
}
/**
 * Deposit `coin_in` and mint `SamCoin` shares at the current exchange rate (after
 * the cycle's vested incentive and harvested earnings are folded in, so the
 * depositor pays the up-to-date price). The deposit lands in the idle balance;
 * pair with `deposit_and_rebalance` to deploy it immediately.
 */
export function deposit(options: DepositOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam';
    const argumentsTypes = [
        null,
        null,
        null,
        '0x2::clock::Clock',
        null
    ] satisfies (string | null)[];
    const parameterNames = ["self", "coinIn", "protocolRequest", "av"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'state',
        function: 'deposit',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface AccrueIncentiveArguments {
    self: RawTransactionArgument<string>;
    av: TransactionArgument;
}
export interface AccrueIncentiveOptions {
    package?: string;
    arguments: AccrueIncentiveArguments | [
        self: RawTransactionArgument<string>,
        av: TransactionArgument
    ];
    typeArguments: [
        string,
        string
    ];
}
/**
 * Vest the incentive that has accrued so far into the vault, lifting the share
 * price for every holder. Permissionless; typically poked by the keeper each
 * rebalance so the price reflects the stream to now.
 */
export function accrueIncentive(options: AccrueIncentiveOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam';
    const argumentsTypes = [
        null,
        '0x2::clock::Clock',
        null
    ] satisfies (string | null)[];
    const parameterNames = ["self", "av"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'state',
        function: 'accrue_incentive',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface DepositAndRebalanceArguments {
    self: RawTransactionArgument<string>;
    coinIn: RawTransactionArgument<string>;
    protocolRequest: TransactionArgument;
    av: TransactionArgument;
}
export interface DepositAndRebalanceOptions {
    package?: string;
    arguments: DepositAndRebalanceArguments | [
        self: RawTransactionArgument<string>,
        coinIn: RawTransactionArgument<string>,
        protocolRequest: TransactionArgument,
        av: TransactionArgument
    ];
    typeArguments: [
        string,
        string
    ];
}
/**
 * Deposit and immediately deploy the resulting idle balance across protocols using
 * the SAME approval cycle (the protocol points recorded during
 * `protocol_request`'s approval are reused). Returns the minted SamCoin plus the
 * rebalance requests to route through the adapters' `allocate_to_protocol`, so a
 * single deposit transaction leaves no idle funds sitting unproductive.
 */
export function depositAndRebalance(options: DepositAndRebalanceOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam';
    const argumentsTypes = [
        null,
        null,
        null,
        '0x2::clock::Clock',
        null
    ] satisfies (string | null)[];
    const parameterNames = ["self", "coinIn", "protocolRequest", "av"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'state',
        function: 'deposit_and_rebalance',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface WithdrawArguments {
    self: RawTransactionArgument<string>;
    samCoin: RawTransactionArgument<string>;
    protocolRequest: TransactionArgument;
    av: TransactionArgument;
}
export interface WithdrawOptions {
    package?: string;
    arguments: WithdrawArguments | [
        self: RawTransactionArgument<string>,
        samCoin: RawTransactionArgument<string>,
        protocolRequest: TransactionArgument,
        av: TransactionArgument
    ];
    typeArguments: [
        string,
        string
    ];
}
/**
 * Burn `sam_coin` and redeem the underlying at the current exchange rate. Returns
 * the idle-served part immediately plus the `WithdrawRequest`s the adapters must
 * fill for the protocol-sourced rest, and `RebalanceRequest` reclaims that top the
 * idle buffer back up (they settle through `reclaim_from_protocol`, which only
 * ever credits idle, so the top-up cannot be redirected).
 */
export function withdraw(options: WithdrawOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam';
    const argumentsTypes = [
        null,
        null,
        null,
        '0x2::clock::Clock',
        null
    ] satisfies (string | null)[];
    const parameterNames = ["self", "samCoin", "protocolRequest", "av"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'state',
        function: 'withdraw',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface RebalanceArguments {
    self: RawTransactionArgument<string>;
    protocolRequest: TransactionArgument;
    fromProtocols: TransactionArgument;
    toProtocols: TransactionArgument;
    amounts: RawTransactionArgument<Array<number | bigint>>;
    av: TransactionArgument;
    _: TransactionArgument;
}
export interface RebalanceOptions {
    package?: string;
    arguments: RebalanceArguments | [
        self: RawTransactionArgument<string>,
        protocolRequest: TransactionArgument,
        fromProtocols: TransactionArgument,
        toProtocols: TransactionArgument,
        amounts: RawTransactionArgument<Array<number | bigint>>,
        av: TransactionArgument,
        _: TransactionArgument
    ];
    typeArguments: [
        string,
        string
    ];
}
/**
 * Admin-directed rebalance: move `amounts[i]` from `from_protocols[i]` to
 * `to_protocols[i]` (`none` = idle on either side). Returns the hot-potato
 * requests the adapters fill and consume in the same PTB.
 */
export function rebalance(options: RebalanceOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam';
    const argumentsTypes = [
        null,
        null,
        'vector<null>',
        'vector<null>',
        'vector<u64>',
        null,
        null
    ] satisfies (string | null)[];
    const parameterNames = ["self", "protocolRequest", "fromProtocols", "toProtocols", "amounts", "av", "_"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'state',
        function: 'rebalance',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface RebalanceOptimalArguments {
    self: RawTransactionArgument<string>;
    protocolRequest: TransactionArgument;
    av: TransactionArgument;
}
export interface RebalanceOptimalOptions {
    package?: string;
    arguments: RebalanceOptimalArguments | [
        self: RawTransactionArgument<string>,
        protocolRequest: TransactionArgument,
        av: TransactionArgument
    ];
    typeArguments: [
        string,
        string
    ];
}
/**
 * Fully on-chain permissionless rebalance: distributes liquidity across protocols
 * in proportion to learned APR, capped by a per-protocol exposure limit and by a
 * fraction of each reserve's withdrawable depth. Anyone may call it; the amounts
 * are computed on-chain, so no single protocol can be over-allocated and no admin
 * decides the split.
 */
export function rebalanceOptimal(options: RebalanceOptimalOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam';
    const argumentsTypes = [
        null,
        null,
        null
    ] satisfies (string | null)[];
    const parameterNames = ["self", "protocolRequest", "av"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'state',
        function: 'rebalance_optimal',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface AddIncentiveArguments {
    self: RawTransactionArgument<string>;
    incentive: RawTransactionArgument<string>;
    durationMs: RawTransactionArgument<number | bigint>;
    av: TransactionArgument;
    _: TransactionArgument;
}
export interface AddIncentiveOptions {
    package?: string;
    arguments: AddIncentiveArguments | [
        self: RawTransactionArgument<string>,
        incentive: RawTransactionArgument<string>,
        durationMs: RawTransactionArgument<number | bigint>,
        av: TransactionArgument,
        _: TransactionArgument
    ];
    typeArguments: [
        string,
        string
    ];
}
/**
 * Fund an incentive in the vault's own `CoinIn` that vests linearly over
 * `duration_ms`. Mints no shares; as it vests it lifts the share price for every
 * holder. `incentive` is the coin to vest; admin-gated so the vesting rate cannot
 * be diluted by a dust top-up. `duration_ms = 0` vests immediately.
 */
export function addIncentive(options: AddIncentiveOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam';
    const argumentsTypes = [
        null,
        null,
        'u64',
        '0x2::clock::Clock',
        null,
        null
    ] satisfies (string | null)[];
    const parameterNames = ["self", "incentive", "durationMs", "av", "_"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'state',
        function: 'add_incentive',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface SetPausedArguments {
    self: RawTransactionArgument<string>;
    paused: RawTransactionArgument<boolean>;
    av: TransactionArgument;
    _: TransactionArgument;
}
export interface SetPausedOptions {
    package?: string;
    arguments: SetPausedArguments | [
        self: RawTransactionArgument<string>,
        paused: RawTransactionArgument<boolean>,
        av: TransactionArgument,
        _: TransactionArgument
    ];
    typeArguments: [
        string,
        string
    ];
}
/**
 * Admin: pause/unpause the vault. While paused every user action and rebalance
 * aborts; only the approval cycle itself (earnings folding) keeps running so
 * accounting never drifts.
 */
export function setPaused(options: SetPausedOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam';
    const argumentsTypes = [
        null,
        'bool',
        null,
        null
    ] satisfies (string | null)[];
    const parameterNames = ["self", "paused", "av", "_"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'state',
        function: 'set_paused',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface UpdateDepositFeeArguments {
    self: RawTransactionArgument<string>;
    newDepositFee: RawTransactionArgument<number | bigint>;
    av: TransactionArgument;
    _: TransactionArgument;
}
export interface UpdateDepositFeeOptions {
    package?: string;
    arguments: UpdateDepositFeeArguments | [
        self: RawTransactionArgument<string>,
        newDepositFee: RawTransactionArgument<number | bigint>,
        av: TransactionArgument,
        _: TransactionArgument
    ];
    typeArguments: [
        string,
        string
    ];
}
/** Admin: set the deposit fee in bps (capped by `fee_config::MAX_FEE_BPS`). */
export function updateDepositFee(options: UpdateDepositFeeOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam';
    const argumentsTypes = [
        null,
        'u64',
        null,
        null
    ] satisfies (string | null)[];
    const parameterNames = ["self", "newDepositFee", "av", "_"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'state',
        function: 'update_deposit_fee',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface UpdateWithdrawFeeArguments {
    self: RawTransactionArgument<string>;
    newWithdrawFee: RawTransactionArgument<number | bigint>;
    av: TransactionArgument;
    _: TransactionArgument;
}
export interface UpdateWithdrawFeeOptions {
    package?: string;
    arguments: UpdateWithdrawFeeArguments | [
        self: RawTransactionArgument<string>,
        newWithdrawFee: RawTransactionArgument<number | bigint>,
        av: TransactionArgument,
        _: TransactionArgument
    ];
    typeArguments: [
        string,
        string
    ];
}
/**
 * Admin: set the withdraw fee in bps (taken on both the idle-served and
 * protocol-sourced parts).
 */
export function updateWithdrawFee(options: UpdateWithdrawFeeOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam';
    const argumentsTypes = [
        null,
        'u64',
        null,
        null
    ] satisfies (string | null)[];
    const parameterNames = ["self", "newWithdrawFee", "av", "_"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'state',
        function: 'update_withdraw_fee',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface UpdateProtocolFeeArguments {
    self: RawTransactionArgument<string>;
    newProtocolFee: RawTransactionArgument<number | bigint>;
    av: TransactionArgument;
    _: TransactionArgument;
}
export interface UpdateProtocolFeeOptions {
    package?: string;
    arguments: UpdateProtocolFeeArguments | [
        self: RawTransactionArgument<string>,
        newProtocolFee: RawTransactionArgument<number | bigint>,
        av: TransactionArgument,
        _: TransactionArgument
    ];
    typeArguments: [
        string,
        string
    ];
}
/**
 * Admin: set the protocol (performance) fee in bps, taken from harvested earnings
 * before they lift the share price.
 */
export function updateProtocolFee(options: UpdateProtocolFeeOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam';
    const argumentsTypes = [
        null,
        'u64',
        null,
        null
    ] satisfies (string | null)[];
    const parameterNames = ["self", "newProtocolFee", "av", "_"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'state',
        function: 'update_protocol_fee',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface RegisterProtocolArguments {
    self: RawTransactionArgument<string>;
    av: TransactionArgument;
    _: TransactionArgument;
}
export interface RegisterProtocolOptions {
    package?: string;
    arguments: RegisterProtocolArguments | [
        self: RawTransactionArgument<string>,
        av: TransactionArgument,
        _: TransactionArgument
    ];
    typeArguments: [
        string,
        string,
        string
    ];
}
/**
 * Admin: register an adapter's `Witness` type. From the next cycle on, every
 * approval set must include it, and it becomes a valid rebalance source/sink.
 */
export function registerProtocol(options: RegisterProtocolOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam';
    const argumentsTypes = [
        null,
        null,
        null
    ] satisfies (string | null)[];
    const parameterNames = ["self", "av", "_"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'state',
        function: 'register_protocol',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface SetAllocationConfigArguments {
    self: RawTransactionArgument<string>;
    idleBufferBps: RawTransactionArgument<number | bigint>;
    maxExposureBps: RawTransactionArgument<number | bigint>;
    maxDepthBps: RawTransactionArgument<number | bigint>;
    av: TransactionArgument;
    _: TransactionArgument;
}
export interface SetAllocationConfigOptions {
    package?: string;
    arguments: SetAllocationConfigArguments | [
        self: RawTransactionArgument<string>,
        idleBufferBps: RawTransactionArgument<number | bigint>,
        maxExposureBps: RawTransactionArgument<number | bigint>,
        maxDepthBps: RawTransactionArgument<number | bigint>,
        av: TransactionArgument,
        _: TransactionArgument
    ];
    typeArguments: [
        string,
        string
    ];
}
/**
 * Admin: configure the allocator. `idle_buffer_bps` = fraction of the vault kept
 * idle for instant withdrawals; `max_exposure_bps` = max share of a single
 * rebalance into one protocol; `max_depth_bps` = max share of a reserve's
 * withdrawable liquidity a protocol's target may occupy. All in bps.
 */
export function setAllocationConfig(options: SetAllocationConfigOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam';
    const argumentsTypes = [
        null,
        'u64',
        'u64',
        'u64',
        null,
        null
    ] satisfies (string | null)[];
    const parameterNames = ["self", "idleBufferBps", "maxExposureBps", "maxDepthBps", "av", "_"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'state',
        function: 'set_allocation_config',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface AllocationConfigArguments {
    self: RawTransactionArgument<string>;
}
export interface AllocationConfigOptions {
    package?: string;
    arguments: AllocationConfigArguments | [
        self: RawTransactionArgument<string>
    ];
    typeArguments: [
        string,
        string
    ];
}
/**
 * The configured `(idle_buffer_bps, max_exposure_bps, max_depth_bps)` allocation
 * parameters.
 */
export function allocationConfig(options: AllocationConfigOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam';
    const argumentsTypes = [
        null
    ] satisfies (string | null)[];
    const parameterNames = ["self"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'state',
        function: 'allocation_config',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface UnregisterProtocolArguments {
    self: RawTransactionArgument<string>;
    protocolRequest: TransactionArgument;
    av: TransactionArgument;
    _: TransactionArgument;
}
export interface UnregisterProtocolOptions {
    package?: string;
    arguments: UnregisterProtocolArguments | [
        self: RawTransactionArgument<string>,
        protocolRequest: TransactionArgument,
        av: TransactionArgument,
        _: TransactionArgument
    ];
    typeArguments: [
        string,
        string,
        string
    ];
}
/**
 * Remove a protocol from the registry. Requires the current approval cycle's
 * `protocol_request` (the same full-set request used by
 * deposit/withdraw/rebalance): the protocol being removed must report zero
 * withdrawable liquidity in it, otherwise its funds would be stranded outside the
 * registry. The request is consumed (its earnings are folded) before the protocol
 * is dropped.
 */
export function unregisterProtocol(options: UnregisterProtocolOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam';
    const argumentsTypes = [
        null,
        null,
        null,
        null
    ] satisfies (string | null)[];
    const parameterNames = ["self", "protocolRequest", "av", "_"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'state',
        function: 'unregister_protocol',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface WithdrawFeesArguments {
    self: RawTransactionArgument<string>;
    av: TransactionArgument;
    _: TransactionArgument;
}
export interface WithdrawFeesOptions {
    package?: string;
    arguments: WithdrawFeesArguments | [
        self: RawTransactionArgument<string>,
        av: TransactionArgument,
        _: TransactionArgument
    ];
    typeArguments: [
        string,
        string
    ];
}
/**
 * Admin: withdraw every accrued fee balance (deposit + withdraw + protocol) as one
 * coin.
 */
export function withdrawFees(options: WithdrawFeesOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam';
    const argumentsTypes = [
        null,
        null,
        null
    ] satisfies (string | null)[];
    const parameterNames = ["self", "av", "_"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'state',
        function: 'withdraw_fees',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface RefreshMetadataArguments {
    self: RawTransactionArgument<string>;
    currency: RawTransactionArgument<string>;
    av: TransactionArgument;
    _: TransactionArgument;
}
export interface RefreshMetadataOptions {
    package?: string;
    arguments: RefreshMetadataArguments | [
        self: RawTransactionArgument<string>,
        currency: RawTransactionArgument<string>,
        av: TransactionArgument,
        _: TransactionArgument
    ];
    typeArguments: [
        string,
        string
    ];
}
/**
 * Admin: re-cache the share coin's registry metadata (name/symbol/icon) after it
 * changes upstream.
 */
export function refreshMetadata(options: RefreshMetadataOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam';
    const argumentsTypes = [
        null,
        null,
        null,
        null
    ] satisfies (string | null)[];
    const parameterNames = ["self", "currency", "av", "_"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'state',
        function: 'refresh_metadata',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface NewProtocolRequestArguments {
    _: RawTransactionArgument<string>;
    av: TransactionArgument;
}
export interface NewProtocolRequestOptions {
    package?: string;
    arguments: NewProtocolRequestArguments | [
        _: RawTransactionArgument<string>,
        av: TransactionArgument
    ];
    typeArguments: [
        string,
        string
    ];
}
/**
 * Open the approval cycle: returns the `ProtocolRequest` hot potato that every
 * registered adapter must approve before any user action can consume it.
 */
export function newProtocolRequest(options: NewProtocolRequestOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam';
    const argumentsTypes = [
        null,
        null
    ] satisfies (string | null)[];
    const parameterNames = ["_", "av"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'state',
        function: 'new_protocol_request',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface ApproveProtocolRequestArguments<Witness extends BcsType<any>> {
    self: RawTransactionArgument<string>;
    protocolRequest: TransactionArgument;
    available: TransactionArgument;
    depth: TransactionArgument;
    apr: TransactionArgument;
    earnings: TransactionArgument;
    witness: RawTransactionArgument<Witness>;
    av: TransactionArgument;
}
export interface ApproveProtocolRequestOptions<Witness extends BcsType<any>> {
    package?: string;
    arguments: ApproveProtocolRequestArguments<Witness> | [
        self: RawTransactionArgument<string>,
        protocolRequest: TransactionArgument,
        available: TransactionArgument,
        depth: TransactionArgument,
        apr: TransactionArgument,
        earnings: TransactionArgument,
        witness: RawTransactionArgument<Witness>,
        av: TransactionArgument
    ];
    typeArguments: [
        string,
        string,
        string
    ];
}
/**
 * Adapter-facing: record one protocol's approval — its withdrawable `available`
 * liquidity, the reserve's total `depth`, its learned `apr`, and the cycle's
 * harvested `earnings` — onto the open request, authenticated by the adapter's
 * `witness`.
 */
export function approveProtocolRequest<Witness extends BcsType<any>>(options: ApproveProtocolRequestOptions<Witness>) {
    const packageAddress = options.package ?? '@local-pkg/sam';
    const argumentsTypes = [
        null,
        null,
        null,
        null,
        null,
        null,
        `${options.typeArguments[2]}`,
        null
    ] satisfies (string | null)[];
    const parameterNames = ["self", "protocolRequest", "available", "depth", "apr", "earnings", "witness", "av"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'state',
        function: 'approve_protocol_request',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface FillWithdrawRequestArguments<Witness extends BcsType<any>> {
    _: RawTransactionArgument<string>;
    withdrawRequest: TransactionArgument;
    coinIn: TransactionArgument;
    witness: RawTransactionArgument<Witness>;
    av: TransactionArgument;
}
export interface FillWithdrawRequestOptions<Witness extends BcsType<any>> {
    package?: string;
    arguments: FillWithdrawRequestArguments<Witness> | [
        _: RawTransactionArgument<string>,
        withdrawRequest: TransactionArgument,
        coinIn: TransactionArgument,
        witness: RawTransactionArgument<Witness>,
        av: TransactionArgument
    ];
    typeArguments: [
        string,
        string,
        string
    ];
}
/**
 * Adapter-facing: settle redeemed funds into a withdraw request, authenticated by
 * the adapter's `witness` (which must match the one the request was issued for).
 */
export function fillWithdrawRequest<Witness extends BcsType<any>>(options: FillWithdrawRequestOptions<Witness>) {
    const packageAddress = options.package ?? '@local-pkg/sam';
    const argumentsTypes = [
        null,
        null,
        null,
        `${options.typeArguments[2]}`,
        null
    ] satisfies (string | null)[];
    const parameterNames = ["_", "withdrawRequest", "coinIn", "witness", "av"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'state',
        function: 'fill_withdraw_request',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface ConsumeWithdrawRequestArguments {
    self: RawTransactionArgument<string>;
    withdrawRequests: TransactionArgument;
    av: TransactionArgument;
}
export interface ConsumeWithdrawRequestOptions {
    package?: string;
    arguments: ConsumeWithdrawRequestArguments | [
        self: RawTransactionArgument<string>,
        withdrawRequests: TransactionArgument,
        av: TransactionArgument
    ];
    typeArguments: [
        string,
        string
    ];
}
/**
 * Consume the (filled) withdraw requests into one payout coin, charging the
 * withdraw fee on each protocol-sourced part. The terminal step of a
 * protocol-touching withdrawal.
 */
export function consumeWithdrawRequest(options: ConsumeWithdrawRequestOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam';
    const argumentsTypes = [
        null,
        'vector<null>',
        null
    ] satisfies (string | null)[];
    const parameterNames = ["self", "withdrawRequests", "av"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'state',
        function: 'consume_withdraw_request',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface AllocateToProtocolArguments<Witness extends BcsType<any>> {
    self: RawTransactionArgument<string>;
    rebalanceRequest: TransactionArgument;
    witness: RawTransactionArgument<Witness>;
    av: TransactionArgument;
}
export interface AllocateToProtocolOptions<Witness extends BcsType<any>> {
    package?: string;
    arguments: AllocateToProtocolArguments<Witness> | [
        self: RawTransactionArgument<string>,
        rebalanceRequest: TransactionArgument,
        witness: RawTransactionArgument<Witness>,
        av: TransactionArgument
    ];
    typeArguments: [
        string,
        string,
        string
    ];
}
/**
 * Adapter-facing: consume a rebalance request whose sink is the adapter's
 * `witness`, releasing the filled funds for the adapter to deposit into its
 * protocol.
 */
export function allocateToProtocol<Witness extends BcsType<any>>(options: AllocateToProtocolOptions<Witness>) {
    const packageAddress = options.package ?? '@local-pkg/sam';
    const argumentsTypes = [
        null,
        null,
        `${options.typeArguments[2]}`,
        null
    ] satisfies (string | null)[];
    const parameterNames = ["self", "rebalanceRequest", "witness", "av"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'state',
        function: 'allocate_to_protocol',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface ReclaimFromProtocolArguments {
    self: RawTransactionArgument<string>;
    rebalanceRequest: TransactionArgument;
    av: TransactionArgument;
}
export interface ReclaimFromProtocolOptions {
    package?: string;
    arguments: ReclaimFromProtocolArguments | [
        self: RawTransactionArgument<string>,
        rebalanceRequest: TransactionArgument,
        av: TransactionArgument
    ];
    typeArguments: [
        string,
        string
    ];
}
/**
 * Consume one idle-bound (to = none) rebalance request, crediting whatever was
 * filled back to the idle balance and settling `deployed_liquidity` against the
 * amount actually returned.
 */
export function reclaimFromProtocol(options: ReclaimFromProtocolOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam';
    const argumentsTypes = [
        null,
        null,
        null
    ] satisfies (string | null)[];
    const parameterNames = ["self", "rebalanceRequest", "av"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'state',
        function: 'reclaim_from_protocol',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface ReclaimRequestsArguments {
    self: RawTransactionArgument<string>;
    rebalanceRequests: TransactionArgument;
    av: TransactionArgument;
}
export interface ReclaimRequestsOptions {
    package?: string;
    arguments: ReclaimRequestsArguments | [
        self: RawTransactionArgument<string>,
        rebalanceRequests: TransactionArgument,
        av: TransactionArgument
    ];
    typeArguments: [
        string,
        string
    ];
}
/**
 * Consume a vector of already-filled reclaim requests (to = idle), crediting each
 * to the idle balance. The terminal step of a rebalance: after the adapters have
 * filled the from-side and `allocate_to_protocol` has consumed every
 * protocol-bound request, only idle-bound reclaims remain.
 */
export function reclaimRequests(options: ReclaimRequestsOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam';
    const argumentsTypes = [
        null,
        'vector<null>',
        null
    ] satisfies (string | null)[];
    const parameterNames = ["self", "rebalanceRequests", "av"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'state',
        function: 'reclaim_requests',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface FillRebalanceRequestArguments<Witness extends BcsType<any>> {
    _: RawTransactionArgument<string>;
    rebalanceRequest: TransactionArgument;
    balance: TransactionArgument;
    witness: RawTransactionArgument<Witness>;
    av: TransactionArgument;
}
export interface FillRebalanceRequestOptions<Witness extends BcsType<any>> {
    package?: string;
    arguments: FillRebalanceRequestArguments<Witness> | [
        _: RawTransactionArgument<string>,
        rebalanceRequest: TransactionArgument,
        balance: TransactionArgument,
        witness: RawTransactionArgument<Witness>,
        av: TransactionArgument
    ];
    typeArguments: [
        string,
        string,
        string
    ];
}
/**
 * Adapter-facing: settle withdrawn funds into a rebalance request's from-side,
 * authenticated by the source adapter's `witness`.
 */
export function fillRebalanceRequest<Witness extends BcsType<any>>(options: FillRebalanceRequestOptions<Witness>) {
    const packageAddress = options.package ?? '@local-pkg/sam';
    const argumentsTypes = [
        null,
        null,
        null,
        `${options.typeArguments[2]}`,
        null
    ] satisfies (string | null)[];
    const parameterNames = ["_", "rebalanceRequest", "balance", "witness", "av"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'state',
        function: 'fill_rebalance_request',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface DecimalsArguments {
    self: RawTransactionArgument<string>;
}
export interface DecimalsOptions {
    package?: string;
    arguments: DecimalsArguments | [
        self: RawTransactionArgument<string>
    ];
    typeArguments: [
        string,
        string
    ];
}
/** The `CoinIn` decimals, cached at vault creation. */
export function decimals(options: DecimalsOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam';
    const argumentsTypes = [
        null
    ] satisfies (string | null)[];
    const parameterNames = ["self"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'state',
        function: 'decimals',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}