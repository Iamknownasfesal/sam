/**************************************************************
 * THIS FILE IS GENERATED AND SHOULD NOT BE MANUALLY MODIFIED *
 **************************************************************/


/**
 * Protocol approval cycle. `ProtocolRequest` is the hot potato every user action
 * must run first: each registered adapter `approve_request`s it — reporting
 * withdrawable liquidity, reserve depth, learned APR, and this cycle's harvested
 * earnings — and `consume` releases it only when the approval set exactly matches
 * the `ProtocolRegistry`. That guarantee is what lets deposit/withdraw/rebalance
 * trust the resulting `ProtocolLiquidity` snapshot: no protocol can be skipped,
 * stale, or double-counted.
 */

import { MoveStruct } from '../utils/index.js';
import * as fixed18 from './deps/interest_math/fixed18.js';
import * as type_name from './deps/std/type_name.js';
import * as vec_map from './deps/sui/vec_map.js';
import * as balance from './deps/sui/balance.js';
import * as vec_set from './deps/sui/vec_set.js';
const $moduleName = '@local-pkg/sam::ptr';
export const ProtocolLiquidity = new MoveStruct({ name: `${$moduleName}::ProtocolLiquidity`, fields: {
        available: fixed18.Fixed18,
        depth: fixed18.Fixed18,
        apr: fixed18.Fixed18,
        type_name: type_name.TypeName
    } });
export const ProtocolRequest = new MoveStruct({ name: `${$moduleName}::ProtocolRequest<phantom CoinIn>`, fields: {
        approvals: vec_map.VecMap(type_name.TypeName, ProtocolLiquidity),
        earnings: balance.Balance
    } });
export const ProtocolRegistry = new MoveStruct({ name: `${$moduleName}::ProtocolRegistry`, fields: {
        protocols: vec_set.VecSet(type_name.TypeName)
    } });