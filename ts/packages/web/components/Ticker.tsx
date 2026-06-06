'use client';

import { fmtPct, fmtCompactUsd } from '@/lib/format';
import type { Vault } from '@/lib/api';

/** A slow, terminal-style marquee of live vault stats — reinforces that yield is actively accruing. */
export function Ticker({ vaults }: { vaults?: Vault[] }) {
  if (!vaults || vaults.length === 0) return null;
  const items = [
    ...vaults.map((v) => `${v.symbol} ${fmtPct(v.apy.current)} APY`),
    'AUTO-COMPOUNDING',
    ...vaults.map((v) => `${v.symbol} TVL ${fmtCompactUsd(v.tvlUsd)}`),
    'NON-CUSTODIAL',
    'MULTI-PROTOCOL ROUTING',
  ];
  const line = items.join('   ◆   ');
  const Seg = ({ k }: { k: string }) => (
    <span key={k} className="px-3 inline-flex items-center gap-2">
      <span className="relative flex h-1.5 w-1.5 shrink-0">
        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[var(--color-accent)] opacity-60" />
        <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-[var(--color-accent)]" />
      </span>
      {line}
      {'   ◆   '}
    </span>
  );
  return (
    <div className="marquee-mask overflow-hidden border-y border-[var(--color-border)] py-2.5">
      <div className="marquee-track text-[11px] tracking-wider text-[var(--color-muted)]">
        <Seg k="a" />
        <Seg k="b" />
      </div>
    </div>
  );
}
