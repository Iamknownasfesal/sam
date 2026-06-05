/** Typed client for the self-hosted SAM API (@sam/server). */

export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

export interface ApyStats {
  current: number;
  d7: number;
  d14: number;
  d30: number;
}

export interface Allocation {
  protocol: string;
  adapterId: string;
  amount: string;
  allocation: number;
  apr: number;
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

async function get<T>(path: string): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, { cache: 'no-store' });
  if (!res.ok) throw new Error(`${path} -> ${res.status}`);
  return res.json() as Promise<T>;
}

async function post<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${path} -> ${res.status}: ${await res.text()}`);
  return res.json() as Promise<T>;
}

export const api = {
  vaults: () => get<Vault[]>('/api/vaults'),
  vault: (id: string) => get<Vault>(`/api/vaults/${id}`),
  history: (id: string, range = '1w') =>
    get<HistoryPoint[]>(`/api/vaults/${id}/history?range=${range}`),
  tokens: () => get<Token[]>('/api/tokens'),
  quote: (vaultId: string, side: 'buy' | 'redeem', amount: string) =>
    post<Quote>('/api/quote', { vaultId, side, amount }),
  txBuy: (vaultId: string, amount: string, sender: string) =>
    post<{ txBytes: string }>('/api/tx/buy', { vaultId, amount, sender }),
  txRedeem: (vaultId: string, amount: string, sender: string) =>
    post<{ txBytes: string }>('/api/tx/redeem', { vaultId, amount, sender }),
  txRebalance: (vaultId: string, sender: string) =>
    post<{ txBytes: string }>('/api/tx/rebalance', { vaultId, sender }),
};
