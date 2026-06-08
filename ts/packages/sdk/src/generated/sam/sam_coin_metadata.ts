/**************************************************************
 * THIS FILE IS GENERATED AND SHOULD NOT BE MANUALLY MODIFIED *
 **************************************************************/
import { MoveStruct } from '../utils/index.js';
import { bcs } from '@mysten/sui/bcs';
const $moduleName = '@local-pkg/sam::sam_coin_metadata';
export const SamMetadata = new MoveStruct({ name: `${$moduleName}::SamMetadata`, fields: {
        name: bcs.string(),
        symbol: bcs.string(),
        description: bcs.string(),
        icon_url: bcs.string(),
        decimals: bcs.u8()
    } });