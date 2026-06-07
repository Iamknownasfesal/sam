# SAM Docs

User-facing documentation for SAM, built with [Astro Starlight](https://starlight.astro.build).
Self-hosted static site (no GitBook). Math is rendered with KaTeX (bundled, no CDN) and search is
built in (Pagefind, fully offline).

## Develop

```bash
bun install
bun run dev      # local preview at http://localhost:4321
```

## Build and host

```bash
bun run build    # outputs static site to ./dist
```

Serve `./dist` with any static web server (nginx, Caddy, a CDN, etc.) and point
`docs.usesam.xyz` at it.

Content lives in `src/content/docs/`; the nav and theme are configured in `astro.config.mjs`.
