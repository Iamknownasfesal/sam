'use client';

import Link from 'next/link';
import { Header } from '@/components/Header';
import { CloverMark } from '@/components/Clover';
import { Backdrop } from '@/components/Backdrop';
import { TokenIcon } from '@/components/TokenIcon';
import { YieldSources } from '@/components/protocols';
import { CountUp } from '@/components/CountUp';
import { Reveal } from '@/components/Reveal';
import { useVaults } from '@/lib/hooks';
import { fmtCompactUsd, fmtPct } from '@/lib/format';

export default function LandingPage() {
  const { data: vaults, isError } = useVaults();
  const tvl = vaults?.reduce((a, v) => a + v.tvlUsd, 0) ?? 0;
  const topApy = vaults?.reduce((a, v) => Math.max(a, v.apy.current), 0) ?? 0;
  // Distinct yield sources across all vaults (don't hardcode a count that silently lies on add/remove).
  const yieldSourceCount = new Set(vaults?.flatMap((v) => v.yieldSources) ?? []).size;

  return (
    <main className="relative min-h-screen">
      <Backdrop variant="hero" />
      <Header />

      {isError && (
        <div className="bg-[var(--color-down)]/10 border-y border-[var(--color-down)]/30 px-6 py-2 text-center text-xs text-[var(--color-down)]">
          Live data is temporarily unavailable — figures may be outdated. Please refresh in a moment.
        </div>
      )}

      {/* hero */}
      <section className="max-w-6xl mx-auto px-6 sm:px-10 pt-14 sm:pt-24 pb-20">
        <div className="flex items-center justify-between gap-10">
          <div className="min-w-0">
            <p className="reveal text-[11px] tracking-[0.35em] text-[var(--color-accent)] mb-6" style={{ animationDelay: '40ms' }}>
              SMART ASSET MANAGEMENT · SUI
            </p>
            <h1 className="reveal text-4xl sm:text-6xl font-bold leading-[1.02] tracking-tight" style={{ animationDelay: '90ms' }}>
              SMARTER LIQUIDITY.
              <br />
              HIGHER RETURNS.
              <br />
              <span className="text-[var(--color-accent)]">ZERO HASSLE.</span>
            </h1>
            <p className="reveal mt-7 max-w-md text-xs leading-relaxed text-[var(--color-muted)] uppercase" style={{ animationDelay: '160ms' }}>
              An intelligent liquidity engine that automatically allocates assets to the most profitable
              protocols, maximizing yield while preserving liquidity.
            </p>
            <div className="reveal mt-9 flex flex-wrap gap-3" style={{ animationDelay: '230ms' }}>
              <Link
                href="/buy"
                className="group px-6 py-3 bg-[var(--color-accent)] text-[var(--color-accent-fg)] text-sm font-semibold uppercase tracking-tight transition-transform hover:-translate-y-0.5"
              >
                Launch App <span className="inline-block transition-transform group-hover:translate-x-1">→</span>
              </Link>
              <Link
                href="/earn"
                className="px-6 py-3 border border-[var(--color-border)] text-sm uppercase tracking-tight hover:border-[var(--color-accent)]/40 transition-colors"
              >
                Explore Vaults
              </Link>
            </div>
          </div>
          <div className="reveal hidden md:block" style={{ animationDelay: '120ms' }}>
            <div className="float-slow">
              <CloverMark size={224} />
            </div>
          </div>
        </div>

        {/* live protocol stats strip */}
        <div className="reveal mt-16 grid grid-cols-2 sm:grid-cols-4 gap-px overflow-hidden rounded-xl glass" style={{ animationDelay: '300ms' }}>
          <Stat label="TOTAL VALUE LOCKED">
            <CountUp value={tvl} prefix="$" decimals={2} />
          </Stat>
          <Stat label="TOP APY" accent>
            <CountUp value={topApy * 100} suffix="%" decimals={2} />
          </Stat>
          <Stat label="SMART ASSETS">
            <CountUp value={vaults?.length ?? 0} decimals={0} />
          </Stat>
          <Stat label="YIELD SOURCES">
            <CountUp value={yieldSourceCount || 3} decimals={0} />
          </Stat>
        </div>

      </section>

      {/* featured vaults */}
      <section className="relative">
        <div className="max-w-6xl mx-auto px-6 sm:px-10 pb-24">
          <div className="flex items-center justify-between">
            <h2 className="text-xs tracking-[0.25em] text-[var(--color-muted)]">FEATURED VAULTS</h2>
            <Link href="/earn" className="text-xs text-[var(--color-accent)] hover:opacity-80 transition-opacity">
              VIEW ALL →
            </Link>
          </div>
          <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {vaults?.map((v, i) => (
              <Reveal key={v.id} delay={i * 70}>
              <Link
                href={`/vaults/${v.id}`}
                className="glass glass-hover rounded-xl p-5 block h-full"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <TokenIcon symbol={v.symbol} className="h-7 w-7" />
                    <span className="font-semibold">{v.symbol}</span>
                  </div>
                  <YieldSources sources={v.yieldSources} />
                </div>
                <div className="mt-6 flex items-end justify-between">
                  <div>
                    <div className="text-[10px] tracking-wider text-[var(--color-muted)]">TVL</div>
                    <div className="text-sm font-semibold">{fmtCompactUsd(v.tvlUsd)}</div>
                  </div>
                  <div className="text-right">
                    <div className="text-[10px] tracking-wider text-[var(--color-muted)]">APY</div>
                    <div className="text-sm font-semibold text-[var(--color-up)]">{fmtPct(v.apy.current)}</div>
                  </div>
                </div>
              </Link>
              </Reveal>
            ))}
          </div>
        </div>
      </section>
    </main>
  );
}

function Stat({ label, accent, children }: { label: string; accent?: boolean; children: React.ReactNode }) {
  return (
    <div className="bg-[var(--color-surface)]/60 px-5 py-4">
      <div className="text-[10px] tracking-[0.15em] text-[var(--color-muted)]">{label}</div>
      <div className={`mt-1.5 text-xl font-semibold ${accent ? 'text-[var(--color-accent)]' : ''}`}>{children}</div>
    </div>
  );
}
