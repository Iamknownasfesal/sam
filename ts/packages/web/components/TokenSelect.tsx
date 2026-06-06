'use client';

import { useState } from 'react';
import { createPortal } from 'react-dom';
import { useQuery } from '@tanstack/react-query';
import { useCurrentAccount } from '@mysten/dapp-kit-react';
import { normalizeStructTag } from '@mysten/sui/utils';
import { api } from '@/lib/api';
import { suiClient } from '@/lib/sui';
import { TokenIcon } from '@/components/TokenIcon';
import { Search, Check } from '@/components/icons';
import { fmtAmount, fmtPct, fmtUsd, fromBaseUnits, shortAddr } from '@/lib/format';

export interface SelectableToken {
  symbol: string;
  coinType: string;
  decimals: number;
  priceUsd: number;
  apr?: number;
  isSmart?: boolean;
}

/** Full-page modal listing underlying tokens (kind="token") or smart vault tokens (kind="smart"),
 *  each with the connected wallet's live balance and its USD value. */
export function TokenSelect({
  kind,
  open,
  onClose,
  onSelect,
}: {
  kind: 'token' | 'smart';
  open: boolean;
  onClose: () => void;
  onSelect: (t: SelectableToken) => void;
}) {
  const [q, setQ] = useState('');
  const owner = useCurrentAccount()?.address;
  const tokensQ = useQuery({ queryKey: ['tokens'], queryFn: api.tokens, enabled: open && kind === 'token' });
  const vaultsQ = useQuery({ queryKey: ['vaults'], queryFn: api.vaults, enabled: open && kind === 'smart' });

  // The coin types this modal lists, in canonical form. Used as the balance-query key so a wallet that
  // changes (or freshly loaded token list) refetches.
  const coinTypes =
    kind === 'token'
      ? (tokensQ.data ?? []).map((t) => t.coinType)
      : (vaultsQ.data ?? []).map((v) => v.samCoinType);

  // Fetch each listed token's balance with an exact getBalance rather than a single paginated
  // listBalances: the gRPC list call only returns the first page, which silently drops coins (e.g.
  // USDC) that fall past it. The list is always a handful of tokens, so per-coin reads are cheap.
  const balancesQ = useQuery({
    queryKey: ['selectBalances', owner, ...coinTypes.map((c) => normalizeStructTag(c)).sort()],
    queryFn: async () => {
      const m = new Map<string, bigint>();
      await Promise.all(
        coinTypes.map(async (coinType) => {
          const r = await suiClient.core.getBalance({ owner: owner!, coinType });
          m.set(normalizeStructTag(coinType), BigInt(r.balance.balance));
        }),
      );
      return m;
    },
    enabled: open && !!owner && coinTypes.length > 0,
    refetchInterval: 5000,
  });

  const balanceByType = balancesQ.data ?? new Map<string, bigint>();

  if (!open) return null;

  const items: SelectableToken[] =
    kind === 'token'
      ? (tokensQ.data ?? []).map((t) => ({
          symbol: t.symbol,
          coinType: t.coinType,
          decimals: t.decimals,
          priceUsd: t.priceUsd,
        }))
      : (vaultsQ.data ?? []).map((v) => ({
          symbol: v.symbol,
          coinType: v.samCoinType,
          decimals: v.decimals,
          priceUsd: v.priceUsd,
          apr: v.apy.current,
          isSmart: true,
        }));

  const balOf = (t: SelectableToken) =>
    fromBaseUnits(balanceByType.get(normalizeStructTag(t.coinType)) ?? 0n, t.decimals);

  const filtered = items.filter((t) => t.symbol.toLowerCase().includes(q.toLowerCase()));
  const quick = items.slice(0, 3);
  const title = kind === 'token' ? 'SELECT A TOKEN' : 'SELECT A SMART TOKEN';

  // Portal to <body> so the overlay is positioned against the viewport, not a transformed ancestor
  // (the page's `.reveal` animation wrapper would otherwise capture `position: fixed`).
  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-[#080808]/60 px-4 py-20 sm:pt-[92px]"
      onClick={onClose}
    >
      <div
        className="flex max-h-[calc(100vh-120px)] w-[480px] max-w-full flex-col border-b-[8px] border-[var(--color-surface-3)] bg-[var(--color-surface)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* top section (heading + search + chips) on the secondary surface */}
        <div className="flex shrink-0 flex-col gap-5 bg-[var(--color-surface-2)] px-5 pb-6 pt-5">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold tracking-wider">{title}</h2>
            <button
              onClick={onClose}
              aria-label="Close"
              className="text-lg leading-none text-[var(--color-muted)] transition-colors hover:text-[var(--color-fg)]"
            >
              ✕
            </button>
          </div>

          {/* search */}
          <div className="flex items-center gap-2 bg-[var(--color-surface)] px-2.5 py-3">
            <Search className="h-5 w-5 text-[var(--color-muted)]" />
            <input
              autoFocus
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search Token"
              className="w-full bg-transparent text-sm outline-none placeholder:text-[var(--color-muted)]"
            />
          </div>

          {/* quick-select chips */}
          {quick.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {quick.map((t) => (
                <button
                  key={t.symbol + t.coinType}
                  onClick={() => onSelect(t)}
                  className="flex h-12 items-center gap-2 bg-[var(--color-surface)] px-3 transition-colors hover:bg-[var(--color-surface-3)]"
                >
                  <TokenIcon symbol={t.symbol} className="h-8 w-8" />
                  <span className="text-base font-medium">{t.symbol}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* token list: separate cards with 8px gaps on the primary surface */}
        <div className="flex flex-col gap-2 overflow-y-auto p-5">
          {filtered.map((t) => {
            const bal = balOf(t);
            return (
              <button
                key={t.symbol + t.coinType}
                onClick={() => onSelect(t)}
                className="flex w-full items-center justify-between bg-[var(--color-surface-2)] px-5 py-4 text-left transition-colors hover:bg-[var(--color-surface-3)]"
              >
                <div className="flex items-center gap-2">
                  <TokenIcon symbol={t.symbol} className="h-10 w-10" />
                  <div className="flex flex-col gap-1">
                    <div className="flex items-center gap-1 text-sm font-medium">
                      {t.symbol}
                      <Check className="h-4 w-4 text-[#4da2ff]" />
                      {t.apr != null && (
                        <span className="ml-1 text-[11px] text-[var(--color-accent)]">{fmtPct(t.apr)} APY</span>
                      )}
                    </div>
                    <div className="text-xs text-[var(--color-muted)]">{shortAddr(t.coinType)}</div>
                  </div>
                </div>
                <div className="flex flex-col items-end gap-1 text-right">
                  <div className="text-sm font-medium">{fmtAmount(bal)}</div>
                  <div className="text-xs text-[var(--color-muted)]">{fmtUsd(bal * t.priceUsd)}</div>
                </div>
              </button>
            );
          })}
          {!filtered.length && (
            <div className="px-5 py-10 text-center text-sm text-[var(--color-muted)]">
              {tokensQ.isLoading || vaultsQ.isLoading ? 'Loading…' : 'No tokens found.'}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
