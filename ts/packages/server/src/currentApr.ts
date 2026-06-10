/**
 * Reward APR for a vault's Current reserve: the liquidity-mining emissions (SUI), annualized per deposit
 * share and priced in USD. Current's on-chain base supply rate is the adapter's learned APR (the caller
 * adds this reward APR on top), so the allocation row reflects deposit + rewards instead of base only.
 *
 * Mirrors Current's own `calculateRewardApr`: APR = (totalRewards / totalShares) adjusted for the
 * reward/share decimal gap, times the reward/reserve price ratio, annualized over the emission window.
 */
import type { SamClient, VaultConfig } from '@sam/sdk';
import type { PriceProvider } from './prices.js';

const YEAR_MS = 365 * 24 * 60 * 60 * 1000;

/** Decimals for the coins Current emits / holds (its reward streams are SUI today). */
function coinDecimals(symbol: string): number {
  return symbol === 'USDC' ? 6 : 9;
}

function priceSymbol(coinType: string): string {
  return coinType.toLowerCase().endsWith('::usdc') || coinType.includes('::usdc::') ? 'USDC' : 'SUI';
}

export class CurrentApr {
  private cache = new Map<string, { aprs: Record<string, number>; exp: number }>();

  constructor(
    private sam: SamClient,
    private prices: PriceProvider,
    private ttlMs = 5 * 60 * 1000,
  ) {}

  /** Reward APR (0..1) keyed `current`, to be added onto the adapter's learned base APR. `{}` when the
   * vault has no Current reserve or the read fails (caller then shows base only). */
  async forVault(vault: VaultConfig, nowMs = Date.now()): Promise<Record<string, number>> {
    if (!vault.current) return {};
    const cached = this.cache.get(vault.id);
    if (cached && cached.exp > nowMs) return cached.aprs;

    let aprs: Record<string, number> = {};
    try {
      aprs = { current: await this.rewardApr(vault, nowMs) };
    } catch {
      aprs = {};
    }
    this.cache.set(vault.id, { aprs, exp: nowMs + this.ttlMs });
    return aprs;
  }

  private async rewardApr(vault: VaultConfig, nowMs: number): Promise<number> {
    const obj = await this.sam.sui.getObject({
      id: vault.current!.depositRewardManager,
      options: { showContent: true },
    });
    const content = (obj as any).data?.content;
    if (!content || content.dataType !== 'moveObject') throw new Error('no reward manager content');
    const mgr = content.fields.value?.fields ?? content.fields;
    const totalShares = Number(mgr.total_shares);
    if (!(totalShares > 0)) return 0;

    const reserveSym = priceSymbol(vault.coinType);
    const reservePrice = await this.prices.usd(reserveSym).catch(() => (reserveSym === 'USDC' ? 1 : 0));
    if (!(reservePrice > 0)) return 0;
    const reserveDec = coinDecimals(reserveSym);

    let apr = 0;
    for (const slot of mgr.pool_rewards ?? []) {
      const f = slot?.fields;
      if (!f) continue;
      const start = Number(f.start_time_ms);
      const end = Number(f.end_time_ms);
      if (!(start <= nowMs && nowMs < end) || end <= start) continue;

      const rewardCoin = `0x${(f.coin_type?.fields?.name ?? '').replace(/^0x/, '')}`;
      const rewardSym = priceSymbol(rewardCoin);
      const rewardPrice = await this.prices.usd(rewardSym).catch(() => 0);
      if (!(rewardPrice > 0)) continue;
      const rewardDec = coinDecimals(rewardSym);

      // reward per share, adjusted for the reward/share decimal gap (same as Current's SDK).
      let perShare = Number(f.total_rewards) / totalShares;
      const diff = rewardDec - reserveDec;
      if (diff > 0) perShare /= 10 ** diff;
      else if (diff < 0) perShare *= 10 ** -diff;

      apr += ((perShare * rewardPrice) / reservePrice / (end - start)) * YEAR_MS;
    }
    return apr;
  }
}
