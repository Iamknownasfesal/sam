// Step 5: move one suilend market's deployed funds from the old adapter to the new one via the admin
// rebalance path: state::rebalance builds a from(old)->to(new) request, the old adapter withdraws to fill
// it, the new adapter deposits it. Run per market. `bun run 05-move.ts <market> [--exec]` (dry-run by default).
import { Transaction } from '@mysten/sui/transactions';
import { bcs } from '@mysten/sui/bcs';
import { sui, signer, DEPLOYER } from './lib.js';

const SAM = '0x33ea4e67f076ebc0315e9a881a19e422ab3b264409c78392294cc752cc33411f';
const OLD_SUILEND = '0xe40767ec6660554e543531fd66839f28c6b48d1af71daae4667ee6cce6ff535a';
const NEW_SUILEND = '0x9812a12e6719f215756002a71acf1312bd03984bc59d8f06d17661d36152a8e2';
const SUILEND_ORIG = '0xf95b06141ed4a174f239417323bde3f209b972f5930d8521ea38a52aff3a6ddf';
const AV = '0x4ea97108edc363073708a70c3404737b187dc4cb939f30f9f1a6ef0261aeee07';
const ACL = '0x0895cdeaa479e1e35f5615fd7842db284f4f1e6d39ae510c34ec553e4a93a851';
const ADMIN = '0x82e1df3e3269f6125b900da672483fc4bee6b2bd4391653de8046c4d39cf0cec';
const CLOCK = '0x6';
const SYS = '0x5';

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

const MARKETS: Record<string, {
  state: string; lm: string; pool: string; coinIn: string; sam: string;
  oldAdapter: string; newAdapter: string; staked: boolean;
}> = {
  'samUSDC/main': { state: '0xa978948f30ffbcac403343c8fe80312d1fc3c0daac32196725e99b8bf9bcf07c', lm: SUILEND_MARKET, pool: MAIN_POOL, coinIn: USDC, sam: SAMUSDC, oldAdapter: '0xaa3f7d760c5a7d64e3213e831c51eba0c1805a130d850eefb56a38351435f93b', newAdapter: '0x295d6e16cd0a4b842bc4b509f7ef645628d64b25db92c6c9287def6441cd6b10', staked: false },
  'samUSDC/ember': { state: '0xa978948f30ffbcac403343c8fe80312d1fc3c0daac32196725e99b8bf9bcf07c', lm: EMBER_MARKET, pool: EMBER_POOL, coinIn: USDC, sam: SAMUSDC, oldAdapter: '0x9e0c61e156bbaacac9be63befce9f9e9a03879334fb243ddb8f1c62728356f3f', newAdapter: '0x1163d34ef931bd17f653a6e1a299440c34cb84b84e3a9e9c31f22dab850f0f31', staked: false },
  'samUSDC/matrixdock': { state: '0xa978948f30ffbcac403343c8fe80312d1fc3c0daac32196725e99b8bf9bcf07c', lm: MATRIXDOCK_MARKET, pool: MATRIXDOCK_POOL, coinIn: USDC, sam: SAMUSDC, oldAdapter: '0xcbb1c0ec049086a649510c14b931d99759b335463f43747a5a5c0cb90d9918f5', newAdapter: '0x61ccc176130e4eca1515a89ff571fb1c41cfc097006e1eef8579b0e70cceda40', staked: false },
  'samSUI/main': { state: '0x51ea2e52100563b2eb43f66d87f36313f8534f276837f2dc78fedc048b82ae08', lm: SUILEND_MARKET, pool: MAIN_POOL, coinIn: SUI, sam: SAMSUI, oldAdapter: '0x6488935ee5a9e09999d3c13d24c68fb9c08026d191c0238a07750ae2fa03b80e', newAdapter: '0xd527bb58f7cf01f138d1005847883c16db1c0c00de55a271046d4b384cf667c3', staked: true },
};

/** Current tracked principal (coin_in) of an adapter, the exact amount to move. */
async function coinIn(adapter: string): Promise<bigint> {
  const o = await sui.getObject({ id: adapter, options: { showContent: true } });
  return BigInt((o.data!.content as any).fields.coin_in);
}

