'use client';

import { MeshGradient } from '@paper-design/shaders-react';

/**
 * Atmospheric backdrop used on every page: a slow brand-green mesh-gradient shader, darkened and
 * vignetted so the terminal UI stays crisp, plus a fine grain overlay for texture. `hero` is more
 * luminous (landing); `ambient` is a quiet wash behind content-heavy pages.
 */
export function Backdrop({ variant = 'ambient' }: { variant?: 'ambient' | 'hero' }) {
  const hero = variant === 'hero';
  return (
    <div className="fixed inset-0 -z-10 overflow-hidden" aria-hidden>
      <MeshGradient
        colors={
          hero
            ? ['#050505', '#0b2a18', '#86efac', '#0a3d22', '#050505']
            : ['#050505', '#0a2415', '#2faa66', '#08160e', '#050505']
        }
        distortion={hero ? 0.9 : 0.7}
        swirl={hero ? 0.5 : 0.35}
        speed={hero ? 0.24 : 0.14}
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}
      />
      {/* darkening veil so text + surfaces stay legible even if the shader runs bright */}
      <div className={hero ? 'absolute inset-0 bg-[var(--color-bg)]/50' : 'absolute inset-0 bg-[var(--color-bg)]/64'} />
      {/* radial vignette: light pooled across the top, falling to black at the edges/bottom */}
      <div
        className="absolute inset-0"
        style={{
          background: hero
            ? 'radial-gradient(120% 90% at 55% -6%, transparent 32%, var(--color-bg) 82%)'
            : 'radial-gradient(135% 100% at 50% -10%, transparent 24%, var(--color-bg) 74%)',
        }}
      />
      <Grain />
    </div>
  );
}

/** Fine film grain via an inline SVG turbulence texture: cheap, GPU-free, blends over everything. */
export function Grain({ opacity = 0.05 }: { opacity?: number }) {
  return (
    <div
      className="pointer-events-none absolute inset-0 mix-blend-overlay"
      style={{
        opacity,
        backgroundImage:
          "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E\")",
      }}
    />
  );
}
