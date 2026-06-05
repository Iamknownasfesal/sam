'use client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { DAppKitProvider } from '@mysten/dapp-kit-react';
import { useState, type ReactNode } from 'react';
import { dAppKit } from '@/lib/dapp-kit';
import { WalletModalProvider } from '@/components/ConnectWallet';

export function Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(() => new QueryClient());

  return (
    <QueryClientProvider client={queryClient}>
      <DAppKitProvider dAppKit={dAppKit}>
        <WalletModalProvider>{children}</WalletModalProvider>
      </DAppKitProvider>
    </QueryClientProvider>
  );
}
