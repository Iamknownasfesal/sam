/**************************************************************
 * THIS FILE IS GENERATED AND SHOULD NOT BE MANUALLY MODIFIED *
 **************************************************************/


/**
 * The vault's inner state and accounting core, reached only through `sam::state`
 * (which holds it as a dynamic object field so the logic can be swapped wholesale
 * at an upgrade). Owns the share/underlying exchange rate, the idle balance, fee
 * accrual, the incentive stream, the protocol registry, and the allocation
 * algorithms that size every withdraw and rebalance request the adapters then
 * settle.
 */

import { MoveStruct } from '../utils/index.js';
import { bcs } from '@mysten/sui/bcs';
import * as balance from './deps/sui/balance.js';
import * as fixed18 from './deps/interest_math/fixed18.js';
import * as exchange_rate from './exchange_rate.js';
import * as fee_balances from './fee_balances.js';
import * as fee_config from './fee_config.js';
import * as ptr from './ptr.js';
import * as sam_coin_treasury from './sam_coin_treasury.js';
import * as sam_coin_metadata from './sam_coin_metadata.js';
const $moduleName = '@local-pkg/sam::state_inner';
export const AllocationConfig = new MoveStruct({ name: `${$moduleName}::AllocationConfig`, fields: {
        idle_buffer_bps: bcs.u64(),
        max_exposure_bps: bcs.u64(),
        max_depth_bps: bcs.u64()
    } });
export const IncentiveStream = new MoveStruct({ name: `${$moduleName}::IncentiveStream<phantom CoinIn>`, fields: {
        reserve: balance.Balance,
        total: bcs.u64(),
        released: bcs.u64(),
        start_ms: bcs.u64(),
        end_ms: bcs.u64()
    } });
export const SamStateV1 = new MoveStruct({ name: `${$moduleName}::SamStateV1<phantom CoinIn, phantom SamCoin>`, fields: {
        id: bcs.Address,
        paused: bcs.bool(),
        decimals: bcs.u8(),
        balance: balance.Balance,
        deployed_liquidity: fixed18.Fixed18,
        exchange_rate: exchange_rate.ExchangeRate,
        fees: fee_balances.FeeBalances,
        fee_config: fee_config.FeeConfig,
        allocation_config: AllocationConfig,
        incentive: IncentiveStream,
        registry: ptr.ProtocolRegistry,
        treasury: sam_coin_treasury.SamTreasury,
        metadata: sam_coin_metadata.SamMetadata
    } });