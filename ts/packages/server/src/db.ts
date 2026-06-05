import { Database } from 'bun:sqlite';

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
