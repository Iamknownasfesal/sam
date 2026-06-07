// Step 2: publish the suilend and navi adapters as new packages (struct fields were added, which is not
// an upgrade-compatible change). Each publish returns an UpgradeCap that is transferred to the deployer.
//
// `sui move build --dump-bytecode-as-base64` only lists packages whose types the adapter directly
// references, so it omits transitive linkage packages (e.g. integer-mate and move-stl, pulled in by
// Cetus). We therefore pass the dependency closure explicitly, taken from the previously-deployed
// adapter's on-chain linkage table, with apr swapped to its upgraded v2 id.
import { resolve } from 'node:path';
import { Transaction } from '@mysten/sui/transactions';
import { compile, run, DEPLOYER } from './lib.js';

const APR_V2 = '0xcbcc7c7dfbfde9e696cd27f2744e196f7e188b463af38c76f934d2e600bd5724';

// Full linkage closure of the prior suilend adapter (apr already swapped to v2).
const SUILEND_DEPS = [
  '0x0000000000000000000000000000000000000000000000000000000000000001', // MoveStdlib
  '0x0000000000000000000000000000000000000000000000000000000000000002', // Sui
  '0x0000000000000000000000000000000000000000000000000000000000000003', // SuiSystem
  '0x14844479546b92d12dc4c8476cbcb112b730d11341e01ee3a9f7146b88cfba77', // bps
  '0x25ebb9a7c50eb17b3fa9c5a30fb8b5ad8f97caaf4928943acbcff7153dfee5e3', // cetus
  '0x33ea4e67f076ebc0315e9a881a19e422ab3b264409c78392294cc752cc33411f', // sam
  '0x5306f64e312b581766351c07af79c72fcb1cd25147157fdc2f8ad76de9a3fb6a', // wormhole
  '0xdfaadf86be9af246900d1e3f3b996cf549e7948e662a9977bdd7646d8fa3a778', // integer-mate
  '0x04e20ddf36af412a4096f9014f4a565af9e812db9a05cc40254846cf6ed0ad91', // pyth
  '0x99a1d666d9e4792bee2f34a2693aeab95a57b3c662da2e68574a03e929e60b0e', // math
  '0xb49e62ea76f58b8e02e7c31cbb939e9d019a0c2be1c30f3bc58a6249a58f9333', // liquid_staking
  APR_V2, // apr (v2)
  '0xb87cea7e4220461e35dff856185814d6a37ef479ce895ffbe4efa1d1af5aacbc', // sprungsui
  '0x8569b7efebec65c73b9dc15c5ac2a9542870d286fa79a3feedffbaa94ed53002', // move-stl
  '0x3d4353f3bd3565329655e6b77bc2abfd31e558b86662ebd078ae453d416bc10f', // suilend
];

// Full linkage closure of the prior navi adapter (apr already swapped to v2).
const NAVI_DEPS = [
  '0x0000000000000000000000000000000000000000000000000000000000000001', // MoveStdlib
  '0x0000000000000000000000000000000000000000000000000000000000000002', // Sui
  '0x0000000000000000000000000000000000000000000000000000000000000003', // SuiSystem
  '0x14844479546b92d12dc4c8476cbcb112b730d11341e01ee3a9f7146b88cfba77', // bps
  '0x25ebb9a7c50eb17b3fa9c5a30fb8b5ad8f97caaf4928943acbcff7153dfee5e3', // cetus
  '0x1ee7b04f04ef049a6d711d0c0446d7b67b63c27c1397efa9536145085a4d1b7c', // utils
  '0x33ea4e67f076ebc0315e9a881a19e422ab3b264409c78392294cc752cc33411f', // sam
  '0x3a75968d0951fc99e7b336b26088d0f6888efd691b9cf2ac61c3958cfaa6d41b', // validator
  '0x5306f64e312b581766351c07af79c72fcb1cd25147157fdc2f8ad76de9a3fb6a', // wormhole
  '0xc7abe17a209fcab08e2d7d939cf3df11f5b80cf03d10b50893f38df12fdebb07', // supra
  '0x634511c660964940915acb37dde75963e35f2d1b0a034b41e2da8f3e9d1491ae', // navi cert/fee
  '0xdfaadf86be9af246900d1e3f3b996cf549e7948e662a9977bdd7646d8fa3a778', // integer-mate
  '0x04e20ddf36af412a4096f9014f4a565af9e812db9a05cc40254846cf6ed0ad91', // pyth
  '0x99a1d666d9e4792bee2f34a2693aeab95a57b3c662da2e68574a03e929e60b0e', // math
  APR_V2, // apr (v2)
  '0x8569b7efebec65c73b9dc15c5ac2a9542870d286fa79a3feedffbaa94ed53002', // move-stl
  '0xe6717fb7c9d44706bf8ce8a651e25c0a7902d32cb0ff40c0976251ce8ac25655', // switchboard aggregator
  '0x203728f46eb10d19f8f8081db849c86aa8f2a19341b7fd84d7a0e74f053f6242', // navi_oracle
  '0xc37b81366a01d6c2ef686bfe48f26116cdb0443516885b5ccd03a48e5efa2339', // navi lending_core
];

const ADAPTERS = [
  {
    name: 'navi',
    path: resolve(import.meta.dirname, '../../../../../packages/adapters/navi'),
    deps: NAVI_DEPS,
  },
];

async function main() {
  for (const a of ADAPTERS) {
    const { modules } = compile(a.path);
    console.log(`\ncompiled ${a.name}: ${modules.length} module(s), using ${a.deps.length} explicit deps`);

    const tx = new Transaction();
    const cap = tx.publish({ modules, dependencies: a.deps });
    tx.transferObjects([cap], DEPLOYER);

    const res = await run(tx, `publish ${a.name}`);
    const published = res.objectChanges?.find((c) => c.type === 'published') as { packageId?: string } | undefined;
    const capObj = res.objectChanges?.find(
      (c) => c.type === 'created' && (c as { objectType?: string }).objectType?.includes('::package::UpgradeCap'),
    ) as { objectId?: string } | undefined;
    console.log(`  ${a.name} package id: ${published?.packageId}`);
    console.log(`  ${a.name} UpgradeCap: ${capObj?.objectId}`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
