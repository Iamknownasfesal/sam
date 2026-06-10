import { Elysia, t } from 'elysia';
import { cors } from '@elysiajs/cors';
import { swagger } from '@elysiajs/swagger';
import { SamClient, vaultRewards } from '@sam/sdk';
import { config } from './config.js';
import { IndexerDb } from './db.js';
import { PythPriceProvider } from './prices.js';
import { Indexer, symbolOf } from './indexer.js';
import { Keeper, loadKeeperSigner } from './keeper.js';
import { ProtocolRates } from './rates.js';
import { SuilendApr } from './suilendApr.js';
import { CurrentApr } from './currentApr.js';

const sam = new SamClient({ network: config.network });
const db = new IndexerDb(config.dbPath);
const prices = new PythPriceProvider();
const protocolRates = new ProtocolRates();
const suilendApr = new SuilendApr(sam, prices);
const currentApr = new CurrentApr(sam, prices);
const indexer = new Indexer(sam, db, prices, protocolRates);

if (config.runIndexer) indexer.start(config.pollIntervalMs);

let keeper: Keeper | null = null;
if (config.runKeeper) {
  const signer = loadKeeperSigner();
  if (signer) {
    keeper = new Keeper(sam, sam.sui, signer);
    keeper.start(config.keeperIntervalMs);
  } else {
    console.error('[keeper] SAM_RUN_KEEPER=true but no signer (set SAM_KEEPER_SECRET or a keystore)');
  }
}

// --- serializers ----------------------------------------------------------

async function vaultSummary(id: string) {
  const vaultCfg = sam.vault(id);
  const [info, incentiveRaw] = await Promise.all([sam.getVaultInfo(id), sam.getIncentive(id).catch(() => null)]);
  const latest = db.latest(id);
  const underlyingUsd = await prices.usd(symbolOf(info.coinType, info.symbol));
  const scale = 10 ** info.decimals;
  const samUsd = underlyingUsd * info.coinInPerSam;

  // Forward APY = each deployed protocol's current supply rate (for THIS vault's underlying asset)
  // weighted by its share of the vault total (idle earns 0). This is the "what you'll earn" headline;
  // trailing windows are realized.
  const rates = await protocolRates.forVault(symbolOf(info.coinType, info.symbol));
  // Suilend isn't on DefiLlama and each isolated market carries its own reward, so compute the full
  // deposit APY (base + reward emissions) per market on-chain and key it `suilend:<id>` so rateFor
  // resolves it instead of falling back to the on-chain base rate.
  Object.assign(rates, await suilendApr.forVault(vaultCfg).catch(() => ({})));
  // Current has no DefiLlama pool and its base learning is noisy on a fresh reserve, so compute the full
  // deposit APY (base from the interest model + reward emissions) on-chain, keyed `current`.
  Object.assign(rates, await currentApr.forVault(vaultCfg).catch(() => ({})));
  const total = Number(info.totalCoinIn);
  // Prefer the live DefiLlama rate for this asset; where it has no pool (Suilend / Current), use the
  // computed on-chain rate (also per-asset) so the two vaults never share a number.
  const rateFor = (a: { protocol: string; apr: number }) => rates[a.protocol] || a.apr;
  // Weight each protocol by its share of the vault total. Guard total > 0 so a drained/empty vault can't
  // turn the base-unit allocation amounts into the weights themselves and blow the blend up.
  const grossForwardApy =
    total > 0
      ? info.allocations.reduce((acc, x) => acc + (Number(x.amount) / total) * rateFor(x), 0)
      : 0;
  // The performance fee is taken from yield, so the headline shown to users is net of it. Trailing
  // windows are already net (fees slow share-price growth), so only the forward projection is haircut.
  const forwardApy = grossForwardApy * (1 - info.fees.protocolBps / 10_000);
  const apy = indexer.apyStats(id, forwardApy);

  return {
    id: info.vaultId,
    symbol: info.symbol,
    coinType: info.coinType,
    samCoinType: info.samCoinType,
    decimals: info.decimals,
    paused: info.paused,
    priceUsd: samUsd,
    /** samCoin price denominated in the underlying (e.g. 1 samSUI = X SUI). */
    sharePrice: info.coinInPerSam,
    totalCoinIn: info.totalCoinIn.toString(),
    tvl: Number(info.totalCoinIn) / scale,
    tvlUsd: (Number(info.totalCoinIn) / scale) * underlyingUsd,
    // Headline = forward; trailing windows = realized share-price perf (fallback to forward).
    apy,
    realizedApy: indexer.currentApy(id),
    fees: info.fees,
    protocolCount: info.allocations.length,
    // Distinct base protocols for the logo strip (Suilend's isolated markets collapse to one Suilend
    // mark); the per-market breakdown lives on the vault detail page.
    yieldSources: [...new Set(info.allocations.map((a) => a.protocolKind))],
    // Bonus reward emissions the vault harvests on top of base supply yield (each market's reward is
    // claimed and swapped to the underlying): Suilend main = sSUI, Ember = BLUE, Matrixdock = DEEP,
    // NAVI = vSUI.
    rewards: vaultRewards(vaultCfg),
    allocations: info.allocations.map((a) => ({
      protocol: a.protocol,
      protocolKind: a.protocolKind,
      market: a.market ?? null,
      label: a.label,
      rewards: a.rewards,
      adapterId: a.adapterId,
      amount: a.amount.toString(),
      allocation: a.allocation,
      apr: rateFor(a),
    })),
    incentive: incentiveSummary(incentiveRaw, Number(info.totalCoinIn), scale, underlyingUsd),
    updatedAt: latest?.ts ?? Date.now(),
  };
}

