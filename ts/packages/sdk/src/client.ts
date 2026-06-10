import { SuiJsonRpcClient } from '@mysten/sui/jsonRpc';
import { Transaction, coinWithBalance, type TransactionObjectArgument } from '@mysten/sui/transactions';
import { normalizeStructTag } from '@mysten/sui/utils';
import {
  CONFIGS,
  getVault,
  marketRewards,
  protocolLabel,
  rewardSymbol,
  type CurrentApproveContext,
  type CurrentRewardStream,
  type Network,
  type SamConfig,
  type VaultConfig,
} from './config.js';
import { fixed18ToNumber, parseFixed18 } from './fixed18.js';
import type {
  ActivityEvent,
  ActivityKind,
  FeeConfig,
  Incentive,
  ProtocolAllocation,
  Quote,
  VaultInfo,
  VaultState,
} from './types.js';
import * as flow from './flow.js';

const BPS_BASE = 10_000;

/** Read a numeric leaf from RPC `content.fields`, tolerating Balance/scalar/nested shapes. */
function num(raw: unknown): bigint {
  if (raw == null) return 0n;
  if (typeof raw === 'string' || typeof raw === 'number' || typeof raw === 'bigint') return BigInt(raw);
  const obj = raw as Record<string, unknown>;
  if ('value' in obj) return BigInt(obj.value as string);
  if ('fields' in obj) return num(obj.fields);
  if ('pos0' in obj) return BigInt(obj.pos0 as string);
  return 0n;
}

function bps(raw: unknown): number {
  // BPS(u64) renders as { fields: { pos0 } } or similar.
  return Number(num(raw));
}

export interface SamClientOptions {
  network?: Network;
  config?: SamConfig;
  suiClient?: SuiJsonRpcClient;
}

export class SamClient {
  readonly config: SamConfig;
  readonly sui: SuiJsonRpcClient;

  constructor(opts: SamClientOptions = {}) {
    this.config = opts.config ?? CONFIGS[opts.network ?? 'mainnet'];
    this.sui =
      opts.suiClient ?? new SuiJsonRpcClient({ url: this.config.rpcUrl, network: this.config.network });
  }

  vaults(): VaultConfig[] {
    return this.config.vaults;
  }

  vault(id: string): VaultConfig {
    return getVault(this.config, id);
  }

  // --- Reads ---------------------------------------------------------------

  /** Resolve the inner `SamStateV1` object id (a dynamic object field of `SAMState`). */
  private async innerStateId(vault: VaultConfig): Promise<string> {
    const fields = await this.sui.getDynamicFields({ parentId: vault.state });
    const inner = fields.data.find((f) => f.objectType.includes('::state_inner::SamStateV1'));
    if (!inner) throw new Error(`SamStateV1 not found under ${vault.state}`);
    return inner.objectId;
  }

  /** Resolve the off-chain Current approve context for a vault: the live deposit-side reward slots plus the
   * reserve's withdrawable cash. Current rotates its emission slots and reuses freed indices, so a claim on
   * a stale index aborts; read the reserve's `PoolRewardManager` fresh and keep only slots that are present
   * and not yet expired. A slot whose reward coin is the vault's own coin folds directly (native); any other
   * is swapped on its pinned Cetus pool (slots with no pinned pool are skipped). The reserve cash (from the
   * `ReserveBalance.underlying_balance`) feeds the adapter's depth + available snapshot. Returns `undefined`
   * when the vault has no Current refs. */
  async resolveCurrent(id: string, nowMs = Date.now()): Promise<CurrentApproveContext | undefined> {
    const vault = this.vault(id);
    if (!vault.current) return undefined;
    const [mgrObj, reserveObj] = await this.sui.multiGetObjects({
      ids: [vault.current.depositRewardManager, vault.current.reserveBalance],
      options: { showContent: true },
    });

    const streams: CurrentRewardStream[] = [];
    const mgrContent = mgrObj?.data?.content;
    if (mgrContent && mgrContent.dataType === 'moveObject') {
      // The manager is a Field<TypeName, PoolRewardManager>, so the pool_rewards live under value.fields.
      const wrapper = mgrContent.fields as Record<string, any>;
      const mgr = (wrapper.value?.fields ?? wrapper) as Record<string, any>;
      const slots: unknown[] = mgr.pool_rewards ?? [];
      const ownCoin = normalizeStructTag(vault.coinType);
      slots.forEach((slot, rewardIndex) => {
        if (slot == null) return; // freed slot (None)
        const pr = ((slot as any).fields ?? slot) as Record<string, any>;
        const end = Number(num(pr.end_time_ms));
        if (end < nowMs) return; // expired emission
        const name = pr.coin_type?.fields?.name ?? pr.coin_type?.name ?? pr.coin_type;
        if (typeof name !== 'string' || !name) return;
        const rewardCoinType = normalizeStructTag(`0x${name.replace(/^0x/, '')}`);
        const native = rewardCoinType === ownCoin;
        const swapPool = native
          ? undefined
          : vault.current!.rewardPools.find((p) => normalizeStructTag(p.rewardCoinType) === rewardCoinType)?.pool;
        if (!native && !swapPool) return; // no pinned pool to swap this reward through
        streams.push({ rewardType: 0, rewardIndex, rewardCoinType, native, swapPool });
      });
    }

    // ReserveBalance is a Field<ReserveBalanceKey, ReserveBalance>, so underlying_balance is under value.fields.
    let reserveCash = 0n;
    const resContent = reserveObj?.data?.content;
    if (resContent && resContent.dataType === 'moveObject') {
      const rf = resContent.fields as Record<string, any>;
      reserveCash = num((rf.value?.fields ?? rf).underlying_balance);
    }
    return { streams, reserveCash };
  }

