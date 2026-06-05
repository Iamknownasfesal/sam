'use client';

import { useState } from 'react';
import { Header } from '@/components/Header';
import { Backdrop } from '@/components/Backdrop';
import { SwapCard } from '@/components/SwapCard';
import { useVaults } from '@/lib/hooks';

export default function BuyRedeemPage() {
  const { data: vaults, isLoading, error } = useVaults();
  const [vaultId, setVaultId] = useState<string | null>(null);
  const vault = vaults?.find((v) => v.id === vaultId) ?? vaults?.[0];

  return (
    <main className="relative min-h-screen flex flex-col">
      <Backdrop />
      <Header />
      <div className="flex-1 flex items-start justify-center px-4 py-16">
        {isLoading && <p className="text-[var(--color-muted)] mt-20 text-sm animate-pulse">Loading vault…</p>}
        {error && (
          <p className="text-[var(--color-down)] mt-20 text-sm">
            Can’t reach the API ({process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001'}).
          </p>
        )}
        {vault && (
          <div className="reveal relative w-full max-w-[460px]" style={{ animationDelay: '60ms' }}>
            {/* soft accent glow pooled behind the card */}
            <div
              className="absolute inset-x-0 -top-10 h-40 -z-10 blur-3xl opacity-40"
              style={{ background: 'radial-gradient(60% 100% at 50% 0%, var(--color-accent), transparent 70%)' }}
              aria-hidden
            />
            <SwapCard vault={vault} vaults={vaults} selectable onSwitchVault={setVaultId} />
          </div>
        )}
      </div>
    </main>
  );
}
