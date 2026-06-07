// Shared helpers for the programmatic (JSON-RPC) deploy: the CLI's gRPC view of the deployer's gas coin
// is stale, so publishes/upgrades are submitted as signed transactions over JSON-RPC instead.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { SuiJsonRpcClient } from '@mysten/sui/jsonRpc';
import { Ed25519Keypair } from '@mysten/sui/keypairs/ed25519';
import type { Transaction } from '@mysten/sui/transactions';

export const RPC = 'https://fullnode.mainnet.sui.io';
export const sui = new SuiJsonRpcClient({ url: RPC, network: 'mainnet' });

export const DEPLOYER = '0x15788c285cf736b48659ee396604671b597539d532dc221b781c9f496e81af88';

/** The deployer keypair from the local Sui keystore. */
export function signer(): Ed25519Keypair {
  const keys: string[] = JSON.parse(readFileSync(homedir() + '/.sui/sui_config/sui.keystore', 'utf8'));
  for (const k of keys) {
    const raw = Buffer.from(k, 'base64');
    if (raw[0] !== 0) continue;
    const kp = Ed25519Keypair.fromSecretKey(raw.subarray(1));
    if (kp.toSuiAddress().toLowerCase() === DEPLOYER.toLowerCase()) return kp;
  }
  throw new Error('deployer key not in keystore');
}

/** Compile a Move package to base64 modules + dependency ids + digest. */
export function compile(pkgPath: string): { modules: string[]; dependencies: string[]; digest: number[] } {
  const out = execFileSync('sui', ['move', 'build', '--dump-bytecode-as-base64', '--path', pkgPath], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'ignore'],
  });
  return JSON.parse(out);
}

/** Sign, execute, wait, and assert success. Returns the full response with object changes. */
export async function run(tx: Transaction, label: string) {
  const res = await sui.signAndExecuteTransaction({
    signer: signer(),
    transaction: tx,
    options: { showEffects: true, showObjectChanges: true },
  });
  await sui.waitForTransaction({ digest: res.digest });
  const status = res.effects?.status?.status;
  console.log(`${label}: ${status} (${res.digest})`);
  if (status !== 'success') throw new Error(`${label} failed: ${res.effects?.status?.error}`);
  return res;
}