  async getVaultState(id: string): Promise<VaultState> {
    const vault = this.vault(id);
    const innerId = await this.innerStateId(vault);
    const obj = await this.sui.getObject({ id: innerId, options: { showContent: true } });
    const content = obj.data?.content;
    if (!content || content.dataType !== 'moveObject') throw new Error('inner state has no content');
    // The inner state is stored as a dynamic Field<Key, SamStateV1>, so the real
    // struct lives under `content.fields.value.fields`.
    const wrapper = content.fields as Record<string, any>;
    const f = (wrapper.value?.fields ?? wrapper) as Record<string, unknown> & {
      exchange_rate?: { fields?: { sam?: unknown; coin_in?: unknown } };
      fee_config?: { fields?: Record<string, unknown> };
    };

    const exSam = num(f.exchange_rate?.fields?.sam);
    const exCoinIn = num(f.exchange_rate?.fields?.coin_in);
    const fee = f.fee_config?.fields ?? {};
    const fees: FeeConfig = {
      depositBps: bps(fee.deposit),
      withdrawBps: bps(fee.withdraw),
      protocolBps: bps(fee.protocol),
    };

    const coinInPerSam = exSam === 0n ? 1 : Number(exCoinIn) / Number(exSam);

    return {
      vaultId: vault.id,
      paused: Boolean(f.paused),
      // Derived from the exchange rate: the audit removed the standalone total_coin_in field, and
      // coin_in is the vault's total underlying (idle + deployed) backing the shares.
      totalCoinIn: exCoinIn,
      idle: num(f.balance),
      deployedLiquidity: parseFixed18(f.deployed_liquidity),
      // No longer a stored field on-chain: the idle balance as Fixed18 (exact for <= 18 decimals).
      availableLiquidity: num(f.balance) * 10n ** BigInt(18 - Number(f.decimals)),
      exchangeRate: { sam: exSam, coinIn: exCoinIn },
      coinInPerSam,
      samPerCoinIn: coinInPerSam === 0 ? 1 : 1 / coinInPerSam,
      fees,
    };
  }

