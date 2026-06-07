// The CLI's gRPC endpoint has a stuck view of the deployer's only SUI coin and reports "not found",
// so the CLI cannot select gas. Split off a fresh SUI coin (new object id) over JSON-RPC; the gRPC node
// indexes other recent objects fine, so a new coin id should become visible to the CLI.
import { Transaction } from '@mysten/sui/transactions';
import { run, DEPLOYER } from './lib.js';

async function main() {
  const tx = new Transaction();
  const coin = tx.splitCoins(tx.gas, [2_200_000_000]); // 2.2 SUI into a fresh coin
  tx.transferObjects([coin], DEPLOYER);
  await run(tx, 'split gas');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
