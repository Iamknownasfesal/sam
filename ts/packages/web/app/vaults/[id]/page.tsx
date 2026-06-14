'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Header } from '@/components/Header';
import { Backdrop } from '@/components/Backdrop';
import { SwapCard } from '@/components/SwapCard';
import { HistoryChart, SectionCard } from '@/components/Charts';
import { TokenIcon } from '@/components/TokenIcon';
import { ProtocolIcon } from '@/components/protocols';
import { IncentiveBanner } from '@/components/IncentiveBanner';
import { Activity } from '@/components/Activity';
import { Skeleton } from '@/components/Skeleton';
import { useHistory, useVault } from '@/lib/hooks';
import type { Allocation, Vault } from '@/lib/api';
import { fmtCompactUsd, fmtPct, fmtUsd, fromBaseUnits } from '@/lib/format';

export default function TokenDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { data: vault, isLoading, isError } = useVault(id);
  const { data: week } = useHistory(id, '1w');

  return (
    <main className="relative min-h-screen">
      <Backdrop />
      <Header />
      <section className="max-w-6xl mx-auto px-6 sm:px-10 py-8">
        <Link href="/earn" className="text-[var(--color-muted)] hover:text-[var(--color-fg)] text-sm transition-colors">
          ← Back
        </Link>

        {isLoading ? (
          <div className="mt-6 space-y-6">
            <div className="flex items-center gap-3">
              <Skeleton className="h-9 w-9 rounded-full" />
              <Skeleton className="h-7 w-32" />
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-[1fr_400px] gap-6">
              <div className="space-y-6">
                <Skeleton className="h-24 w-full rounded-xl" />
                <Skeleton className="h-[260px] w-full rounded-xl" />
                <Skeleton className="h-40 w-full rounded-xl" />
              </div>
              <Skeleton className="h-80 w-full rounded-xl" />
            </div>
          </div>
        ) : isError || !vault ? (
          <div className="mt-16 text-center">
            <h1 className="text-xl font-semibold tracking-tight">Vault unavailable</h1>
            <p className="mt-3 text-sm text-[var(--color-muted)]">
              We couldn’t load “{id}”. It may not exist, or the data service is temporarily down.
            </p>
            <Link
              href="/earn"
              className="mt-6 inline-block px-6 py-3 bg-[var(--color-accent)] text-[var(--color-accent-fg)] text-sm font-semibold uppercase tracking-tight"
            >
              Browse vaults
            </Link>
          </div>
        ) : (
          <>
            <div className="reveal mt-4 flex items-center gap-3" style={{ animationDelay: '30ms' }}>
              <TokenIcon symbol={vault.symbol} className="h-9 w-9" />
              <h1 className="text-2xl font-semibold tracking-tight">{vault.symbol}</h1>
              <span className="ml-2 text-[11px] tracking-wider text-[var(--color-accent)] border border-[var(--color-accent)]/30 rounded-full px-2.5 py-0.5">
                {fmtPct(vault.apy.current)} APY
              </span>
              {vault.rewards && vault.rewards.length > 0 && (
                <div
                  className="ml-auto hidden sm:flex items-center gap-1"
                  title={`Liquidity rewards (${vault.rewards.join(', ')}) are auto-harvested and swapped to ${underlyingSymbol(vault)} — already counted in the APY`}
                >
                  {vault.rewards.map((r, i) => (
                    <TokenIcon
                      key={r}
                      symbol={r}
                      className={`h-5 w-5 ring-1 ring-[var(--color-bg)]${i > 0 ? ' -ml-2' : ''}`}
                    />
                  ))}
                  <span className="px-0.5 text-xs text-[var(--color-faint)]">→</span>
                  <TokenIcon symbol={underlyingSymbol(vault)} className="h-5 w-5" />
                </div>
              )}
            </div>

            {vault.incentive && (
              <div className="reveal mt-4" style={{ animationDelay: '60ms' }}>
                <IncentiveBanner vault={vault} />
              </div>
            )}

            <div className="mt-6 grid grid-cols-1 lg:grid-cols-[1fr_400px] gap-6 items-start">
              {/* LEFT column */}
              <div className="reveal space-y-6" style={{ animationDelay: '90ms' }}>
                <SectionCard title="TOKEN STATS">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-px bg-[var(--color-border)]">
                    <Stat label={`${vault.symbol} PRICE (USD)`} value={fmtUsd(vault.priceUsd, 4)} delta={priceDelta(week)} />
                    <Stat label={`${vault.symbol} TVL`} value={fmtCompactUsd(vault.tvlUsd)} />
                    <Stat label="ACTIVE PROTOCOLS" value={String(vault.protocolCount)} />
                  </div>
                </SectionCard>

                <HistoryChart vaultId={id} metric="price" title={`${vault.symbol} HISTORICAL PRICE (USD)`} />
                <HistoryChart
                  vaultId={id}
                  metric="sui"
                  unit={underlyingSymbol(vault)}
                  title={`${vault.symbol} / ${underlyingSymbol(vault)}`}
                />

                <SectionCard title="APY STATS">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-px bg-[var(--color-border)]">
                    <Stat label="CURRENT APY" value={fmtPct(vault.apy.current)} compact />
                    <Stat label="CURRENT 7 DAY APY" value={fmtPct(vault.apy.d7)} compact />
                    <Stat label="CURRENT 14 DAY APY" value={fmtPct(vault.apy.d14)} compact />
                    <Stat label="CURRENT 30 DAY APY" value={fmtPct(vault.apy.d30)} compact />
                  </div>
                </SectionCard>

                <HistoryChart vaultId={id} metric="apy" title={`${vault.symbol} HISTORICAL APY`} />

                <SectionCard title="CURRENT PROTOCOL ALLOCATIONS">
                  <div className="grid gap-px bg-[var(--color-border)] grid-cols-[repeat(auto-fit,minmax(240px,1fr))]">
                    {withIdle(vault).map((a) => (
                      <AllocationCard key={a.protocol} a={a} vault={vault} />
                    ))}
                  </div>
                  <p className="px-5 py-4 text-xs leading-relaxed text-[var(--color-faint)]">
                    An essential part of SAM’s risk-management strategy is to limit exposure to any single
                    protocol at a given time. Vault funds are distributed across multiple protocols, with
                    those offering the best APY rates receiving a higher share of the pool.
                  </p>
                </SectionCard>

                <Activity vault={vault} />
              </div>

              {/* RIGHT column on desktop; moved to the top on mobile so the swap is reachable first. */}
              <div className="reveal order-first lg:order-none lg:sticky lg:top-24" style={{ animationDelay: '150ms' }}>
                <SwapCardWrap vault={vault} />
              </div>
            </div>
          </>
        )}
      </section>
    </main>
  );
}

