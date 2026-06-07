// Step 3: create the new suilend adapter objects (one per market) on the upgraded package, with the same
// reserve index / mid pool / reward config as the live ones. Navi is intentionally not migrated: the navi
// adapter has no rebalance-out path (withdraw_rbr), so its deployed funds cannot be moved; it stays on the
// old adapter. Scallop is unchanged.
import { Transaction } from '@mysten/sui/transactions';
import { bcs } from '@mysten/sui/bcs';
import { run } from './lib.js';

const SAM = '0x33ea4e67f076ebc0315e9a881a19e422ab3b264409c78392294cc752cc33411f';
const NEW_SUILEND = '0x9812a12e6719f215756002a71acf1312bd03984bc59d8f06d17661d36152a8e2';
const ACL = '0x0895cdeaa479e1e35f5615fd7842db284f4f1e6d39ae510c34ec553e4a93a851';
const ADMIN = '0x82e1df3e3269f6125b900da672483fc4bee6b2bd4391653de8046c4d39cf0cec';

const SUILEND_MARKET = '0x84030d26d85eaa7035084a057f2f11f701b7e2e4eda87551becbc7c97505ece1';
const EMBER_MARKET = '0x74d92cb095b618f344486f77bcce87fbffc0fe0b46584bb1828bb291a222dda8';
const MATRIXDOCK_MARKET = '0x8a8d8e138a28de1c637d0b0955e621b017da7010de388db5a18493eca99c5e82';
const MAIN_POOL = '0xf95b06141ed4a174f239417323bde3f209b972f5930d8521ea38a52aff3a6ddf::suilend::MAIN_POOL';
const EMBER_POOL = '0x423f05ea163ae1bc5c03d75ef70d3e5d887455084118e46c4f76878530a03619::ember_market::EMBER_MARKET';
const MATRIXDOCK_POOL = '0xd382f7d6e7596585b3063d5f4607de30a7a81adeb521d6b862b4c57defca746e::Matrixdock_gold::MATRIXDOCK_GOLD';
const USDC = '0xdba34672e30cb065b1f93e3ab55318768fd6fef66c15942c9f7cb846e2f900e7::usdc::USDC';
const SUI = '0x2::sui::SUI';
const SAMSUI = '0x37ca5fb9d24ba06921533468356d2b31d453c77cc8c72e83cb506d8d8a02f565::samsuiv2::SAMSUIV2';
const SAMUSDC = '0xb535492d6003dbb879fce215510e10ad01490432c25bb363d94ad24896667042::samusdcv2::SAMUSDCV2';
const USDC_SUI_POOL = '0xb8d7d9e66a60c239e7a60110efcf8de6c705580ed924d0dde141f4a0e2c90105';
const BLUE_SUI_POOL = '0x040dc6a93bd4f26ea9507c70f19eb1a060fd5cb9c3718db372f4ae711ffbbb29';
const DEEP_SUI_POOL = '0xe01243f37f712ef87e556afb9b1d03d0fae13f96d324ec912daffc339dfdcbd2';
const SSUI = '0x83556891f4a0f233ce7b05cfe7f957d4020492a34f5405b2cb9377d060bef4bf::spring_sui::SPRING_SUI';
const BLUE = '0xe1b45a0e641b9955a20aa0ad1c1f4ad86aad8afb07296d4085e349a50e90bdca::blue::BLUE';
const DEEP = '0xdeeb7a4662eec9f2f3def03fb937a663dddaa2e215b8078a284d026b7946c270::deep::DEEP';

// market: [label, lendingMarket, pool, coinIn, samCoin, reserveIdx, rewardKeys[], rewardIdx[], rewardPools[]]
const MARKETS = [
  { label: 'samSUI/main', lm: SUILEND_MARKET, pool: MAIN_POOL, coinIn: SUI, sam: SAMSUI, idx: 0, rk: [], rv: [], rp: [] },
  { label: 'samUSDC/main', lm: SUILEND_MARKET, pool: MAIN_POOL, coinIn: USDC, sam: SAMUSDC, idx: 7, rk: [SSUI], rv: [1], rp: [USDC_SUI_POOL] },
  { label: 'samUSDC/ember', lm: EMBER_MARKET, pool: EMBER_POOL, coinIn: USDC, sam: SAMUSDC, idx: 1, rk: [BLUE], rv: [4], rp: [BLUE_SUI_POOL] },
  { label: 'samUSDC/matrixdock', lm: MATRIXDOCK_MARKET, pool: MATRIXDOCK_POOL, coinIn: USDC, sam: SAMUSDC, idx: 1, rk: [DEEP], rv: [14], rp: [DEEP_SUI_POOL] },
];

async function main() {
  const tx = new Transaction();
  const witness = tx.moveCall({
    target: `${SAM}::acl::sign_in`,
    typeArguments: [`${SAM}::sam::SAM`],
    arguments: [tx.object(ACL), tx.object(ADMIN)],
  });

  for (const m of MARKETS) {
    const keyTns = m.rk.map((rt) =>
      tx.moveCall({ target: '0x1::type_name::with_defining_ids', typeArguments: [rt] }),
    );
    const keysVec = tx.makeMoveVec({ type: '0x1::type_name::TypeName', elements: keyTns });
    tx.moveCall({
      target: `${NEW_SUILEND}::suilend_adapter::new`,
      typeArguments: [m.pool, m.coinIn, m.sam],
      arguments: [
        tx.object(m.lm),
        tx.pure.u64(m.idx),
        tx.pure.id(USDC_SUI_POOL),
        keysVec,
        tx.pure(bcs.vector(bcs.u64()).serialize(m.rv)),
        tx.pure(bcs.vector(bcs.Address).serialize(m.rp)),
        witness,
      ],
    });
  }

  const res = await run(tx, 'create suilend adapters');
  const created = (res.objectChanges ?? []).filter(
    (c) => c.type === 'created' && (c as { objectType?: string }).objectType?.includes('::suilend_adapter::SuilendAdapter'),
  ) as { objectId: string; objectType: string }[];
  console.log('\ncreated adapters (match by Pool type arg):');
  for (const c of created) console.log(' ', c.objectId, '=>', c.objectType.split('SuilendAdapter')[1]?.slice(0, 80));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
