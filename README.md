<div align="center">

<img src="assets/banner.png" alt="SAM - Smarter Liquidity. Higher Returns. Zero Hassle." width="100%" />

<br />

# sam · Smart Asset Management for Sui

**An intelligent liquidity engine that auto-allocates your assets to the highest-yielding protocols on Sui - always rebalanced, always liquid.**

[![Live](https://img.shields.io/badge/live-usesam.xyz-86efac?style=flat-square)](https://usesam.xyz)
[![Network](https://img.shields.io/badge/Sui-mainnet-6fbcf0?style=flat-square)](https://suivision.xyz)
[![Move](https://img.shields.io/badge/Move-2024-000000?style=flat-square)](https://move-book.com)
[![Frontend](https://img.shields.io/badge/Next.js-16-000000?style=flat-square)](https://nextjs.org)
[![License](https://img.shields.io/badge/license-Source--Available-orange?style=flat-square)](./LICENSE)

</div>

---

> [!WARNING]
> **Experimental and unaudited.** SAM runs on Sui **mainnet** as a public test. The contracts have **not**
> had a formal security audit. Bugs or exploits could cause permanent loss of funds, and the protocol routes
> through third-party protocols (Scallop, Suilend, NAVI, Cetus, SpringSUI) whose risks you also take on.
> **Only deposit what you can afford to lose.** Use is at your own risk and subject to the
> [Terms of Use](https://usesam.xyz/terms).

---

## What it is

Deposit **SUI** or **USDC** and receive a yield-bearing share token - **`samSUI`** or **`samUSDC`**. Behind
that token, SAM spreads your deposit across multiple money markets and continuously moves liquidity toward the
best risk-adjusted yield. The share price keeps rising as the vault earns; redeem any time for principal + yield.

- **One token, many sources.** Each vault is backed by live positions across **Scallop + Suilend + NAVI**. Holders get a pro-rata claim on the whole pool.
- **On-chain yield learning - no oracle.** APR is measured on-chain from realized position growth, not a trusted admin feed.
- **Permissionless, optimal rebalancing.** Anyone can rebalance. Liquidity is allocated in proportion to each protocol's learned APR, capped both by a per-protocol exposure limit and by a fraction of that market's available (unborrowed) liquidity, with an idle buffer kept for instant withdrawals.
- **Reward harvesting feeds routing.** Money-market reward emissions (SpringSUI `sSUI`, `BLUE`, `DEEP`, Volo `vSUI`) are claimed each cycle and swapped back to the vault's underlying via Cetus (LSTs redeemed to SUI first). The realized value compounds into the share price and is folded into each protocol's learned APR, so a higher-rewarding source attracts more liquidity.
- **Always withdrawable.** Share-based accounting with an explicit rounding-drift cap keeps the vault fully redeemable down to the last unit.

<div align="center">

|  |  |
| :---: | :---: |
| ![Earn](assets/earn.png) | ![Buy / Redeem](assets/buy.png) |
| **Earn** - every vault, live APY, allocations | **Buy / Redeem** - one click, gas-estimated, fully liquid |

</div>

## How it works

```mermaid
flowchart LR
  U([User]) -->|deposit SUI / USDC| V[samSUI · samUSDC vault]
  V -->|mint shares| U
  V -->|allocate by APR, capped by depth| A{{Adapters}}
  A --> SC[Scallop]
  A --> SL[Suilend]
  A --> NV[NAVI]
  A -. reward emissions .-> RW[claim → Cetus swap → underlying]
  RW -->|compound| V
  K([Keeper / anyone]) -->|hourly permissionless rebalance| V
```

- **Exchange-rate accounting** tracks `coin_in ⇄ sam` shares; earned yield raises the rate.
- **Hot-potato requests** (`ProtocolRequest`, `RebalanceRequest`, `WithdrawRequest`) must be consumed in the same transaction, so partial or unbalanced flows can't dangle.
- **Witness-authenticated adapters** - only registered per-protocol adapter types can move vault funds.
- **PTB orchestration** - NAVI and Suilend pin incompatible oracle versions, so they live in separate Move packages; the deposit/withdraw/rebalance flow is composed across them at the transaction level via a leftover-vector hand-off.
- **Version-gated upgrades** - every entry asserts the package version against an on-chain registry, so stale package versions are locked out after an upgrade.

## Repository layout

| Path | What |
| --- | --- |
| `packages/sam` | core vault: state, exchange rate, fees, registry, hot-potato requests, version gate |
| `packages/adapters/scallop` | Scallop adapter |
| `packages/adapters/suilend` | Suilend adapter (main pool + isolated markets) + Cetus reward routes |
| `packages/adapters/navi` | NAVI adapter (separate package - oracle-version isolation) |
| `packages/adapters/apr` | shared on-chain APR learning |
| `packages/libs/math`, `packages/libs/bps` | fixed-point and basis-point math |
| `coins/samSUI`, `coins/samUSDC` | the share coins |
| `ts/packages/sdk` | TypeScript SDK - config, reads, quotes, PTB tx builders |
| `ts/packages/server` | JSON API + indexer + rebalance keeper |
| `ts/packages/web` | Next.js frontend (gRPC dApp Kit, built from the Figma design) |
| `vendor/` | vendored third-party interfaces (their own licenses) |

## Quickstart

```bash
# contracts
cd packages/sam && sui move test

# api + web (one command, self-hosted)
cd ts && bun install
API_URL=https://api.usesam.xyz SITE_URL=https://usesam.xyz docker compose up --build
# web on :3000, API on :3001
```

```ts
import { SamClient } from '@sam/sdk';

const sam = new SamClient({ network: 'mainnet' });
const info = await sam.getVaultInfo('samSUI');                 // TVL, share price, APR, allocations
const tx = sam.buildBuyTx('samSUI', 1_000_000_000n, sender);   // 1 SUI -> samSUI
```

## Mainnet deployment

| Package | ID |
| --- | --- |
| sam (core) | `0xe87b8f0d267ca2436863570c735dfda4130fd0f7446059ec64343c4962cd0735` |
| apr | `0xf2ce590164b8f688b80790b75028b5f9ef4493ef1cffdd5901c9292088029ca4` |
| scallop adapter | `0x64941e01b651f6f44580aec9513b280eab261506111f32df67d4c29f5bffc063` |
| suilend adapter | `0x9b1b724d7e79e9d8eaf845b443b6aad3908b3189995614f1d9187f429764d238` |
| navi adapter | `0xa02a0683ce74b8192fb221a2d5e9457a060c5ca0542df3200c0ea3be90138317` |
| current adapter | `0x1b3c9f9b269179944c44f0f3ede81f7240ef45d084403ab4330700b93e20ab71` |
| samSUI vault | `0x0114328bb3df77c9b209435e275f44025122a26bc2edd57183d00891a7a69f62` |
| samUSDC vault | `0x08e58bf68c720c282543f5261882baf2cf355ec53ca68c13fed0dfa99e55e14b` |

The full manifest (every package, object, adapter, and external dependency) is in [`deployments/mainnet.json`](deployments/mainnet.json); the SDK reads its own copy from `ts/packages/sdk/src/config.ts`.

See [`docs`-style notes below](#operations) for running the keeper, monitoring, and the upgrade cascade.

## Operations

Run three processes (see `ts/packages/server/.env.example`, `ts/packages/web/.env.example`):

| Process | Command | Notes |
| --- | --- | --- |
| API + indexer | `bun run start` (`SAM_RUN_KEEPER=false`) | Public; behind TLS + origin-locked `SAM_CORS_ORIGIN`. |
| Keeper | `bun run keeper` | Private. Holds the keeper signer (`SAM_KEEPER_SECRET`); rebalances hourly. |
| Web | `bun run build && bun run start` | Next.js production server behind TLS. |

- **Keys, separated.** The keeper key is hot and low-privilege (gas only). The `Admin<SAM>` cap and every `UpgradeCap` stay in a multisig / cold wallet - never on the server.
- **Monitoring.** `GET /health` (liveness) and `GET /status` (keeper state, signer gas, on-chain `allowed_versions`, live package ids).
- **Emergency pause.** `state::set_paused(state, true, av, AdminWitness)` halts a vault; admin-gated via `acl::sign_in`.
- **Upgrades are a cascade.** `assert_pkg_version` runs inside sam functions the adapters call, so a version bump must relink every dependent package before the old version is removed from the registry - otherwise the vaults brick.

## License

Source-available under the **SAM Source-Available License** - see [`LICENSE`](./LICENSE). You may read the code
and reuse limited **portions** with attribution, but you may not fork, deploy, or operate the project as a whole.
This is not an open-source license.
