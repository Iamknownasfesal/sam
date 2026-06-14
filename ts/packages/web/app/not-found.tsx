import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="min-h-screen flex items-center justify-center px-6">
      <div className="text-center max-w-md">
        <p className="text-[11px] tracking-[0.35em] text-[var(--color-accent)] mb-4">404</p>
        <h1 className="text-2xl font-bold tracking-tight">Page not found</h1>
        <p className="mt-4 text-sm text-[var(--color-muted)]">The page you’re looking for doesn’t exist.</p>
        <Link
          href="/"
          className="mt-8 inline-block px-6 py-3 bg-[var(--color-accent)] text-[var(--color-accent-fg)] text-sm font-semibold uppercase tracking-tight transition-transform hover:-translate-y-0.5"
        >
          Back home
        </Link>
      </div>
    </main>
  );
}
