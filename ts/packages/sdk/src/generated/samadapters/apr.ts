/**************************************************************
 * THIS FILE IS GENERATED AND SHOULD NOT BE MANUALLY MODIFIED *
 **************************************************************/


/**
 * On-chain, oracle-free APR learning.
 * 
 * Each adapter measures the realized yield its own position earned between two
 * points in time (the protocol-reported current value vs the tracked principal)
 * and annualizes it. The result is stored on the adapter and used purely as a
 * routing weight; it never affects valuation. A minimum elapsed window avoids
 * noisy updates over tiny intervals.
 */

import { MoveTuple } from '../utils/index.js';
import { bcs } from '@mysten/sui/bcs';
const $moduleName = '@local-pkg/sam-adapters::apr';
export const SyncKey = new MoveTuple({ name: `${$moduleName}::SyncKey`, fields: [bcs.bool()] });