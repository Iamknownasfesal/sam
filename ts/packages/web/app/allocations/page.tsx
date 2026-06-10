'use client';

import Link from 'next/link';
import clsx from 'clsx';
import { Header } from '@/components/Header';
import { Backdrop } from '@/components/Backdrop';
import { SectionCard } from '@/components/Charts';
import { ProtocolIcon } from '@/components/protocols';
import { TokenIcon } from '@/components/TokenIcon';
import { Skeleton } from '@/components/Skeleton';
import { useVaults } from '@/lib/hooks';
import { fmtCompactUsd, fmtUsd, fmtPct, fromBaseUnits } from '@/lib/format';
import type { Allocation, Vault } from '@/lib/api';

/** Bar/legend colour per base protocol. */
const COLOR: Record<string, string> = {
  scallop: '#34d399',
  suilend: '#60a5fa',
  navi: '#c084fc',
  current: '#38bdf8',
};
const colorOf = (kind: string) => COLOR[kind] ?? '#7c7c7c';

const underlyingSymbol = (v: Vault) => v.symbol.replace(/^sam/i, '') || v.symbol;

interface Position {
  key: string;
  vault: Vault;
  kind: string; // protocolKind: scallop | suilend | navi | current
  label: string; // pool/market label, e.g. 'Suilend (Ember)'
  usd: number;
  apr: number;
  rewards: string[];
}

interface ProtocolGroup {
  kind: string;
  label: string;
  usd: number;
  apr: number; // TVL-weighted
  positions: Position[];
}

function buildPositions(vaults: Vault[]): Position[] {
  const out: Position[] = [];
  for (const v of vaults) {
    const underlyingUsd = v.tvl > 0 ? v.tvlUsd / v.tvl : 0;
    for (const a of v.allocations as Allocation[]) {
      const usd = fromBaseUnits(a.amount, v.decimals) * underlyingUsd;
      if (usd <= 0.01) continue;
      out.push({
        key: `${v.id}:${a.protocol}`,
        vault: v,
        kind: a.protocolKind,
        label: a.label ?? a.protocol,
        usd,
        apr: a.apr,
        rewards: a.rewards ?? [],
      });
    }
  }
  return out.sort((a, b) => b.usd - a.usd);
}

const PROTOCOL_NAME: Record<string, string> = {
  scallop: 'Scallop',
  suilend: 'Suilend',
  navi: 'NAVI',
  current: 'Current',
};

function groupByProtocol(positions: Position[]): ProtocolGroup[] {
  const map = new Map<string, Position[]>();
  for (const p of positions) (map.get(p.kind) ?? map.set(p.kind, []).get(p.kind)!).push(p);
  const groups: ProtocolGroup[] = [];
  for (const [kind, ps] of map) {
    const usd = ps.reduce((s, p) => s + p.usd, 0);
    const apr = usd > 0 ? ps.reduce((s, p) => s + p.apr * p.usd, 0) / usd : 0;
    groups.push({ kind, label: PROTOCOL_NAME[kind] ?? kind, usd, apr, positions: ps });
  }
  return groups.sort((a, b) => b.usd - a.usd);
}

