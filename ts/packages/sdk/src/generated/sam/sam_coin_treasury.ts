/**************************************************************
 * THIS FILE IS GENERATED AND SHOULD NOT BE MANUALLY MODIFIED *
 **************************************************************/
import { MoveStruct } from '../utils/index.js';
import * as coin from './deps/sui/coin.js';
const $moduleName = '@local-pkg/sam::sam_coin_treasury';
export const SamTreasury = new MoveStruct({ name: `${$moduleName}::SamTreasury<phantom T>`, fields: {
        cap: coin.TreasuryCap
    } });