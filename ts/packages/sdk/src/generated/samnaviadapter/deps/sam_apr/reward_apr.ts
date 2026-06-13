/**************************************************************
 * THIS FILE IS GENERATED AND SHOULD NOT BE MANUALLY MODIFIED *
 **************************************************************/


/**
 * Reward-emission APR learning, the companion of `sam_apr::apr`.
 * 
 * The base APR is learned from the protocol's own per-share ratio and so captures
 * only the lending interest. Liquidity-mining rewards are paid as separate tokens
 * that never move that ratio, so an adapter that harvests and swaps rewards to
 * `CoinIn` records their realized value separately via `record` (a reward below
 * the swap floor stays buffered, contributing 0 to a cycle), and `accrue`
 * annualizes the accumulated flow against the deposited principal once enough time
 * has elapsed. A cycle with no realized reward keeps the previously learned value
 * rather than zeroing it, so buffering does not make the weight flap. The result
 * is added to the base APR to form the routing weight; it never affects valuation.
 * 
 * All APR values are Fixed18 raw u256 (1e18 = 100%).
 */

import { MoveStruct } from '../../../utils/index.js';
import { bcs } from '@mysten/sui/bcs';
const $moduleName = 'sam_apr::reward_apr';
export const RewardAprState = new MoveStruct({ name: `${$moduleName}::RewardAprState`, fields: {
        apr: bcs.u256(),
        flow: bcs.u64(),
        last_sync_ms: bcs.u64()
    } });