export default function AllocationsPage() {
  const { data: vaults, isLoading } = useVaults();
  const positions = buildPositions(vaults ?? []);
  const groups = groupByProtocol(positions);
  const totalUsd = positions.reduce((s, p) => s + p.usd, 0);
  const blendedApr = totalUsd > 0 ? positions.reduce((s, p) => s + p.apr * p.usd, 0) / totalUsd : 0;
  const pct = (usd: number) => (totalUsd > 0 ? usd / totalUsd : 0);

  return (
    <main className="relative min-h-screen">
      <Backdrop />
      <Header />
      <section className="max-w-7xl mx-auto px-6 sm:px-10 py-12">
        {/* hero */}
        <div className="reveal" style={{ animationDelay: '40ms' }}>
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight">ALLOCATIONS</h1>
          <p className="mt-3 max-w-xl text-sm leading-relaxed text-[var(--color-muted)]">
            Live breakdown of where every vault's capital is deployed — which lending protocol, which pool,
            and how much. SAM continuously rebalances toward the best risk-adjusted yield.
          </p>
        </div>

        {/* top stats */}
        <div className="reveal mt-8 grid grid-cols-2 sm:grid-cols-4 gap-px bg-[var(--color-border)] rounded-xl overflow-hidden glass" style={{ animationDelay: '90ms' }}>
          <HeroStat label="TOTAL DEPLOYED" value={isLoading ? '—' : fmtCompactUsd(totalUsd)} />
          <HeroStat label="BLENDED APY" value={isLoading ? '—' : fmtPct(blendedApr)} accent />
          <HeroStat label="PROTOCOLS" value={isLoading ? '—' : String(groups.length)} />
          <HeroStat label="POSITIONS" value={isLoading ? '—' : String(positions.length)} />
        </div>

        {/* stacked allocation bar */}
        {!isLoading && totalUsd > 0 && (
          <div className="reveal mt-8" style={{ animationDelay: '140ms' }}>
            <div className="flex h-3 w-full overflow-hidden rounded-full bg-[var(--color-surface-2)]">
              {groups.map((g) => (
                <div
                  key={g.kind}
                  title={`${g.label} · ${fmtPct(pct(g.usd), 1)}`}
                  style={{ width: `${pct(g.usd) * 100}%`, background: colorOf(g.kind) }}
                  className="h-full first:rounded-l-full last:rounded-r-full transition-[width] duration-500"
                />
              ))}
            </div>
            <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2">
              {groups.map((g) => (
                <div key={g.kind} className="flex items-center gap-2 text-xs">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ background: colorOf(g.kind) }} />
                  <span className="font-medium">{g.label}</span>
                  <span className="text-[var(--color-muted)]">{fmtPct(pct(g.usd), 1)}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* protocol summary cards */}
        <div className="reveal mt-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4" style={{ animationDelay: '190ms' }}>
          {isLoading
            ? Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-32 rounded-xl" />)
            : groups.map((g) => (
                <div key={g.kind} className="glass glass-hover rounded-xl p-5">
                  <div className="flex items-center gap-2.5">
                    <ProtocolIcon name={g.kind} className="h-7 w-7" />
                    <span className="font-semibold">{g.label}</span>
                    <span className="ml-auto text-xs text-[var(--color-accent)]">{fmtPct(pct(g.usd), 1)}</span>
                  </div>
                  <div className="mt-4 text-2xl font-semibold">{fmtCompactUsd(g.usd)}</div>
                  <div className="mt-1 flex items-center justify-between text-xs text-[var(--color-muted)]">
                    <span>{g.positions.length} pool{g.positions.length === 1 ? '' : 's'}</span>
                    <span className="text-[var(--color-accent)]">{fmtPct(g.apr)} APY</span>
                  </div>
                  <div className="mt-3 h-1 w-full overflow-hidden rounded-full bg-[var(--color-surface-2)]">
                    <div className="h-full rounded-full" style={{ width: `${pct(g.usd) * 100}%`, background: colorOf(g.kind) }} />
                  </div>
                </div>
              ))}
        </div>

        {/* detailed positions, grouped by protocol */}
        <div className="reveal mt-12" style={{ animationDelay: '240ms' }}>
          <SectionCard title="ALL POSITIONS">
            <div className="hidden sm:grid grid-cols-[1.8fr_0.9fr_1fr_0.7fr_0.8fr_1fr] gap-3 px-5 py-3 text-[11px] tracking-wider text-[var(--color-faint)] border-b border-[var(--color-border)]">
              <span>POOL</span>
              <span>VAULT</span>
              <span className="text-right">TVL</span>
              <span className="text-right">SHARE</span>
              <span className="text-right">APY</span>
              <span className="text-right">REWARDS</span>
            </div>
            {isLoading
              ? <div className="p-5 space-y-3">{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-8 rounded" />)}</div>
              : groups.map((g) => (
                  <div key={g.kind}>
                    <div className="flex items-center gap-2 px-5 py-2.5 bg-[var(--color-surface-2)]/40 border-b border-[var(--color-border)]">
                      <span className="h-2 w-2 rounded-full" style={{ background: colorOf(g.kind) }} />
                      <span className="text-xs font-semibold tracking-wide">{g.label}</span>
                      <span className="text-xs text-[var(--color-muted)]">{fmtCompactUsd(g.usd)}</span>
                      <span className="ml-auto text-xs text-[var(--color-faint)]">{fmtPct(pct(g.usd), 1)} of total</span>
                    </div>
                    {g.positions.map((p) => (
                      <PositionRow key={p.key} p={p} share={pct(p.usd)} />
                    ))}
                  </div>
                ))}
          </SectionCard>
          <p className="mt-4 px-1 text-xs leading-relaxed text-[var(--color-faint)]">
            Exposure to any single protocol is capped by design; capital is spread across multiple lending
            markets and rebalanced toward the highest risk-adjusted APY. Reward emissions are auto-harvested
            and compounded into the underlying.
          </p>
        </div>
      </section>
    </main>
  );
}

function HeroStat({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="bg-[var(--color-surface)] px-5 py-5">
      <div className="text-[11px] tracking-wider text-[var(--color-muted)]">{label}</div>
      <div className={clsx('mt-2 text-2xl font-semibold', accent && 'text-[var(--color-accent)]')}>{value}</div>
    </div>
  );
}

function PositionRow({ p, share }: { p: Position; share: number }) {
  const apy = p.apr > 0 ? fmtPct(p.apr) : '—';
  return (
    <div className="bg-[var(--color-surface)] border-b border-[var(--color-border)] last:border-0">
      {/* mobile: list item with the pool + vault on the left, value + yield on the right */}
      <div className="flex sm:hidden items-center gap-3 px-5 py-3.5">
        <ProtocolIcon name={p.kind} className="h-8 w-8 shrink-0" />
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-medium">{p.label}</div>
          <div className="mt-1 flex items-center gap-1.5">
            <TokenIcon symbol={p.vault.symbol} className="h-3.5 w-3.5" />
            <span className="text-xs text-[var(--color-muted)]">{p.vault.symbol}</span>
            {p.rewards.map((r) => (
              <TokenIcon key={r} symbol={r} className="h-3.5 w-3.5" />
            ))}
          </div>
        </div>
        <div className="shrink-0 text-right">
          <div className="text-sm font-medium tabular-nums">{fmtUsd(p.usd)}</div>
          <div className="mt-1 text-xs tabular-nums">
            <span className="text-[var(--color-accent)]">{apy}</span>
            <span className="text-[var(--color-faint)]"> · {fmtPct(share, 1)}</span>
          </div>
        </div>
      </div>

      {/* desktop: full table grid */}
      <div className="hidden sm:grid grid-cols-[1.8fr_0.9fr_1fr_0.7fr_0.8fr_1fr] gap-3 px-5 py-3.5 items-center">
        <div className="flex items-center gap-2.5 min-w-0">
          <ProtocolIcon name={p.kind} className="h-6 w-6 shrink-0" />
          <span className="truncate text-sm font-medium">{p.label}</span>
        </div>
        <div className="flex items-center gap-1.5">
          <TokenIcon symbol={p.vault.symbol} className="h-4 w-4" />
          <span className="text-xs text-[var(--color-muted)]">{p.vault.symbol}</span>
        </div>
        <div className="text-right text-sm tabular-nums">{fmtUsd(p.usd)}</div>
        <div className="text-right text-xs text-[var(--color-muted)] tabular-nums">{fmtPct(share, 1)}</div>
        <div className="text-right text-sm text-[var(--color-accent)] tabular-nums">{apy}</div>
        <div className="flex justify-end gap-1">
          {p.rewards.length === 0 ? (
            <span className="text-xs text-[var(--color-faint)]">—</span>
          ) : (
            p.rewards.map((r) => (
              <span key={r} title={`${r} rewards harvested here`}>
                <TokenIcon symbol={r} className="h-4 w-4" />
              </span>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
