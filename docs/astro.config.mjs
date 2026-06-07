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
      // Dark-only, matching the app. Hide the theme toggle and force the dark theme before paint.
      components: { ThemeSelect: './src/components/ThemeSelect.astro' },
      head: [
        {
          tag: 'script',
          content:
            "try{localStorage.setItem('starlight-theme','dark')}catch(e){};document.documentElement.dataset.theme='dark';",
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
      expressiveCode: { themes: ['github-dark-default', 'github-light-default'] },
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
