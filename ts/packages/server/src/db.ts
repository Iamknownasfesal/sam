import { Database } from 'bun:sqlite';

/** A row in the `events` activity table (string amounts to preserve u64 precision in SQLite). */
export interface ActivityRow {
  id: string;
  vaultId: string;
  kind: string;
  sender: string | null;
  coinInAmount: string;
  samAmount: string;
  feeTaken: string;
  timestampMs: number;
  txDigest: string;
}

export interface Snapshot {
  vaultId: string;
  ts: number;
  /** underlying per 1 samCoin (share price in underlying), float. */
  coinInPerSam: number;
  /** total underlying (base units) as string. */
  totalCoinIn: string;
  /** USD price of 1 underlying at snapshot time. */
  underlyingUsd: number;
  /** USD price of 1 samCoin = underlyingUsd * coinInPerSam. */
  samUsd: number;
  /** USD TVL. */
  tvlUsd: number;
  /** deployed-weighted APR (0..1) from on-chain points. */
  blendedApr: number;
  /** JSON of per-protocol { protocol, amount, allocation, apr }. */
  allocations: string;
}

export class IndexerDb {
  readonly db: Database;

  constructor(path: string) {
    this.db = new Database(path, { create: true });
    this.db.run('PRAGMA journal_mode = WAL;');
    this.db.run(`
      CREATE TABLE IF NOT EXISTS snapshots (
        vault_id       TEXT NOT NULL,
        ts             INTEGER NOT NULL,
        coin_in_per_sam REAL NOT NULL,
        total_coin_in  TEXT NOT NULL,
        underlying_usd REAL NOT NULL,
        sam_usd        REAL NOT NULL,
        tvl_usd        REAL NOT NULL,
        blended_apr    REAL NOT NULL,
        allocations    TEXT NOT NULL,
        PRIMARY KEY (vault_id, ts)
      );
    `);
    this.db.run('CREATE INDEX IF NOT EXISTS idx_snap_vault_ts ON snapshots(vault_id, ts);');

    // Vault activity (deposits/withdrawals/earnings/rebalances), indexed from on-chain events.
    this.db.run(`
      CREATE TABLE IF NOT EXISTS events (
        id          TEXT PRIMARY KEY,
        vault_id    TEXT NOT NULL,
        kind        TEXT NOT NULL,
        sender      TEXT,
        coin_in_amount TEXT NOT NULL,
        sam_amount  TEXT NOT NULL,
        fee_taken   TEXT NOT NULL,
        ts          INTEGER NOT NULL,
        tx_digest   TEXT NOT NULL
      );
    `);
    this.db.run('CREATE INDEX IF NOT EXISTS idx_ev_vault_ts ON events(vault_id, ts DESC);');
    this.db.run('CREATE INDEX IF NOT EXISTS idx_ev_sender_ts ON events(sender, ts DESC);');
    // Small key/value store for indexer cursors etc.
    this.db.run('CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);');
  }

  insertEvent(e: ActivityRow): void {
    this.db
      .query(
        `INSERT OR IGNORE INTO events (id, vault_id, kind, sender, coin_in_amount, sam_amount, fee_taken, ts, tx_digest)
         VALUES ($id, $v, $k, $s, $c, $sa, $f, $ts, $tx)`,
      )
      .run({
        $id: e.id,
        $v: e.vaultId,
        $k: e.kind,
        $s: e.sender,
        $c: e.coinInAmount,
        $sa: e.samAmount,
        $f: e.feeTaken,
        $ts: e.timestampMs,
        $tx: e.txDigest,
      });
  }

  /** Recent activity for a vault, newest first. `before` paginates by timestamp. */
  activity(vaultId: string, limit = 50, before?: number): ActivityRow[] {
    const rows = this.db
      .query(
        `SELECT * FROM events WHERE vault_id = $v AND ts < $before ORDER BY ts DESC LIMIT $n`,
      )
      .all({ $v: vaultId, $before: before ?? Number.MAX_SAFE_INTEGER, $n: limit }) as any[];
    return rows.map(rowToActivity);
  }

  /** Recent activity for a user (depositor/withdrawer), newest first, across all vaults. */
  userActivity(sender: string, limit = 50, before?: number): ActivityRow[] {
    const rows = this.db
      .query(`SELECT * FROM events WHERE sender = $s AND ts < $before ORDER BY ts DESC LIMIT $n`)
      .all({ $s: sender, $before: before ?? Number.MAX_SAFE_INTEGER, $n: limit }) as any[];
    return rows.map(rowToActivity);
  }

