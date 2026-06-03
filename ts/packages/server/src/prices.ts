/**
 * Pluggable USD price provider.
 *
 * Default implementation: stablecoins are pinned to $1, SUI is fetched live from
 * the public Pyth Hermes REST API, and everything falls back to a static map if
 * the network call fails. Swap `PriceProvider` for any other source.
 */

export interface PriceProvider {
  /** USD price of 1 unit of the given coin symbol (e.g. "SUI", "USDC"). */
  usd(symbol: string): Promise<number>;
}

const PYTH_HERMES = 'https://hermes.pyth.network/v2/updates/price/latest';

// Pyth price feed ids (mainnet).
const FEEDS: Record<string, string> = {
  SUI: '0x23d7315113f5b1d3ba7a83604c44b94d79f4fd69af77f804fc7f920a6dc65744',
};

const STABLES = new Set(['USDC', 'USDT', 'USD']);

// Last-resort static prices if Hermes is unreachable.
const FALLBACK: Record<string, number> = {
  SUI: 2.0,
  USDC: 1,
  USDT: 1,
};

interface CacheEntry {
  value: number;
  expires: number;
}

export class PythPriceProvider implements PriceProvider {
  private cache = new Map<string, CacheEntry>();
  private ttlMs: number;

  constructor(ttlMs = 30_000) {
    this.ttlMs = ttlMs;
  }

  async usd(symbol: string): Promise<number> {
    const sym = symbol.toUpperCase();
    if (STABLES.has(sym)) return 1;

    const cached = this.cache.get(sym);
    if (cached && cached.expires > Date.now()) return cached.value;

    const feed = FEEDS[sym];
    let price = FALLBACK[sym] ?? 0;
    if (feed) {
      try {
        const url = `${PYTH_HERMES}?ids[]=${feed}&parsed=true`;
        const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
        if (res.ok) {
          const json = (await res.json()) as {
            parsed?: { price: { price: string; expo: number } }[];
          };
          const p = json.parsed?.[0]?.price;
          if (p) price = Number(p.price) * 10 ** p.expo;
        }
      } catch {
        // keep fallback
      }
    }

    this.cache.set(sym, { value: price, expires: Date.now() + this.ttlMs });
    return price;
  }
}
