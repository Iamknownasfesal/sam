import type { Metadata } from 'next';
import { Geist_Mono } from 'next/font/google';
import './globals.css';
import { Providers } from './providers';
import { RiskModal } from '@/components/RiskModal';

const geistMono = Geist_Mono({ subsets: ['latin'], variable: '--font-geist-mono' });

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://usesam.xyz';
const TITLE = 'SAM · Smart Asset Management for Sui';
const DESCRIPTION =
  'An intelligent liquidity engine that automatically allocates assets to the most profitable protocols on Sui, maximizing yield while preserving liquidity.';

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: TITLE, template: '%s · SAM' },
  description: DESCRIPTION,
  applicationName: 'SAM',
  keywords: ['SAM', 'Sui', 'DeFi', 'yield', 'liquidity', 'smart assets', 'samSUI', 'samUSDC'],
  openGraph: {
    type: 'website',
    siteName: 'SAM',
    title: TITLE,
    description: DESCRIPTION,
    url: SITE_URL,
  },
  twitter: {
    card: 'summary_large_image',
    title: TITLE,
    description: DESCRIPTION,
  },
  icons: {
    icon: '/icon.svg',
    shortcut: '/icon.svg',
    apple: '/icon.svg',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={geistMono.variable}>
      <body>
        <Providers>
          {children}
          <RiskModal />
        </Providers>
      </body>
    </html>
  );
}
