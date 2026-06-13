/**************************************************************
 * THIS FILE IS GENERATED AND SHOULD NOT BE MANUALLY MODIFIED *
 **************************************************************/


/**
 * Every event the package emits, all routed through `sam::event_wrapper` so
 * indexers can subscribe to the single wrapper type. Vault events carry the
 * `(CoinIn, SamCoin)` type names so one event stream serves every vault.
 */

import { MoveStruct, MoveTuple } from '../utils/index.js';
import { bcs } from '@mysten/sui/bcs';
import * as type_name from './deps/std/type_name.js';
const $moduleName = '@local-pkg/sam::sam_events';
export const StartSuperAdminTransfer = new MoveStruct({ name: `${$moduleName}::StartSuperAdminTransfer`, fields: {
        new_admin: bcs.Address,
        start: bcs.u64()
    } });
export const FinishSuperAdminTransfer = new MoveTuple({ name: `${$moduleName}::FinishSuperAdminTransfer`, fields: [bcs.Address] });
export const NewAdmin = new MoveTuple({ name: `${$moduleName}::NewAdmin`, fields: [bcs.Address] });
export const RevokeAdmin = new MoveTuple({ name: `${$moduleName}::RevokeAdmin`, fields: [bcs.Address] });
export const DestroyAdmin = new MoveTuple({ name: `${$moduleName}::DestroyAdmin`, fields: [bcs.Address] });
export const DestroySuperAdmin = new MoveTuple({ name: `${$moduleName}::DestroySuperAdmin`, fields: [bcs.Address] });
export const Deposit = new MoveStruct({ name: `${$moduleName}::Deposit`, fields: {
        fee_taken: bcs.u64(),
        coin_in_amount: bcs.u64(),
        sam_amount: bcs.u64(),
        sender: bcs.Address,
        sam_coin: type_name.TypeName,
        coin_in: type_name.TypeName
    } });
export const Withdraw = new MoveStruct({ name: `${$moduleName}::Withdraw`, fields: {
        fee_taken: bcs.u64(),
        sam_amount: bcs.u64(),
        coin_in_amount: bcs.u64(),
        sender: bcs.Address,
        sam_coin: type_name.TypeName,
        coin_in: type_name.TypeName,
        protocols: bcs.vector(type_name.TypeName),
        protocol_amounts: bcs.vector(bcs.u64()),
        direct_withdraw_amount: bcs.u64()
    } });
export const ProtocolWithdraw = new MoveStruct({ name: `${$moduleName}::ProtocolWithdraw`, fields: {
        fee_taken: bcs.u64(),
        coin_in_amount: bcs.u64(),
        sender: bcs.Address,
        sam_coin: type_name.TypeName,
        coin_in: type_name.TypeName,
        protocol: type_name.TypeName,
        protocol_amount: bcs.u64()
    } });
export const Earnings = new MoveStruct({ name: `${$moduleName}::Earnings`, fields: {
        fee_taken: bcs.u64(),
        earnings_value: bcs.u64(),
        earnings_coin: type_name.TypeName,
        sam_coin: type_name.TypeName
    } });
export const Rebalance = new MoveStruct({ name: `${$moduleName}::Rebalance`, fields: {
        from_protocols: bcs.vector(bcs.option(type_name.TypeName)),
        to_protocols: bcs.vector(bcs.option(type_name.TypeName)),
        amounts: bcs.vector(bcs.u64()),
        rebalancer: bcs.Address,
        coin_in: type_name.TypeName,
        sam_coin: type_name.TypeName
    } });
export const NewState = new MoveStruct({ name: `${$moduleName}::NewState`, fields: {
        id: bcs.Address,
        coin_in: type_name.TypeName,
        sam_coin: type_name.TypeName,
        decimals: bcs.u8(),
        name: bcs.string(),
        symbol: bcs.string()
    } });