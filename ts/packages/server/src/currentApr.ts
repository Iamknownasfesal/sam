/**
 * Total deposit APY for a vault's Current reserve: base supply interest (from the reserve's live
 * utilization + kinked interest-rate model) PLUS the SUI liquidity-mining emissions. Computed the way
 * Current's own SDK does, so the allocation row tracks the protocol's real rate instead of the adapter's
 * learned APR (which is noisy for a fresh, low-activity reserve). Keyed `current`.
 */
import type { SamClient, VaultConfig } from '@sam/sdk';
import { Transaction } from '@mysten/sui/transactions';
import { bcs } from '@mysten/sui/bcs';
import { normalizeStructTag } from '@mysten/sui/utils';
import type { PriceProvider } from './prices.js';

const YEAR_MS = 365 * 24 * 60 * 60 * 1000;
const SECONDS_PER_YEAR = 31_536_000;
const ZERO = '0x0000000000000000000000000000000000000000000000000000000000000000';

// Current shared singletons (mirrors the SDK config).
const PROTOCOL_PKG = '0xfe1d8929d13b00aaecd7642dec1c6d41cab82882a1b139efa46bf61dfd6380bf';
const MARKET = '0x41f3d76aee8b20e53f7d0d395fdc09e241e683c7bc5d0f69674b545ee42549df';
const REGISTRY = '0x53785858526d8ed3826cfc245b0fd53f16179036f38fc024c3851ef07b1538d7';
const MAIN_MARKET = `${PROTOCOL_PKG}::market_type::MainMarket`;

// BCS schema for `market_query::get_asset_market_overview`'s `AssetConfiguration` return (ported from
// Current's SDK). We only read utilization_rate, interest_model and asset_setting.repay_fee_rate.
const decimalS = bcs.struct('Decimal', { value: bcs.u256() });
const valuationS = bcs.struct('AssetValuation', { coin_type: bcs.string(), amount: bcs.u64(), usd: decimalS, price: decimalS });
const borrowS = bcs.struct('AssetBorrow', { valuation: valuationS, borrow_index: decimalS });
const depositS = bcs.struct('AssetDeposit', { is_collateral: bcs.bool(), valuation: valuationS, ctoken_amount: bcs.u64(), exchange_rate: decimalS });
const interestModelS = bcs.struct('InterestModel', {
  base_borrow_rate_per_sec: decimalS,
  borrow_rate_on_mid_kink: decimalS,
  mid_kink: decimalS,
  borrow_rate_on_high_kink: decimalS,
  high_kink: decimalS,
  max_borrow_rate: decimalS,
});
const borrowConfigS = bcs.struct('BorrowConfig', {
  min_borrow_amount: bcs.u64(),
  max_borrow_amount: bcs.u64(),
  max_deposit_amount: bcs.u64(),
  repay_fee_rate: decimalS,
  liquidation_fee_rate: decimalS,
});
const assetDataS = bcs.struct('AssetConfiguration', {
  coin_type: bcs.string(),
  interest_model: interestModelS,
  utilization_rate: decimalS,
  borrow_paused: bcs.bool(),
  deposit_paused: bcs.bool(),
  withdraw_paused: bcs.bool(),
  liquidation_paused: bcs.bool(),
  flash_loan_paused: bcs.bool(),
  reserve: bcs.u64(),
  asset_setting: borrowConfigS,
  deposit_usage: depositS,
  borrow_usage: borrowS,
});

const dec = (d: { value: bigint | string }) => Number(d.value) / 1e18;

/** TypeName ascii for a coin type: full 64-hex address (no 0x) :: module :: name. */
function typeName(coinType: string): string {
  return normalizeStructTag(coinType).replace(/^0x/, '');
}

function coinDecimals(symbol: string): number {
  return symbol === 'USDC' ? 6 : 9;
}
function priceSymbol(coinType: string): string {
  return coinType.toLowerCase().includes('::usdc') ? 'USDC' : 'SUI';
}

interface RateModel {
  base: number;
  rateMid: number;
  midKink: number;
  rateHigh: number;
  highKink: number;
  maxRate: number;
}

