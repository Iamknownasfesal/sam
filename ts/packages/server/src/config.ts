import { resolve } from 'node:path';
import type { Network } from '@usesamxyz/sdk';

export interface ServerConfig {
  port: number;
  network: Network;
  /** Absolute sqlite path for the indexer; ':memory:' for ephemeral. */
  dbPath: string;
  /** How often the indexer snapshots vault state, ms. */
  pollIntervalMs: number;
  /** Run the indexer poller in-process with the API server. */
  runIndexer: boolean;
  /** Run the rebalance keeper in-process (needs a signer via SAM_KEEPER_SECRET or the keystore). */
  runKeeper: boolean;
  /** How often the keeper rebalances each vault, ms. */
  keeperIntervalMs: number;
  /** Allowed CORS origins. Defaults to '*' (any origin) since this is a public read/tx-build API;
   *  set SAM_CORS_ORIGIN to a comma-separated allowlist to restrict it. */
  corsOrigin: string | string[] | boolean;
  /** Max requests per window per IP on the tx-building endpoints (0 disables). */
  rateLimitMax: number;
  rateLimitWindowMs: number;
  /** Optional webhook (Slack-compatible {text}) for keeper failure / low-gas alerts. */
  alertWebhook: string;
  /** Alert + flag the keeper signer below this SUI balance. */
  keeperMinGasSui: number;
  /** Per-vault rebalance attempts before giving up for the tick. */
  keeperRetries: number;
  /** Gas budget for a rebalance tx (it can touch every protocol), in MIST. */
  keeperGasBudget: number;
  /** /health reports degraded (non-200) when the newest indexer snapshot is older than this, ms. */
  healthMaxIndexerLagMs: number;
}

const env = (k: string, d: string) => process.env[k] ?? d;

function corsOrigin(): string | string[] | boolean {
  const raw = process.env.SAM_CORS_ORIGIN;
  if (!raw || raw === '*') return true;
  return raw.split(',').map((s) => s.trim()).filter(Boolean);
}

function dbPath(): string {
  const p = env('SAM_DB', './sam-indexer.sqlite');
  return p === ':memory:' ? p : resolve(p);
}

export const config: ServerConfig = {
  port: Number(env('PORT', '3001')),
  network: env('SAM_NETWORK', 'mainnet') as Network,
  dbPath: dbPath(),
  pollIntervalMs: Number(env('SAM_POLL_MS', '60000')),
  runIndexer: env('SAM_RUN_INDEXER', 'true') !== 'false',
  runKeeper: env('SAM_RUN_KEEPER', 'false') === 'true',
  keeperIntervalMs: Number(env('SAM_KEEPER_MS', '3600000')),
  corsOrigin: corsOrigin(),
  rateLimitMax: Number(env('SAM_RATELIMIT_MAX', '60')),
  rateLimitWindowMs: Number(env('SAM_RATELIMIT_WINDOW_MS', '60000')),
  alertWebhook: env('SAM_ALERT_WEBHOOK', ''),
  keeperMinGasSui: Number(env('SAM_KEEPER_MIN_GAS', '1')),
  keeperRetries: Number(env('SAM_KEEPER_RETRIES', '3')),
  keeperGasBudget: Number(env('SAM_KEEPER_GAS_BUDGET', '600000000')),
  healthMaxIndexerLagMs: Number(env('SAM_HEALTH_MAX_LAG_MS', '900000')),
};
