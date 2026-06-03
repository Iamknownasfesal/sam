import type { SamClient } from '@sam/sdk';
import { IndexerDb, type Snapshot } from './db.js';
import type { PriceProvider } from './prices.js';

const YEAR_MS = 365 * 24 * 60 * 60 * 1000;

export interface ApyStats {
  /** Latest on-chain blended APR (instantaneous), 0..1. */
  current: number;
  /** Realized APY over the trailing windows, derived from share-price growth, 0..1. */
  d7: number;
  d14: number;
  d30: number;
}

export class Indexer {
  private timer: Timer | null = null;

  constructor(
    private sam: SamClient,
    private db: IndexerDb,
    private prices: PriceProvider,
  ) {}

  /** Take one snapshot per configured vault. */
  async snapshot(now = Date.now()): Promise<Snapshot[]> {
    const out: Snapshot[] = [];
    for (const vault of this.sam.vaults()) {
      try {
        const info = await this.sam.getVaultInfo(vault.id);
        const underlyingUsd = await this.prices.usd(symbolOf(vault.coinType, vault.symbol));
        const scale = 10 ** vault.decimals;
        const samUsd = underlyingUsd * info.coinInPerSam;
        const tvlUsd = (Number(info.totalCoinIn) / scale) * underlyingUsd;
        const snap: Snapshot = {
          vaultId: vault.id,
          ts: now,
          coinInPerSam: info.coinInPerSam,
          totalCoinIn: info.totalCoinIn.toString(),
          underlyingUsd,
          samUsd,
          tvlUsd,
          blendedApr: info.blendedApr,
          allocations: JSON.stringify(
            info.allocations.map((a) => ({
              protocol: a.protocol,
              amount: a.amount.toString(),
              allocation: a.allocation,
              apr: a.apr,
            })),
          ),
        };
        this.db.insert(snap);
        out.push(snap);
      } catch (err) {
        console.error(`[indexer] snapshot failed for ${vault.id}:`, err);
      }
    }
    return out;
  }

  /** Realized APY over a trailing window from share-price growth. */
  apyOverWindow(vaultId: string, windowMs: number, now = Date.now()): number {
    const latest = this.db.latest(vaultId);
    if (!latest) return 0;
    const past = this.db.atOrBefore(vaultId, now - windowMs);
    if (!past || past.ts === latest.ts) return 0;
    const elapsed = latest.ts - past.ts;
    if (elapsed <= 0 || past.coinInPerSam <= 0) return 0;
    const growth = latest.coinInPerSam / past.coinInPerSam;
    return Math.pow(growth, YEAR_MS / elapsed) - 1;
  }

  apyStats(vaultId: string, currentBlendedApr: number): ApyStats {
    const day = 24 * 60 * 60 * 1000;
    return {
      current: currentBlendedApr,
      d7: this.apyOverWindow(vaultId, 7 * day),
      d14: this.apyOverWindow(vaultId, 14 * day),
      d30: this.apyOverWindow(vaultId, 30 * day),
    };
  }

  start(intervalMs: number): void {
    if (this.timer) return;
    void this.snapshot();
    this.timer = setInterval(() => void this.snapshot(), intervalMs);
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
}

/** Best-effort symbol extraction for the price provider. */
export function symbolOf(coinType: string, fallback: string): string {
  if (coinType === '0x2::sui::SUI') return 'SUI';
  const last = coinType.split('::').pop();
  return last ?? fallback;
}