/** Kinked per-second borrow rate (all inputs already scaled to 1.0 = 100%). */
function borrowRatePerSec(m: RateModel, util: number): number {
  if (util <= m.midKink) {
    const w = m.midKink > 0 ? util / m.midKink : 0;
    return w * (m.rateMid - m.base) + m.base;
  }
  if (util <= m.highKink) {
    const w = (util - m.midKink) / (m.highKink - m.midKink);
    return w * (m.rateHigh - m.rateMid) + m.rateMid;
  }
  const w = (util - m.highKink) / (1 - m.highKink);
  return w * (m.maxRate - m.rateHigh) + m.rateHigh;
}

export class CurrentApr {
  private cache = new Map<string, { aprs: Record<string, number>; exp: number }>();

  constructor(
    private sam: SamClient,
    private prices: PriceProvider,
    private ttlMs = 5 * 60 * 1000,
  ) {}

  /** Total deposit APY (base + rewards, 0..1) keyed `current`. `{}` when the vault has no Current reserve
   * or the read fails (caller then falls back to the adapter's learned APR). */
  async forVault(vault: VaultConfig, nowMs = Date.now()): Promise<Record<string, number>> {
    if (!vault.current) return {};
    const cached = this.cache.get(vault.id);
    if (cached && cached.exp > nowMs) return cached.aprs;

    let aprs: Record<string, number> = {};
    try {
      const [base, reward] = await Promise.all([this.baseApr(vault), this.rewardApr(vault, nowMs)]);
      aprs = { current: base + reward };
    } catch {
      aprs = {};
    }
    this.cache.set(vault.id, { aprs, exp: nowMs + this.ttlMs });
    return aprs;
  }

  /** Base supply APR from the reserve's live utilization + kinked interest model. */
  private async baseApr(vault: VaultConfig): Promise<number> {
    const tx = new Transaction();
    tx.moveCall({
      target: `${PROTOCOL_PKG}::market_query::get_asset_market_overview`,
      typeArguments: [MAIN_MARKET],
      arguments: [
        tx.object(MARKET),
        tx.pure.string(typeName(vault.coinType)),
        tx.object(REGISTRY),
        tx.pure.u64(10n ** 18n),
        tx.pure.u64(10n ** 18n),
        tx.object('0x6'),
      ],
    });
    const res: any = await (this.sam.sui as any).devInspectTransactionBlock({ transactionBlock: tx, sender: ZERO });
    const rv = res?.results?.at(-1)?.returnValues?.[0]?.[0];
    if (!rv) throw new Error('no asset overview return value');
    const a = assetDataS.parse(Uint8Array.from(rv));

    const util = dec(a.utilization_rate);
    const im = a.interest_model;
    const model = {
      base: dec(im.base_borrow_rate_per_sec),
      rateMid: dec(im.borrow_rate_on_mid_kink),
      midKink: dec(im.mid_kink),
      rateHigh: dec(im.borrow_rate_on_high_kink),
      highKink: dec(im.high_kink),
      maxRate: dec(im.max_borrow_rate),
    };
    const fee = dec(a.asset_setting.repay_fee_rate);
    const depositRatePerSec = borrowRatePerSec(model, util) * (1 - fee) * util;
    return depositRatePerSec * SECONDS_PER_YEAR;
  }

  /** Reward APR: annualize the active deposit emissions per share, priced in USD (Current's formula). */
  private async rewardApr(vault: VaultConfig, nowMs: number): Promise<number> {
    const obj = await this.sam.sui.getObject({
      id: vault.current!.depositRewardManager,
      options: { showContent: true },
    });
    const content = (obj as any).data?.content;
    if (!content || content.dataType !== 'moveObject') return 0;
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

      const rewardSym = priceSymbol(`0x${(f.coin_type?.fields?.name ?? '').replace(/^0x/, '')}`);
      const rewardPrice = await this.prices.usd(rewardSym).catch(() => 0);
      if (!(rewardPrice > 0)) continue;

      let perShare = Number(f.total_rewards) / totalShares;
      const diff = coinDecimals(rewardSym) - reserveDec;
      if (diff > 0) perShare /= 10 ** diff;
      else if (diff < 0) perShare *= 10 ** -diff;

      apr += ((perShare * rewardPrice) / reservePrice / (end - start)) * YEAR_MS;
    }
    return apr;
  }
}
