/**************************************************************
 * THIS FILE IS GENERATED AND SHOULD NOT BE MANUALLY MODIFIED *
 **************************************************************/
import { MoveStruct } from '../../../utils/index.js';
import { bcs } from '@mysten/sui/bcs';
const $moduleName = 'interest_math::fixed18';
export const Fixed18 = new MoveStruct({ name: `${$moduleName}::Fixed18`, fields: {
        value: bcs.u256()
    } });