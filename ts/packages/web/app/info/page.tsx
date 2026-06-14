'use client';

import clsx from 'clsx';
import { Header } from '@/components/Header';
import { Backdrop } from '@/components/Backdrop';
import { SectionCard } from '@/components/Charts';
import { ProtocolIcon } from '@/components/protocols';
import { TokenIcon } from '@/components/TokenIcon';
import { Skeleton } from '@/components/Skeleton';
import { useVaults, useRevenue } from '@/lib/hooks';
import { fmtCompactUsd, fmtUsd, fmtPct, fromBaseUnits } from '@/lib/format';
import type { Allocation, Revenue, Vault } from '@/lib/api';

// ============================ Info page (transparency + allocations) ============================

export default function InfoPage() {
  return (
    <main className="relative min-h-screen">
      <Backdrop />
      <Header />
      <section className="max-w-7xl mx-auto px-6 sm:px-10 py-12">
        <div className="reveal" style={{ animationDelay: '40ms' }}>
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight">PROTOCOL INFO</h1>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-[var(--color-muted)]">
            Full transparency: exactly what SAM charges, how much it has earned, and where every dollar is
            deployed right now. All figures are computed from on-chain events and live state, not estimates.
          </p>
        </div>

        <RevenueSection />
        <AllocationsSection />
      </section>
    </main>
  );
}

// ============================ Revenue / transparency ============================

function RevenueSection() {
  const { data, isLoading, isError } = useRevenue();
  const r = data as Revenue | undefined;

  const perfBps = r?.feeRates.performanceBps ?? 0;
  const wBps = r?.feeRates.withdrawBps ?? 0;
  const dBps = r?.feeRates.depositBps ?? 0;

  // Where yield goes: prefer the realized split; fall back to the fee rate before any yield exists.
  const perfUsd = r?.totals.performanceFeesUsd ?? 0;
  const usersUsd = r?.totals.yieldToDepositorsUsd ?? 0;
  const split = perfUsd + usersUsd > 0 ? perfUsd / (perfUsd + usersUsd) : perfBps / 10_000;
  const usersPct = 1 - split;

  return (
    <>
      <div className="reveal mt-10 grid grid-cols-2 lg:grid-cols-4 gap-px bg-[var(--color-border)] rounded-xl overflow-hidden glass" style={{ animationDelay: '90ms' }}>
        <Stat label="VALUE EARNED FOR DEPOSITORS" value={isLoading ? '—' : fmtCompactUsd(usersUsd)} accent />
        <Stat label="PROTOCOL REVENUE (FEES)" value={isLoading ? '—' : fmtCompactUsd(perfUsd)} />
        <Stat label="ACCRUED (CLAIMABLE)" value={isLoading ? '—' : fmtCompactUsd(r?.totals.accruedUsd ?? 0)} />
        <Stat label="HARVESTS" value={isLoading ? '—' : String(r?.totals.harvests ?? 0)} />
      </div>

      {isError && (
        <p className="mt-4 text-xs text-[var(--color-down)]">
          Revenue data is temporarily unavailable — please refresh in a moment.
        </p>
      )}

      <div className="reveal mt-8 grid grid-cols-1 lg:grid-cols-[1.3fr_1fr] gap-4" style={{ animationDelay: '140ms' }}>
        {/* where yield goes */}
        <div className="glass rounded-xl p-6">
          <div className="text-xs tracking-wider text-[var(--color-muted)]">WHERE YOUR YIELD GOES</div>
          <div className="mt-5 flex h-3 w-full overflow-hidden rounded-full bg-[var(--color-surface-2)]">
            <div className="h-full rounded-l-full bg-[var(--color-accent)] transition-[width] duration-500" style={{ width: `${usersPct * 100}%` }} />
            <div className="h-full rounded-r-full bg-[var(--color-muted)] transition-[width] duration-500" style={{ width: `${split * 100}%` }} />
          </div>
          <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-xs">
            <span className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full bg-[var(--color-accent)]" />
              <span className="font-medium">Depositors</span>
              <span className="text-[var(--color-muted)]">{fmtPct(usersPct, 1)}</span>
            </span>
            <span className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full bg-[var(--color-muted)]" />
              <span className="font-medium">Protocol</span>
              <span className="text-[var(--color-muted)]">{fmtPct(split, 1)}</span>
            </span>
          </div>
          <p className="mt-5 text-xs leading-relaxed text-[var(--color-faint)]">
            SAM only earns when you do: the performance fee is a cut of harvested yield. There is no
            management fee and no fee on idle funds.
          </p>
        </div>

        {/* fee schedule */}
        <div className="glass rounded-xl p-6">
          <div className="text-xs tracking-wider text-[var(--color-muted)]">FEE SCHEDULE</div>
          <div className="mt-4 space-y-3">
            <FeeRow label="Performance" sub="of harvested yield" value={fmtPct(perfBps / 10_000)} />
            <FeeRow label="Withdraw" sub="on redemptions" value={fmtPct(wBps / 10_000)} />
            <FeeRow label="Deposit" sub="on deposits" value={fmtPct(dBps / 10_000)} />
            <FeeRow label="Management" sub="ongoing" value="0%" />
          </div>
        </div>
      </div>

      {/* per-vault revenue */}
      <div className="reveal mt-6" style={{ animationDelay: '180ms' }}>
        <SectionCard title="REVENUE BY VAULT">
          <div className="hidden sm:grid grid-cols-[1.2fr_0.8fr_1fr_1fr_1fr] gap-3 px-5 py-3 text-[11px] tracking-wider text-[var(--color-faint)] border-b border-[var(--color-border)]">
            <span>VAULT</span>
            <span className="text-right">HARVESTS</span>
            <span className="text-right">EARNED FOR DEPOSITORS</span>
            <span className="text-right">PROTOCOL FEES</span>
            <span className="text-right">ACCRUED</span>
          </div>
          {isLoading ? (
            <div className="p-5 space-y-3">{Array.from({ length: 2 }).map((_, i) => <Skeleton key={i} className="h-8 rounded" />)}</div>
          ) : (
            (r?.vaults ?? []).map((v) => (
              <div key={v.id} className="grid grid-cols-2 sm:grid-cols-[1.2fr_0.8fr_1fr_1fr_1fr] gap-3 px-5 py-3.5 items-center border-b border-[var(--color-border)] last:border-0 text-sm">
                <div className="flex items-center gap-2.5 font-medium">
                  <TokenIcon symbol={v.symbol} className="h-6 w-6" /> {v.symbol}
                </div>
                <div className="hidden sm:block text-right tabular-nums text-[var(--color-muted)]">{v.lifetime.harvests}</div>
                <div className="text-right tabular-nums text-[var(--color-accent)]">{fmtUsd(v.lifetime.yieldToDepositors.usd)}</div>
                <div className="text-right tabular-nums">{fmtUsd(v.lifetime.performanceFees.usd)}</div>
                <div className="text-right tabular-nums text-[var(--color-muted)]">{fmtUsd(v.accrued.total.usd)}</div>
              </div>
            ))
          )}
        </SectionCard>
        <p className="mt-4 px-1 text-xs leading-relaxed text-[var(--color-faint)]">
          Lifetime figures are summed from on-chain Earnings and Withdraw events indexed by the public API;
          “accrued” is the live, not-yet-withdrawn fee balance held on-chain. Performance fees and value
          earned for depositors are exact; this is the protocol&apos;s real revenue, fully verifiable.
        </p>
      </div>
    </>
  );
}

