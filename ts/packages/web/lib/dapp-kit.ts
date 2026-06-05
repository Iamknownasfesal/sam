import { createDAppKit } from '@mysten/dapp-kit-react';
import { SuiGrpcClient } from '@mysten/sui/grpc';

const GRPC_URL = process.env.NEXT_PUBLIC_GRPC_URL ?? 'https://fullnode.mainnet.sui.io:443';

export const dAppKit = createDAppKit({
  networks: ['mainnet'],
  defaultNetwork: 'mainnet',
  createClient(network) {
    return new SuiGrpcClient({ network, baseUrl: GRPC_URL });
  },
});

declare module '@mysten/dapp-kit-react' {
  interface Register {
    dAppKit: typeof dAppKit;
  }
}
