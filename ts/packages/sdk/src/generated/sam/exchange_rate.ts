/**************************************************************
 * THIS FILE IS GENERATED AND SHOULD NOT BE MANUALLY MODIFIED *
 **************************************************************/
import { MoveStruct } from '../utils/index.js';
import { bcs } from '@mysten/sui/bcs';
const $moduleName = '@local-pkg/sam::exchange_rate';
export const ExchangeRate = new MoveStruct({ name: `${$moduleName}::ExchangeRate`, fields: {
        sam: bcs.u128(),
        coin_in: bcs.u128()
    } });