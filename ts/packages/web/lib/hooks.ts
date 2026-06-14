'use client';

import { useQuery } from '@tanstack/react-query';
import { api } from './api';
import { suiClient } from './sui';

/** Total balance (base units, as bigint) of a coin type for an address. */
export function useBalance(owner: string | undefined, coinType: string) {
  const q = useQuery({
    queryKey: ['balance', owner, coinType],
    queryFn: () => suiClient.core.getBalance({ owner: owner!, coinType }),
    enabled: !!owner,
    refetchInterval: 5000,
  });
  return { balance: q.data ? BigInt(q.data.balance.balance) : 0n, refetch: q.refetch };
}

/** All coin object ids of a type for an address (needed to redeem samCoin). */
export function useCoinObjectIds(owner: string | undefined, coinType: string) {
  const q = useQuery({
    queryKey: ['coins', owner, coinType],
    queryFn: () => suiClient.core.listCoins({ owner: owner!, coinType }),
    enabled: !!owner,
  });
  return { ids: q.data?.objects.map((c) => c.objectId) ?? [], refetch: q.refetch };
}

/** Debounced quote for a side/amount. */
export function useQuote(vaultId: string, side: 'buy' | 'redeem', amount: bigint) {
  return useQuery({
    queryKey: ['quote', vaultId, side, amount.toString()],
    queryFn: () => api.quote(vaultId, side, amount.toString()),
    enabled: amount > 0n,
    staleTime: 4000,
  });
}

export function useVault(id: string) {
  return useQuery({ queryKey: ['vault', id], queryFn: () => api.vault(id), refetchInterval: 15000 });
}

export function useVaults() {
  return useQuery({ queryKey: ['vaults'], queryFn: api.vaults, refetchInterval: 15000 });
}

export function useRevenue() {
  return useQuery({ queryKey: ['revenue'], queryFn: api.revenue, refetchInterval: 30000 });
}

export function useHistory(id: string, range: string) {
  return useQuery({ queryKey: ['history', id, range], queryFn: () => api.history(id, range) });
}

export function useActivity(id: string, limit = 20) {
  return useQuery({
    queryKey: ['activity', id, limit],
    queryFn: () => api.activity(id, limit),
    refetchInterval: 20000,
  });
}

/** A connected user's deposit/withdraw history across all vaults. */
export function useUserActivity(address: string | undefined, limit = 50) {
  return useQuery({
    queryKey: ['userActivity', address, limit],
    queryFn: () => api.userActivity(address!, limit),
    enabled: !!address,
    refetchInterval: 20000,
  });
}
