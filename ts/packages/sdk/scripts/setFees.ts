// One-off admin script: set the performance (protocol) fee to 10% and the withdraw fee to 0.01%
// on every mainnet vault. Signs with the local keystore key that owns the Admin object.
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { Transaction } from '@mysten/sui/transactions';
import { Ed25519Keypair } from '@mysten/sui/keypairs/ed25519';
import { SamClient } from '../src/client.js';
import { MAINNET } from '../src/config.js';
import * as flow from '../src/flow.js';
import { signIn } from '../src/generated/sam/acl.js';
import { updateProtocolFee, updateWithdrawFee } from '../src/generated/sam/state.js';

const PROTOCOL_FEE_BPS = 1000n; // 10%
const WITHDRAW_FEE_BPS = 1n; // 0.01%

const cfg = MAINNET;
const sam = cfg.packages.sam;
const witnessType = `${sam}::sam::SAM`;

function adminSigner(owner: string): Ed25519Keypair {
  const keys: string[] = JSON.parse(readFileSync(homedir() + '/.sui/sui_config/sui.keystore', 'utf8'));
  for (const k of keys) {
    const raw = Buffer.from(k, 'base64');
    if (raw[0] !== 0) continue;
    const kp = Ed25519Keypair.fromSecretKey(raw.subarray(1));
    if (kp.toSuiAddress().toLowerCase() === owner.toLowerCase()) return kp;
  }
  throw new Error(`admin key for ${owner} not found in local keystore`);
}

async function main() {
  const sui = new SamClient({ network: 'mainnet' }).sui;

  // The Admin object owner is the signer for sign_in.
  const adminObj = await sui.getObject({ id: cfg.admin, options: { showOwner: true } });
  const owner = (adminObj.data?.owner as { AddressOwner?: string })?.AddressOwner;
  if (!owner) throw new Error('could not resolve Admin owner');
  const signer = adminSigner(owner);
  console.log('signer:', signer.toSuiAddress());

  const tx = new Transaction();
  const witness = signIn({ package: sam, arguments: [cfg.acl, cfg.admin], typeArguments: [witnessType] })(tx);

  for (const v of cfg.vaults) {
    const typeArguments: [string, string] = [v.coinType, v.samCoinType];
    updateProtocolFee({
      package: sam,
      arguments: [tx.object(v.state), PROTOCOL_FEE_BPS, flow.allowedVersions(tx, cfg), witness],
      typeArguments,
    })(tx);
    updateWithdrawFee({
      package: sam,
      arguments: [tx.object(v.state), WITHDRAW_FEE_BPS, flow.allowedVersions(tx, cfg), witness],
      typeArguments,
    })(tx);
    console.log(`queued ${v.id}: protocol=${PROTOCOL_FEE_BPS}bps withdraw=${WITHDRAW_FEE_BPS}bps`);
  }

  const res = await sui.signAndExecuteTransaction({
    signer,
    transaction: tx,
    options: { showEffects: true },
  });
  await sui.waitForTransaction({ digest: res.digest });
  console.log('status:', res.effects?.status?.status);
  console.log('digest:', res.digest);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