/** Serialize an activity row for the API (amounts stay strings to preserve u64 precision). */
function activityDto(r: import('./db.js').ActivityRow) {
  return {
    id: r.id,
    vaultId: r.vaultId,
    kind: r.kind,
    sender: r.sender,
    coinInAmount: r.coinInAmount,
    samAmount: r.samAmount,
    feeTaken: r.feeTaken,
    ts: r.timestampMs,
    txDigest: r.txDigest,
  };
}

/** Shape the raw incentive stream for the API, computing the daily drip + the APR boost it adds. */
function incentiveSummary(
  inc: Awaited<ReturnType<typeof sam.getIncentive>>,
  totalCoinIn: number,
  scale: number,
  underlyingUsd: number,
) {
  if (!inc || !inc.active) return null;
  const durationMs = Math.max(1, inc.endMs - inc.startMs);
  const total = Number(inc.total);
  const perYear = (total / durationMs) * (365 * 24 * 3600e3);
  const perDay = (total / durationMs) * (24 * 3600e3);
  // APR boost = annualized vesting flow over the principal it lifts.
  const aprBoost = totalCoinIn > 0 ? perYear / totalCoinIn : 0;
  return {
    total: inc.total.toString(),
    released: inc.released.toString(),
    reserve: inc.reserve.toString(),
    startMs: inc.startMs,
    endMs: inc.endMs,
    perDay: perDay / scale,
    perDayUsd: (perDay / scale) * underlyingUsd,
    aprBoost,
  };
}

// --- app ------------------------------------------------------------------

// In-memory fixed-window rate limiter for the tx-building endpoints (per IP).
const hits = new Map<string, { n: number; reset: number }>();
function rateLimited(ip: string): boolean {
  if (config.rateLimitMax <= 0) return false;
  const now = Date.now();
  const e = hits.get(ip);
  if (!e || e.reset < now) {
    hits.set(ip, { n: 1, reset: now + config.rateLimitWindowMs });
    return false;
  }
  e.n += 1;
  return e.n > config.rateLimitMax;
}

