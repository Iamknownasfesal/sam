/**************************************************************
 * THIS FILE IS GENERATED AND SHOULD NOT BE MANUALLY MODIFIED *
 **************************************************************/
import { MoveStruct } from '../../../utils/index.js';
import { bcs } from '@mysten/sui/bcs';
const $moduleName = 'suilend::lending_market';
export const ObligationOwnerCap = new MoveStruct({ name: `${$moduleName}::ObligationOwnerCap<phantom P>`, fields: {
        id: bcs.Address,
        obligation_id: bcs.Address
    } });