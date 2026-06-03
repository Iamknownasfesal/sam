/**************************************************************
 * THIS FILE IS GENERATED AND SHOULD NOT BE MANUALLY MODIFIED *
 **************************************************************/
import { type BcsType } from '@mysten/sui/bcs';
import { MoveTuple } from '../utils/index.js';
const $moduleName = '@local-pkg/sam::event_wrapper';
export function Event<T extends BcsType<any>>(...typeParameters: [
    T
]) {
    return new MoveTuple({ name: `${$moduleName}::Event<${typeParameters[0].name as T['name']}>`, fields: [typeParameters[0]] });
}