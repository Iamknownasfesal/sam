/**
 * Rebalance keeper: periodically calls the permissionless `rebalance` on each vault. This harvests
 * accrued yield into the vault (raising the share price, which is what the realized-APY calculation
 * reads) and redeploys any idle balance. In production, run this with a dedicated funded key via
 * SAM_KEEPER_SECRET; for local dev it falls back to the Sui keystore.
 */
import type { SamClient } from '@usesamxyz/sdk';
import { SuiJsonRpcClient } from '@mysten/sui/jsonRpc';
import { Ed25519Keypair } from '@mysten/sui/keypairs/ed25519';
import type { Transaction } from '@mysten/sui/transactions';
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { config } from './config.js';
import { alert } from './alert.js';

const SUI = '0x2::sui::SUI';

export function loadKeeperSigner(): Ed25519Keypair | null {
  const secret = process.env.SAM_KEEPER_SECRET;
  if (secret) {
    try {
      if (secret.startsWith('suiprivkey')) return Ed25519Keypair.fromSecretKey(secret);
      const raw = Buffer.from(secret, 'base64');
      return Ed25519Keypair.fromSecretKey(raw.length === 33 ? raw.subarray(1) : raw);
    } catch (e) {
      console.error('[keeper] invalid SAM_KEEPER_SECRET:', e);
      return null;
    }
  }
  // Dev fallback: a key from the local Sui keystore (optionally matching SAM_KEEPER_ADDRESS).
  try {
    const want = (process.env.SAM_KEEPER_ADDRESS ?? '').toLowerCase();
    const keys: string[] = JSON.parse(readFileSync(homedir() + '/.sui/sui_config/sui.keystore', 'utf8'));
    let first: Ed25519Keypair | undefined;
    for (const k of keys) {
      const raw = Buffer.from(k, 'base64');
      if (raw[0] !== 0) continue;
      const kp = Ed25519Keypair.fromSecretKey(raw.subarray(1));
      first ??= kp;
      if (!want || kp.toSuiAddress().toLowerCase() === want) return kp;
    }
    return want ? null : (first ?? null);
  } catch {
    return null;
  }
}

export interface KeeperVaultStatus {
  status: string;
  digest?: string;
  error?: string;
  at: number;
  lastSuccessAt: number | null;
  consecutiveFailures: number;
}

export interface KeeperStatus {
  address: string;
  running: boolean;
  lastTickAt: number | null;
  lowGas: boolean;
  gasSui: number | null;
  vaults: Record<string, KeeperVaultStatus>;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export class Keeper {
  private timer: Timer | null = null;
  private status: KeeperStatus;

  constructor(
    private sam: SamClient,
    private sui: SuiJsonRpcClient,
    private signer: Ed25519Keypair,
  ) {
    this.status = {
      address: this.signer.toSuiAddress(),
      running: false,
      lastTickAt: null,
      lowGas: false,
      gasSui: null,
      vaults: {},
    };
  }

  get address(): string {
    return this.signer.toSuiAddress();
  }

  getStatus(): KeeperStatus {
    return this.status;
  }

  private vaultStatus(id: string): KeeperVaultStatus {
    return (this.status.vaults[id] ??= { status: 'pending', at: 0, lastSuccessAt: null, consecutiveFailures: 0 });
  }

  /**
   * Pin the gas payment to the keeper's largest SUI coin, resolving a FRESH object ref via getObject.
   * The JSON-RPC getCoins index lags finality, so after one vault's tx the auto-selected coin ref is
   * stale and the next tx would fail with an object-version conflict; an explicit, freshly-read ref
   * (plus a fixed budget) avoids that.
   */
  private async pinGas(tx: Transaction): Promise<void> {
    const coins = (await this.sui.getCoins({ owner: this.address, coinType: SUI })).data;
    if (!coins.length) throw new Error('keeper signer holds no SUI gas coin');
    const g = coins.reduce((a, b) => (BigInt(b.balance) > BigInt(a.balance) ? b : a));
    const obj = await this.sui.getObject({ id: g.coinObjectId });
    const d = obj.data;
    tx.setGasPayment([
      d
        ? { objectId: d.objectId, version: d.version, digest: d.digest }
        : { objectId: g.coinObjectId, version: g.version, digest: g.digest },
    ]);
    tx.setGasBudget(config.keeperGasBudget);
  }

  /** Rebalance one vault with retry + linear backoff. Returns true on success. */
  private async rebalanceVault(id: string): Promise<boolean> {
    const vs = this.vaultStatus(id);
    const tries = Math.max(1, config.keeperRetries);
    let lastErr = '';
    for (let attempt = 1; attempt <= tries; attempt++) {
      try {
        const tx = await this.sam.buildRebalanceTx(id, this.address);
        await this.pinGas(tx);
        const res = await this.sui.signAndExecuteTransaction({
          signer: this.signer,
          transaction: tx,
          options: { showEffects: true },
        });
        // Wait until the fullnode indexes this tx so the next vault (which may share objects such as the
        // Suilend lending markets or Cetus pools) doesn't build against stale object versions.
        if (res.digest) await this.sui.waitForTransaction({ digest: res.digest });
        const status = res.effects?.status?.status ?? 'unknown';
        if (status === 'success') {
          console.log(`[keeper] ${id} rebalanced: ${res.digest}`);
          this.status.vaults[id] = {
            status,
            digest: res.digest,
            at: Date.now(),
            lastSuccessAt: Date.now(),
            consecutiveFailures: 0,
          };
          return true;
        }
        lastErr = res.effects?.status?.error ?? 'unknown execution failure';
      } catch (e) {
        lastErr = e instanceof Error ? e.message : String(e);
      }
      console.error(`[keeper] ${id} attempt ${attempt}/${tries} failed: ${lastErr}`);
      if (attempt < tries) await sleep(2000 * attempt); // 2s, 4s, ...
    }
    vs.status = 'error';
    vs.error = lastErr;
    vs.at = Date.now();
    vs.consecutiveFailures += 1;
    return false;
  }

  /** Read the signer's gas balance and alert (once) when it crosses below the configured floor. */
  private async checkGas(): Promise<void> {
    try {
      const b = await this.sui.getBalance({ owner: this.address, coinType: SUI });
      const sui = Number(b.totalBalance) / 1e9;
      this.status.gasSui = sui;
      const low = sui < config.keeperMinGasSui;
      if (low && !this.status.lowGas) {
        await alert(
          `keeper gas low: ${sui.toFixed(3)} SUI < ${config.keeperMinGasSui} (signer ${this.address}). Top up with a normal coin transfer.`,
        );
      }
      this.status.lowGas = low;
    } catch {
      // best-effort; leave gasSui as-is
    }
  }

  /** Rebalance every configured vault once. */
  async tick(): Promise<void> {
    this.status.lastTickAt = Date.now();
    await this.checkGas();
    const failed: string[] = [];
    for (const vault of this.sam.vaults()) {
      const ok = await this.rebalanceVault(vault.id);
      if (!ok) failed.push(vault.id);
    }
    if (failed.length) {
      await alert(`keeper rebalance FAILED for ${failed.join(', ')} after ${config.keeperRetries} attempts each.`);
    }
  }

  start(intervalMs: number): void {
    if (this.timer) return;
    console.log(`[keeper] running every ${intervalMs}ms as ${this.address}`);
    this.status.running = true;
    void this.tick();
    this.timer = setInterval(() => void this.tick(), intervalMs);
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.status.running = false;
  }
}
