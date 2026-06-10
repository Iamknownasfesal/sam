/**
 * Rebalance keeper: periodically calls the permissionless `rebalance` on each vault. This harvests
 * accrued yield into the vault (raising the share price, which is what the realized-APY calculation
 * reads) and redeploys any idle balance. In production, run this with a dedicated funded key via
 * SAM_KEEPER_SECRET; for local dev it falls back to the Sui keystore.
 */
import type { SamClient } from '@sam/sdk';
import { SuiJsonRpcClient } from '@mysten/sui/jsonRpc';
import { Ed25519Keypair } from '@mysten/sui/keypairs/ed25519';
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';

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

export interface KeeperStatus {
  address: string;
  running: boolean;
  lastTickAt: number | null;
  vaults: Record<string, { status: string; digest?: string; error?: string; at: number }>;
}

export class Keeper {
  private timer: Timer | null = null;
  private status: KeeperStatus;

  constructor(
    private sam: SamClient,
    private sui: SuiJsonRpcClient,
    private signer: Ed25519Keypair,
  ) {
    this.status = { address: this.signer.toSuiAddress(), running: false, lastTickAt: null, vaults: {} };
  }

  get address(): string {
    return this.signer.toSuiAddress();
  }

  getStatus(): KeeperStatus {
    return this.status;
  }

  /** Rebalance every configured vault once. */
  async tick(): Promise<void> {
    this.status.lastTickAt = Date.now();
    for (const vault of this.sam.vaults()) {
      try {
        const tx = await this.sam.buildRebalanceTx(vault.id, this.address);
        const res = await this.sui.signAndExecuteTransaction({
          signer: this.signer,
          transaction: tx,
          options: { showEffects: true },
        });
        // Wait until the fullnode has indexed this tx so the next vault (which may share objects such
        // as the Suilend lending markets or Cetus pools) doesn't build against stale object versions.
        if (res.digest) await this.sui.waitForTransaction({ digest: res.digest });
        const status = res.effects?.status?.status ?? 'unknown';
        if (status === 'success') {
          console.log(`[keeper] ${vault.id} rebalanced: ${res.digest}`);
          this.status.vaults[vault.id] = { status, digest: res.digest, at: Date.now() };
        } else {
          const error = res.effects?.status?.error;
          console.error(`[keeper] ${vault.id} failed: ${error}`);
          this.status.vaults[vault.id] = { status, error, at: Date.now() };
        }
      } catch (e) {
        const error = e instanceof Error ? e.message : String(e);
        console.error(`[keeper] ${vault.id} error:`, error);
        this.status.vaults[vault.id] = { status: 'error', error, at: Date.now() };
      }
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
