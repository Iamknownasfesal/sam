/**
 * Assemble a publish-ready package in `.publish/`.
 *
 * The in-repo package.json points `main`/`exports` at `./src` so the Bun
 * workspace and the Docker image run the TypeScript directly (no build needed,
 * and `dist` is dockerignored). npm consumers need compiled JS, so this script
 * builds `dist`, copies it into a clean `.publish/` dir alongside a package.json
 * whose entry points at `dist`, and leaves the source tree untouched.
 *
 * Usage:  npm run build:publish && npm publish ./.publish --otp=<code>
 */
import { $ } from 'bun';
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dir, '..');
const out = join(root, '.publish');

// 1. compile src -> dist
await $`bun run build`.cwd(root);

// 2. fresh staging dir
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

// 3. copy the artifacts that ship
cpSync(join(root, 'dist'), join(out, 'dist'), { recursive: true });
for (const f of ['README.md', 'LICENSE']) cpSync(join(root, f), join(out, f));

// 4. write the published package.json (dist entries, no dev tooling)
const pkg = await Bun.file(join(root, 'package.json')).json();
const published = {
  name: pkg.name,
  version: pkg.version,
  description: pkg.description,
  type: pkg.type,
  license: pkg.license,
  homepage: pkg.homepage,
  repository: pkg.repository,
  keywords: pkg.keywords,
  sideEffects: pkg.sideEffects,
  main: './dist/index.js',
  module: './dist/index.js',
  types: './dist/index.d.ts',
  exports: {
    '.': { types: './dist/index.d.ts', import: './dist/index.js' },
  },
  files: ['dist', 'README.md', 'LICENSE'],
  publishConfig: { access: 'public' },
  dependencies: pkg.dependencies,
};
writeFileSync(join(out, 'package.json'), JSON.stringify(published, null, 2) + '\n');

console.log(`\nStaged ${pkg.name}@${pkg.version} in packages/sdk/.publish`);
console.log('Publish with:  cd packages/sdk && npm publish ./.publish --otp=<code>\n');
