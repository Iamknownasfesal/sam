// Step 6: vaults are empty, so navi can migrate too. Create the new navi adapter objects on the upgraded
// package (one per vault).
import { Transaction } from '@mysten/sui/transactions';
import { run } from './lib.js';

const SAM = '0x33ea4e67f076ebc0315e9a881a19e422ab3b264409c78392294cc752cc33411f';
const NEW_NAVI = '0xc6f4e905ce06f2c1e6e541f57e717fe165c6a4dbca533f6af6abf25c56b049e7';
const ACL = '0x0895cdeaa479e1e35f5615fd7842db284f4f1e6d39ae510c34ec553e4a93a851';
const ADMIN = '0x82e1df3e3269f6125b900da672483fc4bee6b2bd4391653de8046c4d39cf0cec';
const USDC_SUI_POOL = '0xb8d7d9e66a60c239e7a60110efcf8de6c705580ed924d0dde141f4a0e2c90105';
const USDC = '0xdba34672e30cb065b1f93e3ab55318768fd6fef66c15942c9f7cb846e2f900e7::usdc::USDC';
const SUI = '0x2::sui::SUI';
const SAMSUI = '0x37ca5fb9d24ba06921533468356d2b31d453c77cc8c72e83cb506d8d8a02f565::samsuiv2::SAMSUIV2';
const SAMUSDC = '0xb535492d6003dbb879fce215510e10ad01490432c25bb363d94ad24896667042::samusdcv2::SAMUSDCV2';

const VAULTS = [
  { label: 'samSUI', coinIn: SUI, sam: SAMSUI, asset: 0 },
  { label: 'samUSDC', coinIn: USDC, sam: SAMUSDC, asset: 10 },
];

async function main() {
  const tx = new Transaction();
  const witness = tx.moveCall({ target: `${SAM}::acl::sign_in`, typeArguments: [`${SAM}::sam::SAM`], arguments: [tx.object(ACL), tx.object(ADMIN)] });
  for (const v of VAULTS) {
    tx.moveCall({
      target: `${NEW_NAVI}::navi_adapter::new`,
      typeArguments: [v.coinIn, v.sam],
      arguments: [tx.pure.u8(v.asset), tx.pure.id(USDC_SUI_POOL), witness],
    });
  }
  const res = await run(tx, 'create navi adapters');
  const created = (res.objectChanges ?? []).filter(
    (c) => c.type === 'created' && (c as { objectType?: string }).objectType?.includes('::navi_adapter::NaviAdapter'),
  ) as { objectId: string; objectType: string }[];
  for (const c of created) console.log(' ', c.objectId, '=>', c.objectType.includes('samsuiv2') ? 'samSUI' : 'samUSDC');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
