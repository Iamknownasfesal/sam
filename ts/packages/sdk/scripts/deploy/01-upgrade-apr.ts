// Step 1: upgrade the apr package in place (adds the pure `accrue_reward` helper; compatible upgrade).
import { resolve } from 'node:path';
import { Transaction, UpgradePolicy } from '@mysten/sui/transactions';
import { bcs } from '@mysten/sui/bcs';
import { compile, run } from './lib.js';

const APR_PACKAGE = '0xb23208de702112f80bc9a36b441c9d5df3be072e7e7157be09d8818cefb57533';
const APR_UPGRADE_CAP = '0x0de92b939eb1e323e4e91e082a6fe6600b0768ee2ee8296755ba824aa23910c1';
const PKG_PATH = resolve(import.meta.dirname, '../../../../../packages/adapters/apr');

async function main() {
  const { modules, dependencies, digest } = compile(PKG_PATH);
  console.log(`compiled apr: ${modules.length} module(s), ${dependencies.length} deps`);

  const tx = new Transaction();
  const ticket = tx.moveCall({
    target: '0x2::package::authorize_upgrade',
    arguments: [
      tx.object(APR_UPGRADE_CAP),
      tx.pure.u8(UpgradePolicy.COMPATIBLE),
      tx.pure(bcs.vector(bcs.u8()).serialize(digest)),
    ],
  });
  const receipt = tx.upgrade({ modules, dependencies, package: APR_PACKAGE, ticket });
  tx.moveCall({ target: '0x2::package::commit_upgrade', arguments: [tx.object(APR_UPGRADE_CAP), receipt] });

  const res = await run(tx, 'apr upgrade');
  const published = res.objectChanges?.find((c) => c.type === 'published');
  console.log('new apr version package id:', (published as { packageId?: string } | undefined)?.packageId);
  console.log('original/linkage id stays:', APR_PACKAGE);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
