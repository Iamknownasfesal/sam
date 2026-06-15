import type { SamClient } from '@usesamxyz/sdk';
import { IndexerDb, type Snapshot } from './db.js';
import type { PriceProvider } from './prices.js';
import type { ProtocolRates } from './rates.js';
import { SuilendApr } from './suilendApr.js';

const YEAR_MS = 365 * 24 * 60 * 60 * 1000;
// Annualizing a share-price change over a short window multiplies any noise by YEAR_MS/elapsed, so a tiny
// gain minutes after a deposit/harvest reads as an absurd APY. Only trust a realized window once it spans
// at least this long; below it the caller falls back to the forward (offered) rate.
const MIN_REALIZED_MS = 6 * 60 * 60 * 1000;

export interface ApyStats {
  /** Forward APY: blend of protocols' current supply rates by allocation, 0..1. */
  current: number;
  /** Realized APY over the trailing windows from share-price growth; falls back to forward, 0..1. */
  d7: number;
  d14: number;
  d30: number;
}

export class Indexer {
  private timer: Timer | null = null;
  private suilendApr: SuilendApr;

  constructor(
    private sam: SamClient,
    private db: IndexerDb,
    private prices: PriceProvider,
    private rates?: ProtocolRates,
  ) {
    this.suilendApr = new SuilendApr(sam, prices);
  }

  /** Forward APY = each protocol's supply rate weighted by its share of the vault total. */
  async forwardApy(vaultId: string): Promise<number> {
    if (!this.rates) return 0;
    const info = await this.sam.getVaultInfo(vaultId);
    const vault = this.sam.vaults().find((v) => v.id === vaultId);
    const rates = await this.rates.forVault(symbolOf(info.coinType, vault?.symbol ?? info.symbol));
    // Reward-inclusive, stable per-market rates for Suilend (keyed suilend:<market>); otherwise the
    // fallback below would use the on-chain learned APR, which spikes wildly over short windows right
    // after a deposit/harvest and pollutes the historical-APY chart.
    if (vault) Object.assign(rates, await this.suilendApr.forVault(vault).catch(() => ({})));
    const total = Number(info.totalCoinIn);
    if (total <= 0) return 0;
    // Clamp the per-protocol fallback so a transient on-chain learned-APR spike can't blow up the blend.
    return info.allocations.reduce(
      (a, x) => a + (Number(x.amount) / total) * (rates[x.protocol] ?? Math.min(x.apr, 0.5)),
      0,
    );
  }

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
        // Store the forward APY (offered rate) per snapshot so the historical-APY chart is meaningful.
        // The performance fee is taken from yield, so the chart (like the headline) shows the net rate.
        const grossForwardApy = this.rates ? await this.forwardApy(vault.id) : info.blendedApr;
        const forwardApy = grossForwardApy * (1 - info.fees.protocolBps / 10_000);
        const snap: Snapshot = {
          vaultId: vault.id,
          ts: now,
          coinInPerSam: info.coinInPerSam,
          totalCoinIn: info.totalCoinIn.toString(),
          underlyingUsd,
          samUsd,
          tvlUsd,
          blendedApr: forwardApy,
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

  /** Page forward through new vault events (Deposit/Withdraw/Earnings/Rebalance) from the stored cursor
   * and persist them. Idempotent: re-seen events are ignored by the unique id. */
  async indexActivity(maxPages = 20): Promise<number> {
    const raw = this.db.getMeta('activity_cursor');
    let cursor = raw ? (JSON.parse(raw) as { txDigest: string; eventSeq: string }) : null;
    let inserted = 0;
    for (let page = 0; page < maxPages; page++) {
      let res;
      try {
        res = await this.sam.getActivity({ cursor, limit: 50, order: 'ascending' });
      } catch (err) {
        console.error('[indexer] activity page failed:', err);
        break;
      }
      for (const e of res.events) {
        this.db.insertEvent({
          id: e.id,
          vaultId: e.vaultId,
          kind: e.kind,
          sender: e.sender,
          coinInAmount: e.coinInAmount.toString(),
          samAmount: e.samAmount.toString(),
          feeTaken: e.feeTaken.toString(),
          timestampMs: e.timestampMs,
          txDigest: e.txDigest,
        });
        inserted++;
      }
      if (res.nextCursor) {
        cursor = res.nextCursor;
        this.db.setMeta('activity_cursor', JSON.stringify(cursor));
      }
      if (!res.hasNextPage) break;
    }
    return inserted;
  }

  /** Realized APY over a trailing window from share-price growth, or null when the window has no data. */
  apyOverWindow(vaultId: string, windowMs: number, now = Date.now()): number | null {
    const latest = this.db.latest(vaultId);
    if (!latest) return null;
    const past = this.db.atOrBefore(vaultId, now - windowMs);
    if (!past || past.ts === latest.ts) return null;
    const elapsed = latest.ts - past.ts;
    if (elapsed < MIN_REALIZED_MS || past.coinInPerSam <= 0) return null;
    const growth = latest.coinInPerSam / past.coinInPerSam;
    return Math.pow(growth, YEAR_MS / elapsed) - 1;
  }

  /**
   * "Current" realized APY: share-price growth over the largest available trailing window, capped at
   * 7 days. This is the actual yield to holders (the on-chain instantaneous APR is a separate routing
   * signal and is not used for display).
   */
  currentApy(vaultId: string, now = Date.now()): number {
    const first = this.db.earliest(vaultId);
    if (!first) return 0;
    const window = Math.min(now - first.ts, 7 * 24 * 60 * 60 * 1000);
    return this.apyOverWindow(vaultId, window, now) ?? 0;
  }

  /**
   * APY stats for display. `current` is the forward (offered) APY; the trailing windows are the
   * REALIZED share-price APY over that window, falling back to the realized rate over all available
   * history when the full window hasn't elapsed yet (so they reflect actual performance, not the
   * forward rate - and diverge from `current` and from each other as history accumulates).
   */
  apyStats(vaultId: string, forwardApy: number): ApyStats {
    const day = 24 * 60 * 60 * 1000;
    // Realized over all available history; when there's none yet (fresh vault/DB), use the forward
    // (offered) rate as the estimate so the windows never show a misleading 0.
    const baseline = this.currentApy(vaultId) || forwardApy;
    return {
      current: forwardApy,
      d7: this.apyOverWindow(vaultId, 7 * day) ?? baseline,
      d14: this.apyOverWindow(vaultId, 14 * day) ?? baseline,
      d30: this.apyOverWindow(vaultId, 30 * day) ?? baseline,
    };
  }

  private tick(): void {
    void this.snapshot();
    void this.indexActivity();
  }

  start(intervalMs: number): void {
    if (this.timer) return;
    this.tick();
    this.timer = setInterval(() => this.tick(), intervalMs);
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
