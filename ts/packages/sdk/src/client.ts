import { SuiJsonRpcClient } from '@mysten/sui/jsonRpc';
import { Transaction, coinWithBalance, type TransactionObjectArgument } from '@mysten/sui/transactions';
import { CONFIGS, getVault, type Network, type SamConfig, type VaultConfig } from './config.js';
import { fixed18ToNumber, parseFixed18 } from './fixed18.js';
import type {
  FeeConfig,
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
      totalCoinIn: num(f.total_coin_in),
      idle: num(f.balance),
      deployedLiquidity: parseFixed18(f.deployed_liquidity),
      availableLiquidity: parseFixed18(f.available_liquidity),
      exchangeRate: { sam: exSam, coinIn: exCoinIn },
      coinInPerSam,
      samPerCoinIn: coinInPerSam === 0 ? 1 : 1 / coinInPerSam,
      fees,
    };
  }

  /** Per-protocol allocations + learned APR, read straight from the adapter objects. */
  async getAllocations(id: string): Promise<ProtocolAllocation[]> {
    const vault = this.vault(id);
    const ids = [
      { protocol: 'scallop' as const, adapterId: vault.adapters.scallop },
      { protocol: 'suilend' as const, adapterId: vault.adapters.suilend },
      { protocol: 'navi' as const, adapterId: vault.adapters.navi },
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
      adapterId: r.adapterId,
      amount: r.amount,
      allocation: total === 0n ? 0 : Number(r.amount) / Number(total),
      apr: r.apr,
      depth: 0n,
    }));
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
  buyWithCoin(tx: Transaction, id: string, coinIn: TransactionObjectArgument): TransactionObjectArgument {
    const vault = this.vault(id);
    const c = this.config;
    const avs = flow.allowedVersions(tx, c);
    const ptr = flow.newRequest(tx, c, vault, avs);
    flow.approve(tx, c, vault, ptr, avs);
    const [sam, requests] = tx.moveCall({
      target: `${c.packages.sam}::state::deposit_and_rebalance`,
      typeArguments: [vault.coinType, vault.samCoinType],
      arguments: [tx.object(vault.state), coinIn, ptr, avs],
    });
    flow.allocate(tx, c, vault, requests!, avs);
    return sam!;
  }

  /** Redeem `samCoin` (a coin argument) back to the underlying. Returns the underlying coin. */
  redeemCoin(tx: Transaction, id: string, samCoin: TransactionObjectArgument): TransactionObjectArgument {
    const vault = this.vault(id);
    const c = this.config;
    const avs = flow.allowedVersions(tx, c);
    const ptr = flow.newRequest(tx, c, vault, avs);
    flow.approve(tx, c, vault, ptr, avs);
    const [balance, requests] = tx.moveCall({
      target: `${c.packages.sam}::state::withdraw`,
      typeArguments: [vault.coinType, vault.samCoinType],
      arguments: [tx.object(vault.state), samCoin, ptr, avs],
    });
    const filled = flow.fill(tx, c, vault, requests!, avs);
    const coin = tx.moveCall({
      target: `${c.packages.sam}::state::consume_withdraw_request`,
      typeArguments: [vault.coinType, vault.samCoinType],
      arguments: [tx.object(vault.state), filled, avs],
    });
    const fromBalance = tx.moveCall({
      target: '0x2::coin::from_balance',
      typeArguments: [vault.coinType],
      arguments: [balance!],
    });
    tx.mergeCoins(fromBalance, [coin]);
    return fromBalance;
  }

  /** Permissionless rebalance: harvest + deploy idle across all three protocols by learned APR. */
  rebalance(tx: Transaction, id: string): void {
    const vault = this.vault(id);
    const c = this.config;
    const avs = flow.allowedVersions(tx, c);
    const ptr = flow.newRequest(tx, c, vault, avs);
    flow.approve(tx, c, vault, ptr, avs);
    const requests = tx.moveCall({
      target: `${c.packages.sam}::state::rebalance_optimal`,
      typeArguments: [vault.coinType, vault.samCoinType],
      arguments: [tx.object(vault.state), ptr, avs],
    });
    flow.allocate(tx, c, vault, requests, avs);
  }

  /**
   * Build a complete buy transaction for a SUI vault: split `amount` MIST off gas,
   * deposit, and transfer the minted samCoin to `sender`.
   */
  buildBuyTx(id: string, amount: bigint, sender: string): Transaction {
    const vault = this.vault(id);
    const tx = new Transaction();
    tx.setSenderIfNotSet(sender);
    // Resolves the input coin at build time: the gas coin for SUI, or the sender's own coins
    // (merged/split) for any other underlying (e.g. USDC).
    const coinIn = coinWithBalance({ type: vault.coinType, balance: amount });
    const sam = this.buyWithCoin(tx, id, coinIn);
    tx.transferObjects([sam], sender);
    return tx;
  }

  /** Build a complete redeem transaction from explicit samCoin object ids. */
  /**
   * Build a redeem transaction. If `amount` (samCoin base units) is given, only that amount is split
   * off the merged samCoin balance and redeemed - the remainder stays in the sender's wallet. If
   * omitted, the entire balance is redeemed.
   */
  buildRedeemTx(id: string, samCoinIds: string[], sender: string, amount?: bigint): Transaction {
    const tx = new Transaction();
    tx.setSenderIfNotSet(sender);
    const [primary, ...rest] = samCoinIds;
    if (!primary) throw new Error('no samCoin provided');
    const coin = tx.object(primary);
    if (rest.length) tx.mergeCoins(coin, rest.map((r) => tx.object(r)));
    const toRedeem = amount != null ? tx.splitCoins(coin, [amount])[0]! : coin;
    const out = this.redeemCoin(tx, id, toRedeem);
    tx.transferObjects([out], sender);
    return tx;
  }

  /** Build a permissionless rebalance transaction. */
  buildRebalanceTx(id: string, sender: string): Transaction {
    const tx = new Transaction();
    tx.setSenderIfNotSet(sender);
    this.rebalance(tx, id);
    return tx;
  }
}
