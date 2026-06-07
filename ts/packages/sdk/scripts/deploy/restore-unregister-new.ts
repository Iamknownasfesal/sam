// URGENT restore: unregister the new suilend witnesses registered in step 04. Registering them enlarged
// the protocol registry beyond what the SDK's approve cycle covers, so consume_protocol_earnings aborts
// (code 6) on deposit/rebalance. Removing them returns each vault to its original working registry.
import { Transaction } from '@mysten/sui/transactions';
import { run } from './lib.js';

const SAM = '0x33ea4e67f076ebc0315e9a881a19e422ab3b264409c78392294cc752cc33411f';
const NEW_SUILEND = '0x9812a12e6719f215756002a71acf1312bd03984bc59d8f06d17661d36152a8e2';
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

const REGS = [
  { state: SAMSUI_STATE, coinIn: SUI, sam: SAMSUI, pool: MAIN_POOL },
  { state: SAMUSDC_STATE, coinIn: USDC, sam: SAMUSDC, pool: MAIN_POOL },
  { state: SAMUSDC_STATE, coinIn: USDC, sam: SAMUSDC, pool: EMBER_POOL },
  { state: SAMUSDC_STATE, coinIn: USDC, sam: SAMUSDC, pool: MATRIXDOCK_POOL },
];

async function main() {
  const tx = new Transaction();
  const witness = tx.moveCall({
    target: `${SAM}::acl::sign_in`,
    typeArguments: [`${SAM}::sam::SAM`],
    arguments: [tx.object(ACL), tx.object(ADMIN)],
  });
  for (const r of REGS) {
    const w = `${NEW_SUILEND}::suilend_adapter::SuilendWitness<${r.pool}, ${r.sam}>`;
    const avs = tx.moveCall({ target: `${SAM}::sam_allowed_versions::get_allowed_versions`, arguments: [tx.object(AV)] });
    tx.moveCall({
      target: `${SAM}::state::unregister_protocol`,
      typeArguments: [r.coinIn, r.sam, w],
      arguments: [tx.object(r.state), avs, witness],
    });
  }
  await run(tx, 'unregister new suilend witnesses (restore)');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
