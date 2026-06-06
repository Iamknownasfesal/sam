import type { Vault } from '@/lib/api';
import { fmtPct, fmtAmount } from '@/lib/format';

/** A highlight banner shown while a vault has an active incentive stream vesting into the share price. */
export function IncentiveBanner({ vault }: { vault: Vault }) {
  const inc = vault.incentive;
  if (!inc) return null;

  const underlying = vault.symbol.replace(/^sam/i, '') || vault.symbol;
  const scale = 10 ** vault.decimals;
  const total = Number(inc.total) / scale;
  const released = Number(inc.released) / scale;
  const progress = total > 0 ? Math.min(1, released / total) : 0;
  const ends = new Date(inc.endMs).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

  return (
    <div className="relative overflow-hidden rounded-xl border border-[var(--color-accent)]/30 bg-[var(--color-accent)]/[0.06] p-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-[var(--color-accent)]">
            <span aria-hidden>🍀</span> Incentive Active
          </div>
          <div className="mt-1 text-sm text-[var(--color-fg)]">
            <span className="font-semibold text-[var(--color-accent)]">+{fmtPct(inc.aprBoost)}</span>{' '}
            boosted APR — {fmtAmount(inc.perDay)} {underlying}/day vesting into the vault through {ends}.
          </div>
        </div>
        <div className="text-right text-xs text-[var(--color-muted)]">
          <div>
            {fmtAmount(released)} / {fmtAmount(total)} {underlying} vested
          </div>
          <div className="mt-1.5 h-1.5 w-40 overflow-hidden rounded-full bg-[var(--color-surface-2)]">
            <div
              className="h-full rounded-full bg-[var(--color-accent)]"
              style={{ width: `${(progress * 100).toFixed(1)}%` }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
