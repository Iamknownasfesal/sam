'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

const ACK_KEY = 'sam_risk_ack_v1';

/** First-visit risk gate: SAM is unaudited and experimental. Must be acknowledged before use. */
export function RiskModal() {
  const [show, setShow] = useState(false);

  useEffect(() => {
    try {
      if (localStorage.getItem(ACK_KEY) !== '1') setShow(true);
    } catch {
      setShow(true);
    }
  }, []);

  function acknowledge() {
    try {
      localStorage.setItem(ACK_KEY, '1');
    } catch {
      /* ignore */
    }
    setShow(false);
  }

  if (!show || typeof document === 'undefined') return null;

  return createPortal(
    <div className="fixed inset-0 z-[200] flex items-center justify-center overflow-y-auto bg-black/80 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md border-b-[8px] border-[var(--color-surface-3)] bg-[var(--color-surface)]">
        <div className="flex items-center gap-2 bg-[var(--color-surface-2)] px-5 py-4">
          <span className="text-base">⚠</span>
          <h2 className="text-sm font-bold tracking-wider">EXPERIMENTAL &amp; UNAUDITED</h2>
        </div>

        <div className="space-y-4 p-5 text-sm leading-relaxed text-[var(--color-muted)]">
          <p>
            SAM is an early, <span className="text-[var(--color-fg)]">unaudited</span> protocol running on
            Sui mainnet as a public test. The smart contracts have not been formally reviewed.
          </p>
          <ul className="space-y-2">
            {[
              'Smart-contract bugs or exploits could cause partial or total loss of funds.',
              'It routes through third-party protocols (Scallop, Suilend, NAVI, Cetus, SpringSUI) whose risks you also take on.',
              'Yields and token prices are variable and not guaranteed.',
              'Only deposit what you can afford to lose entirely.',
            ].map((t) => (
              <li key={t} className="flex gap-2">
                <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--color-down)]" />
                <span>{t}</span>
              </li>
            ))}
          </ul>
          <p>
            By continuing you confirm you understand these risks and agree to the{' '}
            <Link
              href="/terms"
              className="text-[var(--color-fg)] underline underline-offset-2 hover:text-[var(--color-accent)]"
            >
              Terms of Use
            </Link>
            .
          </p>
        </div>

        <div className="p-5 pt-0">
          <button
            onClick={acknowledge}
            className="h-12 w-full bg-[var(--color-accent)] text-sm font-semibold uppercase tracking-tight text-[var(--color-accent-fg)] transition-opacity hover:opacity-90"
          >
            I understand, continue
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
