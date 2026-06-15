// Standalone indexer: snapshots vault state into sqlite on an interval, no API.
import { SamClient } from '@usesamxyz/sdk';
import { config } from './config.js';
import { IndexerDb } from './db.js';
import { PythPriceProvider } from './prices.js';
import { Indexer } from './indexer.js';

const sam = new SamClient({ network: config.network });
const db = new IndexerDb(config.dbPath);
const indexer = new Indexer(sam, db, new PythPriceProvider());

const once = process.argv.includes('--once');
if (once) {
  const snaps = await indexer.snapshot();
  console.log(`snapshot: ${snaps.length} vault(s) ->`, snaps.map((s) => `${s.vaultId} $${s.samUsd.toFixed(4)}`).join(', '));
  process.exit(0);
} else {
  console.log(`indexer polling every ${config.pollIntervalMs}ms -> ${config.dbPath}`);
  indexer.start(config.pollIntervalMs);
}
