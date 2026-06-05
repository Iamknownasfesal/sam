// Phosphor-style icons matching the Figma design system (CaretDown, ArrowDown, ArrowsLeftRight).

type P = { className?: string };

export function CaretDown({ className }: P) {
  return (
    <svg viewBox="0 0 256 256" className={className} fill="currentColor" aria-hidden>
      <path d="M213.66 101.66l-80 80a8 8 0 0 1-11.32 0l-80-80a8 8 0 0 1 11.32-11.32L128 164.69l74.34-74.35a8 8 0 0 1 11.32 11.32z" />
    </svg>
  );
}

export function CaretUp({ className }: P) {
  return (
    <svg viewBox="0 0 256 256" className={className} fill="currentColor" aria-hidden>
      <path d="M213.66 165.66a8 8 0 0 1-11.32 0L128 91.31l-74.34 74.35a8 8 0 0 1-11.32-11.32l80-80a8 8 0 0 1 11.32 0l80 80a8 8 0 0 1 0 11.32z" />
    </svg>
  );
}

export function ArrowDown({ className }: P) {
  return (
    <svg viewBox="0 0 256 256" className={className} fill="currentColor" aria-hidden>
      <path d="M205.66 149.66l-72 72a8 8 0 0 1-11.32 0l-72-72a8 8 0 0 1 11.32-11.32L120 196.69V40a8 8 0 0 1 16 0v156.69l58.34-58.35a8 8 0 0 1 11.32 11.32z" />
    </svg>
  );
}

export function ArrowsLeftRight({ className }: P) {
  return (
    <svg viewBox="0 0 256 256" className={className} fill="currentColor" aria-hidden>
      <path d="M213.66 181.66l-32 32a8 8 0 0 1-11.32-11.32L188.69 184H40a8 8 0 0 1 0-16h148.69l-18.35-18.34a8 8 0 0 1 11.32-11.32l32 32a8 8 0 0 1 0 11.32zm-139.32-64a8 8 0 0 0 11.32-11.32L67.31 88H216a8 8 0 0 0 0-16H67.31l18.35-18.34a8 8 0 0 0-11.32-11.32l-32 32a8 8 0 0 0 0 11.32z" />
    </svg>
  );
}

export function Search({ className }: P) {
  return (
    <svg viewBox="0 0 256 256" className={className} fill="currentColor" aria-hidden>
      <path d="M229.66 218.34l-50.07-50.06a88.11 88.11 0 1 0-11.31 11.31l50.06 50.07a8 8 0 0 0 11.32-11.32zM40 112a72 72 0 1 1 72 72 72.08 72.08 0 0 1-72-72z" />
    </svg>
  );
}

export function Check({ className }: P) {
  return (
    <svg viewBox="0 0 256 256" className={className} fill="currentColor" aria-hidden>
      <path d="M232.49 80.49l-128 128a12 12 0 0 1-17 0l-56-56a12 12 0 1 1 17-17L96 183 215.51 63.51a12 12 0 0 1 17 17z" />
    </svg>
  );
}

export function Wallet({ className }: P) {
  return (
    <svg viewBox="0 0 256 256" className={className} fill="currentColor" aria-hidden>
      <path d="M216 64H56a8 8 0 0 1 0-16h144a8 8 0 0 0 0-16H56a24 24 0 0 0-24 24v144a24 24 0 0 0 24 24h160a16 16 0 0 0 16-16V80a16 16 0 0 0-16-16zm-36 104a16 16 0 1 1 16-16 16 16 0 0 1-16 16z" />
    </svg>
  );
}

export function Clover({ className }: P) {
  // Brand mark: four connected petals with a black 4-point star at the center.
  return (
    <svg viewBox="0 0 100 100" className={className} aria-hidden>
      <g fill="var(--color-accent)">
        <circle cx="50" cy="31" r="23" />
        <circle cx="50" cy="69" r="23" />
        <circle cx="31" cy="50" r="23" />
        <circle cx="69" cy="50" r="23" />
      </g>
      <path
        fill="var(--color-bg)"
        d="M50 35 L53.5 46.5 L65 50 L53.5 53.5 L50 65 L46.5 53.5 L35 50 L46.5 46.5 Z"
      />
    </svg>
  );
}
