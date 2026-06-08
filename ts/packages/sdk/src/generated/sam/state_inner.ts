/**************************************************************
 * THIS FILE IS GENERATED AND SHOULD NOT BE MANUALLY MODIFIED *
 **************************************************************/
import { MoveStruct } from '../utils/index.js';
import { bcs } from '@mysten/sui/bcs';
import * as balance from './deps/sui/balance.js';
import * as fixed18 from './deps/interest_math/fixed18.js';
import * as exchange_rate from './exchange_rate.js';
import * as fee_balances from './fee_balances.js';
import * as fee_config from './fee_config.js';
import * as extended_field from './extended_field.js';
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
        total_coin_in: bcs.u64(),
        deployed_liquidity: fixed18.Fixed18,
        available_liquidity: fixed18.Fixed18,
        exchange_rate: exchange_rate.ExchangeRate,
        fees: fee_balances.FeeBalances,
        fee_config: fee_config.FeeConfig,
        allocation_config: AllocationConfig,
        incentive: IncentiveStream,
        registry: extended_field.ExtendedField,
        treasury: extended_field.ExtendedField,
        metadata: extended_field.ExtendedField
    } });