/**************************************************************
 * THIS FILE IS GENERATED AND SHOULD NOT BE MANUALLY MODIFIED *
 **************************************************************/


/**
 * The vault's share/underlying exchange rate: `sam` shares outstanding against
 * `coin_in` total underlying (idle + deployed + accrued earnings). All rounding is
 * down, in the vault's favour, and an ERC4626-style virtual offset bounds
 * share-price manipulation (see `VIRTUAL`).
 */

import { MoveStruct } from '../utils/index.js';
import { bcs } from '@mysten/sui/bcs';
const $moduleName = '@local-pkg/sam::exchange_rate';
export const ExchangeRate = new MoveStruct({ name: `${$moduleName}::ExchangeRate`, fields: {
        sam: bcs.u128(),
        coin_in: bcs.u128()
    } });