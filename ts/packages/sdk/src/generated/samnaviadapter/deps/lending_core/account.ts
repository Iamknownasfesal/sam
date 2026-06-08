/**************************************************************
 * THIS FILE IS GENERATED AND SHOULD NOT BE MANUALLY MODIFIED *
 **************************************************************/


/**
 * Minimal compile-time interface for NAVI `lending_core`. Only the public types
 * and signatures the SAM adapter links against are declared; bodies are
 * unreachable (`abort`), since at publish the linkage resolves to NAVI's real
 * on-chain package.
 */

import { MoveStruct } from '../../../utils/index.js';
import { bcs } from '@mysten/sui/bcs';
const $moduleName = 'lending_core::account';
export const AccountCap = new MoveStruct({ name: `${$moduleName}::AccountCap`, fields: {
        id: bcs.Address,
        owner: bcs.Address
    } });