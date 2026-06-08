// Regenerates Move `package_summaries` for every package the codegen consumes.
// Run before `sui-ts-codegen generate`.
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { $ } from 'bun';

const here = dirname(fileURLToPath(import.meta.url));
const packages = ['sam', 'adapters/apr', 'adapters/scallop', 'adapters/suilend', 'adapters/navi'];

for (const pkg of packages) {
  const dir = resolve(here, '../../../../packages', pkg);
  console.log(`sui move summary -> ${pkg}`);
  await $`sui move summary`.cwd(dir).quiet();
}

console.log('summaries ready');