function SwapCardWrap({ vault }: { vault: Vault }) {
  return (
    <div className="[&>div]:w-full">
      <SwapCard vault={vault} />
    </div>
  );
}

function Stat({
  label,
  value,
  delta,
  compact,
}: {
  label: string;
  value: string;
  delta?: number | null;
  compact?: boolean;
}) {
  return (
    <div className="px-5 py-4 bg-[var(--color-surface)]">
      <div className="text-[11px] tracking-wider text-[var(--color-muted)]">{label}</div>
      <div className="mt-2 flex items-center gap-2">
        <span className={compact ? 'text-xl font-semibold' : 'text-2xl font-semibold'}>{value}</span>
        {delta != null && (
          <span className={delta >= 0 ? 'text-xs text-[var(--color-up)]' : 'text-xs text-[var(--color-down)]'}>
            {delta >= 0 ? '+' : ''}
            {delta.toFixed(2)}%
          </span>
        )}
      </div>
    </div>
  );
}

function AllocationCard({ a, vault }: { a: Allocation; vault: Vault }) {
  const underlying = underlyingSymbol(vault);
  const underlyingUsd = vault.priceUsd / vault.sharePrice;
  const amount = fromBaseUnits(a.amount, vault.decimals);
  const amountUsd = amount * underlyingUsd;
  return (
    <div className="bg-[var(--color-surface)] p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <ProtocolIcon name={a.protocolKind ?? a.protocol} className="h-7 w-7 shrink-0" />
          <div className="min-w-0">
            <div className="font-semibold leading-tight break-words">{a.label ?? a.protocol}</div>
            <div className="text-xs text-[var(--color-accent)]">{fmtPct(a.allocation, 1)} of vault</div>
          </div>
        </div>
        <div className="text-right text-xs shrink-0">
          <div>{compactAmount(amount)} {underlying}</div>
          <div className="text-[var(--color-muted)]">{fmtCompactUsd(amountUsd)}</div>
        </div>
      </div>
      {a.rewards && a.rewards.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          {a.rewards.map((r) => {
            // A reward already in the underlying (e.g. Current's SUI deposit reward on samSUI) is folded
            // directly, so skip the redundant "-> underlying" swap arrow.
            const native = r === underlying;
            return (
              <span
                key={r}
                title={
                  native
                    ? `${r} liquidity rewards are auto-harvested — already counted in the APY`
                    : `${r} liquidity rewards are auto-harvested and swapped to ${underlying} — already counted in the APY`
                }
                className="flex items-center gap-1 rounded-full bg-[var(--color-surface-2)] px-1.5 py-1 ring-1 ring-[var(--color-border)]"
              >
                <TokenIcon symbol={r} className="h-4 w-4" />
                {!native && (
                  <>
                    <span className="text-[10px] leading-none text-[var(--color-faint)]">→</span>
                    <TokenIcon symbol={underlying} className="h-4 w-4" />
                  </>
                )}
              </span>
            );
          })}
        </div>
      )}
      <div className="mt-4 space-y-2 text-xs">
        <KV k="COLLATERAL TYPE" v={underlying} />
        <KV k="PROTOCOL" v={a.label ?? a.protocol} />
        <KV k="AMOUNT" v={`${compactAmount(amount)} ${underlying}`} />
        <KV k="ALLOCATION" v={fmtPct(a.allocation, 1)} />
        <KV
          k="APY"
          v={
            a.apr > 0 ? (
              <span className="text-[var(--color-accent)]">{fmtPct(a.apr)}</span>
            ) : (
              <span className="text-[var(--color-muted)]">-</span>
            )
          }
        />
      </div>
    </div>
  );
}