  /** Lifetime fee + value totals per event kind for a vault, summed in SQL (base units, as strings).
   * `feeSum` = sum of fee_taken; `valueSum` = sum of coin_in_amount (for earnings this is earnings_value). */
  revenue(vaultId: string): { kind: string; feeSum: string; valueSum: string; count: number }[] {
    const rows = this.db
      .query(
        `SELECT kind,
                CAST(COALESCE(SUM(CAST(fee_taken AS INTEGER)), 0) AS TEXT)      AS fee_sum,
                CAST(COALESCE(SUM(CAST(coin_in_amount AS INTEGER)), 0) AS TEXT) AS value_sum,
                COUNT(*) AS n
         FROM events WHERE vault_id = $v GROUP BY kind`,
      )
      .all({ $v: vaultId }) as any[];
    return rows.map((r) => ({ kind: r.kind, feeSum: String(r.fee_sum), valueSum: String(r.value_sum), count: Number(r.n) }));
  }

  getMeta(key: string): string | null {
    const row = this.db.query(`SELECT value FROM meta WHERE key = $k`).get({ $k: key }) as any;
    return row?.value ?? null;
  }

  setMeta(key: string, value: string): void {
    this.db.query(`INSERT OR REPLACE INTO meta (key, value) VALUES ($k, $v)`).run({ $k: key, $v: value });
  }

  insert(s: Snapshot): void {
    this.db
      .query(
        `INSERT OR REPLACE INTO snapshots
         (vault_id, ts, coin_in_per_sam, total_coin_in, underlying_usd, sam_usd, tvl_usd, blended_apr, allocations)
         VALUES ($v, $ts, $r, $t, $u, $s, $tvl, $apr, $alloc)`,
      )
      .run({
        $v: s.vaultId,
        $ts: s.ts,
        $r: s.coinInPerSam,
        $t: s.totalCoinIn,
        $u: s.underlyingUsd,
        $s: s.samUsd,
        $tvl: s.tvlUsd,
        $apr: s.blendedApr,
        $alloc: s.allocations,
      });
  }

  latest(vaultId: string): Snapshot | null {
    const row = this.db
      .query(`SELECT * FROM snapshots WHERE vault_id = $v ORDER BY ts DESC LIMIT 1`)
      .get({ $v: vaultId }) as any;
    return row ? rowToSnapshot(row) : null;
  }

  /** Earliest snapshot for a vault. */
  earliest(vaultId: string): Snapshot | null {
    const row = this.db
      .query(`SELECT * FROM snapshots WHERE vault_id = $v ORDER BY ts ASC LIMIT 1`)
      .get({ $v: vaultId }) as any;
    return row ? rowToSnapshot(row) : null;
  }

  /** First snapshot at or before `ts` (for windowed APY). */
  atOrBefore(vaultId: string, ts: number): Snapshot | null {
    const row = this.db
      .query(`SELECT * FROM snapshots WHERE vault_id = $v AND ts <= $ts ORDER BY ts DESC LIMIT 1`)
      .get({ $v: vaultId, $ts: ts }) as any;
    return row ? rowToSnapshot(row) : null;
  }

  /** Snapshots in [from, to], ascending. */
  range(vaultId: string, from: number, to: number): Snapshot[] {
    const rows = this.db
      .query(`SELECT * FROM snapshots WHERE vault_id = $v AND ts BETWEEN $from AND $to ORDER BY ts ASC`)
      .all({ $v: vaultId, $from: from, $to: to }) as any[];
    return rows.map(rowToSnapshot);
  }
}

function rowToActivity(row: any): ActivityRow {
  return {
    id: row.id,
    vaultId: row.vault_id,
    kind: row.kind,
    sender: row.sender,
    coinInAmount: row.coin_in_amount,
    samAmount: row.sam_amount,
    feeTaken: row.fee_taken,
    timestampMs: row.ts,
    txDigest: row.tx_digest,
  };
}

function rowToSnapshot(row: any): Snapshot {
  return {
    vaultId: row.vault_id,
    ts: row.ts,
    coinInPerSam: row.coin_in_per_sam,
    totalCoinIn: row.total_coin_in,
    underlyingUsd: row.underlying_usd,
    samUsd: row.sam_usd,
    tvlUsd: row.tvl_usd,
    blendedApr: row.blended_apr,
    allocations: row.allocations,
  };
}
