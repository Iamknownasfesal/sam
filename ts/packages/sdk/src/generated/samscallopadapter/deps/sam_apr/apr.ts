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

import { MoveStruct } from '../../../utils/index.js';
import { bcs } from '@mysten/sui/bcs';
const $moduleName = 'sam_apr::apr';
export const AprState = new MoveStruct({ name: `${$moduleName}::AprState`, fields: {
        apr: bcs.u256(),
        last_ratio: bcs.u256(),
        last_sync_ms: bcs.u64()
    } });