import clsx from 'clsx';
import Image from 'next/image';

/**
 * Token marks. Underlying assets (SUI, USDC) use their real brand logo. The yield-bearing "sam"
 * variants show the underlying asset as the main mark, badged in the corner with the SAM clover on a
 * dark disc, so you read what the asset is at a glance, with the SAM brand as the badge.
 */
const ASSETS: Record<string, string> = {
  SUI: '/tokens/sui.png',
  USDC: '/tokens/usdc.png',
  // Reward tokens the vaults harvest + auto-swap to the underlying.
  BLUE: '/tokens/blue.png',
  DEEP: '/tokens/deep.svg',
  VSUI: '/tokens/vsui.png',
  SSUI: '/tokens/ssui.png',
};

const UNDERLYING: Record<string, string> = {
  SAMSUI: 'SUI',
  SAMUSDC: 'USDC',
};

export function TokenIcon({ symbol, className }: { symbol: string; className?: string }) {
  const sym = symbol.toUpperCase();
  const isSam = sym in UNDERLYING;

  if (isSam) {
    const main = ASSETS[UNDERLYING[sym]];
    return (
      <span className={clsx('relative inline-block shrink-0 align-middle', className)}>
        {/* underlying asset disc */}
        <span className="absolute inset-0 overflow-hidden rounded-full">
          <Image src={main} alt={symbol} fill sizes="40px" className="object-cover" />
        </span>
        {/* SAM clover badge */}
        <span className="absolute bottom-0 right-0 flex h-[46%] w-[46%] items-center justify-center overflow-hidden rounded-full bg-[var(--color-bg)] ring-2 ring-[var(--color-bg)]">
          <Image src="/sam-clover.svg" alt="SAM" width={20} height={20} className="h-[78%] w-[78%] select-none" />
        </span>
      </span>
    );
  }

  const src = ASSETS[sym];
  if (src) {
    return (
      <span className={clsx('relative rounded-full overflow-hidden shrink-0 block', className)}>
        <Image src={src} alt={symbol} fill sizes="40px" className="object-cover" />
      </span>
    );
  }

  const colors: Record<string, string> = { USDC: '#2775ca', USDT: '#26a17b' };
  return (
    <span
      className={clsx('rounded-full flex items-center justify-center shrink-0 text-[10px] font-bold text-white', className)}
      style={{ background: colors[sym] ?? '#3a3a3a' }}
    >
      {sym.slice(0, 1)}
    </span>
  );
}
