// Step 7: vaults are empty, so cut over the registry from the old suilend+navi adapters to the new ones.
// Configure the samUSDC navi vSUI reward on the new adapter, then unregister every old suilend/navi
// witness and register the new ones. Scallop is unchanged.
import { Transaction } from '@mysten/sui/transactions';
import { bcs } from '@mysten/sui/bcs';
import { run } from './lib.js';

const SAM = '0x33ea4e67f076ebc0315e9a881a19e422ab3b264409c78392294cc752cc33411f';
const OLD_SUILEND = '0xe40767ec6660554e543531fd66839f28c6b48d1af71daae4667ee6cce6ff535a';
const NEW_SUILEND = '0x9812a12e6719f215756002a71acf1312bd03984bc59d8f06d17661d36152a8e2';
const OLD_NAVI = '0xd9f8f385d5b8d52ca81248844798756d6ea50a8df2f6b8a4859f5ab7d19635fd';
const NEW_NAVI = '0xc6f4e905ce06f2c1e6e541f57e717fe165c6a4dbca533f6af6abf25c56b049e7';
const AV = '0x4ea97108edc363073708a70c3404737b187dc4cb939f30f9f1a6ef0261aeee07';
const ACL = '0x0895cdeaa479e1e35f5615fd7842db284f4f1e6d39ae510c34ec553e4a93a851';
const ADMIN = '0x82e1df3e3269f6125b900da672483fc4bee6b2bd4391653de8046c4d39cf0cec';

const SAMSUI_STATE = '0x51ea2e52100563b2eb43f66d87f36313f8534f276837f2dc78fedc048b82ae08';
const SAMUSDC_STATE = '0xa978948f30ffbcac403343c8fe80312d1fc3c0daac32196725e99b8bf9bcf07c';
const MAIN_POOL = '0xf95b06141ed4a174f239417323bde3f209b972f5930d8521ea38a52aff3a6ddf::suilend::MAIN_POOL';
const EMBER_POOL = '0x423f05ea163ae1bc5c03d75ef70d3e5d887455084118e46c4f76878530a03619::ember_market::EMBER_MARKET';
const MATRIXDOCK_POOL = '0xd382f7d6e7596585b3063d5f4607de30a7a81adeb521d6b862b4c57defca746e::Matrixdock_gold::MATRIXDOCK_GOLD';
const USDC = '0xdba34672e30cb065b1f93e3ab55318768fd6fef66c15942c9f7cb846e2f900e7::usdc::USDC';
const SUI = '0x2::sui::SUI';
const SAMSUI = '0x37ca5fb9d24ba06921533468356d2b31d453c77cc8c72e83cb506d8d8a02f565::samsuiv2::SAMSUIV2';
const SAMUSDC = '0xb535492d6003dbb879fce215510e10ad01490432c25bb363d94ad24896667042::samusdcv2::SAMUSDCV2';
const VSUI = '0x549e8b69270defbfafd4f94e17ec44cdbdd99820b33bda2278dea3b9a32d3f55::cert::CERT';
const VSUI_SUI_POOL = '0x6c545e78638c8c1db7a48b282bb8ca79da107993fcb185f75cedc1f5adb2f535';
const NEW_NAVI_USDC = '0x2769b295dbecdd7abe2c47ee366afc6e8e4716136c52134f5b289e83c803676b';
const VSUI_ASSET_COINS = ['dba34672e30cb065b1f93e3ab55318768fd6fef66c15942c9f7cb846e2f900e7::usdc::USDC'];
const VSUI_RULE_IDS = ['0xae82946d6cae4d5e7a779325394959fd7c2505405de71b2c01a2aac6ec3ab9da'];

// [state, coinIn, sam, oldWitness, newWitness]
const suiW = (pkg: string, pool: string, sam: string) => `${pkg}::suilend_adapter::SuilendWitness<${pool}, ${sam}>`;
const navW = (pkg: string, sam: string) => `${pkg}::navi_adapter::NaviWitness<${sam}>`;

const SWAPS = [
  // samSUI
  { state: SAMSUI_STATE, coinIn: SUI, sam: SAMSUI, old: suiW(OLD_SUILEND, MAIN_POOL, SAMSUI), neu: suiW(NEW_SUILEND, MAIN_POOL, SAMSUI) },
  { state: SAMSUI_STATE, coinIn: SUI, sam: SAMSUI, old: navW(OLD_NAVI, SAMSUI), neu: navW(NEW_NAVI, SAMSUI) },
  // samUSDC
  { state: SAMUSDC_STATE, coinIn: USDC, sam: SAMUSDC, old: suiW(OLD_SUILEND, MAIN_POOL, SAMUSDC), neu: suiW(NEW_SUILEND, MAIN_POOL, SAMUSDC) },
  { state: SAMUSDC_STATE, coinIn: USDC, sam: SAMUSDC, old: suiW(OLD_SUILEND, EMBER_POOL, SAMUSDC), neu: suiW(NEW_SUILEND, EMBER_POOL, SAMUSDC) },
  { state: SAMUSDC_STATE, coinIn: USDC, sam: SAMUSDC, old: suiW(OLD_SUILEND, MATRIXDOCK_POOL, SAMUSDC), neu: suiW(NEW_SUILEND, MATRIXDOCK_POOL, SAMUSDC) },
  { state: SAMUSDC_STATE, coinIn: USDC, sam: SAMUSDC, old: navW(OLD_NAVI, SAMUSDC), neu: navW(NEW_NAVI, SAMUSDC) },
];

async function main() {
  const tx = new Transaction();
  const witness = tx.moveCall({ target: `${SAM}::acl::sign_in`, typeArguments: [`${SAM}::sam::SAM`], arguments: [tx.object(ACL), tx.object(ADMIN)] });

  // Configure the new samUSDC navi vSUI reward.
  tx.moveCall({
    target: `${NEW_NAVI}::navi_adapter::set_reward_config`,
    typeArguments: [USDC, SAMUSDC, VSUI],
    arguments: [
      tx.object(NEW_NAVI_USDC),
      tx.pure.id(VSUI_SUI_POOL),
      tx.pure(bcs.vector(bcs.string()).serialize(VSUI_ASSET_COINS)),
      tx.pure(bcs.vector(bcs.Address).serialize(VSUI_RULE_IDS)),
      witness,
    ],
  });

  for (const s of SWAPS) {
    const avs1 = tx.moveCall({ target: `${SAM}::sam_allowed_versions::get_allowed_versions`, arguments: [tx.object(AV)] });
    tx.moveCall({ target: `${SAM}::state::unregister_protocol`, typeArguments: [s.coinIn, s.sam, s.old], arguments: [tx.object(s.state), avs1, witness] });
    const avs2 = tx.moveCall({ target: `${SAM}::sam_allowed_versions::get_allowed_versions`, arguments: [tx.object(AV)] });
    tx.moveCall({ target: `${SAM}::state::register_protocol`, typeArguments: [s.coinIn, s.sam, s.neu], arguments: [tx.object(s.state), avs2, witness] });
  }

  await run(tx, 'swap registrations (old -> new suilend + navi)');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
