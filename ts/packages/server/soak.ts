/**
 * Soak/stress harness: drives the SAM SDK + API against mainnet on a loop,
 * doing real buys/rebalances/redeems, querying every endpoint, and checking
 * invariants. Resilient (never throws out of the loop); logs to files.
 *
 *   bun soak.ts            # run forever (until killed)
 *   SOAK_API=http://localhost:3001 SOAK_FLOOR_SUI=3 bun soak.ts
 */
import { SamClient } from '@usesamxyz/sdk';
import { SuiJsonRpcClient } from '@mysten/sui/jsonRpc';
import { Ed25519Keypair } from '@mysten/sui/keypairs/ed25519';
import { Transaction } from '@mysten/sui/transactions';
import { appendFileSync, writeFileSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';

const API = process.env.SOAK_API ?? 'http://localhost:3001';
const FLOOR_SUI = Number(process.env.SOAK_FLOOR_SUI ?? '3'); // never spend below this
const ITER_MS = Number(process.env.SOAK_ITER_MS ?? '75000');
const LOG = process.env.SOAK_LOG ?? '/tmp/sam_soak.log';
const STATUS = process.env.SOAK_STATUS ?? '/tmp/sam_soak_status.json';
const VAULT = 'samSUI';
const SAMSUI = '0x48b646f36bffaf6ae45920d43f89dd260c34170e46bcf3497f6c6d35a23d9a2d::samsui::SAMSUI';

const sui = new SuiJsonRpcClient({ url: 'https://fullnode.mainnet.sui.io:443', network: 'mainnet' });
const sam = new SamClient({ network: 'mainnet', suiClient: sui });

function loadSigner(): { kp: Ed25519Keypair; addr: string } {
  // Match the funded address (active address), not just the first key.
  const want = (process.env.SOAK_SENDER ?? '').toLowerCase();
  const keys: string[] = JSON.parse(readFileSync(homedir() + '/.sui/sui_config/sui.keystore', 'utf8'));
  let first: { kp: Ed25519Keypair; addr: string } | undefined;
  for (const k of keys) {
    const raw = Buffer.from(k, 'base64');
    if (raw[0] !== 0) continue;
    const kp = Ed25519Keypair.fromSecretKey(raw.subarray(1));
    const addr = kp.toSuiAddress();
    first ??= { kp, addr };
    if (!want || addr.toLowerCase() === want) return { kp, addr };
  }
  if (want) throw new Error(`no ed25519 key for ${want} in keystore`);
  if (!first) throw new Error('no ed25519 key in keystore');
  return first;
}
const { kp: signer, addr: SENDER } = loadSigner();

const stats = {
  startedAt: Date.now(),
  iterations: 0,
  reads: 0,
  txs: { buy: 0, rebalance: 0, redeem: 0 },
  errors: [] as { iter: number; where: string; msg: string; at: number }[],
  invariantFailures: [] as { iter: number; check: string; detail: string; at: number }[],
  lastSharePrice: 0,
  minSharePrice: Infinity,
  maxSharePrice: 0,
  gasSpentSui: 0,
  lastSuiBalance: 0,
  lastDigest: '' as string,
  lastError: '' as string,
};

function log(line: string) {
  const msg = `[${new Date().toISOString()}] ${line}`;
  console.log(msg);
  try {
    appendFileSync(LOG, msg + '\n');
  } catch {}
}
function flushStatus() {
  try {
    writeFileSync(STATUS, JSON.stringify(stats, null, 2));
  } catch {}
}
function recordError(where: string, e: unknown) {
  const msg = e instanceof Error ? e.message : String(e);
  stats.errors.push({ iter: stats.iterations, where, msg, at: Date.now() });
  stats.lastError = `${where}: ${msg}`;
  log(`ERROR @${where}: ${msg}`);
}
function fail(check: string, detail: string) {
  stats.invariantFailures.push({ iter: stats.iterations, check, detail, at: Date.now() });
  log(`INVARIANT FAIL [${check}]: ${detail}`);
}

async function suiBalance(): Promise<number> {
  const b = await sui.getBalance({ owner: SENDER, coinType: '0x2::sui::SUI' });
  return Number(b.totalBalance) / 1e9;
}
async function samBalance(): Promise<bigint> {
  const b = await sui.getBalance({ owner: SENDER, coinType: SAMSUI });
  return BigInt(b.totalBalance);
}

async function api(path: string, body?: unknown): Promise<any> {
  const res = await fetch(API + path, {
    method: body ? 'POST' : 'GET',
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) throw new Error(`${path} -> HTTP ${res.status}: ${await res.text()}`);
  return res.json();
}

/** Exercise every read endpoint + on-chain reads, validate invariants. */
async function readPhase() {
  const health = await api('/health');
  if (!health.ok) fail('health', JSON.stringify(health));

  const vaults = await api('/api/vaults');
  const v = vaults.find((x: any) => x.id === VAULT);
  if (!v) return fail('vaults', 'samSUI missing from /api/vaults');
  if (v.paused) fail('paused', 'vault is paused');

  // share price never drops below 1 (yield-only accounting), allowing tiny epsilon
  const sp = v.sharePrice as number;
  stats.lastSharePrice = sp;
  stats.minSharePrice = Math.min(stats.minSharePrice, sp);
  stats.maxSharePrice = Math.max(stats.maxSharePrice, sp);
  if (sp < 1 - 1e-6) fail('sharePrice>=1', `sharePrice=${sp}`);

  // totalCoinIn ~= idle + deployed (allow small drift)
  const detail = await api(`/api/vaults/${VAULT}`);
  const total = BigInt(detail.totalCoinIn);
  const deployed = detail.allocations.reduce((a: bigint, x: any) => a + BigInt(x.amount), 0n);
  // idle is exposed indirectly: total - deployed should be >= 0 and small relative to total
  if (deployed > total + 10n) fail('deployed<=total', `deployed=${deployed} total=${total}`);

  // allocations sum to ~1 when something is deployed
  if (deployed > 0n) {
    const sumAlloc = detail.allocations.reduce((a: number, x: any) => a + x.allocation, 0);
    if (Math.abs(sumAlloc - 1) > 0.02) fail('alloc-sum', `sum=${sumAlloc}`);
  }

  await api('/api/tokens');

  // quote round-trip: redeem(buy(x)) must not exceed x (no value creation)
  const x = 1_000_000_000n;
  const buyQ = await api('/api/quote', { vaultId: VAULT, side: 'buy', amount: x.toString() });
  const redeemQ = await api('/api/quote', { vaultId: VAULT, side: 'redeem', amount: buyQ.amountOut });
  if (BigInt(redeemQ.amountOut) > x + 2n) {
    fail('round-trip', `in=${x} out=${redeemQ.amountOut}`);
  }

  // history endpoint shape
  const hist = await api(`/api/vaults/${VAULT}/history?range=1w`);
  if (!Array.isArray(hist)) fail('history', 'not an array');

  stats.reads++;
  log(`read ok: sharePrice=${sp.toFixed(9)} tvl=${detail.tvl} priceUsd=$${(detail.priceUsd ?? 0).toFixed(4)} alloc=[${detail.allocations.map((a: any) => `${a.protocol}:${(a.allocation * 100).toFixed(0)}%`).join(',')}] histPts=${hist.length}`);
}

async function exec(label: string, tx: Transaction): Promise<boolean> {
  try {
    const res = await sui.signAndExecuteTransaction({
      signer,
      transaction: tx,
      options: { showEffects: true },
    });
    const status = res.effects?.status?.status;
    stats.lastDigest = res.digest;
    if (status !== 'success') {
      recordError(label, `status=${status} ${JSON.stringify(res.effects?.status)}`);
      return false;
    }
    log(`${label} ok: ${res.digest}`);
    return true;
  } catch (e) {
    recordError(label, e);
    return false;
  }
}

async function doBuy() {
  const tx = await sam.buildBuyTx(VAULT, 30_000_000n, SENDER); // 0.03 SUI
  if (await exec('buy', tx)) stats.txs.buy++;
}
async function doRebalance() {
  const tx = await sam.buildRebalanceTx(VAULT, SENDER);
  if (await exec('rebalance', tx)) stats.txs.rebalance++;
}
async function doRedeem(amount: bigint) {
  const have = await samBalance();
  if (have < amount) {
    log(`skip redeem: samSUI ${have} < ${amount}`);
    return;
  }
  const coins = await sui.getCoins({ owner: SENDER, coinType: SAMSUI });
  if (!coins.data.length) return;
  const tx = new Transaction();
  tx.setSender(SENDER);
  const primary = tx.object(coins.data[0]!.coinObjectId);
  if (coins.data.length > 1) tx.mergeCoins(primary, coins.data.slice(1).map((c) => tx.object(c.coinObjectId)));
  const part = tx.splitCoins(primary, [amount])[0]!;
  const out = sam.redeemCoin(tx, VAULT, part);
  tx.transferObjects([out], SENDER);
  if (await exec('redeem', tx)) stats.txs.redeem++;
}

async function actionPhase() {
  const bal = await suiBalance();
  if (stats.lastSuiBalance > 0) {
    const delta = stats.lastSuiBalance - bal;
    if (delta > 0) stats.gasSpentSui += delta;
  }
  stats.lastSuiBalance = bal;

  if (bal < FLOOR_SUI) {
    log(`below floor (${bal.toFixed(3)} < ${FLOOR_SUI} SUI): read-only this round`);
    return;
  }

  // rotate buy -> rebalance -> redeem
  const phase = stats.iterations % 3;
  if (phase === 0) await doBuy();
  else if (phase === 1) await doRebalance();
  else await doRedeem(20_000_000n); // 0.02 samSUI
}

async function tick() {
  stats.iterations++;
  try {
    await readPhase();
  } catch (e) {
    recordError('readPhase', e);
  }
  try {
    await actionPhase();
  } catch (e) {
    recordError('actionPhase', e);
  }
  flushStatus();
  const up = ((Date.now() - stats.startedAt) / 60000).toFixed(1);
  log(`--- iter ${stats.iterations} done | up ${up}m | txs b=${stats.txs.buy} r=${stats.txs.rebalance} x=${stats.txs.redeem} | errs=${stats.errors.length} invFails=${stats.invariantFailures.length} | gas~${stats.gasSpentSui.toFixed(4)} SUI ---`);
}

log(`=== soak start | sender=${SENDER} | api=${API} | floor=${FLOOR_SUI} SUI | iter=${ITER_MS}ms ===`);
await tick();
setInterval(() => void tick(), ITER_MS);
