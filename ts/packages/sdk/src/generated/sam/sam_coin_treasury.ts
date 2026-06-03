/**************************************************************
 * THIS FILE IS GENERATED AND SHOULD NOT BE MANUALLY MODIFIED *
 **************************************************************/
import { MoveTuple, MoveStruct } from '../utils/index.js';
import { bcs } from '@mysten/sui/bcs';
const $moduleName = '@local-pkg/sam::sam_coin_treasury';
export const Key = new MoveTuple({ name: `${$moduleName}::Key`, fields: [bcs.bool()] });
export const SamTreasury = new MoveStruct({ name: `${$moduleName}::SamTreasury<phantom T>`, fields: {
        id: bcs.Address
    } });