'use client';

import { useCurrentAccount, useWallets, useDAppKit } from '@mysten/dapp-kit-react';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { shortAddr } from '@/lib/format';

/* ─────────────────────────── shared wallet rows ─────────────────────────── */

function WalletRows({ onDone }: { onDone: () => void }) {
  const account = useCurrentAccount();
  const wallets = useWallets();
  const dAppKit = useDAppKit();

  if (account) {
    return (
      <button
        onClick={() => {
          void dAppKit.disconnectWallet();
          onDone();
        }}
        className="w-full flex items-center gap-3 bg-[var(--color-surface-2)] px-3 py-2.5 hover:bg-[var(--color-surface-3)] transition-colors"
      >
        <Avatar />
        <span className="text-sm flex-1 text-left">{shortAddr(account.address)}</span>
        <span className="text-[10px] tracking-wider text-[var(--color-down)]">DISCONNECT</span>
      </button>
    );
  }

  if (wallets.length === 0) {
    return (
      <a
        href="https://suiwallet.com"
        target="_blank"
        rel="noreferrer"
        className="block px-3 py-4 text-xs text-[var(--color-muted)] text-center hover:text-[var(--color-fg)]"
      >
        No Sui wallet detected. Install one to continue.
      </a>
    );
  }

  return (
    <div className="space-y-1.5">
      {wallets.map((w) => (
        <button
          key={w.name}
          onClick={() => void dAppKit.connectWallet({ wallet: w }).then(onDone)}
          className="w-full flex items-center gap-3 bg-[var(--color-surface-2)] px-3 py-2.5 hover:bg-[var(--color-surface-3)] transition-colors"
        >
          {w.icon ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={w.icon} alt="" className="h-7 w-7 rounded-md" />
          ) : (
            <span className="h-7 w-7 rounded-md bg-[var(--color-accent)]" />
          )}
          <span className="text-sm flex-1 text-left">{w.name}</span>
        </button>
      ))}
    </div>
  );
}

/* ───────────────────────── header badge + dropdown ──────────────────────── */

/** Custom wallet picker + account badge matching the Figma `CONNECT WALLET` popover. */
export function ConnectWallet() {
  const account = useCurrentAccount();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  return (
    <div className="relative" ref={ref}>
      {account ? (
        <button
          onClick={() => setOpen((o) => !o)}
          className="flex items-center gap-2 bg-[var(--color-surface-2)] h-10 sm:h-12 px-2 sm:pr-3 shrink-0"
        >
          <Avatar />
          <span className="text-sm">{shortAddr(account.address)}</span>
        </button>
      ) : (
        <button
          onClick={() => setOpen((o) => !o)}
          className="shrink-0 whitespace-nowrap bg-[var(--color-accent)] text-[var(--color-accent-fg)] text-[11px] sm:text-xs font-semibold tracking-tight sm:tracking-wider px-3 sm:px-4 py-2.5 uppercase"
        >
          Connect Wallet
        </button>
      )}

      {open && (
        <div className="absolute right-0 mt-2 w-[300px] bg-[var(--color-surface)] border border-[var(--color-border)] z-50 shadow-2xl shadow-black/50">
          <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--color-border)]">
            <span className="text-xs tracking-wider">CONNECT WALLET</span>
            <button
              onClick={() => setOpen(false)}
              className="text-[var(--color-muted)] hover:text-[var(--color-fg)]"
            >
              <Exit className="h-4 w-4" />
            </button>
          </div>
          <div className="p-2">
            <WalletRows onDone={() => setOpen(false)} />
          </div>
        </div>
      )}
    </div>
  );
}

/* ───────────────────── app-wide centered modal (context) ────────────────── */

const WalletModalContext = createContext<() => void>(() => {});

/** Lets any component (e.g. the SwapCard CTA) open the same custom wallet picker. */
export function useWalletModal() {
  return useContext(WalletModalContext);
}

export function WalletModalProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const openModal = useCallback(() => setOpen(true), []);

  return (
    <WalletModalContext.Provider value={openModal}>
      {children}
      {open && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm"
          onClick={() => setOpen(false)}
        >
          <div
            className="w-[340px] bg-[var(--color-surface)] border border-[var(--color-border)] shadow-2xl shadow-black/60"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--color-border)]">
              <span className="text-xs tracking-wider">CONNECT WALLET</span>
              <button
                onClick={() => setOpen(false)}
                className="text-[var(--color-muted)] hover:text-[var(--color-fg)]"
              >
                <Exit className="h-4 w-4" />
              </button>
            </div>
            <div className="p-2">
              <WalletRows onDone={() => setOpen(false)} />
            </div>
          </div>
        </div>
      )}
    </WalletModalContext.Provider>
  );
}

