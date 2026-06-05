/** interest_math::fixed18 - fixed-point with 1e18 scale, stored as `{ value: u256 }`. */

export const FIXED18_BASE = 1_000_000_000_000_000_000n;

/**
 * Parse a raw Fixed18 into its 1e18-scaled bigint. Tolerates the shapes RPC
 * `showContent` produces: a bare scalar, `{ value }`, or `{ fields: { value } }`.
 */
export function parseFixed18(raw: unknown): bigint {
  if (raw == null) return 0n;
  if (typeof raw === 'string' || typeof raw === 'number' || typeof raw === 'bigint') {
    return BigInt(raw);
  }
  const obj = raw as Record<string, unknown>;
  if ('value' in obj) return BigInt(obj.value as string);
  if ('fields' in obj) return parseFixed18(obj.fields);
  return 0n;
}

/** Fixed18 raw value -> JS number (loses precision; for display only). */
export function fixed18ToNumber(raw: bigint): number {
  return Number(raw) / Number(FIXED18_BASE);
}
