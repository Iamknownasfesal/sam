'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import clsx from 'clsx';
import { ConnectWallet } from '@/components/ConnectWallet';

const NAV: { href: string; label: string; external?: boolean }[] = [
  { href: '/overview', label: 'OVERVIEW' },
  { href: '/buy', label: 'BUY/REDEEM' },
  { href: '/earn', label: 'EARN' },
  { href: '/info', label: 'INFO' },
  { href: '/portfolio', label: 'PORTFOLIO' },
  { href: 'https://docs.usesam.xyz', label: 'DOCS', external: true },
];

export function Header() {
  const path = usePathname();
  const [open, setOpen] = useState(false);

  // Close the mobile menu whenever the route changes.
  useEffect(() => setOpen(false), [path]);

  const isActive = (href: string) => (href === '/' ? path === '/' : path.startsWith(href));

  const linkClass = (href: string, external: boolean | undefined, mobile: boolean) =>
    clsx(
      'whitespace-nowrap transition-colors',
      mobile ? 'block px-4 py-3 text-sm tracking-wide' : 'text-[11px] sm:text-xs tracking-wide sm:tracking-wider',
      !external && isActive(href)
        ? 'text-[var(--color-accent)]'
        : 'text-[var(--color-muted)] hover:text-[var(--color-fg)]',
    );

  const renderItem = (n: (typeof NAV)[number], mobile: boolean) =>
    n.external ? (
      <a key={n.href} href={n.href} target="_blank" rel="noopener noreferrer" className={linkClass(n.href, true, mobile)} onClick={() => setOpen(false)}>
        {n.label}
      </a>
    ) : (
      <Link key={n.href} href={n.href} className={linkClass(n.href, false, mobile)} onClick={() => setOpen(false)}>
        {n.label}
      </Link>
    );

  return (
    <header className="sticky top-0 z-40 border-b border-[var(--color-border)] bg-[var(--color-bg)]/60 backdrop-blur-xl supports-[backdrop-filter]:bg-[var(--color-bg)]/40">
      <div className="flex items-center justify-between gap-3 px-4 sm:px-10 py-3.5 sm:py-4">
        <div className="flex items-center gap-4 sm:gap-10 min-w-0">
          <Link href="/" className="flex items-center shrink-0">
            <Image src="/sam-logo.png" alt="sam" width={102} height={32} priority className="h-6 sm:h-7 w-auto" />
          </Link>
          <nav className="hidden sm:flex gap-6">{NAV.map((n) => renderItem(n, false))}</nav>
        </div>
        <div className="flex items-center gap-1 sm:gap-3">
          <ConnectWallet />
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            aria-label={open ? 'Close menu' : 'Open menu'}
            aria-expanded={open}
            className="sm:hidden flex h-10 w-10 items-center justify-center text-[var(--color-muted)] hover:text-[var(--color-fg)]"
          >
            {open ? <CloseIcon /> : <MenuIcon />}
          </button>
        </div>
      </div>

      {/* mobile dropdown */}
      {open && (
        <nav className="sm:hidden border-t border-[var(--color-border)] bg-[var(--color-bg)]/95 backdrop-blur-xl py-1">
          {NAV.map((n) => renderItem(n, true))}
        </nav>
      )}
    </header>
  );
}

function MenuIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
      <path d="M3 6h14M3 10h14M3 14h14" />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
      <path d="M5 5l10 10M15 5L5 15" />
    </svg>
  );
}