async function main() {
  const name = process.argv[2];
  const exec = process.argv.includes('--exec');
  const m = MARKETS[name];
  if (!m) throw new Error(`unknown market ${name}; one of ${Object.keys(MARKETS).join(', ')}`);

  const amount = await coinIn(m.oldAdapter);
  console.log(`${name}: moving ${amount} from ${m.oldAdapter.slice(0, 10)} -> ${m.newAdapter.slice(0, 10)}`);
  if (amount === 0n) {
    console.log('  nothing to move');
    return;
  }

  const tx = new Transaction();
  const witness = tx.moveCall({ target: `${SAM}::acl::sign_in`, typeArguments: [`${SAM}::sam::SAM`], arguments: [tx.object(ACL), tx.object(ADMIN)] });
  const avs = tx.moveCall({ target: `${SAM}::sam_allowed_versions::get_allowed_versions`, arguments: [tx.object(AV)] });

  const ptr = tx.moveCall({ target: `${SAM}::state::new_protocol_request`, typeArguments: [m.coinIn, m.sam], arguments: [tx.object(m.state), avs] });

  const optVec = (witnessType: string) => {
    const t = tx.moveCall({ target: '0x1::type_name::with_defining_ids', typeArguments: [witnessType] });
    const some = tx.moveCall({ target: '0x1::option::some', typeArguments: ['0x1::type_name::TypeName'], arguments: [t] });
    return tx.makeMoveVec({ type: '0x1::option::Option<0x1::type_name::TypeName>', elements: [some] });
  };
  const oldW = `${OLD_SUILEND}::suilend_adapter::SuilendWitness<${m.pool}, ${m.sam}>`;
  const newW = `${NEW_SUILEND}::suilend_adapter::SuilendWitness<${m.pool}, ${m.sam}>`;
  const fromVec = optVec(oldW);
  const toVec = optVec(newW);
  const amounts = tx.pure(bcs.vector(bcs.u64()).serialize([amount]));

  const reqs = tx.moveCall({
    target: `${SAM}::state::rebalance`,
    typeArguments: [m.coinIn, m.sam],
    arguments: [tx.object(m.state), ptr, fromVec, toVec, amounts, avs, witness],
  });

  const reqT = `${SAM}::rbr::RebalanceRequest<${m.coinIn}>`;
  const req = tx.moveCall({ target: '0x1::vector::pop_back', typeArguments: [reqT], arguments: [reqs] });
  tx.moveCall({ target: '0x1::vector::destroy_empty', typeArguments: [reqT], arguments: [reqs] });

  // old adapter fills the from-request by withdrawing the principal
  if (m.staked) {
    const none = tx.moveCall({ target: '0x1::option::none', typeArguments: [`${SUILEND_ORIG}::lending_market::RateLimiterExemption<${m.pool}, ${m.coinIn}>`] });
    tx.moveCall({
      target: `${OLD_SUILEND}::suilend_adapter::withdraw_rbr_sui`,
      typeArguments: [m.pool, m.sam],
      arguments: [tx.object(m.oldAdapter), tx.object(m.state), tx.object(m.lm), req, tx.object(CLOCK), none, tx.object(SYS), avs],
    });
  } else {
    const none = tx.moveCall({ target: '0x1::option::none', typeArguments: [`${SUILEND_ORIG}::lending_market::RateLimiterExemption<${m.pool}, ${m.coinIn}>`] });
    tx.moveCall({
      target: `${OLD_SUILEND}::suilend_adapter::withdraw_rbr`,
      typeArguments: [m.pool, m.coinIn, m.sam],
      arguments: [tx.object(m.oldAdapter), tx.object(m.state), tx.object(m.lm), req, tx.object(CLOCK), none, avs],
    });
  }

  // new adapter consumes the to-request by depositing
  tx.moveCall({
    target: `${NEW_SUILEND}::suilend_adapter::allocate_to_protocol`,
    typeArguments: [m.pool, m.coinIn, m.sam],
    arguments: [tx.object(m.newAdapter), tx.object(m.state), tx.object(m.lm), req, tx.object(CLOCK), avs],
  });

  tx.setSender(DEPLOYER);
  if (!exec) {
    const bytes = await tx.build({ client: sui });
    const res = await sui.dryRunTransactionBlock({ transactionBlock: bytes });
    console.log('  dry-run:', JSON.stringify(res.effects?.status));
    return;
  }
  const res = await sui.signAndExecuteTransaction({ signer: signer(), transaction: tx, options: { showEffects: true } });
  await sui.waitForTransaction({ digest: res.digest });
  console.log('  exec:', res.effects?.status?.status, res.digest);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
