// All formatters coerce non-finite input (NaN / Infinity from a 0 denominator or a bad API value) to a
// safe placeholder rather than printing "$NaN" / "Infinity%" — defense-in-depth for the launch state.
export const fmtUsd = (n: number, max = 2) =>
  !Number.isFinite(n)
    ? '$0.00'
    : `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: Math.max(2, max) })}`;

export const fmtPct = (n: number, digits = 2) => (Number.isFinite(n) ? `${(n * 100).toFixed(digits)}%` : '—');

export const fmtCompactUsd = (n: number) => {
  if (!Number.isFinite(n)) return '$0.00';
  if (n >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `$${(n / 1e6).toFixed(2)}M`;
  if (n >= 1e3) return `$${(n / 1e3).toFixed(2)}K`;
  return fmtUsd(n);
};

export const fmtAmount = (n: number, digits = 4) =>
  Number.isFinite(n) ? n.toLocaleString('en-US', { maximumFractionDigits: digits }) : '0';

/** Convert a UI string amount to base units (bigint) for a coin with `decimals`. */
export const toBaseUnits = (value: string, decimals: number): bigint => {
  if (!value || Number.isNaN(Number(value))) return 0n;
  const [whole, frac = ''] = value.split('.');
  const padded = (frac + '0'.repeat(decimals)).slice(0, decimals);
  return BigInt(whole || '0') * 10n ** BigInt(decimals) + BigInt(padded || '0');
};

/** Convert base units (bigint/string) to a display number. */
export const fromBaseUnits = (value: bigint | string, decimals: number): number =>
  Number(BigInt(value)) / 10 ** decimals;

export const shortAddr = (a: string) => (a.length > 12 ? `${a.slice(0, 6)}…${a.slice(-4)}` : a);

/** Compact relative time, e.g. "3m", "5h", "2d". */
export const timeAgo = (ms: number): string => {
  const s = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h`;
  return `${Math.floor(h / 24)}d`;
};
