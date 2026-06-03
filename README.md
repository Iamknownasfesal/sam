<div align="center">

# sam

**Smart Asset Management for Sui**

An intelligent liquidity engine that automatically allocates assets to the most
profitable protocols — maximizing yield while preserving liquidity.

</div>

---

## What it is

Deposit a coin (e.g. SUI) and receive a yield-bearing share token (e.g. `samSUI`).
Behind that token, SAM spreads the underlying across multiple money markets and
continuously moves liquidity toward the best risk-adjusted yield. Your share token
keeps appreciating as the vault earns — redeem any time for your principal plus
accrued yield.

- **One token, many sources.** `samSUI` is backed by positions across Scallop and
  Suilend (more adapters pluggable). Holders get a pro-rata claim on the whole pool.
- **On-chain yield learning — no oracle.** APR is measured on-chain from realized
  position growth over time. There is no admin feed and no trusted price of yield.
- **Permissionless rebalancing.** Anyone can trigger a rebalance. Liquidity is split
  across protocols by a score of `apr × available depth`, so a single high-APR venue
  can't capture everything and shallow liquidity is respected.
- **Always withdrawable.** Accounting is share-based with an explicit rounding-drift
  cap, so the vault stays fully redeemable down to the last unit.

## How it works

```
        deposit                          redeem
  SUI ─────────────▶  samSUI vault  ◀───────────── samSUI
                       │   ▲   │
            allocate   │   │   │  harvest + learn APR (on-chain)
                       ▼   │   ▼
                 ┌─────────┴─────────┐
                 │ Scallop   Suilend │   ... adapters
                 └───────────────────┘
```

- **Exchange-rate accounting** tracks `coin_in ⇄ sam` shares; yield raises the rate.
- **Hot-potato requests** (`ProtocolRequest`, `RebalanceRequest`, `WithdrawRequest`)
  must be consumed within the same transaction, so partial or unbalanced flows can't
  be left dangling.
- **Adapters** are authenticated by a per-protocol witness type; only registered
  adapters can move vault funds.
- A single entry module composes the whole flow (approve → harvest → deposit /
  withdraw / route → consume) into **one Move call** per user action.

## Repository layout

| Path | What |
| --- | --- |
| `packages/math`, `packages/bps` | fixed-point and basis-point math |
| `coins/samSUI` | the `samSUI` share coin |
| `packages/sam` | core vault: state, exchange rate, fees, registry, hot-potato requests |
| `packages/adapters` | Scallop + Suilend adapters, on-chain APR learning |
| `packages/single` | one-call entry module for the samSUI vault |
| `ts/packages/sdk` | TypeScript SDK (generated Move bindings, reads, quotes, tx builders) |
| `ts/packages/server` | JSON API + lightweight indexer for a frontend |
| `vendor/` | vendored third-party dependencies (their own licenses) |

## Quickstart

### Contracts

```bash
# build + test a package
cd packages/sam && sui move test
```

### SDK + API

```bash
cd ts
bun install
bun run codegen     # regenerate Move bindings (needs the sui CLI)
bun run dev         # JSON API on :3001
```

```ts
import { SamClient } from '@sam/sdk';

const sam = new SamClient({ network: 'mainnet' });
const info = await sam.getVaultInfo('samSUI');        // TVL, share price, APR, allocations
const tx   = sam.buildBuyTx('samSUI', 1_000_000_000n, sender);  // 1 SUI -> samSUI
```

See `ts/` for the full SDK and API reference.

## License

Source-available under the **SAM Source-Available License** — see [`LICENSE`](./LICENSE).
You may read the code and reuse limited **portions** in your own work with attribution,
but you may not fork, deploy, or operate the project as a whole. This is not an
open-source license.
