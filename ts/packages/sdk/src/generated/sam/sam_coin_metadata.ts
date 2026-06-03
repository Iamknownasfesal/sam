/**************************************************************
 * THIS FILE IS GENERATED AND SHOULD NOT BE MANUALLY MODIFIED *
 **************************************************************/
import { MoveStruct } from '../utils/index.js';
import { bcs } from '@mysten/sui/bcs';
import * as url from './deps/sui/url.js';
const $moduleName = '@local-pkg/sam::sam_coin_metadata';
export const SamMetadata = new MoveStruct({ name: `${$moduleName}::SamMetadata`, fields: {
        name: bcs.string(),
        symbol: bcs.string(),
        description: bcs.string(),
        icon_url: bcs.option(url.Url),
        decimals: bcs.u8()
    } });