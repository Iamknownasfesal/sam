'use client';

import { MeshGradient } from '@paper-design/shaders-react';

/**
 * Animated brand-green mesh-gradient backdrop (paper.design shaders). Kept dark + low-contrast so the
 * terminal aesthetic and text legibility hold; sits behind hero content.
 */
export function ShaderBackground({ className }: { className?: string }) {
  return (
    <div className={className} aria-hidden>
      <MeshGradient
        colors={['#050505', '#0b2a18', '#86efac', '#071a10', '#050505']}
        speed={0.25}
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}
      />
      {/* darkening veil for contrast + a vignette so edges fall to black */}
      <div className="absolute inset-0 bg-[var(--color-bg)]/55" />
      <div
        className="absolute inset-0"
        style={{ background: 'radial-gradient(120% 90% at 50% 0%, transparent 30%, var(--color-bg) 80%)' }}
      />
    </div>
  );
}
