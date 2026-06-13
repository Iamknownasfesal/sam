/**************************************************************
 * THIS FILE IS GENERATED AND SHOULD NOT BE MANUALLY MODIFIED *
 **************************************************************/


/**
 * Package entry module: claims the publisher and bootstraps the `SAM`-typed
 * access-control objects (super admin + shared ACL) at publish time. `SAM` is the
 * phantom type every `AdminWitness` in the protocol is parameterized over.
 */

import { MoveStruct } from '../utils/index.js';
import { bcs } from '@mysten/sui/bcs';
const $moduleName = '@local-pkg/sam::sam';
export const SAM = new MoveStruct({ name: `${$moduleName}::SAM`, fields: {
        dummy_field: bcs.bool()
    } });