import type { Network } from '@sam/sdk';

export interface ServerConfig {
  port: number;
  network: Network;
  /** sqlite file for the indexer; ':memory:' for ephemeral. */
  dbPath: string;
  /** How often the indexer snapshots vault state, ms. */
  pollIntervalMs: number;
  /** Run the indexer poller in-process with the API server. */
  runIndexer: boolean;
}

const env = (k: string, d: string) => process.env[k] ?? d;

export const config: ServerConfig = {
  port: Number(env('PORT', '3001')),
  network: env('SAM_NETWORK', 'mainnet') as Network,
  dbPath: env('SAM_DB', './sam-indexer.sqlite'),
  pollIntervalMs: Number(env('SAM_POLL_MS', '60000')),
  runIndexer: env('SAM_RUN_INDEXER', 'true') !== 'false',
};
