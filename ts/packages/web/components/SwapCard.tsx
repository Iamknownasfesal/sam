'use client';

import { useCurrentAccount, useDAppKit } from '@mysten/dapp-kit-react';
import { useWalletModal } from '@/components/ConnectWallet';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Transaction } from '@mysten/sui/transactions';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import clsx from 'clsx';
import { api, type Vault } from '@/lib/api';
import { useBalance, useQuote } from '@/lib/hooks';
import { suiClient } from '@/lib/sui';
import { CaretDown, ArrowDown, ArrowsLeftRight } from '@/components/icons';
import { TokenIcon } from '@/components/TokenIcon';
import { TokenSelect, type SelectableToken } from '@/components/TokenSelect';
import { fmtAmount, fmtPct, fmtUsd, fromBaseUnits, toBaseUnits } from '@/lib/format';
import { humanizeTxError } from '@/lib/txError';

type Side = 'buy' | 'redeem';

/**
 * `selectable` enables the token pickers and (with `vaults` + `onSwitchVault`) lets the user swap the
 * active vault by choosing a different underlying/smart token. Off by default; the per-coin detail
 * pages pin a single vault until cross-asset (any coin -> samX) deposits ship.
 */
export function SwapCard({
  vault,
  vaults,
  selectable = false,
  onSwitchVault,
}: {
  vault: Vault;
  vaults?: Vault[];
  selectable?: boolean;
  onSwitchVault?: (vaultId: string) => void;
}) {
  const account = useCurrentAccount();
  const sender = account?.address;
  const dAppKit = useDAppKit();
  const queryClient = useQueryClient();
  const { mutateAsync: signAndExecute, isPending } = useMutation({
    mutationFn: (transaction: Transaction) => dAppKit.signAndExecuteTransaction({ transaction }),
  });

  const [side, setSide] = useState<Side>('buy');
  const [input, setInput] = useState('');
  const openWalletModal = useWalletModal();
  const [picker, setPicker] = useState<'token' | 'smart' | null>(null);
  const [status, setStatus] = useState<
    { kind: 'ok'; digest: string } | { kind: 'err'; msg: string } | null
  >(null);

  const underlying = vault.symbol.replace(/^sam/i, '') || vault.symbol;
  const sellType = side === 'buy' ? vault.coinType : vault.samCoinType;
  const buyType = side === 'buy' ? vault.samCoinType : vault.coinType;
  const buySymbol = side === 'buy' ? vault.symbol : underlying;
  const sellSymbol = side === 'buy' ? underlying : vault.symbol;

  const { balance: sellBal } = useBalance(sender, sellType);
  const { balance: buyBal } = useBalance(sender, buyType);

  const amountIn = useMemo(() => toBaseUnits(input, vault.decimals), [input, vault.decimals]);
  const { data: quote, isFetching } = useQuote(vault.id, side, amountIn);
  const output = quote ? fromBaseUnits(quote.amountOut, vault.decimals) : 0;

  const minIn = 10n ** BigInt(vault.decimals) / 10n; // 0.1 of the sell token
  const insufficient = amountIn > sellBal;
  const belowMin = amountIn > 0n && amountIn < minIn;
  // The wallet account reports the chains it can sign for; warn if mainnet isn't one of them (e.g. a
  // wallet stuck on testnet) so the user doesn't sign a tx that fails against mainnet objects.
  const networkMismatch =
    !!account && Array.isArray(account.chains) && account.chains.length > 0 && !account.chains.some((ch) => ch === 'sui:mainnet');
  // A paused vault reverts BOTH deposits and withdrawals on-chain, so block submission entirely.
  const canSubmit = !!sender && !vault.paused && !networkMismatch && amountIn >= minIn && !insufficient && !isPending;
  const sellUsd = side === 'buy' ? vault.priceUsd / vault.sharePrice : vault.priceUsd;
  const buyUsd = side === 'buy' ? vault.priceUsd : vault.priceUsd / vault.sharePrice;

  // Estimated network fee: build the same tx and simulate it. Gas is ~constant for buy/redeem
  // (dominated by the rebalance), so key by side only and cache rather than refetch per keystroke.
  const gasQuery = useQuery({
    queryKey: ['gas', vault.id, side, sender],
    enabled: !!sender && amountIn >= minIn && !insufficient,
    staleTime: 60_000,
    queryFn: async () => {
      const { txBytes } =
        side === 'buy'
          ? await api.txBuy(vault.id, amountIn.toString(), sender!)
          : await api.txRedeem(vault.id, amountIn.toString(), sender!);
      const res = await suiClient.core.simulateTransaction({
        transaction: toBytes(txBytes),
        include: { effects: true },
      });
      if (res.$kind !== 'Transaction' || !res.Transaction.effects) return null;
      const g = res.Transaction.effects.gasUsed;
      const net = BigInt(g.computationCost) + BigInt(g.storageCost) - BigInt(g.storageRebate);
      return Number(net) / 1e9;
    },
  });
  const gasSui = gasQuery.data ?? null;

  function onSelectToken(t: SelectableToken) {
    setPicker(null);
    const next = t.isSmart
      ? vaults?.find((v) => v.samCoinType === t.coinType)
      : vaults?.find((v) => v.coinType === t.coinType);
    if (next && next.id !== vault.id) {
      onSwitchVault?.(next.id);
      setInput('');
      setStatus(null);
    }
  }

  async function onSubmit() {
    if (!sender) return openWalletModal();
    setStatus(null);
    try {
      const { txBytes } =
        side === 'buy'
          ? await api.txBuy(vault.id, amountIn.toString(), sender)
          : await api.txRedeem(vault.id, amountIn.toString(), sender);
      const res = await signAndExecute(Transaction.from(toBytes(txBytes)));
      if (res.$kind !== 'Transaction') throw new Error('Transaction failed');
      const { digest } = res.Transaction;
      // Wait until the fullnode has indexed the tx so reads reflect the new state, then refresh
      // every panel (balances, TVL, share price, allocations, charts).
      await suiClient.core.waitForTransaction({ digest });
      setStatus({ kind: 'ok', digest });
      setInput('');
      await queryClient.invalidateQueries();
    } catch (e) {
      // Silence intentional wallet rejections; map known failures to friendly copy instead of raw aborts.
      const { msg, rejected } = humanizeTxError(e);
      setStatus(rejected ? null : { kind: 'err', msg });
    }
  }

  return (
    <div className="w-[480px] max-w-full">
      <div className="glass rounded-2xl overflow-hidden border-b-[6px] border-b-[var(--color-surface-3)]">
        {/* tabs */}
        <div className="grid grid-cols-2 h-[60px]">
          {(['buy', 'redeem'] as Side[]).map((s) => (
            <button
              key={s}
              onClick={() => {
                setSide(s);
                setInput('');
                setStatus(null);
              }}
              className={clsx(
                'text-base font-bold uppercase border-b-4 transition-colors',
                side === s
                  ? 'bg-[var(--color-surface-2)] border-[var(--color-accent)] text-[var(--color-fg)]'
                  : 'bg-[var(--color-surface)] border-[var(--color-accent)]/10 text-[var(--color-muted)] font-medium',
              )}
            >
              {s}
            </button>
          ))}
        </div>

        {/* panels */}
        <div className="relative p-5 pb-0">
          <Panel
            label="SELL"
            bg="var(--color-surface-2)"
            symbol={sellSymbol}
            value={input}
            editable
            onChange={setInput}
            onPick={selectable ? () => setPicker(sellSymbol.startsWith('sam') ? 'smart' : 'token') : undefined}
            usd={sellUsd}
            balance={fromBaseUnits(sellBal, vault.decimals)}
            onMax={() => setInput(fromBaseUnits(sellBal, vault.decimals).toString())}
          />

          <button
            onClick={() => {
              setSide((s) => (s === 'buy' ? 'redeem' : 'buy'));
              setInput('');
            }}
            aria-label="switch"
            className="absolute left-1/2 top-[calc(50%+4px)] -translate-x-1/2 -translate-y-1/2 z-10 h-10 w-10 rounded-full bg-[var(--color-surface-2)] border-2 border-[var(--color-surface)] flex items-center justify-center text-[var(--color-fg)] hover:text-[var(--color-accent)] transition-colors"
          >
            <ArrowDown className="h-5 w-5" />
          </button>

          <div className="mt-1.5">
            <Panel
              label="BUY"
              bg="var(--color-surface-3)"
              symbol={buySymbol}
              value={input ? fmtAmount(output, 6) : ''}
              usd={buyUsd}
              balance={fromBaseUnits(buyBal, vault.decimals)}
              onPick={selectable ? () => setPicker(buySymbol.startsWith('sam') ? 'smart' : 'token') : undefined}
              loading={isFetching}
            />
          </div>
        </div>

        {/* action */}
        <div className="p-5">
          {vault.paused && (
            <div className="mb-3 rounded-md border border-[var(--color-down)]/40 bg-[var(--color-down)]/10 px-4 py-2.5 text-xs font-medium text-[var(--color-down)]">
              This vault is paused. Deposits and withdrawals are temporarily disabled.
            </div>
          )}
          {!vault.paused && networkMismatch && (
            <div className="mb-3 rounded-md border border-[var(--color-down)]/40 bg-[var(--color-down)]/10 px-4 py-2.5 text-xs font-medium text-[var(--color-down)]">
              Your wallet is on the wrong network. Switch it to Sui Mainnet to continue.
            </div>
          )}
          <button
            onClick={onSubmit}
            disabled={vault.paused || networkMismatch || (!!sender && !canSubmit)}
            className="w-full h-14 bg-[var(--color-accent)] text-[var(--color-accent-fg)] font-semibold text-base uppercase tracking-tight disabled:opacity-40 transition-opacity"
          >
            {vault.paused
              ? 'VAULT PAUSED'
              : networkMismatch
                ? 'WRONG NETWORK'
                : !sender
                  ? 'CONNECT WALLET'
                  : isPending
                    ? 'CONFIRMING…'
                    : insufficient
                      ? `INSUFFICIENT ${sellSymbol}`
                      : belowMin
                        ? `MIN 0.1 ${sellSymbol}`
                        : side}
          </button>

          {status &&
            (status.kind === 'ok' ? (
              <a
                href={`https://suivision.xyz/txblock/${status.digest}`}
                target="_blank"
                rel="noreferrer"
                className="mt-3 inline-flex items-center gap-1 text-xs text-[var(--color-up)] hover:underline"
              >
                Transaction confirmed - view on SuiVision ↗
              </a>
            ) : (
              <p className="mt-3 text-xs text-[var(--color-down)]">{status.msg}</p>
            ))}

          {gasSui != null && (
            <div className="mt-3 flex items-center justify-between text-xs text-[var(--color-muted)]">
              <span>NETWORK FEE</span>
              <span>≈ {fmtAmount(gasSui, 5)} SUI</span>
            </div>
          )}

          <RateRow vault={vault} />
          <PriceDetails vault={vault} />

          <p className="mt-4 text-xs leading-4 text-[var(--color-faint)] tracking-tight">
            {vault.symbol} is a yield-bearing token that represents your deposit and pro rata share of the
            earned yield. By using this service, you agree to the{' '}
            <Link href="/terms" className="text-[var(--color-muted)] underline underline-offset-2 hover:text-[var(--color-fg)] transition-colors">
              Terms of Use.
            </Link>
          </p>
        </div>
      </div>

      <TokenSelect
        kind={picker ?? 'token'}
        open={picker !== null}
        onClose={() => setPicker(null)}
        onSelect={onSelectToken}
      />
    </div>
  );
}

