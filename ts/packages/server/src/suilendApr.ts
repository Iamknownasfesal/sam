/**
 * On-chain deposit APY for each Suilend market a vault holds: base supply interest (from the reserve's
 * utilization + interest-rate curve) PLUS the liquidity-mining reward emissions (BLUE/DEEP/sSUI), priced
 * via Cetus. Suilend isn't on DefiLlama and its isolated markets each carry their own reward, so the
 * per-protocol allocation rows would otherwise show only the base rate (missing the bulk of the APY).
 */
import type { SamClient, VaultConfig, SuilendMarketConfig, SuilendReward } from '@usesamxyz/sdk';
import type { PriceProvider } from './prices.js';

const YEAR_MS = 365 * 24 * 60 * 60 * 1000;
const REWARD_DECIMALS = 9; // BLUE / DEEP / sSUI / vSUI are all 9-decimal

/** Piecewise-linear interpolation of the borrow-APR curve at `utilPct` (0..100). */
function interpolate(utils: number[], aprs: number[], utilPct: number): number {
  if (utilPct <= utils[0]!) return aprs[0]!;
  for (let i = 1; i < utils.length; i++) {
    if (utilPct <= utils[i]!) {
      const t = (utilPct - utils[i - 1]!) / (utils[i]! - utils[i - 1]!);
      return aprs[i - 1]! + t * (aprs[i]! - aprs[i - 1]!);
    }
  }
  return aprs[aprs.length - 1]!;
}

/** Suilend stores Decimals as value * 1e18. */
function decimalValue(raw: any): number {
  if (raw == null) return 0;
  const v = typeof raw === 'object' ? (raw.fields?.value ?? raw.value) : raw;
  return Number(v) / 1e18;
}

export class SuilendApr {
  private cache = new Map<string, { aprs: Record<string, number>; exp: number }>();

  constructor(
    private sam: SamClient,
    private prices: PriceProvider,
    private ttlMs = 5 * 60 * 1000,
  ) {}

  /** Total deposit APY (base + rewards, 0..1) per Suilend market, keyed `suilend:<id>`. */
  async forVault(vault: VaultConfig): Promise<Record<string, number>> {
    const cached = this.cache.get(vault.id);
    if (cached && cached.exp > Date.now()) return cached.aprs;

    const suiUsd = await this.prices.usd('SUI').catch(() => 0);
    const coinSym = vault.coinType.endsWith('::SUI') ? 'SUI' : 'USDC';
    const coinUsd = await this.prices.usd(coinSym).catch(() => (coinSym === 'USDC' ? 1 : suiUsd));

    const aprs: Record<string, number> = {};
    for (const m of vault.suilendMarkets) {
      try {
        aprs[`suilend:${m.id}`] = await this.marketApr(m, vault.decimals, coinUsd, suiUsd);
      } catch {
        // leave undefined so the caller falls back to the on-chain learned APR
      }
    }
    this.cache.set(vault.id, { aprs, exp: Date.now() + this.ttlMs });
    return aprs;
  }

  private async marketApr(
    m: SuilendMarketConfig,
    coinDecimals: number,
    coinUsd: number,
    suiUsd: number,
  ): Promise<number> {
    const obj = await this.sam.sui.getObject({ id: m.lendingMarket, options: { showContent: true } });
    const content = (obj as any).data?.content;
    if (!content || content.dataType !== 'moveObject') throw new Error('no reserve content');
    const r = content.fields.reserves[m.reserveArrayIndex].fields;

    const available = Number(r.available_amount);
    const borrowed = decimalValue(r.borrowed_amount);
    const totalDeposits = available + borrowed;
    const util = totalDeposits > 0 ? borrowed / totalDeposits : 0;

    const cfg = r.config.fields.element?.fields ?? r.config.fields;
    const utils: number[] = cfg.interest_rate_utils.map(Number);
    const borrowAprs: number[] = cfg.interest_rate_aprs.map(Number); // basis-point-scaled (400 = 4%)
    const spread = Number(cfg.spread_fee_bps) / 10_000;
    const borrowApr = interpolate(utils, borrowAprs, util * 100) / 10_000;
    const baseApr = borrowApr * util * (1 - spread);

    // Reward APR: annualize the active deposit-reward emissions for every reward token this market pays
    // (a reserve can carry several concurrent streams, e.g. Ember USDC paying both BLUE and sSUI).
    let rewardApr = 0;
    const rewards = [m.reward, ...(m.extraRewards ?? [])].filter((rw) => rw.kind !== 'none');
    if (rewards.length) {
      const now = Date.now();
      const depositUsd = (totalDeposits / 10 ** coinDecimals) * coinUsd;
      const pools = r.deposits_pool_reward_manager.fields.pool_rewards;
      for (const rw of rewards) {
        const wantType = (rw as { rewardType: string }).rewardType.toLowerCase();
        const rewardUsd = await this.rewardPriceUsd(rw, suiUsd);
        for (const pr of pools) {
          const f = pr?.fields;
          if (!f) continue;
          const start = Number(f.start_time_ms);
          const end = Number(f.end_time_ms);
          if (!(start <= now && now < end)) continue;
          const rewardType = `0x${f.coin_type.fields.name}`.toLowerCase();
          if (rewardType !== wantType) continue;
          const annualEmission = (Number(f.total_rewards) * YEAR_MS) / (end - start);
          const annualUsd = (annualEmission / 10 ** REWARD_DECIMALS) * rewardUsd;
          if (depositUsd > 0) rewardApr += annualUsd / depositUsd;
        }
      }
    }
    return baseApr + rewardApr;
  }

  /** USD price of a market's reward token. LST rewards (sSUI) track SUI; plain tokens (BLUE/DEEP) are
   * priced off their Cetus REWARD/SUI pool. */
  private async rewardPriceUsd(rw: SuilendReward, suiUsd: number): Promise<number> {
    if (rw.kind === 'lst' || rw.kind === 'lst-native') return suiUsd; // sSUI ~ SUI (slight LST premium ignored)
    if (rw.kind === 'cetus') {
      const obj = await this.sam.sui.getObject({ id: rw.rewardPool, options: { showContent: true } });
      const f = (obj as any).data?.content?.fields;
      const sqrt = Number(f.current_sqrt_price);
      const suiPerReward = (sqrt / 2 ** 64) ** 2; // Pool<REWARD, SUI>, both 9-dec: SUI per REWARD
      return suiPerReward * suiUsd;
    }
    return 0;
  }
}
