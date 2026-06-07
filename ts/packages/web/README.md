# @sam/web

The SAM frontend — Next.js (App Router) + Tailwind 4 + `@mysten/dapp-kit`, built from the
Figma design. Talks only to the self-hosted `@sam/server` API for data and unsigned
transactions, and signs with the user's wallet. No Vercel-specific features —
`output: 'standalone'` produces a self-contained Node server.

## Pages

| Route | Screen |
| --- | --- |
| `/` | Landing — hero + samNFT teaser |
| `/buy` | Buy / Redeem swap (connect, quote, sign) |
| `/earn` | Vault list — featured + all smart assets |
| `/vaults/[id]` | Token detail — stats, price & APY charts, protocol allocations, swap |
| `/mint` | samNFT mystery boxes — tiers + FAQ (mint disabled until an NFT contract exists) |

## Develop

```bash
cd ts && bun install
# API (data + indexer) on :3001
bun --filter @sam/server dev
# Web on :3000
NEXT_PUBLIC_API_URL=http://localhost:3001 bun --filter @sam/web dev
```

## Build (standalone, self-hostable)

```bash
NEXT_PUBLIC_API_URL=https://api.yourdomain.com bun run build
node .next/standalone/packages/web/server.js   # serves on :3000
```

`NEXT_PUBLIC_API_URL` is baked at build time (it's used in the browser), so set it to the API
origin reachable from your users.

## Notes

- Design tokens (colors, Geist Mono) are pulled from the Figma file; see `app/globals.css`.
- The samNFT mint UI is built to the design but intentionally disabled — there is no NFT
  contract in this repo yet. Wire `PRICE_SUI` + the mint tx in `app/mint/page.tsx` once one exists.
- Token icons use inline SVG marks; swap in official brand assets under `public/` for production.