function FeeRow({ label, sub, value }: { label: string; sub: string; value: string }) {
  return (
    <div className="flex items-center justify-between">
      <div>
        <div className="text-sm font-medium">{label}</div>
        <div className="text-[11px] text-[var(--color-faint)]">{sub}</div>
      </div>
      <div className="text-sm font-semibold tabular-nums">{value}</div>
    </div>
  );
}

// ============================ Allocations ============================

const COLOR: Record<string, string> = { scallop: '#34d399', suilend: '#60a5fa', navi: '#c084fc' };
const colorOf = (kind: string) => COLOR[kind] ?? '#7c7c7c';
const PROTOCOL_NAME: Record<string, string> = { scallop: 'Scallop', suilend: 'Suilend', navi: 'NAVI' };

interface Position {
  key: string;
  vault: Vault;
  kind: string;
  label: string;
  usd: number;
  apr: number;
  rewards: string[];
}
interface ProtocolGroup {
  kind: string;
  label: string;
  usd: number;
  apr: number;
  positions: Position[];
}

function buildPositions(vaults: Vault[]): Position[] {
  const out: Position[] = [];
  for (const v of vaults) {
    const underlyingUsd = v.tvl > 0 ? v.tvlUsd / v.tvl : 0;
    for (const a of v.allocations as Allocation[]) {
      const usd = fromBaseUnits(a.amount, v.decimals) * underlyingUsd;
      if (usd <= 0.01) continue;
      out.push({ key: `${v.id}:${a.protocol}`, vault: v, kind: a.protocolKind, label: a.label ?? a.protocol, usd, apr: a.apr, rewards: a.rewards ?? [] });
    }
  }
  return out.sort((a, b) => b.usd - a.usd);
}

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

