/**************************************************************
 * THIS FILE IS GENERATED AND SHOULD NOT BE MANUALLY MODIFIED *
 **************************************************************/
import { MoveTuple, MoveStruct, normalizeMoveArguments, type RawTransactionArgument } from '../utils/index.js';
import { bcs, type BcsType } from '@mysten/sui/bcs';
import { type Transaction, type TransactionArgument } from '@mysten/sui/transactions';
const $moduleName = '@local-pkg/sam::state';
export const Key = new MoveTuple({ name: `${$moduleName}::Key`, fields: [bcs.bool()] });
export const SAMState = new MoveStruct({ name: `${$moduleName}::SAMState<phantom CoinIn, phantom SamCoin>`, fields: {
        id: bcs.Address
    } });
export interface NewArguments {
    coinMetadata: RawTransactionArgument<string>;
    treasuryCap: RawTransactionArgument<string>;
    av: TransactionArgument;
    _: TransactionArgument;
}
export interface NewOptions {
    package?: string;
    arguments: NewArguments | [
        coinMetadata: RawTransactionArgument<string>,
        treasuryCap: RawTransactionArgument<string>,
        av: TransactionArgument,
        _: TransactionArgument
    ];
    typeArguments: [
        string,
        string
    ];
}
export function _new(options: NewOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam';
    const argumentsTypes = [
        null,
        null,
        null,
        null
    ] satisfies (string | null)[];
    const parameterNames = ["coinMetadata", "treasuryCap", "av", "_"];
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
export function deposit(options: DepositOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam';
    const argumentsTypes = [
        null,
        null,
        null,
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
export function withdraw(options: WithdrawOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam';
    const argumentsTypes = [
        null,
        null,
        null,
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
export interface RebalanceAutoArguments {
    self: RawTransactionArgument<string>;
    protocolRequest: TransactionArgument;
    fromProtocols: TransactionArgument;
    toProtocols: TransactionArgument;
    amounts: RawTransactionArgument<Array<number | bigint>>;
    av: TransactionArgument;
}
export interface RebalanceAutoOptions {
    package?: string;
    arguments: RebalanceAutoArguments | [
        self: RawTransactionArgument<string>,
        protocolRequest: TransactionArgument,
        fromProtocols: TransactionArgument,
        toProtocols: TransactionArgument,
        amounts: RawTransactionArgument<Array<number | bigint>>,
        av: TransactionArgument
    ];
    typeArguments: [
        string,
        string
    ];
}
/**
 * Permissionless rebalance: callable by anyone (no admin). Each move is validated
 * on-chain so it only routes funds toward higher (or equal) APR, using the
 * protocols' own on-chain APRs.
 */
export function rebalanceAuto(options: RebalanceAutoOptions) {
    const packageAddress = options.package ?? '@local-pkg/sam';
    const argumentsTypes = [
        null,
        null,
        'vector<null>',
        'vector<null>',
        'vector<u64>',
        null
    ] satisfies (string | null)[];
    const parameterNames = ["self", "protocolRequest", "fromProtocols", "toProtocols", "amounts", "av"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'state',
        function: 'rebalance_auto',
        arguments: normalizeMoveArguments(options.arguments, argumentsTypes, parameterNames),
        typeArguments: options.typeArguments
    });
}
export interface RecordPointArguments<Witness extends BcsType<any>> {
    self: RawTransactionArgument<string>;
    apr: TransactionArgument;
    depth: TransactionArgument;
    _: RawTransactionArgument<Witness>;
    av: TransactionArgument;
}
export interface RecordPointOptions<Witness extends BcsType<any>> {
    package?: string;
    arguments: RecordPointArguments<Witness> | [
        self: RawTransactionArgument<string>,
        apr: TransactionArgument,
        depth: TransactionArgument,
        _: RawTransactionArgument<Witness>,
        av: TransactionArgument
    ];
    typeArguments: [
        string,
        string,
        string
    ];
}
/**
 * Called by a protocol's adapter (authenticated by its `Witness`) to record its
 * current learned APR and liquidity depth, which `rebalance_optimal` uses to score
 * allocations.
 */
export function recordPoint<Witness extends BcsType<any>>(options: RecordPointOptions<Witness>) {
    const packageAddress = options.package ?? '@local-pkg/sam';
    const argumentsTypes = [
        null,
        null,
        null,
        `${options.typeArguments[2]}`,
        null
    ] satisfies (string | null)[];
    const parameterNames = ["self", "apr", "depth", "_", "av"];
    return (tx: Transaction) => tx.moveCall({
        package: packageAddress,
        module: 'state',
        function: 'record_point',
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
 * Fully on-chain permissionless rebalance: distributes the idle balance across
 * protocols proportional to score = apr x depth. Anyone may call it; the amounts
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
export interface UnregisterProtocolArguments {
    self: RawTransactionArgument<string>;
    av: TransactionArgument;
    _: TransactionArgument;
}
export interface UnregisterProtocolOptions {
    package?: string;
    arguments: UnregisterProtocolArguments | [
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
export function unregisterProtocol(options: UnregisterProtocolOptions) {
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
export function approveProtocolRequest<Witness extends BcsType<any>>(options: ApproveProtocolRequestOptions<Witness>) {
    const packageAddress = options.package ?? '@local-pkg/sam';
    const argumentsTypes = [
        null,
        null,
        null,
        null,
        null,
        `${options.typeArguments[2]}`,
        null
    ] satisfies (string | null)[];
    const parameterNames = ["self", "protocolRequest", "available", "apr", "earnings", "witness", "av"];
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