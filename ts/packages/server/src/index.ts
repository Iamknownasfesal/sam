import { Elysia, t } from 'elysia';
import { cors } from '@elysiajs/cors';
import { swagger } from '@elysiajs/swagger';
import { SamClient } from '@sam/sdk';
import { config } from './config.js';
import { IndexerDb } from './db.js';
import { PythPriceProvider } from './prices.js';
import { Indexer, symbolOf } from './indexer.js';

const sam = new SamClient({ network: config.network });
const db = new IndexerDb(config.dbPath);
const prices = new PythPriceProvider();
const indexer = new Indexer(sam, db, prices);

if (config.runIndexer) indexer.start(config.pollIntervalMs);

// --- serializers ----------------------------------------------------------

async function vaultSummary(id: string) {
  const info = await sam.getVaultInfo(id);
  const latest = db.latest(id);
  const apy = indexer.apyStats(id, info.blendedApr);
  const underlyingUsd = await prices.usd(symbolOf(info.coinType, info.symbol));
  const scale = 10 ** info.decimals;
  const samUsd = underlyingUsd * info.coinInPerSam;
  return {
    id: info.vaultId,
    symbol: info.symbol,
    coinType: info.coinType,
    samCoinType: info.samCoinType,
    decimals: info.decimals,
    paused: info.paused,
    priceUsd: samUsd,
    sharePrice: info.coinInPerSam,
    totalCoinIn: info.totalCoinIn.toString(),
    tvl: Number(info.totalCoinIn) / scale,
    tvlUsd: (Number(info.totalCoinIn) / scale) * underlyingUsd,
    apy,
    blendedApr: info.blendedApr,
    fees: info.fees,
    protocolCount: info.allocations.length,
    yieldSources: info.allocations.map((a) => a.protocol),
    allocations: info.allocations.map((a) => ({
      protocol: a.protocol,
      adapterId: a.adapterId,
      amount: a.amount.toString(),
      allocation: a.allocation,
      apr: a.apr,
    })),
    updatedAt: latest?.ts ?? Date.now(),
  };
}

// --- app ------------------------------------------------------------------

const app = new Elysia()
  .use(cors())
  .use(swagger({ path: '/docs', documentation: { info: { title: 'SAM API', version: '0.1.0' } } }))
  .onError(({ error, code, set }) => {
    set.status = code === 'NOT_FOUND' ? 404 : 500;
    return { error: error instanceof Error ? error.message : String(error) };
  })
  .get('/health', () => ({ ok: true, network: config.network, indexer: config.runIndexer }))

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
      const tx = sam.buildBuyTx(body.vaultId, BigInt(body.amount), body.sender);
      const bytes = await tx.build({ client: sam.sui });
      return { txBytes: Buffer.from(bytes).toString('base64') };
    },
    { body: t.Object({ vaultId: t.String(), amount: t.String(), sender: t.String() }) },
  )

  // Build an unsigned redeem transaction from explicit samCoin object ids.
  .post(
    '/api/tx/redeem',
    async ({ body }) => {
      const tx = sam.buildRedeemTx(body.vaultId, body.samCoinIds, body.sender);
      const bytes = await tx.build({ client: sam.sui });
      return { txBytes: Buffer.from(bytes).toString('base64') };
    },
    {
      body: t.Object({
        vaultId: t.String(),
        samCoinIds: t.Array(t.String()),
        sender: t.String(),
      }),
    },
  )

  // Build an unsigned permissionless rebalance transaction.
  .post(
    '/api/tx/rebalance',
    async ({ body }) => {
      const tx = sam.buildRebalanceTx(body.vaultId, body.sender);
      const bytes = await tx.build({ client: sam.sui });
      return { txBytes: Buffer.from(bytes).toString('base64') };
    },
    { body: t.Object({ vaultId: t.String(), sender: t.String() }) },
  )

  .listen(config.port);

console.log(`SAM API on http://localhost:${config.port}  (docs: /docs, network: ${config.network})`);

export type App = typeof app;
