'use client';

import Link from 'next/link';
import clsx from 'clsx';
import { Header } from '@/components/Header';
import { Backdrop } from '@/components/Backdrop';
import { TokenIcon } from '@/components/TokenIcon';
import { YieldSources } from '@/components/protocols';
import { CloverCluster } from '@/components/CloverCluster';
import { useVaults, useHistory } from '@/lib/hooks';
import type { Vault } from '@/lib/api';
import { fmtAmount, fmtCompactUsd, fmtPct, fmtUsd } from '@/lib/format';

const COLS = 'grid-cols-[40px_1.7fr_1fr_1fr_0.9fr_0.9fr_0.9fr_1fr]';

export default function EarnPage() {
  const { data: vaults, isLoading, isError } = useVaults();

  return (
    <main className="relative min-h-screen">
      <Backdrop />
      <Header />
      <section className="max-w-7xl mx-auto px-6 sm:px-10 py-12">
        {/* hero */}
        <div className="flex items-start justify-between gap-8">
          <div className="max-w-xl">
            <h1
              className="reveal text-4xl sm:text-5xl font-bold leading-[1.05] tracking-tight"
              style={{ animationDelay: '40ms' }}
            >
              SMARTER LIQUIDITY.
              <br />
              HIGHER RETURNS.
              <br />
              <span className="text-[var(--color-accent)]">ZERO HASSLE.</span>
            </h1>
            <p
              className="reveal mt-6 max-w-md text-sm leading-relaxed text-[var(--color-muted)]"
              style={{ animationDelay: '120ms' }}
            >
              An intelligent liquidity engine that automatically allocates assets to the most profitable
              protocols, maximizing yield while preserving liquidity.
            </p>
          </div>
          <div className="reveal hidden md:block" style={{ animationDelay: '90ms' }}>
            <CloverCluster width={520} />
          </div>
        </div>

        {/* featured */}
        <h2 className="reveal mt-14 mb-4 text-sm font-bold tracking-[0.2em]" style={{ animationDelay: '180ms' }}>
          FEATURED
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {vaults?.map((v, i) => <FeatureCard key={v.id} v={v} delay={210 + i * 60} />)}
          {isLoading && <CardSkeleton />}
        </div>

        {/* all smart assets */}
        <h2 className="reveal mt-14 mb-4 text-sm font-bold tracking-[0.2em]" style={{ animationDelay: '340ms' }}>
          ALL SMART ASSETS
        </h2>
        <div className="reveal glass rounded-2xl overflow-hidden" style={{ animationDelay: '380ms' }}>
          <div className="overflow-x-auto">
            <div className="min-w-[940px]">
              <div className={clsx('grid items-center px-6 py-4 text-[11px] tracking-wider text-[var(--color-muted)]', COLS)}>
                <span>#</span>
                <span>LST TOKEN</span>
                <span>PRICE</span>
                <span>TVL</span>
                <span>EST. APY</span>
                <span>7D APY</span>
                <span>30D APY</span>
                <span className="text-right">YIELD SOURCES</span>
              </div>
              {vaults?.map((v, i) => <AssetRow key={v.id} v={v} i={i + 1} />)}
              {isLoading && <div className="px-6 py-8 text-[var(--color-muted)]">Loading…</div>}
              {isError && !isLoading && (
                <div className="px-6 py-8 text-sm text-[var(--color-down)]">
                  Couldn’t load vaults — the data service is temporarily unavailable. Please refresh in a moment.
                </div>
              )}
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}

function FeatureCard({ v, delay }: { v: Vault; delay: number }) {
  const { data: week } = useHistory(v.id, '1w');
  const change = tvlChange(week);
  return (
    <Link
      href={`/vaults/${v.id}`}
      className="reveal glass glass-hover rounded-2xl p-5"
      style={{ animationDelay: `${delay}ms` }}
    >
      <div className="flex items-center gap-3">
        <TokenIcon symbol={v.symbol} className="h-12 w-12" />
        <span className="text-lg font-semibold">{v.symbol}</span>
      </div>
      <div className="mt-7 flex items-end justify-between">
        <div>
          <div className="text-[10px] tracking-wider text-[var(--color-muted)]">TVL</div>
          <div className="mt-1.5 flex items-center gap-2">
            <span className="text-base font-semibold">{fmtCompactUsd(v.tvlUsd)}</span>
            {change != null && Math.abs(change) >= 0.05 && <ChangeBadge value={change} />}
          </div>
        </div>
        <div className="text-right">
          <div className="text-[10px] tracking-wider text-[var(--color-muted)]">APY</div>
          <div className="mt-1.5 text-xl font-bold text-[var(--color-up)]">{fmtPct(v.apy.current)}</div>
        </div>
      </div>
    </Link>
  );
}

function AssetRow({ v, i }: { v: Vault; i: number }) {
  const underlying = v.symbol.replace(/^sam/i, '') || v.symbol;
  return (
    <Link
      href={`/vaults/${v.id}`}
      className={clsx(
        'grid items-center px-6 py-4 border-t border-[var(--color-border)] hover:bg-[var(--color-surface-2)]/60 transition-colors text-sm',
        COLS,
      )}
    >
      <span className="text-[var(--color-muted)]">{i}</span>
      <span className="flex items-center gap-2.5 font-medium">
        <TokenIcon symbol={v.symbol} className="h-8 w-8" />
        {v.symbol}
      </span>
      <span>{fmtUsd(v.priceUsd, 4)}</span>
      <span>
        {compact(v.tvl)} {underlying}
      </span>
      <span><ApyPill value={v.apy.current} /></span>
      <span><ApyPill value={v.apy.d7} /></span>
      <span><ApyPill value={v.apy.d30} /></span>
      <span className="flex justify-end">
        <YieldSources sources={v.yieldSources} />
      </span>
    </Link>
  );
}

function ApyPill({ value }: { value: number }) {
  const up = value >= 0;
  return (
    <span
      className={clsx(
        'inline-block rounded px-2 py-1 text-xs font-medium',
        up ? 'bg-[var(--color-up)]/10 text-[var(--color-up)]' : 'bg-[var(--color-down)]/10 text-[var(--color-down)]',
      )}
    >
      {fmtPct(value)}
    </span>
  );
}

function ChangeBadge({ value }: { value: number }) {
  const up = value >= 0;
  return (
    <span
      className={clsx(
        'rounded px-1.5 py-0.5 text-[10px] font-medium',
        up ? 'bg-[var(--color-up)]/10 text-[var(--color-up)]' : 'bg-[var(--color-down)]/10 text-[var(--color-down)]',
      )}
    >
      {up ? '+' : ''}
      {value.toFixed(1)}%
    </span>
  );
}

function CardSkeleton() {
  return <div className="h-32 rounded-2xl glass animate-pulse" />;
}

/** Compact a raw token amount: 45.9M, 12.3K, 0.7. */
function compact(n: number): string {
  if (n >= 1e9) return `${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(2)}M`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(2)}K`;
  return fmtAmount(n, 2);
}

/** 7-day TVL change (%), or null if there isn't enough history. */
function tvlChange(week?: { tvlUsd: number }[]): number | null {
  if (!week || week.length < 2) return null;
  const first = week[0]!.tvlUsd;
  const last = week[week.length - 1]!.tvlUsd;
  if (!first) return null;
  return ((last - first) / first) * 100;
}
