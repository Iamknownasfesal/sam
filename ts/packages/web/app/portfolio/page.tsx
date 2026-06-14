'use client';

import { useCurrentAccount } from '@mysten/dapp-kit-react';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { Header } from '@/components/Header';
import { Backdrop } from '@/components/Backdrop';
import { SectionCard } from '@/components/Charts';
import { TokenIcon } from '@/components/TokenIcon';
import { CountUp } from '@/components/CountUp';
import { Skeleton } from '@/components/Skeleton';
import { ArrowDown } from '@/components/icons';
import { useWalletModal } from '@/components/ConnectWallet';
import { useVaults, useUserActivity } from '@/lib/hooks';
import { suiClient } from '@/lib/sui';
import { fmtUsd, fmtPct, fmtAmount, fromBaseUnits, shortAddr, timeAgo } from '@/lib/format';
import type { ActivityEvent, Vault } from '@/lib/api';

const underlyingOf = (v: Vault) => v.symbol.replace(/^sam/i, '') || v.symbol;

interface Position {
  vault: Vault;
  shares: number;
  valueUsd: number;
  valueUnderlying: number;
  earnedUnderlying: number;
  earnedUsd: number;
}

export default function PortfolioPage() {
  const account = useCurrentAccount();
  const address = account?.address;
  const openWallet = useWalletModal();
  const { data: vaults, isError: vaultsError } = useVaults();
  const { data: activity } = useUserActivity(address);

  const ids = (vaults ?? []).map((v) => v.samCoinType).join(',');
  const { data: balances } = useQuery({
    queryKey: ['portfolio-balances', address, ids],
    enabled: !!address && !!vaults,
    refetchInterval: 8000,
    queryFn: async () => {
      const out: Record<string, bigint> = {};
      await Promise.all(
        (vaults ?? []).map(async (v) => {
          const r = await suiClient.core.getBalance({ owner: address!, coinType: v.samCoinType });
          out[v.id] = BigInt(r.balance.balance);
        }),
      );
      return out;
    },
  });

  const loading = !!address && (!vaults || !balances);

  const positions: Position[] = (vaults ?? []).flatMap((vault) => {
    const bal = balances?.[vault.id] ?? 0n;
    const shares = fromBaseUnits(bal, vault.decimals);
    if (shares <= 0) return [];
    const valueUnderlying = shares * vault.sharePrice;
    const valueUsd = shares * vault.priceUsd;
    const underlyingUsd = vault.sharePrice > 0 ? vault.priceUsd / vault.sharePrice : 0;
    // Net deposited (underlying) from this user's deposit/withdraw history → cost basis.
    let net = 0;
    for (const e of activity ?? []) {
      if (e.vaultId !== vault.id) continue;
      const amt = fromBaseUnits(e.coinInAmount, vault.decimals);
      if (e.kind === 'deposit') net += amt;
      else if (e.kind === 'withdraw') net -= amt;
    }
    const earnedUnderlying = valueUnderlying - net;
    return [{ vault, shares, valueUsd, valueUnderlying, earnedUnderlying, earnedUsd: earnedUnderlying * underlyingUsd }];
  });

  const totalUsd = positions.reduce((a, p) => a + p.valueUsd, 0);
  const totalEarnedUsd = positions.reduce((a, p) => a + p.earnedUsd, 0);
  const blendedApy =
    totalUsd > 0 ? positions.reduce((a, p) => a + p.vault.apy.current * p.valueUsd, 0) / totalUsd : 0;

  return (
    <main className="relative min-h-screen">
      <Backdrop />
      <Header />
      <section className="max-w-5xl mx-auto px-6 sm:px-10 py-8">
        <h1 className="reveal text-2xl font-semibold tracking-tight">PORTFOLIO</h1>
        {vaultsError && (
          <div className="mt-4 rounded-md border border-[var(--color-down)]/30 bg-[var(--color-down)]/10 px-4 py-2.5 text-xs text-[var(--color-down)]">
            Live data is temporarily unavailable — your positions and balances may not show correctly. Please refresh in a moment.
          </div>
        )}

        {!address ? (
          <div className="reveal mt-10 glass rounded-xl p-10 text-center" style={{ animationDelay: '60ms' }}>
            <p className="text-sm text-[var(--color-muted)]">Connect your wallet to see your positions.</p>
            <button
              onClick={openWallet}
              className="mt-5 px-6 py-3 bg-[var(--color-accent)] text-[var(--color-accent-fg)] text-sm font-semibold uppercase tracking-tight transition-transform hover:-translate-y-0.5"
            >
              Connect Wallet
            </button>
          </div>
        ) : (
          <div className="mt-6 space-y-6">
            {/* summary */}
            <div className="reveal grid grid-cols-1 sm:grid-cols-3 gap-px overflow-hidden rounded-xl glass" style={{ animationDelay: '60ms' }}>
              <Summary label="TOTAL VALUE">
                {loading ? <Skeleton className="h-7 w-28" /> : <CountUp value={totalUsd} prefix="$" decimals={2} className="text-2xl font-semibold" />}
              </Summary>
              <Summary label="TOTAL EARNED">
                {loading ? (
                  <Skeleton className="h-7 w-24" />
                ) : (
                  <CountUp value={totalEarnedUsd} prefix={totalEarnedUsd >= 0 ? '+$' : '-$'} decimals={4} className={`text-2xl font-semibold ${totalEarnedUsd >= 0 ? 'text-[var(--color-up)]' : 'text-[var(--color-down)]'}`} />
                )}
              </Summary>
              <Summary label="BLENDED APY">
                {loading ? <Skeleton className="h-7 w-20" /> : <CountUp value={blendedApy * 100} suffix="%" decimals={2} className="text-2xl font-semibold text-[var(--color-accent)]" />}
              </Summary>
            </div>

            {/* positions */}
            <SectionCard title="YOUR POSITIONS">
              {loading ? (
                <div className="space-y-px">{[0, 1].map((i) => <Skeleton key={i} className="mx-5 my-3 h-12" />)}</div>
              ) : positions.length === 0 ? (
                <Empty />
              ) : (
                <ul className="divide-y divide-[var(--color-border)]">
                  {positions.map((p) => <PositionRow key={p.vault.id} p={p} />)}
                </ul>
              )}
            </SectionCard>

            {/* recent activity */}
            {(activity?.length ?? 0) > 0 && (
              <SectionCard title="YOUR ACTIVITY">
                <ul className="divide-y divide-[var(--color-border)]">
                  {(activity ?? []).slice(0, 15).map((e) => (
                    <UserActivityRow key={e.id} e={e} vaults={vaults ?? []} />
                  ))}
                </ul>
              </SectionCard>
            )}
          </div>
        )}
      </section>
    </main>
  );
}

