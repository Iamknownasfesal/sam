/**
 * Static, on-chain configuration for the SAM protocol.
 *
 * The vault registry describes every deployed samCoin vault and the external
 * protocol objects its adapters need. Mirrors `deployments/mainnet.json`.
 */

export type Network = 'mainnet' | 'testnet';

export interface ScallopRefs {
  /** Marker type used as `ScallopPool` (the first type arg of the scallop adapter). */
  poolType: string;
  market: string;
  version: string;
}

export interface SuilendRefs {
  lendingMarket: string;
  /** `SuilendPool` type arg (e.g. `...::suilend::MAIN_POOL`). */
  poolType: string;
  suiReserveArrayIndex: number;
}

export interface VaultConfig {
  /** Short id, e.g. `samSUI`. */
  id: string;
  symbol: string;
  /** Fully-qualified underlying coin type, e.g. `0x2::sui::SUI`. */
  coinType: string;
  /** Fully-qualified yield-bearing coin type. */
  samCoinType: string;
  decimals: number;
  /** Shared `SAMState<CoinIn, SamCoin>` object id. */
  state: string;
  coinMetadata: string;
  adapters: {
    scallop: string;
    suilend: string;
  };
  scallop: ScallopRefs;
  suilend: SuilendRefs;
}

export interface SamConfig {
  network: Network;
  /** Default fullnode JSON-RPC url. */
  rpcUrl: string;
  packages: {
    sam: string;
    samType: string;
    adapters: string;
    adaptersType: string;
    single: string;
    samSui: string;
  };
  /** Shared `AV` (allowed versions) object. */
  allowedVersions: string;
  suiSystemState: string;
  clock: string;
  vaults: VaultConfig[];
}

export const MAINNET: SamConfig = {
  network: 'mainnet',
  rpcUrl: 'https://fullnode.mainnet.sui.io:443',
  packages: {
    sam: '0x08779f8ce81f55cad157bd679fb745514ba09062c5a82603e369962c4641f2a9',
    samType: '0xd2550407673e08d06c4b1f16f31bb7313e5de02c5212f6e0627250e3bc72f282',
    adapters: '0xd3b18fcfca1b07df7f8d257e2fbc40088453999e4cfe285d41deb0109ce15fa7',
    adaptersType: '0xdb96d18376a5ae96e6bb35a39e36076cb66202d12413e5ed153e5a9f2274c282',
    single: '0x8b3f1b7ed2095562964c9269a5ecb77d8dcfd1eee0eac6b372fcba80da44ba0d',
    samSui: '0x48b646f36bffaf6ae45920d43f89dd260c34170e46bcf3497f6c6d35a23d9a2d',
  },
  allowedVersions: '0x48ad08b595355d0e088f840c68e6ec3749bbbb732380e4221d12edb3b19de19c',
  suiSystemState: '0x0000000000000000000000000000000000000000000000000000000000000005',
  clock: '0x0000000000000000000000000000000000000000000000000000000000000006',
  vaults: [
    {
      id: 'samSUI',
      symbol: 'samSUI',
      coinType: '0x2::sui::SUI',
      samCoinType:
        '0x48b646f36bffaf6ae45920d43f89dd260c34170e46bcf3497f6c6d35a23d9a2d::samsui::SAMSUI',
      decimals: 9,
      state: '0x67d8e0136cdd7a8f1927d7ed5d7c1f4123de9eb00c2c48b9c9b3f3982463ad1f',
      coinMetadata: '0x29b8aa26bf1d73ba3d6ffbe7b931c94958c45ef2d2e264e792f34d22f5729e34',
      adapters: {
        scallop: '0x1dafbd07d104f33d151f15bee703dfc9d55080de3d087c3eddb636ee6da68411',
        suilend: '0xdd4ad0a8ac8dbf0d0146caaccbc32b10e70df647e15c79718199f84b430eb8e2',
      },
      scallop: {
        poolType: '0x2::sui::SUI',
        market: '0xa757975255146dc9686aa823b7838b507f315d704f428cbadad2f4ea061939d9',
        version: '0x07871c4b3c847a0f674510d4978d5cf6f960452795e8ff6f189fd2088a3f6ac7',
      },
      suilend: {
        lendingMarket: '0x84030d26d85eaa7035084a057f2f11f701b7e2e4eda87551becbc7c97505ece1',
        poolType:
          '0xf95b06141ed4a174f239417323bde3f209b972f5930d8521ea38a52aff3a6ddf::suilend::MAIN_POOL',
        suiReserveArrayIndex: 0,
      },
    },
  ],
};

export const CONFIGS: Record<Network, SamConfig> = {
  mainnet: MAINNET,
  // Populate when a testnet deployment exists.
  testnet: { ...MAINNET, network: 'testnet', rpcUrl: 'https://fullnode.testnet.sui.io:443', vaults: [] },
};

export function getVault(config: SamConfig, id: string): VaultConfig {
  const vault = config.vaults.find((v) => v.id === id || v.samCoinType === id);
  if (!vault) throw new Error(`Unknown vault: ${id}`);
  return vault;
}
