'use client';

import Link from 'next/link';
import { useEffect } from 'react';

/** Route-level error boundary: a render/data throw shows a recoverable screen instead of a blank page. */
export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="min-h-screen flex items-center justify-center px-6">
      <div className="text-center max-w-md">
        <p className="text-[11px] tracking-[0.35em] text-[var(--color-accent)] mb-4">SOMETHING WENT WRONG</p>
        <h1 className="text-2xl font-bold tracking-tight">We hit a snag loading this page</h1>
        <p className="mt-4 text-sm text-[var(--color-muted)]">
          This is usually a temporary network or data hiccup. Try again in a moment.
        </p>
        <div className="mt-8 flex items-center justify-center gap-3">
          <button
            onClick={reset}
            className="px-6 py-3 bg-[var(--color-accent)] text-[var(--color-accent-fg)] text-sm font-semibold uppercase tracking-tight transition-transform hover:-translate-y-0.5"
          >
            Try again
          </button>
          <Link
            href="/"
            className="px-6 py-3 border border-[var(--color-border)] text-sm uppercase tracking-tight hover:border-[var(--color-accent)]/40 transition-colors"
          >
            Home
          </Link>
        </div>
      </div>
    </main>
  );
}
