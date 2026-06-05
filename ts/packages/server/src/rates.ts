/**
 * Forward APR per (protocol, underlying asset) - the rate a vault will earn going forward, used for the
 * headline APY and the per-protocol allocation rows. Sourced live from DefiLlama's yields API. Rates are
 * per asset: Scallop/Suilend/NAVI each lend SUI and USDC at different rates, so the two vaults must not
 * share a number. Suilend's SUI reserve is the staked (sprungSUI) reserve and isn't on DefiLlama, so it
 * falls back to a configurable staked-SUI rate.
 */

const LLAMA = 'https://yields.llama.fi/pools';

// our protocol name -> DefiLlama project id
const LLAMA_PROJECT: Record<string, string> = {
  scallop: 'scallop-lend',
  suilend: 'suilend',
  navi: 'navi-lending',
};

// fractional (0..1) fallbacks keyed `protocol:SYMBOL`, used when DefiLlama has no matching pool.
// Suilend isn't on DefiLlama; the USDC reserve's total APY is base supply yield + the SpringSUI/sSUI
// deposit rewards (which the adapter now claims and swaps to USDC via Cetus), so it's reward-inclusive.
const FALLBACK: Record<string, number> = {
  'suilend:SUI': Number(process.env.SAM_SUILEND_SUI_APR ?? '0.0125'), // staked sprungSUI reserve
  'suilend:USDC': Number(process.env.SAM_SUILEND_USDC_APR ?? '0.0431'), // base USDC + sSUI rewards
};

/** DefiLlama uses different symbol strings for the native USDC pool; accept the common variants. */
function symbolMatches(poolSymbol: string, want: string): boolean {
  const s = (poolSymbol ?? '').toUpperCase();
  const w = want.toUpperCase();
  // Native USDC only - do NOT match wormhole 'WUSDC' (a different, lower-yield pool).
  if (w === 'USDC') return s === 'USDC' || s === 'NUSDC';
  return s === w;
}

export class ProtocolRates {
  private cache: any[] | null = null;
  private expires = 0;

  constructor(private ttlMs = 10 * 60 * 1000) {}

  private async pools(): Promise<any[]> {
    if (this.cache && this.expires > Date.now()) return this.cache;
    let pools: any[] = [];
    try {
      const res = await fetch(LLAMA, { signal: AbortSignal.timeout(8000) });
      if (res.ok) pools = ((await res.json()) as { data: any[] }).data.filter((p) => p.chain === 'Sui');
    } catch {
      // keep empty; fall back below
    }
    this.cache = pools;
    this.expires = Date.now() + this.ttlMs;
    return pools;
  }

  /** Forward APR (0..1) for one protocol lending the given underlying symbol (e.g. 'SUI', 'USDC'). */
  async aprFor(protocol: string, symbol: string): Promise<number> {
    const p = protocol.toLowerCase();
    const project = LLAMA_PROJECT[p];
    if (project) {
      const pool = (await this.pools()).find(
        (x) => x.project === project && symbolMatches(x.symbol, symbol),
      );
      if (pool && typeof pool.apy === 'number') return pool.apy / 100;
    }
    return FALLBACK[`${p}:${symbol.toUpperCase()}`] ?? 0;
  }

  /** All protocols' forward APRs for one vault's underlying symbol. */
  async forVault(symbol: string): Promise<Record<string, number>> {
    const out: Record<string, number> = {};
    for (const protocol of ['scallop', 'suilend', 'navi']) {
      out[protocol] = await this.aprFor(protocol, symbol);
    }
    return out;
  }
}