  /** Per-protocol allocations + learned APR, read straight from the adapter objects. */
  async getAllocations(id: string): Promise<ProtocolAllocation[]> {
    const vault = this.vault(id);
    const ids: {
      protocol: string;
      protocolKind: 'scallop' | 'suilend' | 'navi' | 'current';
      market?: string;
      rewards: string[];
      adapterId: string;
    }[] = [
      { protocol: 'scallop', protocolKind: 'scallop', rewards: [], adapterId: vault.adapters.scallop },
      ...vault.suilendMarkets.map((m) => ({
        protocol: `suilend:${m.id}`,
        protocolKind: 'suilend' as const,
        market: m.id,
        rewards: marketRewards(m),
        adapterId: m.adapter,
      })),
      {
        protocol: 'navi',
        protocolKind: 'navi' as const,
        rewards: vault.navi.rewards ? [rewardSymbol(vault.navi.rewards.rewardType)] : [],
        adapterId: vault.adapters.navi,
      },
      ...(vault.current
        ? [
            {
              protocol: 'current',
              protocolKind: 'current' as const,
              rewards: vault.current.rewardCoins.map((c) => rewardSymbol(c)),
              adapterId: vault.current.adapter,
            },
          ]
        : []),
    ];
    const objs = await this.sui.multiGetObjects({
      ids: ids.map((i) => i.adapterId),
      options: { showContent: true },
    });

    const raw = ids.map((i, idx) => {
      const content = objs[idx]?.data?.content;
      const f = content && content.dataType === 'moveObject' ? (content.fields as Record<string, any>) : {};
      return {
        ...i,
        amount: num(f.coin_in),
        apr: fixed18ToNumber(parseFixed18(f.apr)),
      };
    });

    const total = raw.reduce((acc, r) => acc + r.amount, 0n);
    return raw.map((r) => ({
      protocol: r.protocol,
      protocolKind: r.protocolKind,
      market: r.market,
      label: protocolLabel(r.protocol),
      rewards: r.rewards,
      adapterId: r.adapterId,
      amount: r.amount,
      allocation: total === 0n ? 0 : Number(r.amount) / Number(total),
      apr: r.apr,
      depth: 0n,
    }));
  }

  /** Live incentive stream for a vault (null if the deployed contract has no incentive field/stream). */
  async getIncentive(id: string, nowMs = Date.now()): Promise<Incentive | null> {
    const vault = this.vault(id);
    const innerId = await this.innerStateId(vault);
    const obj = await this.sui.getObject({ id: innerId, options: { showContent: true } });
    const content = obj.data?.content;
    if (!content || content.dataType !== 'moveObject') return null;
    const wrapper = content.fields as Record<string, any>;
    const f = (wrapper.value?.fields ?? wrapper) as Record<string, any>;
    const inc = f.incentive?.fields;
    if (!inc) return null; // contract predates the incentive feature
    const total = num(inc.total);
    const released = num(inc.released);
    const reserve = num(inc.reserve);
    const startMs = Number(num(inc.start_ms));
    const endMs = Number(num(inc.end_ms));
    return {
      total,
      released,
      reserve,
      startMs,
      endMs,
      active: total > 0n && reserve > 0n && nowMs < endMs,
    };
  }

  /** Vault-level activity (deposits / withdrawals / earnings / rebalances) from on-chain events. Pass a
   * `cursor` to page; `order: 'ascending'` for incremental indexing, `'descending'` for newest-first. */
  async getActivity(
    opts: { cursor?: { txDigest: string; eventSeq: string } | null; limit?: number; order?: 'ascending' | 'descending' } = {},
  ): Promise<{ events: ActivityEvent[]; nextCursor: { txDigest: string; eventSeq: string } | null; hasNextPage: boolean }> {
    // sam wraps every event as `event_wrapper::Event<sam_events::X>`, so filter by that module and
    // unwrap the inner struct in parseActivity.
    const query: any = {
      query: { MoveEventModule: { package: this.config.packages.samType, module: 'event_wrapper' } },
      limit: opts.limit ?? 50,
      order: opts.order ?? 'descending',
    };
    if (opts.cursor) query.cursor = opts.cursor; // a null cursor is rejected by the RPC; omit it instead
    const res = await this.sui.queryEvents(query);
    const events = res.data.map((e) => this.parseActivity(e)).filter((e): e is ActivityEvent => e !== null);
    return { events, nextCursor: res.nextCursor ?? null, hasNextPage: res.hasNextPage };
  }