function Panel({
  label,
  bg,
  symbol,
  value,
  usd,
  balance,
  editable,
  loading,
  onChange,
  onMax,
  onPick,
}: {
  label: string;
  bg: string;
  symbol: string;
  value: string;
  usd: number;
  balance?: number;
  editable?: boolean;
  loading?: boolean;
  onChange?: (v: string) => void;
  onMax?: () => void;
  onPick?: () => void;
}) {
  const numeric = Number(value || 0);
  return (
    <div className="p-5" style={{ background: bg }}>
      <div className="text-xs font-medium text-[var(--color-muted)]">{label}</div>
      <div className="mt-4 flex items-center justify-between gap-3">
        {editable ? (
          <input
            inputMode="decimal"
            placeholder="0"
            aria-label={`${label} amount (${symbol})`}
            value={value}
            onChange={(e) => onChange?.(e.target.value.replace(/[^0-9.]/g, ''))}
            className="bg-transparent outline-none text-2xl font-medium tracking-tight w-full min-w-0 placeholder:text-[var(--color-muted)]"
          />
        ) : (
          <div className={clsx('text-2xl font-medium tracking-tight', (!value || loading) && 'text-[var(--color-muted)]')}>
            {value || '0'}
          </div>
        )}
        <TokenBadge symbol={symbol} onClick={onPick} />
      </div>
      <div className="mt-4 flex items-center justify-between text-xs text-[var(--color-muted)] tracking-tight">
        <span>{fmtUsd(numeric * usd)}</span>
        {balance !== undefined && (
          <span>
            BALANCE: {fmtAmount(balance)} {symbol}
            {onMax && (
              <button onClick={onMax} className="ml-2 text-[var(--color-accent)]">
                MAX
              </button>
            )}
          </span>
        )}
      </div>
    </div>
  );
}

