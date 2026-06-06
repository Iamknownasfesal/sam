'use client';

import { useMemo, useState } from 'react';
import clsx from 'clsx';
import { SectionCard } from '@/components/Charts';
import { ArrowDown, ArrowsLeftRight, Clover } from '@/components/icons';
import { useActivity } from '@/lib/hooks';
import { fromBaseUnits, fmtAmount, shortAddr, timeAgo } from '@/lib/format';
import type { ActivityEvent, Vault } from '@/lib/api';

type KindMeta = {
  label: string;
  sign: string;
  cls: string;
  Icon: ({ className }: { className?: string }) => React.ReactElement;
  rotate?: boolean;
  iconCls?: string;
};

const KIND: Record<string, KindMeta> = {
  deposit: { label: 'Deposit', sign: '+', cls: 'text-[var(--color-accent)]', Icon: ArrowDown, iconCls: 'text-[var(--color-accent)]' },
  withdraw: { label: 'Withdraw', sign: '−', cls: 'text-[var(--color-fg)]', Icon: ArrowDown, rotate: true, iconCls: 'text-[var(--color-muted)]' },
  earnings: { label: 'Harvest', sign: '+', cls: 'text-[var(--color-accent)]', Icon: Clover },
  rebalance: { label: 'Rebalance', sign: '', cls: 'text-[var(--color-muted)]', Icon: ArrowsLeftRight, iconCls: 'text-[var(--color-muted)]' },
};

const FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'deposit', label: 'Deposits' },
  { key: 'withdraw', label: 'Withdrawals' },
  { key: 'earnings', label: 'Harvests' },
  { key: 'rebalance', label: 'Rebalances' },
] as const;

type FilterKey = (typeof FILTERS)[number]['key'];

/** Recent on-chain vault activity (deposits, withdrawals, reward harvests, rebalances). */
export function Activity({ vault }: { vault: Vault }) {
  const { data, isLoading } = useActivity(vault.id, 50);
  const [filter, setFilter] = useState<FilterKey>('all');
  const underlying = vault.symbol.replace(/^sam/i, '') || vault.symbol;

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const e of data ?? []) c[e.kind] = (c[e.kind] ?? 0) + 1;
    return c;
  }, [data]);

  const rows = useMemo(
    () => (filter === 'all' ? (data ?? []) : (data ?? []).filter((e) => e.kind === filter)),
    [data, filter],
  );

  return (
    <SectionCard
      title="ACTIVITY"
      action={
        <div className="flex flex-wrap items-center justify-end gap-1">
          {FILTERS.map((f) => {
            const n = f.key === 'all' ? (data?.length ?? 0) : (counts[f.key] ?? 0);
            const active = filter === f.key;
            return (
              <button
                key={f.key}
                onClick={() => setFilter(f.key)}
                className={clsx(
                  'rounded-full px-2.5 py-1 text-[10px] tracking-wide transition-colors',
                  active
                    ? 'bg-[var(--color-accent)] text-[var(--color-accent-fg)]'
                    : 'text-[var(--color-muted)] hover:text-[var(--color-fg)] hover:bg-[var(--color-surface-2)]',
                )}
              >
                {f.label}
                {n > 0 && <span className={clsx('ml-1', !active && 'text-[var(--color-faint)]')}>{n}</span>}
              </button>
            );
          })}
        </div>
      }
    >
      {isLoading && !data ? (
        <div className="px-5 py-8 text-center text-xs text-[var(--color-muted)]">Loading activity…</div>
      ) : rows.length === 0 ? (
        <div className="px-5 py-8 text-center text-xs text-[var(--color-muted)]">
          {data && data.length > 0 ? `No ${filter === 'all' ? '' : filter} activity yet.` : 'No activity yet.'}
        </div>
      ) : (
        <>
          {/* Cap the feed height and scroll internally so a busy vault never grows the page forever. */}
          <ul className="max-h-[26rem] divide-y divide-[var(--color-border)] overflow-y-auto activity-scroll">
            {rows.map((e) => (
              <Row key={e.id} e={e} underlying={underlying} decimals={vault.decimals} />
            ))}
          </ul>
          <div className="border-t border-[var(--color-border)] px-5 py-2.5 text-center text-[10px] tracking-wide text-[var(--color-faint)]">
            SHOWING {rows.length} {rows.length === 1 ? 'EVENT' : 'EVENTS'}
          </div>
        </>
      )}
    </SectionCard>
  );
}

function Row({ e, underlying, decimals }: { e: ActivityEvent; underlying: string; decimals: number }) {
  const meta = KIND[e.kind] ?? KIND.rebalance!;
  const amount = fromBaseUnits(e.coinInAmount, decimals);
  const showAmount = e.kind !== 'rebalance';
  return (
    <li className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
      <div className="flex items-center gap-3 min-w-0">
        <span
          className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-[var(--color-surface-2)]"
          aria-hidden
        >
          <meta.Icon className={`h-3.5 w-3.5 ${meta.iconCls ?? ''}${meta.rotate ? ' rotate-180' : ''}`} />
        </span>
        <div className="min-w-0">
          <div className="font-medium">{meta.label}</div>
          <div className="text-xs text-[var(--color-muted)] truncate">
            {e.sender ? shortAddr(e.sender) : 'protocol'} · {timeAgo(e.ts)} ago
          </div>
        </div>
      </div>
      <div className="flex items-center gap-3 shrink-0 text-right">
        {showAmount && (
          <span className={meta.cls}>
            {meta.sign}
            {fmtAmount(amount)} {underlying}
          </span>
        )}
        <a
          href={`https://suiscan.xyz/mainnet/tx/${e.txDigest}`}
          target="_blank"
          rel="noopener noreferrer"
          className="text-xs text-[var(--color-muted)] hover:text-[var(--color-accent)]"
          title="View transaction"
        >
          ↗
        </a>
      </div>
    </li>
  );
}
