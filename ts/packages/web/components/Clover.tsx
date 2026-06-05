import Image from 'next/image';
import clsx from 'clsx';

/** The SAM clover brand mark (exported from Figma) with a soft brand-green glow. */
export function CloverMark({ size = 208, className }: { size?: number; className?: string }) {
  return (
    <div className={clsx('relative shrink-0', className)} style={{ width: size, height: size }}>
      <Image
        src="/clover.png"
        alt=""
        width={size}
        height={size}
        aria-hidden
        className="absolute inset-0 blur-2xl opacity-60 select-none"
      />
      <Image src="/clover.png" alt="sam" width={size} height={size} className="relative select-none" priority />
    </div>
  );
}
