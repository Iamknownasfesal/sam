/** Typed client for the self-hosted SAM API (@sam/server). */

export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

export interface ApyStats {
  current: number;
  d7: number;
  d14: number;
  d30: number;
}

export interface Allocation {
  /** Key: 'scallop' | 'suilend:<market>' | 'navi'. */
  protocol: string;
  /** Base protocol. */
  protocolKind: 'scallop' | 'suilend' | 'navi';
  /** Suilend market id ('main'|'ember'|'matrixdock'), or null. */
  market: string | null;
  /** Display label, e.g. 'Suilend (Ember)'. */
  label: string;
  /** Bonus reward tickers harvested here, e.g. ['BLUE']. */
  rewards: string[];
  adapterId: string;
  amount: string;
  allocation: number;
  apr: number;
}

/** A live incentive stream lifting the share price (null when there's no active incentive). */
export interface Incentive {
  total: string;
  released: string;
  reserve: string;
  startMs: number;
  endMs: number;
  /** Underlying dripped per day. */
  perDay: number;
  perDayUsd: number;
  /** APR the incentive adds on top of base yield (0..1). */
  aprBoost: number;
}

export type ActivityKind = 'deposit' | 'withdraw' | 'earnings' | 'rebalance';

export interface ActivityEvent {
  id: string;
  vaultId: string;
  kind: ActivityKind;
  sender: string | null;
  coinInAmount: string;
  samAmount: string;
  feeTaken: string;
  ts: number;
  txDigest: string;
}

export interface Vault {
  id: string;
  symbol: string;
  coinType: string;
  samCoinType: string;
  decimals: number;
  paused: boolean;
  priceUsd: number;
  sharePrice: number;
  totalCoinIn: string;
  tvl: number;
  tvlUsd: number;
  apy: ApyStats;
  blendedApr: number;
  fees: { depositBps: number; withdrawBps: number; protocolBps: number };
  protocolCount: number;
  yieldSources: string[];
  rewards?: string[];
  /** Active incentive stream, or null. */
  incentive?: Incentive | null;
  allocations: Allocation[];
  updatedAt: number;
  holders?: number | null;
}

export interface Token {
  symbol: string;
  coinType: string;
  decimals: number;
  priceUsd: number;
}

export interface HistoryPoint {
  ts: number;
  sharePrice: number;
  priceUsd: number;
  tvlUsd: number;
  apr: number;
}

export interface Quote {
  side: 'buy' | 'redeem';
  amountIn: string;
  amountOut: string;
  fee: string;
  price: number;
}

/** An amount expressed three ways: base units (string, exact), underlying tokens, and USD. */
export interface RevenueAmount {
  base: string;
  underlying: number;
  usd: number;
}

export interface FeeRates {
  performanceBps: number;
  withdrawBps: number;
  depositBps: number;
}

export interface VaultRevenue {
  id: string;
  symbol: string;
  underlyingSymbol: string;
  decimals: number;
  priceUsd: number;
  feeRates: FeeRates;
  /** Cumulative, from indexed on-chain events. */
  lifetime: {
    performanceFees: RevenueAmount;
    yieldToDepositors: RevenueAmount;
    harvests: number;
    withdrawFees: RevenueAmount;
    depositFees: RevenueAmount;
  };
  /** Live on-chain fee balances not yet withdrawn (exact, all sources). */
  accrued: {
    protocol: RevenueAmount;
    withdraw: RevenueAmount;
    deposit: RevenueAmount;
    total: RevenueAmount;
  };
}

export interface Revenue {
  feeRates: FeeRates;
  totals: { performanceFeesUsd: number; yieldToDepositorsUsd: number; accruedUsd: number; harvests: number };
  vaults: VaultRevenue[];
  updatedAt: number;
}

async function get<T>(path: string): Promise<T> {
  // Bound every read so a slow/hung API surfaces as an error (react-query -> isError) instead of spinning.
  const res = await fetch(`${API_URL}${path}`, { cache: 'no-store', signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`${path} -> ${res.status}`);
  return res.json() as Promise<T>;
}

async function post<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) throw new Error(`${path} -> ${res.status}: ${await res.text()}`);
  return res.json() as Promise<T>;
}

export const api = {
  vaults: () => get<Vault[]>('/api/vaults'),
  vault: (id: string) => get<Vault>(`/api/vaults/${id}`),
  history: (id: string, range = '1w') =>
    get<HistoryPoint[]>(`/api/vaults/${id}/history?range=${range}`),
  activity: (id: string, limit = 50, before?: number) =>
    get<ActivityEvent[]>(
      `/api/vaults/${id}/activity?limit=${limit}${before ? `&before=${before}` : ''}`,
    ),
  userActivity: (address: string, limit = 50, before?: number) =>
    get<ActivityEvent[]>(
      `/api/users/${address}/activity?limit=${limit}${before ? `&before=${before}` : ''}`,
    ),
  tokens: () => get<Token[]>('/api/tokens'),
  revenue: () => get<Revenue>('/api/revenue'),
  quote: (vaultId: string, side: 'buy' | 'redeem', amount: string) =>
    post<Quote>('/api/quote', { vaultId, side, amount }),
  txBuy: (vaultId: string, amount: string, sender: string) =>
    post<{ txBytes: string }>('/api/tx/buy', { vaultId, amount, sender }),
  txRedeem: (vaultId: string, amount: string, sender: string) =>
    post<{ txBytes: string }>('/api/tx/redeem', { vaultId, amount, sender }),
  txRebalance: (vaultId: string, sender: string) =>
    post<{ txBytes: string }>('/api/tx/rebalance', { vaultId, sender }),
};
