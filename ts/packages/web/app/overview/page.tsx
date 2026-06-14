'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import clsx from 'clsx';
import { useQueries } from '@tanstack/react-query';
import { Area, AreaChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Header } from '@/components/Header';
import { Backdrop } from '@/components/Backdrop';
import { SectionCard } from '@/components/Charts';
import { CloverCluster } from '@/components/CloverCluster';
import { TokenIcon } from '@/components/TokenIcon';
import { ProtocolIcon } from '@/components/protocols';
import { CountUp } from '@/components/CountUp';
import { Skeleton } from '@/components/Skeleton';
import { Reveal } from '@/components/Reveal';
import { ArrowDown, ArrowsLeftRight, Clover } from '@/components/icons';
import { useVaults } from '@/lib/hooks';
import { api } from '@/lib/api';
import type { ActivityEvent, HistoryPoint, Vault } from '@/lib/api';
import { fmtAmount, fmtCompactUsd, fmtPct, fromBaseUnits, shortAddr, timeAgo } from '@/lib/format';

/** Per-vault series tints — greens/teals/limes that stay inside the brand family. */
const VAULT_PALETTE = ['#86efac', '#22d3ee', '#a3e635', '#34d399', '#5eead4', '#bef264'];
/** Per-protocol colours, shared with the Allocations page so the brand reads consistently. */
const PROTOCOL_COLOR: Record<string, string> = { scallop: '#34d399', suilend: '#60a5fa', navi: '#c084fc' };
const PROTOCOL_NAME: Record<string, string> = { scallop: 'Scallop', suilend: 'Suilend', navi: 'NAVI' };

const RANGES = [
  { key: '24h', label: '24H' },
  { key: '1w', label: '1W' },
  { key: '1m', label: '1M' },
  { key: 'all', label: 'ALL' },
];

const DAY_MS = 86_400_000;
const underlyingOf = (v: Vault) => v.symbol.replace(/^sam/i, '') || v.symbol;
const underlyingUsd = (v: Vault) => (v.sharePrice > 0 ? v.priceUsd / v.sharePrice : 0);

