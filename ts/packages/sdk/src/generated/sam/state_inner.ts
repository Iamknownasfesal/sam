/**************************************************************
 * THIS FILE IS GENERATED AND SHOULD NOT BE MANUALLY MODIFIED *
 **************************************************************/
import { MoveStruct, MoveTuple } from '../utils/index.js';
import { bcs } from '@mysten/sui/bcs';
import * as balance from './deps/sui/balance.js';
import * as fixed18 from './deps/interest_math/fixed18.js';
import * as exchange_rate from './exchange_rate.js';
import * as fee_balances from './fee_balances.js';
import * as fee_config from './fee_config.js';
import * as extended_field from './extended_field.js';
import * as type_name from './deps/std/type_name.js';
const $moduleName = '@local-pkg/sam::state_inner';
export const SamStateV1 = new MoveStruct({ name: `${$moduleName}::SamStateV1<phantom CoinIn, phantom SamCoin>`, fields: {
        id: bcs.Address,
        paused: bcs.bool(),
        balance: balance.Balance,
        total_coin_in: bcs.u64(),
        deployed_liquidity: fixed18.Fixed18,
        available_liquidity: fixed18.Fixed18,
        exchange_rate: exchange_rate.ExchangeRate,
        fees: fee_balances.FeeBalances,
        fee_config: fee_config.FeeConfig,
        registry: extended_field.ExtendedField,
        treasury: extended_field.ExtendedField,
        metadata: extended_field.ExtendedField
    } });
export const PointKey = new MoveTuple({ name: `${$moduleName}::PointKey`, fields: [type_name.TypeName] });