  /** Map a raw wrapped sam event to a normalized ActivityEvent, or null if it isn't a headline activity
   * event (deposit/withdraw/earnings/rebalance) for a configured vault. */
  private parseActivity(e: any): ActivityEvent | null {
    // type looks like `<pkg>::event_wrapper::Event<<pkg>::sam_events::Deposit>`.
    const inner = (e.type ?? '').match(/sam_events::(\w+)/)?.[1] ?? '';
    const kindMap: Record<string, ActivityKind> = {
      Deposit: 'deposit',
      Withdraw: 'withdraw',
      Earnings: 'earnings',
      Rebalance: 'rebalance',
    };
    const kind = kindMap[inner];
    if (!kind) return null; // skips ProtocolWithdraw / admin events
    // The inner struct is wrapped: parsedJson is `{ pos0: { ...fields } }`.
    const j = (e.parsedJson?.pos0 ?? e.parsedJson) ?? {};

    // Resolve the vault by the event's coin_in / sam_coin type names (earnings only carries coin_in).
    // Type-name fields render with a padded 64-hex address (e.g. 0x000..002::sui::SUI) while the config
    // may use the short form (0x2::sui::SUI), so canonicalize both sides before comparing.
    const norm = (t: any): string => {
      const name = typeof t === 'string' ? t : t?.name ?? '';
      if (!name) return '';
      try {
        return normalizeStructTag(`0x${name.replace(/^0x/, '')}`);
      } catch {
        return '';
      }
    };
    const coinIn = norm(j.coin_in ?? j.earnings_coin);
    const samCoin = norm(j.sam_coin);
    const vault = this.config.vaults.find((v) => {
      const c = normalizeStructTag(v.coinType);
      const s = normalizeStructTag(v.samCoinType);
      return samCoin ? c === coinIn && s === samCoin : c === coinIn;
    });
    if (!vault) return null;

    const sender = (j.sender ?? j.rebalancer ?? null) as string | null;
    const coinInAmount =
      kind === 'earnings' ? num(j.earnings_value) : num(j.coin_in_amount);
    return {
      id: `${e.id.txDigest}:${e.id.eventSeq}`,
      vaultId: vault.id,
      kind,
      sender,
      coinInAmount,
      samAmount: num(j.sam_amount),
      feeTaken: num(j.fee_taken),
      timestampMs: Number(e.timestampMs ?? 0),
      txDigest: e.id.txDigest,
    };
  }

  async getVaultInfo(id: string): Promise<VaultInfo> {
    const vault = this.vault(id);
    const [state, allocations] = await Promise.all([
      this.getVaultState(id),
      this.getAllocations(id),
    ]);
    const totalDeployed = allocations.reduce((a, x) => a + x.amount, 0n);
    const blendedApr =
      totalDeployed === 0n
        ? 0
        : allocations.reduce((a, x) => a + x.apr * Number(x.amount), 0) / Number(totalDeployed);

    return {
      ...state,
      symbol: vault.symbol,
      coinType: vault.coinType,
      samCoinType: vault.samCoinType,
      decimals: vault.decimals,
      allocations,
      blendedApr,
    };
  }

  // --- Quotes --------------------------------------------------------------

  /** Buy: underlying -> samCoin. Applies the deposit fee. */
  async quoteBuy(id: string, amountIn: bigint): Promise<Quote> {
    const s = await this.getVaultState(id);
    const fee = (amountIn * BigInt(s.fees.depositBps)) / BigInt(BPS_BASE);
    const net = amountIn - fee;
    const out =
      s.exchangeRate.sam === 0n || s.exchangeRate.coinIn === 0n
        ? net
        : (net * s.exchangeRate.sam) / s.exchangeRate.coinIn;
    return { amountIn, amountOut: out, fee, price: Number(out) / Number(amountIn || 1n) };
  }

  /** Redeem: samCoin -> underlying. Applies the withdraw fee. */
  async quoteRedeem(id: string, amountIn: bigint): Promise<Quote> {
    const s = await this.getVaultState(id);
    const gross =
      s.exchangeRate.sam === 0n || s.exchangeRate.coinIn === 0n
        ? amountIn
        : (amountIn * s.exchangeRate.coinIn) / s.exchangeRate.sam;
    const fee = (gross * BigInt(s.fees.withdrawBps)) / BigInt(BPS_BASE);
    const out = gross - fee;
    return { amountIn, amountOut: out, fee, price: Number(out) / Number(amountIn || 1n) };
  }

  // --- Transaction builders ------------------------------------------------

  /**
   * Buy samCoin with `coinIn` (a coin argument of the underlying type), deploying it across all three
   * protocols in the same transaction. Returns the minted samCoin.
   */
  buyWithCoin(
    tx: Transaction,
    id: string,
    coinIn: TransactionObjectArgument,
    current?: CurrentApproveContext,
  ): TransactionObjectArgument {
    const vault = this.vault(id);
    const c = this.config;
    const avs = flow.allowedVersions(tx, c);
    const ptr = flow.newRequest(tx, c, vault, avs);
    flow.approve(tx, c, vault, ptr, avs, current);
    const [sam, requests] = tx.moveCall({
      target: `${c.packages.sam}::state::deposit_and_rebalance`,
      typeArguments: [vault.coinType, vault.samCoinType],
      arguments: [tx.object(vault.state), coinIn, ptr, tx.object(c.clock), avs],
    });
    flow.settleRebalance(tx, c, vault, requests!, avs);
    return sam!;
  }

