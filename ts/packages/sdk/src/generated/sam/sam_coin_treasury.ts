/**************************************************************
 * THIS FILE IS GENERATED AND SHOULD NOT BE MANUALLY MODIFIED *
 **************************************************************/


/**
 * Wraps the share coin's `TreasuryCap` so only the vault can mint/burn. Requires
 * zero pre-existing supply at construction: the exchange rate assumes every
 * outstanding share was minted against tracked underlying.
 */

import { MoveStruct } from '../utils/index.js';
import * as coin from './deps/sui/coin.js';
const $moduleName = '@local-pkg/sam::sam_coin_treasury';
export const SamTreasury = new MoveStruct({ name: `${$moduleName}::SamTreasury<phantom T>`, fields: {
        cap: coin.TreasuryCap
    } });