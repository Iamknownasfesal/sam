'use client';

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

/** Recent on-chain vault activity (deposits, withdrawals, reward harvests, rebalances). */
export function Activity({ vault }: { vault: Vault }) {
  const { data, isLoading } = useActivity(vault.id, 25);
  const underlying = vault.symbol.replace(/^sam/i, '') || vault.symbol;

  return (
    <SectionCard title="ACTIVITY">
      {isLoading && !data ? (
        <div className="px-5 py-8 text-center text-xs text-[var(--color-muted)]">Loading activity…</div>
      ) : !data || data.length === 0 ? (
        <div className="px-5 py-8 text-center text-xs text-[var(--color-muted)]">No activity yet.</div>
      ) : (
        <ul className="divide-y divide-[var(--color-border)]">
          {data.map((e) => (
            <Row key={e.id} e={e} underlying={underlying} decimals={vault.decimals} />
          ))}
        </ul>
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
