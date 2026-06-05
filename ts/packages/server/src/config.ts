import { resolve } from 'node:path';
import type { Network } from '@sam/sdk';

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
  /** Allowed CORS origins; '*' (default) is dev-only - set SAM_CORS_ORIGIN in production. */
  corsOrigin: string | string[] | boolean;
  /** Max requests per window per IP on the tx-building endpoints (0 disables). */
  rateLimitMax: number;
  rateLimitWindowMs: number;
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
};
