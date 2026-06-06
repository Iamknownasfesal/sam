'use client';

import { useEffect, useRef, useState } from 'react';

/** Animated number that eases from its previous value to `value` on change (easeOutCubic). Honors
 * prefers-reduced-motion. Used for headline stats so they tick up rather than snap. */
export function CountUp({
  value,
  decimals = 2,
  prefix = '',
  suffix = '',
  duration = 1000,
  className,
}: {
  value: number;
  decimals?: number;
  prefix?: string;
  suffix?: string;
  duration?: number;
  className?: string;
}) {
  const [display, setDisplay] = useState(value);
  const from = useRef(value);

  useEffect(() => {
    const reduce =
      typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const start = from.current;
    const end = value;
    if (reduce || start === end) {
      setDisplay(end);
      from.current = end;
      return;
    }
    let raf = 0;
    const t0 = performance.now();
    const tick = (t: number) => {
      const p = Math.min(1, (t - t0) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      setDisplay(start + (end - start) * eased);
      if (p < 1) raf = requestAnimationFrame(tick);
      else from.current = end;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, duration]);

  const text = display.toLocaleString(undefined, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  return (
    <span className={className}>
      {prefix}
      {text}
      {suffix}
    </span>
  );
}
