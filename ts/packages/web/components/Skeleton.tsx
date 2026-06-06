import clsx from 'clsx';

/** Shimmering placeholder block for loading states. */
export function Skeleton({ className }: { className?: string }) {
  return (
    <span
      className={clsx('block animate-pulse rounded-md bg-[var(--color-surface-2)]', className)}
      aria-hidden
    />
  );
}