  /** Redeem `samCoin` (a coin argument) back to the underlying. Returns the underlying coin. */
  redeemCoin(
    tx: Transaction,
    id: string,
    samCoin: TransactionObjectArgument,
    current?: CurrentApproveContext,
  ): TransactionObjectArgument {
    const vault = this.vault(id);
    const c = this.config;
    const avs = flow.allowedVersions(tx, c);
    const ptr = flow.newRequest(tx, c, vault, avs);
    flow.approve(tx, c, vault, ptr, avs, current);
    const [balance, requests, reclaims] = tx.moveCall({
      target: `${c.packages.sam}::state::withdraw`,
      typeArguments: [vault.coinType, vault.samCoinType],
      arguments: [tx.object(vault.state), samCoin, ptr, tx.object(c.clock), avs],
    });
    const filled = flow.fill(tx, c, vault, requests!, avs);
    const coin = tx.moveCall({
      target: `${c.packages.sam}::state::consume_withdraw_request`,
      typeArguments: [vault.coinType, vault.samCoinType],
      arguments: [tx.object(vault.state), filled, avs],
    });
    // Settle the buffer-refill reclaims (source -> idle) the withdraw planned (all to = None).
    flow.settleRebalance(tx, c, vault, reclaims!, avs);
    const fromBalance = tx.moveCall({
      target: '0x2::coin::from_balance',
      typeArguments: [vault.coinType],
      arguments: [balance!],
    });
    tx.mergeCoins(fromBalance, [coin]);
    return fromBalance;
  }

  /** Permissionless rebalance: harvest + deploy idle across every protocol by learned APR. */
  rebalance(tx: Transaction, id: string, current?: CurrentApproveContext): void {
    const vault = this.vault(id);
    const c = this.config;
    const avs = flow.allowedVersions(tx, c);
    const ptr = flow.newRequest(tx, c, vault, avs);
    flow.approve(tx, c, vault, ptr, avs, current);
    const requests = tx.moveCall({
      target: `${c.packages.sam}::state::rebalance_optimal`,
      typeArguments: [vault.coinType, vault.samCoinType],
      arguments: [tx.object(vault.state), ptr, avs],
    });
    flow.settleRebalance(tx, c, vault, requests, avs);
  }

  /**
   * Build a complete buy transaction for a SUI vault: split `amount` MIST off gas,
   * deposit, and transfer the minted samCoin to `sender`.
   */
  async buildBuyTx(id: string, amount: bigint, sender: string): Promise<Transaction> {
    const vault = this.vault(id);
    const current = await this.resolveCurrent(id);
    const tx = new Transaction();
    tx.setSenderIfNotSet(sender);
    // Resolves the input coin at build time: the gas coin for SUI, or the sender's own coins
    // (merged/split) for any other underlying (e.g. USDC).
    const coinIn = coinWithBalance({ type: vault.coinType, balance: amount });
    const sam = this.buyWithCoin(tx, id, coinIn, current);
    tx.transferObjects([sam], sender);
    return tx;
  }

  /** Build a complete redeem transaction from explicit samCoin object ids. */
  /**
   * Build a redeem transaction. If `amount` (samCoin base units) is given, only that amount is split
   * off the merged samCoin balance and redeemed - the remainder stays in the sender's wallet. If
   * omitted, the entire balance is redeemed.
   */
  async buildRedeemTx(id: string, samCoinIds: string[], sender: string, amount?: bigint): Promise<Transaction> {
    const current = await this.resolveCurrent(id);
    const tx = new Transaction();
    tx.setSenderIfNotSet(sender);
    const [primary, ...rest] = samCoinIds;
    if (!primary) throw new Error('no samCoin provided');
    const coin = tx.object(primary);
    if (rest.length) tx.mergeCoins(coin, rest.map((r) => tx.object(r)));
    const toRedeem = amount != null ? tx.splitCoins(coin, [amount])[0]! : coin;
    const out = this.redeemCoin(tx, id, toRedeem, current);
    tx.transferObjects([out], sender);
    return tx;
  }

  /** Build a permissionless rebalance transaction. */
  async buildRebalanceTx(id: string, sender: string): Promise<Transaction> {
    const current = await this.resolveCurrent(id);
    const tx = new Transaction();
    tx.setSenderIfNotSet(sender);
    this.rebalance(tx, id, current);
    return tx;
  }
}
