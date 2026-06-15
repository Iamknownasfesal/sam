# SAM TypeScript — SDK + API

Bun monorepo powering a UI for the SAM vaults (deposit SUI → samSUI, redeem, rebalance).

- **`packages/sdk`** (`@usesamxyz/sdk`) — typed client over the on-chain vaults. Generated
  Move bindings via [`@mysten/codegen`](https://www.npmjs.com/package/@mysten/codegen),
  live reads, quotes, and transaction builders.
- **`packages/server`** (`@sam/server`) — [ElysiaJS](https://elysiajs.com) JSON API + a
  `bun:sqlite` indexer that snapshots vault state to build historical price/APY series.

## Setup

```bash
cd ts
bun install
bun run codegen        # regenerate Move bindings (needs the sui CLI on PATH)
bun run dev            # start the API on :3001  (docs at /docs)
```

Requires Bun ≥ 1.3 and the `sui` CLI (for `sui move summary` during codegen).

## SDK

```ts
import { SamClient } from '@usesamxyz/sdk';

const sam = new SamClient({ network: 'mainnet' });

// Reads (live on-chain)
const info = await sam.getVaultInfo('samSUI');
//   -> { totalCoinIn, coinInPerSam, fees, allocations:[{protocol, amount, allocation, apr}], blendedApr, ... }

// Quotes
const q = await sam.quoteBuy('samSUI', 1_000_000_000n);   // 1 SUI -> samSUI
const r = await sam.quoteRedeem('samSUI', 1_000_000_000n);

// Transactions (return @mysten/sui Transaction objects to sign with a wallet)
const buy = sam.buildBuyTx('samSUI', 100_000_000n, sender);          // 0.1 SUI
const redeem = sam.buildRedeemTx('samSUI', [samCoinObjectId], sender);
const rebalance = sam.buildRebalanceTx('samSUI', sender);            // permissionless
```

Each tx builder wraps the on-chain `single` entry module — one Move call does the
whole flow (approve/harvest → deposit/withdraw/route → consume). Lower-level builders
(`buyWithCoin`, `redeemCoin`, `rebalance`) take an existing `Transaction` for composition.

Addresses live in `packages/sdk/src/config.ts` (mirrors `deployments/mainnet.json`).

## API

`bun run dev` serves these (OpenAPI at `/docs`):

| Method | Path | Purpose |
| --- | --- | --- |
| GET  | `/health` | liveness |
| GET  | `/api/vaults` | all vaults with price, TVL, APY, allocations (EARN page) |
| GET  | `/api/vaults/:id` | single vault detail (token-detail page) |
| GET  | `/api/vaults/:id/history?range=24h\|1w\|1m\|3m\|all` | price/APY/TVL series |
| GET  | `/api/tokens` | underlying sell-side tokens with live USD prices |
| POST | `/api/quote` | `{ vaultId, side: 'buy'\|'redeem', amount }` → quote |
| POST | `/api/tx/buy` | `{ vaultId, amount, sender }` → base64 unsigned tx |
| POST | `/api/tx/redeem` | `{ vaultId, samCoinIds, sender }` → base64 unsigned tx |
| POST | `/api/tx/rebalance` | `{ vaultId, sender }` → base64 unsigned tx |

The frontend signs the returned `txBytes` with the user's wallet and submits.

### Indexer

Runs in-process by default (`SAM_RUN_INDEXER=true`), polling every `SAM_POLL_MS` (60s)
and writing a snapshot per vault into sqlite. Realized APY over 7/14/30d is computed from
samCoin share-price growth between snapshots. Run it standalone with
`bun run indexer` (or `bun src/indexer-cli.ts --once`).

### Env

| Var | Default | Notes |
| --- | --- | --- |
| `PORT` | `3001` | API port |
| `SAM_NETWORK` | `mainnet` | |
| `SAM_DB` | `./sam-indexer.sqlite` | indexer store (`:memory:` for ephemeral) |
| `SAM_POLL_MS` | `60000` | snapshot interval |
| `SAM_RUN_INDEXER` | `true` | set `false` to run the API without the poller |

USD prices come from a pluggable provider (`prices.ts`): stables pinned to $1, SUI from
Pyth Hermes, static fallback. samCoin USD = underlying USD × share price.

## Scope notes

- Covers the BUY / REDEEM / EARN / token-detail screens. The samNFT screens have no
  on-chain contract in this repo and are out of scope.
- `holders` is returned as `null` — a total-holder count needs a dedicated coin indexer.
- Only the `samSUI` vault is deployed; add more by extending `vaults` in the SDK config.
