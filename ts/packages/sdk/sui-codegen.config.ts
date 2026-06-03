import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const move = (pkg: string) => resolve(here, '../../../packages', pkg);

/** @type {import('@mysten/codegen').SuiCodegenConfig} */
const config = {
  output: './src/generated',
  generateSummaries: false,
  prune: true,
  packages: [
    { package: '@local-pkg/sam', path: move('sam') },
    { package: '@local-pkg/sam-single', path: move('single') },
    { package: '@local-pkg/sam-adapters', path: move('adapters') },
  ],
};

export default config;