const app = new Elysia()
  .use(cors({ origin: config.corsOrigin }))
  .use(swagger({ path: '/docs', documentation: { info: { title: 'SAM API', version: '0.1.0' } } }))
  .onError(({ error, code, set }) => {
    set.status = code === 'NOT_FOUND' ? 404 : 500;
    return { error: error instanceof Error ? error.message : String(error) };
  })
  .onBeforeHandle(({ request, path, set }) => {
    if (!path.startsWith('/api/tx/')) return;
    const ip =
      request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
      request.headers.get('x-real-ip') ||
      'unknown';
    if (rateLimited(ip)) {
      set.status = 429;
      return { error: 'Rate limit exceeded' };
    }
  })
  .get('/health', () => ({ ok: true, network: config.network, indexer: config.runIndexer }))

  // Operational status for monitoring: keeper health, signer gas, on-chain version registry.
  .get('/status', async () => {
    const ks = keeper?.getStatus() ?? null;
    let gas: number | null = null;
    let allowedVersions: string[] | null = null;
    try {
      if (ks) {
        const b = await sam.sui.getBalance({ owner: ks.address, coinType: '0x2::sui::SUI' });
        gas = Number(b.totalBalance) / 1e9;
      }
      const av = await sam.sui.getObject({ id: sam.config.allowedVersions, options: { showContent: true } });
      const c = (av.data?.content as { fields?: { allowed_versions?: { fields?: { contents?: string[] } } } })?.fields;
      allowedVersions = c?.allowed_versions?.fields?.contents ?? null;
    } catch {
      // best-effort; leave nulls
    }
    return {
      ok: true,
      network: config.network,
      now: Date.now(),
      keeper: ks ? { ...ks, gasSui: gas } : { running: false },
      allowedVersions,
      packages: sam.config.packages,
    };
  })

  // List every vault with live stats (EARN page / featured).
  .get('/api/vaults', async () => {
    const ids = sam.vaults().map((v) => v.id);
    return Promise.all(ids.map(vaultSummary));
  })

  // Single vault detail (token detail page).
  .get(
    '/api/vaults/:id',
    async ({ params }) => {
      const summary = await vaultSummary(params.id);
      return { ...summary, holders: null }; // total holders needs a coin indexer; exposed as null for now
    },
    { params: t.Object({ id: t.String() }) },
  )

  // Historical price / APY / TVL series for charts.
  .get(
    '/api/vaults/:id/history',
    ({ params, query }) => {
      const now = Date.now();
      const ranges: Record<string, number> = {
        '24h': 24 * 3600e3,
        '1w': 7 * 24 * 3600e3,
        '1m': 30 * 24 * 3600e3,
        '3m': 90 * 24 * 3600e3,
        all: now,
      };
      const windowMs = ranges[query.range ?? '1w'] ?? ranges['1w']!;
      const rows = db.range(params.id, now - windowMs, now);
      return rows.map((r) => ({
        ts: r.ts,
        sharePrice: r.coinInPerSam,
        priceUsd: r.samUsd,
        tvlUsd: r.tvlUsd,
        apr: r.blendedApr,
      }));
    },
    {
      params: t.Object({ id: t.String() }),
      query: t.Object({ range: t.Optional(t.String()) }),
    },
  )

  // Vault activity feed (deposits / withdrawals / harvests / rebalances), newest first.
  .get(
    '/api/vaults/:id/activity',
    ({ params, query }) => {
      const limit = Math.min(Number(query.limit ?? 50) || 50, 200);
      const before = query.before ? Number(query.before) : undefined;
      return db.activity(params.id, limit, before).map(activityDto);
    },
    {
      params: t.Object({ id: t.String() }),
      query: t.Object({ limit: t.Optional(t.String()), before: t.Optional(t.String()) }),
    },
  )

  // A user's deposit/withdraw history across all vaults, newest first.
  .get(
    '/api/users/:address/activity',
    ({ params, query }) => {
      const limit = Math.min(Number(query.limit ?? 50) || 50, 200);
      const before = query.before ? Number(query.before) : undefined;
      return db.userActivity(params.address, limit, before).map(activityDto);
    },
    {
      params: t.Object({ address: t.String() }),
      query: t.Object({ limit: t.Optional(t.String()), before: t.Optional(t.String()) }),
    },
  )

  // Underlying tokens (the sell-side selector) with live USD prices.
  .get('/api/tokens', async () => {
    const seen = new Set<string>();
    const tokens: { symbol: string; coinType: string; decimals: number; priceUsd: number }[] = [];
    for (const v of sam.vaults()) {
      if (seen.has(v.coinType)) continue;
      seen.add(v.coinType);
      tokens.push({
        symbol: symbolOf(v.coinType, v.symbol),
        coinType: v.coinType,
        decimals: v.decimals,
        priceUsd: await prices.usd(symbolOf(v.coinType, v.symbol)),
      });
    }
    return tokens;
  })

  // Quote a buy or redeem.
  .post(
    '/api/quote',
    async ({ body }) => {
      const amount = BigInt(body.amount);
      const q =
        body.side === 'buy'
          ? await sam.quoteBuy(body.vaultId, amount)
          : await sam.quoteRedeem(body.vaultId, amount);
      return {
        side: body.side,
        amountIn: q.amountIn.toString(),
        amountOut: q.amountOut.toString(),
        fee: q.fee.toString(),
        price: q.price,
      };
    },
    {
      body: t.Object({
        vaultId: t.String(),
        side: t.Union([t.Literal('buy'), t.Literal('redeem')]),
        amount: t.String(),
      }),
    },
  )

  // Build an unsigned buy transaction (SUI vaults split off gas).
  .post(
    '/api/tx/buy',
    async ({ body }) => {
      const tx = await sam.buildBuyTx(body.vaultId, BigInt(body.amount), body.sender);
      const bytes = await tx.build({ client: sam.sui });
      return { txBytes: Buffer.from(bytes).toString('base64') };
    },
    { body: t.Object({ vaultId: t.String(), amount: t.String(), sender: t.String() }) },
  )

  // Build an unsigned redeem transaction. Redeems exactly `amount` samCoin base units (the rest stays
  // in the wallet); omit `amount` to redeem the full balance. The sender's samCoin coins are resolved
  // server-side.
  .post(
    '/api/tx/redeem',
    async ({ body }) => {
      const vault = sam.vault(body.vaultId);
      const coins = await sam.sui.getCoins({ owner: body.sender, coinType: vault.samCoinType });
      const ids = coins.data.map((c) => c.coinObjectId);
      if (!ids.length) throw new Error('no samCoin balance for sender');
      const amount = body.amount != null ? BigInt(body.amount) : undefined;
      const tx = await sam.buildRedeemTx(body.vaultId, ids, body.sender, amount);
      const bytes = await tx.build({ client: sam.sui });
      return { txBytes: Buffer.from(bytes).toString('base64') };
    },
    {
      body: t.Object({
        vaultId: t.String(),
        amount: t.Optional(t.String()),
        sender: t.String(),
      }),
    },
  )

  // Build an unsigned permissionless rebalance transaction.
  .post(
    '/api/tx/rebalance',
    async ({ body }) => {
      const tx = await sam.buildRebalanceTx(body.vaultId, body.sender);
      const bytes = await tx.build({ client: sam.sui });
      return { txBytes: Buffer.from(bytes).toString('base64') };
    },
    { body: t.Object({ vaultId: t.String(), sender: t.String() }) },
  )

  .listen(config.port);

console.log(`SAM API on http://localhost:${config.port}  (docs: /docs, network: ${config.network})`);

export type App = typeof app;
