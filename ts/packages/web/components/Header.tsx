'use client';

import Link from 'next/link';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import clsx from 'clsx';
import { ConnectWallet } from '@/components/ConnectWallet';

const NAV = [
  { href: '/buy', label: 'BUY/REDEEM' },
  { href: '/earn', label: 'EARN' },
  { href: '/portfolio', label: 'PORTFOLIO' },
];

export function Header() {
  const path = usePathname();
  return (
    <header className="sticky top-0 z-40 flex items-center justify-between gap-3 px-4 sm:px-10 py-3.5 sm:py-4 border-b border-[var(--color-border)] bg-[var(--color-bg)]/60 backdrop-blur-xl supports-[backdrop-filter]:bg-[var(--color-bg)]/40">
      <div className="flex items-center gap-4 sm:gap-10 min-w-0">
        <Link href="/" className="flex items-center shrink-0">
          <Image src="/sam-logo.png" alt="sam" width={102} height={32} priority className="h-6 sm:h-7 w-auto" />
        </Link>
        <nav className="flex gap-3 sm:gap-6 text-[11px] sm:text-xs tracking-wide sm:tracking-wider">
          {NAV.map((n) => {
            const active = n.href === '/' ? path === '/' : path.startsWith(n.href);
            return (
              <Link
                key={n.href}
                href={n.href}
                className={clsx(
                  'whitespace-nowrap transition-colors',
                  active ? 'text-[var(--color-accent)]' : 'text-[var(--color-muted)] hover:text-[var(--color-fg)]',
                )}
              >
                {n.label}
              </Link>
            );
          })}
        </nav>
      </div>
      <ConnectWallet />
    </header>
  );
}
