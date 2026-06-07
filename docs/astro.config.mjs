// @ts-check
import { defineConfig } from 'astro/config';
import starlight from '@astrojs/starlight';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';

// https://astro.build/config
export default defineConfig({
  site: 'https://docs.usesam.xyz',
  markdown: {
    remarkPlugins: [remarkMath],
    rehypePlugins: [rehypeKatex],
  },
  integrations: [
    starlight({
      title: 'SAM Docs',
      description: 'How SAM works: shares, yields, rebalancing, and withdrawals.',
      logo: { src: './src/assets/logo.png', alt: 'SAM', replacesTitle: true },
      favicon: '/favicon.svg',
      // Static social-card image (1500x500). Starlight already emits og/twitter title + description.
      head: [
        { tag: 'meta', attrs: { property: 'og:image', content: 'https://docs.usesam.xyz/og.png' } },
        { tag: 'meta', attrs: { name: 'twitter:image', content: 'https://docs.usesam.xyz/og.png' } },
        { tag: 'meta', attrs: { name: 'twitter:card', content: 'summary_large_image' } },
      ],
      // KaTeX stylesheet is bundled (no CDN), so math renders offline.
      customCss: ['katex/dist/katex.min.css', './src/styles/custom.css'],
      sidebar: [
        {
          label: 'Overview',
          items: [
            { label: 'Introduction', link: '/' },
            { label: 'How it works', link: '/how-it-works/' },
          ],
        },
        {
          label: 'Math',
          items: [
            { label: 'Shares and the exchange rate', link: '/math/exchange-rate/' },
            { label: 'Fees', link: '/math/fees/' },
            { label: 'How yield is measured', link: '/math/apr/' },
            { label: 'Rebalancing', link: '/math/rebalancing/' },
            { label: 'Withdrawals', link: '/math/withdrawals/' },
            { label: 'Reward harvesting', link: '/math/reward-harvesting/' },
            { label: 'Incentive streams', link: '/math/incentives/' },
          ],
        },
      ],
    }),
  ],
});
