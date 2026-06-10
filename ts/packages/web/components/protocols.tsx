import clsx from 'clsx';
import Image from 'next/image';
import { Wallet } from '@/components/icons';

const LOGOS: Record<string, string> = {
  scallop: '/protocols/scallop.png',
  suilend: '/protocols/suilend.png',
  navi: '/protocols/navi.png',
  current: '/protocols/current.png',
};

export const protocolLabel = (name: string) => name.charAt(0).toUpperCase() + name.slice(1);

export function ProtocolIcon({ name, className }: { name: string; className?: string }) {
  const key = name.toLowerCase();
  const logo = LOGOS[key];
  if (logo) {
    return (
      <span className={clsx('relative rounded-full overflow-hidden shrink-0 block bg-[var(--color-surface-2)]', className)}>
        <Image src={logo} alt={name} fill sizes="32px" className="object-cover" />
      </span>
    );
  }
  if (key === 'idle') {
    return (
      <span
        className={clsx(
          'rounded-full flex items-center justify-center shrink-0 border border-dashed border-[var(--color-muted)] text-[var(--color-muted)]',
          className,
        )}
      >
        <Wallet className="h-[55%] w-[55%]" />
      </span>
    );
  }
  return (
    <span className={clsx('rounded-full flex items-center justify-center text-[10px] font-bold text-white shrink-0 bg-[#3a3a3a]', className)}>
      {name.slice(0, 1).toUpperCase()}
    </span>
  );
}

/** Overlapping rounded protocol logos with a hover tooltip, for the EARN "yield sources" column. */
export function YieldSources({ sources, className }: { sources: string[]; className?: string }) {
  return (
    <div className={clsx('flex items-center', className)}>
      {sources.map((s, i) => (
        <span
          key={s}
          title={protocolLabel(s)}
          className={clsx('relative cursor-default', i > 0 && '-ml-2')}
          style={{ zIndex: sources.length - i }}
        >
          <ProtocolIcon name={s} className="h-6 w-6 ring-1 ring-[var(--color-bg)]" />
        </span>
      ))}
    </div>
  );
}