export default function OverviewPage() {
  const { data: vaults, isError } = useVaults();
  const list = useMemo(() => vaults ?? [], [vaults]);
  const [range, setRange] = useState('1w');

  // Per-vault history + recent activity, fanned out across however many vaults exist.
  const histResults = useQueries({
    queries: list.map((v) => ({ queryKey: ['history', v.id, range], queryFn: () => api.history(v.id, range) })),
  });
  const actResults = useQueries({
    queries: list.map((v) => ({
      queryKey: ['activity', v.id, 50],
      queryFn: () => api.activity(v.id, 50),
      refetchInterval: 20_000,
    })),
  });

  // ── aggregate headline figures ──────────────────────────────────────
  const totalTvl = list.reduce((a, v) => a + v.tvlUsd, 0);
  const blendedApy = totalTvl > 0 ? list.reduce((a, v) => a + v.apy.current * v.tvlUsd, 0) / totalTvl : 0;
  const holders = list.reduce((a, v) => a + (v.holders ?? 0), 0);
  const yieldSourceCount = new Set(list.flatMap((v) => v.yieldSources)).size;

  const groups = useMemo(() => protocolGroups(list), [list]);
  const deployedUsd = groups.reduce((a, g) => a + g.usd, 0);

  // 24h flow (deposits + withdrawals) priced in USD from the recent on-chain feed.
  const volume24h = useMemo(() => {
    const cutoff = Date.now() - DAY_MS;
    let usd = 0;
    list.forEach((v, i) => {
      const px = underlyingUsd(v);
      for (const e of actResults[i]?.data ?? []) {
        if (e.ts < cutoff) continue;
        if (e.kind === 'deposit' || e.kind === 'withdraw') usd += fromBaseUnits(e.coinInAmount, v.decimals) * px;
      }
    });
    return usd;
  }, [list, actResults]);

  // ── stacked TVL series (forward-filled across the union of timestamps) ─
  const series = useMemo(() => {
    const histById: Record<string, HistoryPoint[]> = {};
    list.forEach((v, i) => (histById[v.id] = histResults[i]?.data ?? []));
    return mergeTvl(list, histById);
  }, [list, histResults]);
  const seriesDelta = pctChange(series.map((r) => r.total));

  // ── top performers + merged live feed ───────────────────────────────
  const leaders = [...list].sort((a, b) => b.apy.current - a.apy.current);
  const topApy = leaders[0]?.apy.current ?? 0;

  const feed = useMemo(() => {
    const all: { e: ActivityEvent; v: Vault }[] = [];
    list.forEach((v, i) => {
      for (const e of actResults[i]?.data ?? []) all.push({ e, v });
    });
    return all.sort((a, b) => b.e.ts - a.e.ts).slice(0, 16);
  }, [list, actResults]);

  const loading = !vaults;

  return (
    <main className="relative min-h-screen">
      <Backdrop variant="hero" />
      <Header />

      {isError && (
        <div className="border-y border-[var(--color-down)]/30 bg-[var(--color-down)]/10 px-6 py-2 text-center text-xs text-[var(--color-down)]">
          Live data is temporarily unavailable — figures may be outdated. Please refresh in a moment.
        </div>
      )}

      <section className="mx-auto max-w-7xl px-6 sm:px-10 pt-14 sm:pt-20 pb-24">
        {/* ── hero: the whole network at a glance ─────────────────────── */}
        <div className="flex items-start justify-between gap-10">
          <div className="min-w-0">
            <span className="reveal inline-flex items-center gap-2.5 text-[11px] tracking-[0.35em] text-[var(--color-accent)]" style={{ animationDelay: '40ms' }}>
              <span className="relative flex h-2 w-2">
                <span className="pulse-dot absolute inline-flex h-full w-full rounded-full bg-[var(--color-accent)]" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-[var(--color-accent)]" />
              </span>
              LIVE · SUI MAINNET
            </span>

            <p className="reveal mt-7 text-[11px] tracking-[0.2em] text-[var(--color-muted)]" style={{ animationDelay: '90ms' }}>
              TOTAL VALUE ORCHESTRATED
            </p>
            <div className="reveal flex items-end gap-3" style={{ animationDelay: '120ms' }}>
              <h1 className="mt-1 flex items-baseline font-bold leading-none tracking-tight tabular-nums">
                <span className="mr-1 text-2xl sm:text-4xl text-[var(--color-accent)]">$</span>
                {loading ? (
                  <Skeleton className="h-14 w-72 sm:h-20" />
                ) : (
                  <CountUp value={totalTvl} decimals={2} className="text-5xl sm:text-7xl" />
                )}
              </h1>
              {!loading && series.length >= 2 && seriesDelta != null && (
                <span
                  className={clsx(
                    'mb-2 rounded px-2 py-1 text-xs font-medium',
                    seriesDelta >= 0
                      ? 'bg-[var(--color-up)]/10 text-[var(--color-up)]'
                      : 'bg-[var(--color-down)]/10 text-[var(--color-down)]',
                  )}
                >
                  {seriesDelta >= 0 ? '▲' : '▼'} {Math.abs(seriesDelta).toFixed(2)}%
                </span>
              )}
            </div>

            {/* hero sparkline drawn from the aggregate series */}
            <div className="reveal mt-5 h-12 max-w-md" style={{ animationDelay: '160ms' }}>
              {series.length >= 2 && (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={series} margin={{ top: 2, right: 0, left: 0, bottom: 0 }}>
                    <defs>
                      <linearGradient id="spark" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#86efac" stopOpacity={0.35} />
                        <stop offset="100%" stopColor="#86efac" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <Area type="monotone" dataKey="total" stroke="#86efac" strokeWidth={1.5} fill="url(#spark)" isAnimationActive={false} />
                  </AreaChart>
                </ResponsiveContainer>
              )}
            </div>

            <p className="reveal mt-5 max-w-md text-xs uppercase leading-relaxed tracking-wide text-[var(--color-muted)]" style={{ animationDelay: '210ms' }}>
              One liquidity engine routing capital across {list.length || '—'} smart{' '}
              {list.length === 1 ? 'asset' : 'assets'}, {groups.length || '—'} lending protocols and{' '}
              {yieldSourceCount || '—'} yield sources — rebalanced continuously toward the best risk-adjusted yield.
            </p>
          </div>

          <div className="reveal hidden lg:block shrink-0" style={{ animationDelay: '120ms' }}>
            <div className="float-slow">
              <CloverCluster width={440} />
            </div>
          </div>
        </div>

        {/* ── secondary stat ribbon ───────────────────────────────────── */}
        <div className="reveal mt-12 grid grid-cols-2 gap-px overflow-hidden rounded-xl glass sm:grid-cols-5" style={{ animationDelay: '260ms' }}>
          <Stat label="BLENDED APY" accent>
            {loading ? <Dash /> : <CountUp value={blendedApy * 100} suffix="%" decimals={2} />}
          </Stat>
          <Stat label="24H VOLUME">
            {loading ? <Dash /> : <>{fmtCompactUsd(volume24h)}</>}
          </Stat>
          <Stat label="SMART ASSETS">{loading ? <Dash /> : <CountUp value={list.length} decimals={0} />}</Stat>
          <Stat label="PROTOCOLS">{loading ? <Dash /> : <CountUp value={groups.length} decimals={0} />}</Stat>
          <Stat label={holders > 0 ? 'HOLDERS' : 'YIELD SOURCES'} className="col-span-2 sm:col-span-1">
            {loading ? <Dash /> : <CountUp value={holders > 0 ? holders : yieldSourceCount} decimals={0} />}
          </Stat>
        </div>

        {/* ── capital deployed over time ──────────────────────────────── */}
        <div className="reveal mt-8" style={{ animationDelay: '300ms' }}>
          <SectionCard
            title="CAPITAL DEPLOYED"
            action={
              <div className="flex gap-1 text-[11px]">
                {RANGES.map((r) => (
                  <button
                    key={r.key}
                    onClick={() => setRange(r.key)}
                    className={clsx(
                      'rounded px-2.5 py-1 transition-colors',
                      range === r.key ? 'bg-[var(--color-surface-3)] text-[var(--color-fg)]' : 'text-[var(--color-muted)] hover:text-[var(--color-fg)]',
                    )}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
            }
          >
            <NetworkChart series={series} vaults={list} />
          </SectionCard>
        </div>

        {/* ── distribution + leaderboard ──────────────────────────────── */}
        <div className="mt-8 grid grid-cols-1 gap-8 lg:grid-cols-2">
          <Reveal>
            <SectionCard title="PROTOCOL DISTRIBUTION">
              {loading ? (
                <div className="space-y-3 p-5">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-9 rounded" />)}</div>
              ) : groups.length === 0 ? (
                <Empty>No capital deployed yet.</Empty>
              ) : (
                <div className="p-5">
                  <div className="flex h-3 w-full overflow-hidden rounded-full bg-[var(--color-surface-2)]">
                    {groups.map((g) => (
                      <div
                        key={g.kind}
                        title={`${PROTOCOL_NAME[g.kind] ?? g.kind} · ${fmtPct(g.usd / deployedUsd, 1)}`}
                        style={{ width: `${(g.usd / deployedUsd) * 100}%`, background: PROTOCOL_COLOR[g.kind] ?? '#7c7c7c' }}
                        className="h-full transition-[width] duration-500 first:rounded-l-full last:rounded-r-full"
                      />
                    ))}
                  </div>
                  <ul className="mt-5 space-y-4">
                    {groups.map((g) => (
                      <li key={g.kind}>
                        <div className="flex items-center gap-2.5">
                          <ProtocolIcon name={g.kind} className="h-6 w-6" />
                          <span className="text-sm font-medium">{PROTOCOL_NAME[g.kind] ?? g.kind}</span>
                          <span className="text-xs text-[var(--color-accent)]">{fmtPct(g.apr)}</span>
                          <span className="ml-auto text-sm tabular-nums">{fmtCompactUsd(g.usd)}</span>
                          <span className="w-12 text-right text-xs tabular-nums text-[var(--color-muted)]">
                            {fmtPct(g.usd / deployedUsd, 0)}
                          </span>
                        </div>
                        <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-[var(--color-surface-2)]">
                          <div className="h-full rounded-full" style={{ width: `${(g.usd / deployedUsd) * 100}%`, background: PROTOCOL_COLOR[g.kind] ?? '#7c7c7c' }} />
                        </div>
                      </li>
                    ))}
                  </ul>
                  <Link href="/info" className="mt-5 inline-block text-xs text-[var(--color-accent)] hover:opacity-80">
                    Full allocation breakdown →
                  </Link>
                </div>
              )}
            </SectionCard>
          </Reveal>

          <Reveal delay={80}>
            <SectionCard title="TOP PERFORMERS">
              {loading ? (
                <div className="space-y-3 p-5">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-12 rounded" />)}</div>
              ) : leaders.length === 0 ? (
                <Empty>No vaults yet.</Empty>
              ) : (
                <ul className="divide-y divide-[var(--color-border)]">
                  {leaders.map((v, i) => (
                    <li key={v.id}>
                      <Link href={`/vaults/${v.id}`} className="group flex items-center gap-3 px-5 py-3.5 transition-colors hover:bg-[var(--color-surface-2)]/50">
                        <span className="w-4 text-center text-xs tabular-nums text-[var(--color-faint)]">{i + 1}</span>
                        <TokenIcon symbol={v.symbol} className="h-8 w-8 shrink-0" />
                        <div className="min-w-0 flex-1">
                          <div className="font-medium group-hover:text-[var(--color-accent)] transition-colors">{v.symbol}</div>
                          <div className="mt-1 h-1 w-full max-w-[120px] overflow-hidden rounded-full bg-[var(--color-surface-2)]">
                            <div className="h-full rounded-full bg-[var(--color-accent)]" style={{ width: `${topApy > 0 ? (v.apy.current / topApy) * 100 : 0}%` }} />
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="text-sm font-semibold text-[var(--color-up)] tabular-nums">{fmtPct(v.apy.current)}</div>
                          <div className="text-xs text-[var(--color-muted)] tabular-nums">{fmtCompactUsd(v.tvlUsd)}</div>
                        </div>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </SectionCard>
          </Reveal>
        </div>

        {/* ── live cross-vault activity ───────────────────────────────── */}
        <div className="mt-8">
          <Reveal>
            <SectionCard title="LIVE NETWORK ACTIVITY">
              {loading ? (
                <div className="space-y-3 p-5">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-10 rounded" />)}</div>
              ) : feed.length === 0 ? (
                <Empty>No activity yet.</Empty>
              ) : (
                <ul className="max-h-[28rem] divide-y divide-[var(--color-border)] overflow-y-auto activity-scroll">
                  {feed.map(({ e, v }) => <FeedRow key={e.id} e={e} v={v} />)}
                </ul>
              )}
            </SectionCard>
          </Reveal>
        </div>
      </section>
    </main>
  );
}

/* ── chart ─────────────────────────────────────────────────────────── */

function NetworkChart({ series, vaults }: { series: TvlRow[]; vaults: Vault[] }) {
  if (series.length < 2) {
    return (
      <div className="flex h-[300px] items-center justify-center px-5 text-center text-xs text-[var(--color-muted)]">
        Collecting data… the indexer builds network history as it runs.
      </div>
    );
  }
  const colorOf = (id: string) => VAULT_PALETTE[vaults.findIndex((v) => v.id === id) % VAULT_PALETTE.length]!;
  const nameOf = (id: string) => vaults.find((v) => v.id === id)?.symbol ?? id;
  const span = series[series.length - 1]!.ts - series[0]!.ts;
  const tickFmt = (ts: number) =>
    span < 36 * 3600e3
      ? new Date(ts).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false })
      : new Date(ts).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

  return (
    <div className="h-[300px] px-2 pb-2 pt-4">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={series} margin={{ top: 6, right: 16, left: 4, bottom: 0 }}>
          <defs>
            {vaults.map((v) => (
              <linearGradient key={v.id} id={`fill-${v.id}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={colorOf(v.id)} stopOpacity={0.5} />
                <stop offset="100%" stopColor={colorOf(v.id)} stopOpacity={0.04} />
              </linearGradient>
            ))}
          </defs>
          <XAxis dataKey="ts" tickFormatter={tickFmt} tick={{ fill: '#7c7c7c', fontSize: 11 }} axisLine={false} tickLine={false} minTickGap={50} />
          <YAxis
            orientation="right"
            tick={{ fill: '#7c7c7c', fontSize: 11 }}
            axisLine={false}
            tickLine={false}
            width={64}
            tickFormatter={(v) => fmtCompactUsd(Number(v))}
          />
          <Tooltip
            cursor={{ stroke: '#303030' }}
            content={({ active, payload, label }) => {
              if (!active || !payload?.length) return null;
              const total = payload.reduce((a, p) => a + (Number(p.value) || 0), 0);
              return (
                <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-2.5 text-xs shadow-xl">
                  <div className="mb-1.5 text-[var(--color-muted)]">{new Date(label as number).toLocaleString()}</div>
                  {payload.map((p) => (
                    <div key={String(p.dataKey)} className="flex items-center justify-between gap-5">
                      <span className="flex items-center gap-1.5">
                        <span className="h-2 w-2 rounded-full" style={{ background: colorOf(String(p.dataKey)) }} />
                        {nameOf(String(p.dataKey))}
                      </span>
                      <span className="tabular-nums">{fmtCompactUsd(Number(p.value))}</span>
                    </div>
                  ))}
                  <div className="mt-1.5 flex items-center justify-between gap-5 border-t border-[var(--color-border)] pt-1.5 font-semibold">
                    <span>Total</span>
                    <span className="tabular-nums">{fmtCompactUsd(total)}</span>
                  </div>
                </div>
              );
            }}
          />
          {vaults.map((v) => (
            <Area
              key={v.id}
              type="monotone"
              dataKey={v.id}
              stackId="tvl"
              stroke={colorOf(v.id)}
              strokeWidth={1.5}
              fill={`url(#fill-${v.id})`}
              isAnimationActive={false}
            />
          ))}
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

/* ── small building blocks ─────────────────────────────────────────── */

function Stat({ label, accent, className, children }: { label: string; accent?: boolean; className?: string; children: React.ReactNode }) {
  return (
    <div className={clsx('bg-[var(--color-surface)]/60 px-5 py-4', className)}>
      <div className="text-[10px] tracking-[0.15em] text-[var(--color-muted)]">{label}</div>
      <div className={clsx('mt-1.5 text-xl font-semibold tabular-nums', accent && 'text-[var(--color-accent)]')}>{children}</div>
    </div>
  );
}

function Dash() {
  return <span className="text-[var(--color-faint)]">—</span>;
}

function Empty({ children }: { children: React.ReactNode }) {
  return <div className="px-5 py-10 text-center text-sm text-[var(--color-muted)]">{children}</div>;
}

const FEED_KIND = {
  deposit: { label: 'Deposit', sign: '+', cls: 'text-[var(--color-accent)]', Icon: ArrowDown, iconCls: 'text-[var(--color-accent)]', rotate: false },
  withdraw: { label: 'Withdraw', sign: '−', cls: 'text-[var(--color-fg)]', Icon: ArrowDown, iconCls: 'text-[var(--color-muted)]', rotate: true },
  earnings: { label: 'Harvest', sign: '+', cls: 'text-[var(--color-accent)]', Icon: Clover, iconCls: '', rotate: false },
  rebalance: { label: 'Rebalance', sign: '', cls: 'text-[var(--color-muted)]', Icon: ArrowsLeftRight, iconCls: 'text-[var(--color-muted)]', rotate: false },
} as const;

function FeedRow({ e, v }: { e: ActivityEvent; v: Vault }) {
  const meta = FEED_KIND[e.kind] ?? FEED_KIND.rebalance;
  const amount = fromBaseUnits(e.coinInAmount, v.decimals);
  return (
    <li className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
      <div className="flex min-w-0 items-center gap-3">
        <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-[var(--color-surface-2)]" aria-hidden>
          <meta.Icon className={clsx('h-3.5 w-3.5', meta.iconCls, meta.rotate && 'rotate-180')} />
        </span>
        <TokenIcon symbol={v.symbol} className="h-7 w-7 shrink-0" />
        <div className="min-w-0">
          <div className="font-medium">
            {meta.label} <span className="text-[var(--color-muted)]">· {v.symbol}</span>
          </div>
          <div className="truncate text-xs text-[var(--color-muted)]">
            {e.sender ? shortAddr(e.sender) : 'protocol'} · {timeAgo(e.ts)} ago
          </div>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-3 text-right">
        {e.kind !== 'rebalance' && (
          <span className={clsx('tabular-nums', meta.cls)}>
            {meta.sign}
            {fmtAmount(amount)} {underlyingOf(v)}
          </span>
        )}
        <a
          href={`https://suivision.xyz/txblock/${e.txDigest}`}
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

/* ── data shaping ──────────────────────────────────────────────────── */

interface ProtocolGroup {
  kind: string;
  usd: number;
  apr: number;
}

/** Sum every vault's allocations into per-protocol USD + TVL-weighted APR. */
function protocolGroups(vaults: Vault[]): ProtocolGroup[] {
  const map = new Map<string, { usd: number; wApr: number }>();
  for (const v of vaults) {
    const px = underlyingUsd(v);
    for (const a of v.allocations) {
      const usd = fromBaseUnits(a.amount, v.decimals) * px;
      if (usd <= 0.01) continue;
      const g = map.get(a.protocolKind) ?? { usd: 0, wApr: 0 };
      g.usd += usd;
      g.wApr += a.apr * usd;
      map.set(a.protocolKind, g);
    }
  }
  return [...map.entries()]
    .map(([kind, g]) => ({ kind, usd: g.usd, apr: g.usd > 0 ? g.wApr / g.usd : 0 }))
    .sort((a, b) => b.usd - a.usd);
}

type TvlRow = { ts: number; total: number } & Record<string, number>;

/**
 * Build a stacked-TVL series. Different vaults report history on their own cadence, so we walk the
 * union of timestamps and forward-fill each vault's last known TVL (0 before its first point) — that
 * keeps the stack continuous instead of dropping to zero on missing samples.
 */
function mergeTvl(vaults: Vault[], histById: Record<string, HistoryPoint[]>): TvlRow[] {
  const tsSet = new Set<number>();
  for (const v of vaults) for (const p of histById[v.id] ?? []) tsSet.add(p.ts);
  const times = [...tsSet].sort((a, b) => a - b);
  if (times.length < 2) return [];

  const cursor: Record<string, number> = {};
  const last: Record<string, number> = {};
  for (const v of vaults) {
    cursor[v.id] = 0;
    last[v.id] = 0;
  }

  return times.map((ts) => {
    const row = { ts, total: 0 } as TvlRow;
    for (const v of vaults) {
      const arr = histById[v.id] ?? [];
      while (cursor[v.id]! < arr.length && arr[cursor[v.id]!]!.ts <= ts) {
        last[v.id] = arr[cursor[v.id]!]!.tvlUsd;
        cursor[v.id]!++;
      }
      row[v.id] = last[v.id]!;
      row.total += last[v.id]!;
    }
    return row;
  });
}

/** First→last percentage change of a numeric series, or null if undefined. */
function pctChange(values: number[]): number | null {
  if (values.length < 2) return null;
  const first = values[0]!;
  const last = values[values.length - 1]!;
  if (!first) return null;
  return ((last - first) / first) * 100;
}
