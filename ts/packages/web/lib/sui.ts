import { SuiGrpcClient } from '@mysten/sui/grpc';

const GRPC_URL = process.env.NEXT_PUBLIC_GRPC_URL ?? 'https://fullnode.mainnet.sui.io:443';

/** gRPC (grpc-web) client for reads + tx confirmation. Use `.core` for the unified read API. */
export const suiClient = new SuiGrpcClient({ network: 'mainnet', baseUrl: GRPC_URL });