function TokenBadge({ symbol, onClick }: { symbol: string; onClick?: () => void }) {
  const interactive = !!onClick;
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!interactive}
      className={clsx(
        'flex items-center gap-2 shrink-0 bg-[var(--color-surface)] h-12 px-2 transition-colors',
        interactive && 'hover:bg-[var(--color-surface-3)] cursor-pointer',
      )}
    >
      <TokenIcon symbol={symbol} className="h-8 w-8" />
      <span className="text-base font-medium">{symbol}</span>
      {interactive && <CaretDown className="h-5 w-5 text-[var(--color-muted)]" />}
    </button>
  );
}

function RateRow({ vault }: { vault: Vault }) {
  const underlying = vault.symbol.replace(/^sam/i, '') || vault.symbol;
  return (
    <div className="mt-4 flex items-center justify-between border border-[var(--color-border)] px-5 py-2.5 text-sm font-medium">
      <span className="flex items-center gap-2">
        <TokenIcon symbol={underlying} className="h-5 w-5" /> 1 {underlying}
      </span>
      <ArrowsLeftRight className="h-5 w-5 text-[var(--color-muted)]" />
      <span className="flex items-center gap-2">
        {fmtAmount(1 / vault.sharePrice, 6)} {vault.symbol}
        <TokenIcon symbol={vault.symbol} className="h-5 w-5" />
      </span>
    </div>
  );
}

function PriceDetails({ vault }: { vault: Vault }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-2 border border-[var(--color-border)]">
      <button
        onClick={() => setOpen((o) => !o)}
        className="w-full flex items-center justify-between px-5 py-4 text-sm font-medium"
      >
        PRICE DETAILS
        <CaretDown className={clsx('h-5 w-5 text-[var(--color-muted)] transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <div className="px-5 pb-4 space-y-2.5 text-sm">
          <Row k="PRICE" v={fmtUsd(vault.priceUsd, 6)} />
          <Row k="EST. APY" v={<span className="text-[var(--color-up)]">{fmtPct(vault.apy.current)}</span>} />
          <Row k="STAKE FEE" v={fmtPct(vault.fees.depositBps / 10000)} />
          <Row k="REDEEM FEE" v={fmtPct(vault.fees.withdrawBps / 10000)} />
          <Row k="PERFORMANCE FEE" v={fmtPct(vault.fees.protocolBps / 10000)} />
        </div>
      )}
    </div>
  );
}

function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="flex justify-between">
      <span className="text-[var(--color-muted)]">{k}</span>
      <span>{v}</span>
    </div>
  );
}

function toBytes(b64: string): Uint8Array {
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
}
