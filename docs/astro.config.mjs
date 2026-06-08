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
      head: [
        // Default to the light theme (GitBook-style) unless the visitor has already chosen one.
        {
          tag: 'script',
          content:
            "try{if(!localStorage.getItem('starlight-theme')){localStorage.setItem('starlight-theme','light')}document.documentElement.dataset.theme=localStorage.getItem('starlight-theme')}catch(e){document.documentElement.dataset.theme='light'}",
        },
        // Static social-card image (1500x500). Starlight already emits og/twitter title + description.
        { tag: 'meta', attrs: { property: 'og:image', content: 'https://docs.usesam.xyz/og.png' } },
        { tag: 'meta', attrs: { name: 'twitter:image', content: 'https://docs.usesam.xyz/og.png' } },
        { tag: 'meta', attrs: { name: 'twitter:card', content: 'summary_large_image' } },
      ],
      // Self-hosted fonts + KaTeX stylesheet are bundled (no CDN), so it all renders offline.
      customCss: [
        '@fontsource-variable/geist',
        '@fontsource-variable/geist-mono',
        'katex/dist/katex.min.css',
        './src/styles/custom.css',
      ],
      expressiveCode: { themes: ['github-light-default', 'github-dark-default'] },
      sidebar: [
        {
          label: 'Getting started',
          items: [
            { label: 'Introduction', link: '/' },
            { label: 'Depositing', link: '/getting-started/deposit/' },
            { label: 'Withdrawing', link: '/getting-started/withdraw/' },
            { label: 'Fees and yield', link: '/getting-started/yield/' },
            { label: 'Risks and safety', link: '/getting-started/risks/' },
            { label: 'FAQ', link: '/getting-started/faq/' },
          ],
        },
        {
          label: 'How it works',
          items: [
            { label: 'Overview', link: '/how-it-works/overview/' },
            { label: 'Vaults and share tokens', link: '/how-it-works/vaults/' },
            { label: 'Where your funds go', link: '/how-it-works/where-funds-go/' },
            { label: 'Earning yield', link: '/how-it-works/earning/' },
            { label: 'Rebalancing', link: '/how-it-works/rebalancing/' },
            { label: 'Staying liquid', link: '/how-it-works/liquidity/' },
          ],
        },
        {
          label: 'The math',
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