function AllocationsSection() {
  const { data: vaults, isLoading, isError } = useVaults();
  const positions = buildPositions(vaults ?? []);
  const groups = groupByProtocol(positions);
  const totalUsd = positions.reduce((s, p) => s + p.usd, 0);
  const blendedApr = totalUsd > 0 ? positions.reduce((s, p) => s + p.apr * p.usd, 0) / totalUsd : 0;
  const pct = (usd: number) => (totalUsd > 0 ? usd / totalUsd : 0);

  return (
    <>
      <div className="reveal mt-14 flex items-end justify-between" style={{ animationDelay: '220ms' }}>
        <div>
          <h2 className="text-2xl font-bold tracking-tight">ALLOCATIONS</h2>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-[var(--color-muted)]">
            Live breakdown of where every vault&apos;s capital is deployed. SAM continuously rebalances
            toward the best risk-adjusted yield, capped per protocol for safety.
          </p>
        </div>
      </div>

      <div className="reveal mt-6 grid grid-cols-2 sm:grid-cols-4 gap-px bg-[var(--color-border)] rounded-xl overflow-hidden glass" style={{ animationDelay: '260ms' }}>
        <Stat label="TOTAL DEPLOYED" value={isLoading ? '—' : fmtCompactUsd(totalUsd)} />
        <Stat label="BLENDED APY" value={isLoading ? '—' : fmtPct(blendedApr)} accent />
        <Stat label="PROTOCOLS" value={isLoading ? '—' : String(groups.length)} />
        <Stat label="POSITIONS" value={isLoading ? '—' : String(positions.length)} />
      </div>

      {isError && (
        <p className="mt-4 text-xs text-[var(--color-down)]">Allocation data is temporarily unavailable — please refresh in a moment.</p>
      )}

      {!isLoading && totalUsd > 0 && (
        <div className="reveal mt-8" style={{ animationDelay: '300ms' }}>
          <div className="flex h-3 w-full overflow-hidden rounded-full bg-[var(--color-surface-2)]">
            {groups.map((g) => (
              <div key={g.kind} title={`${g.label} · ${fmtPct(pct(g.usd), 1)}`} style={{ width: `${pct(g.usd) * 100}%`, background: colorOf(g.kind) }} className="h-full first:rounded-l-full last:rounded-r-full transition-[width] duration-500" />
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

      <div className="reveal mt-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4" style={{ animationDelay: '340ms' }}>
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

      <div className="reveal mt-12" style={{ animationDelay: '380ms' }}>
        <SectionCard title="ALL POSITIONS">
          <div className="hidden sm:grid grid-cols-[1.8fr_0.9fr_1fr_0.7fr_0.8fr_1fr] gap-3 px-5 py-3 text-[11px] tracking-wider text-[var(--color-faint)] border-b border-[var(--color-border)]">
            <span>POOL</span>
            <span>VAULT</span>
            <span className="text-right">TVL</span>
            <span className="text-right">SHARE</span>
            <span className="text-right">APY</span>
            <span className="text-right">REWARDS</span>
          </div>
          {isLoading ? (
            <div className="p-5 space-y-3">{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-8 rounded" />)}</div>
          ) : (
            groups.map((g) => (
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
            ))
          )}
        </SectionCard>
        <p className="mt-4 px-1 text-xs leading-relaxed text-[var(--color-faint)]">
          Exposure to any single protocol is capped by design; capital is spread across multiple lending
          markets and rebalanced toward the highest risk-adjusted APY. Reward emissions are auto-harvested
          and compounded into the underlying.
        </p>
      </div>
    </>
  );
}

function Stat({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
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
      <div className="flex sm:hidden items-center gap-3 px-5 py-3.5">
        <ProtocolIcon name={p.kind} className="h-8 w-8 shrink-0" />
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-medium">{p.label}</div>
          <div className="mt-1 flex items-center gap-1.5">
            <TokenIcon symbol={p.vault.symbol} className="h-3.5 w-3.5" />
            <span className="text-xs text-[var(--color-muted)]">{p.vault.symbol}</span>
            {p.rewards.map((rwd) => (
              <TokenIcon key={rwd} symbol={rwd} className="h-3.5 w-3.5" />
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
            p.rewards.map((rwd) => (
              <span key={rwd} title={`${rwd} rewards harvested here`}>
                <TokenIcon symbol={rwd} className="h-4 w-4" />
              </span>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