/* ──────────────────────────────── visuals ──────────────────────────────── */

/** SAM clover brand mark on the accent square (black clover, accent star), matching the Figma badge. */
function Avatar() {
  return (
    <span className="flex h-8 w-8 shrink-0 items-center justify-center bg-[var(--color-accent)]">
      <svg viewBox="0 0 139.913 140" className="h-3/5 w-3/5" fill="none" aria-hidden>
        <path
          d="M97.5606 107.64C96.9731 103.148 95.0693 98.9148 92.5075 95.1755L86.8198 86.8503L95.1398 92.5416C98.8768 95.105 103.107 97.0099 107.596 97.5978C123.014 99.6204 138.503 88.9669 139.819 72.4811C139.889 71.658 139.913 70.8349 139.913 69.9882C139.913 69.1416 139.889 68.3185 139.819 67.4954C138.479 50.9861 123.014 40.3561 107.573 42.3786C103.084 42.9666 98.8533 44.8715 95.1163 47.4349L86.7963 53.1262L92.484 44.8009C95.0458 41.0616 96.9496 36.8285 97.5371 32.3366C99.5584 16.9326 88.9351 1.43457 72.436 0.0940702C71.6134 0.0235176 70.7908 0 69.9447 0C69.0986 0 68.276 0.0235176 67.4534 0.0940702C50.9543 1.43457 40.331 16.9091 42.3523 32.3366C42.9398 36.8285 44.8436 41.0616 47.4054 44.8009L53.0931 53.1262L44.7731 47.4349C41.0361 44.8715 36.8056 42.9666 32.3165 42.3786C16.9221 40.3561 1.43368 51.0096 0.0940117 67.5189C0.0235029 68.342 0 69.1651 0 70.0118C0 70.8584 0.0235029 71.6815 0.0940117 72.5046C1.43368 89.0139 16.8986 99.6439 32.3165 97.6214C36.8056 97.0334 41.0361 95.1285 44.7731 92.5651L53.0931 86.8738L47.4054 95.1991C44.8436 98.9383 42.9398 103.172 42.3523 107.663C40.331 123.091 50.9778 138.589 67.4534 139.906C68.276 139.976 69.0986 140 69.9447 140C70.7908 140 71.6134 139.976 72.436 139.906C88.9351 138.565 99.5584 123.091 97.5371 107.64H97.5606Z"
          fill="var(--color-accent-fg)"
        />
        <path
          d="M77.916 69.3217L83.1807 59.4679C84.0033 57.9392 82.3346 56.2695 80.8069 57.0926L70.9592 62.3605C70.4421 62.6427 69.831 62.6427 69.314 62.3605L59.4662 57.0926C57.9386 56.2695 56.2698 57.9392 57.0924 59.4679L62.3571 69.3217C62.6391 69.8391 62.6391 70.4506 62.3571 70.9679L57.0924 80.8218C56.2698 82.3504 57.9386 84.0202 59.4662 83.1971L69.314 77.9291C69.831 77.6469 70.4421 77.6469 70.9592 77.9291L80.8069 83.1971C82.3346 84.0202 84.0033 82.3504 83.1807 80.8218L77.916 70.9679C77.634 70.4506 77.634 69.8391 77.916 69.3217Z"
          fill="var(--color-accent)"
        />
      </svg>
    </span>
  );
}

function Exit({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 256 256" className={className} fill="currentColor" aria-hidden>
      <path d="M124 216a12 12 0 0 1-12 12H48a20 20 0 0 1-20-20V48a20 20 0 0 1 20-20h64a12 12 0 0 1 0 24H52v152h60a12 12 0 0 1 12 12zm108.49-96.49-40-40a12 12 0 0 0-17 17L195 116h-83a12 12 0 0 0 0 24h83l-19.51 19.51a12 12 0 0 0 17 17l40-40a12 12 0 0 0 0-17z" />
    </svg>
  );
}