/** Underlying asset symbol for a vault: samSUI → SUI, samUSDC → USDC. */
function underlyingSymbol(vault: Vault): string {
  return vault.symbol.replace(/^sam/i, '') || vault.symbol;
}

function KV({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="flex justify-between">
      <span className="text-[var(--color-muted)]">{k}</span>
      <span>{v}</span>
    </div>
  );
}

/**
 * Build the allocation list with idle included, and recompute every share against the vault TOTAL
 * (deployed + idle) so the percentages are consistent and sum to 100%. The API reports each
 * protocol's share of *deployed* funds, which would otherwise mix denominators with idle.
 */
function withIdle(vault: Vault): Allocation[] {
  const total = BigInt(vault.totalCoinIn);
  const deployed = vault.allocations.reduce((a, x) => a + BigInt(x.amount), 0n);
  const idle = total > deployed ? total - deployed : 0n;
  const share = (amount: bigint) => (total === 0n ? 0 : Number(amount) / Number(total));

  const protocols = vault.allocations.map((a) => ({ ...a, allocation: share(BigInt(a.amount)) }));
  const idleEntry: Allocation = {
    protocol: 'idle',
    protocolKind: 'idle' as Allocation['protocolKind'],
    market: null,
    label: 'Idle',
    rewards: [],
    adapterId: '',
    amount: idle.toString(),
    allocation: share(idle),
    apr: 0,
  };
  return idle > 0n ? [...protocols, idleEntry] : protocols;
}


function compactAmount(n: number): string {
  if (n >= 1e6) return `${(n / 1e6).toFixed(2)}M`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(2)}K`;
  return n.toLocaleString('en-US', { maximumFractionDigits: 4 });
}

function priceDelta(week?: { priceUsd: number }[]): number | null {
  if (!week || week.length < 2) return null;
  const first = week[0]!.priceUsd;
  const last = week[week.length - 1]!.priceUsd;
  if (!first) return null;
  return ((last - first) / first) * 100;
}