function Summary({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="bg-[var(--color-surface)]/60 px-5 py-4">
      <div className="text-[10px] tracking-[0.15em] text-[var(--color-muted)]">{label}</div>
      <div className="mt-1.5">{children}</div>
    </div>
  );
}

function PositionRow({ p }: { p: Position }) {
  const u = underlyingOf(p.vault);
  const pos = p.earnedUnderlying >= 0;
  return (
    <li className="flex items-center justify-between gap-3 px-5 py-4">
      <Link href={`/vaults/${p.vault.id}`} className="flex items-center gap-3 min-w-0 group">
        <TokenIcon symbol={p.vault.symbol} className="h-9 w-9 shrink-0" />
        <div className="min-w-0">
          <div className="font-semibold group-hover:text-[var(--color-accent)] transition-colors">{p.vault.symbol}</div>
          <div className="text-xs text-[var(--color-muted)]">{fmtPct(p.vault.apy.current)} APY · {fmtAmount(p.shares)} shares</div>
        </div>
      </Link>
      <div className="text-right text-sm shrink-0">
        <div className="font-semibold">{fmtUsd(p.valueUsd)}</div>
        <div className={`text-xs ${pos ? 'text-[var(--color-up)]' : 'text-[var(--color-down)]'}`}>
          {pos ? '+' : ''}{fmtAmount(p.earnedUnderlying)} {u}
        </div>
      </div>
    </li>
  );
}

function UserActivityRow({ e, vaults }: { e: ActivityEvent; vaults: Vault[] }) {
  const vault = vaults.find((v) => v.id === e.vaultId);
  const u = vault ? underlyingOf(vault) : '';
  const dec = vault?.decimals ?? 6;
  const isDep = e.kind === 'deposit';
  return (
    <li className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
      <div className="flex items-center gap-3 min-w-0">
        <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-[var(--color-surface-2)]">
          <ArrowDown className={`h-3.5 w-3.5 ${isDep ? 'text-[var(--color-accent)]' : 'text-[var(--color-muted)] rotate-180'}`} />
        </span>
        <div className="min-w-0">
          <div className="font-medium">{isDep ? 'Deposit' : 'Withdraw'} · {vault?.symbol ?? e.vaultId}</div>
          <div className="text-xs text-[var(--color-muted)]">{timeAgo(e.ts)} ago</div>
        </div>
      </div>
      <div className="flex items-center gap-3 shrink-0 text-right">
        <span className={isDep ? 'text-[var(--color-accent)]' : 'text-[var(--color-fg)]'}>
          {isDep ? '+' : '−'}{fmtAmount(fromBaseUnits(e.coinInAmount, dec))} {u}
        </span>
        <a href={`https://suivision.xyz/txblock/${e.txDigest}`} target="_blank" rel="noopener noreferrer" className="text-xs text-[var(--color-muted)] hover:text-[var(--color-accent)]" title="View transaction">↗</a>
      </div>
    </li>
  );
}

function Empty() {
  return (
    <div className="px-5 py-10 text-center">
      <p className="text-sm text-[var(--color-muted)]">You don't hold any vault positions yet.</p>
      <Link href="/earn" className="mt-4 inline-block text-xs text-[var(--color-accent)] hover:opacity-80">Explore vaults →</Link>
    </div>
  );
}
