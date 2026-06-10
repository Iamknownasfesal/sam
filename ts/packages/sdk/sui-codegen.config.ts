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
    { package: '@local-pkg/sam-apr', path: move('adapters/apr') },
    { package: '@local-pkg/sam-scallop', path: move('adapters/scallop') },
    { package: '@local-pkg/sam-suilend', path: move('adapters/suilend') },
    { package: '@local-pkg/sam-navi', path: move('adapters/navi') },
    { package: '@local-pkg/sam-current', path: move('adapters/current') },
  ],
};

export default config;
