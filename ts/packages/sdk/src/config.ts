/**
 * Static, on-chain configuration for the SAM protocol (mainnet).
 *
 * Each vault is a `SAMState<CoinIn, SamCoin>` deployed over Scallop + Suilend + NAVI. Scallop/Suilend
 * live in the `adapters` package; NAVI lives in its own `naviAdapter` package (NAVI and Suilend pin
 * incompatible Switchboard oracle versions and so cannot share a Move package), and the deposit /
 * withdraw / rebalance flow is composed across packages at the PTB level (see client.ts).
 */

export type Network = 'mainnet' | 'testnet';

export interface NaviRefs {
  storage: string;
  pool: string;
  incentiveV2: string;
  incentiveV3: string;
  priceOracle: string;
  /** NAVI reserve asset id (SUI = 0, native USDC = 10). */
  asset: number;
  /** Whether NAVI liquid-stakes this reserve (SUI) and so needs the v2 staked withdraw. */
  staked: boolean;
  /** Oracle-update objects: NAVI withdrawals value the account and abort on a stale price, so the
   * feed must be refreshed (`oracle_pro::update_single_price`) in the same PTB before withdrawing. */
  oracle: {
    package: string;
    config: string;
    holder: string;
    /** Switchboard on-demand aggregator (shared across feeds). */
    aggregator: string;
    /** Pyth PriceInfoObject for this asset. */
    pythPriceInfo: string;
    /** NAVI internal feed id (the `feeder` address arg). */
    feedId: string;
  };
}

export interface VaultConfig {
  id: string;
  symbol: string;
  coinType: string;
  samCoinType: string;
  decimals: number;
  /** Whether the Scallop/Suilend reserves are the staked-SUI flow (true) or non-staked (USDC). */
  staked: boolean;
  state: string;
  coinMetadata: string;
  adapters: { scallop: string; suilend: string; navi: string };
  scallop: { poolType: string; market: string; version: string };
  suilend: {
    lendingMarket: string;
    poolType: string;
    /** Reward emissions to harvest. The USDC reserve pays SpringSUI/sSUI rewards, which are accumulated
     * until they cross a floor, then redeemed sSUI -> SUI via SpringSUI and swapped SUI -> USDC on Cetus. */
    rewards?: {
      cetusConfig: string;
      /** SpringSUI LiquidStakingInfo<RewardCoin> object (redeems the LST reward back to SUI). */
      lstInfo: string;
      /** Cetus Pool<CoinIn, SUI> (e.g. USDC/SUI) for the SUI -> underlying leg. */
      midPool: string;
      rewardType: string;
    };
  };
  navi: NaviRefs;
}

export interface SamConfig {
  network: Network;
  rpcUrl: string;
  packages: {
    sam: string;
    samType: string;
    apr: string;
    adapters: string;
    naviAdapter: string;
    samSui: string;
    samUsdc: string;
  };
  allowedVersions: string;
  acl: string;
  admin: string;
  suiSystemState: string;
  clock: string;
  vaults: VaultConfig[];
}

const SUILEND_MARKET = '0x84030d26d85eaa7035084a057f2f11f701b7e2e4eda87551becbc7c97505ece1';
const SUILEND_MAIN_POOL =
  '0xf95b06141ed4a174f239417323bde3f209b972f5930d8521ea38a52aff3a6ddf::suilend::MAIN_POOL';
const SCALLOP_MARKET = '0xa757975255146dc9686aa823b7838b507f315d704f428cbadad2f4ea061939d9';
const SCALLOP_VERSION = '0x07871c4b3c847a0f674510d4978d5cf6f960452795e8ff6f189fd2088a3f6ac7';
const USDC_TYPE = '0xdba34672e30cb065b1f93e3ab55318768fd6fef66c15942c9f7cb846e2f900e7::usdc::USDC';

const NAVI_ORACLE = {
  package: '0x203728f46eb10d19f8f8081db849c86aa8f2a19341b7fd84d7a0e74f053f6242',
  config: '0x1afe1cb83634f581606cc73c4487ddd8cc39a944b951283af23f7d69d5589478',
  holder: '0xaa0315f0748c1f24ddb2b45f7939cff40f7a8104af5ccbc4a1d32f870c0b4105',
  aggregator: '0x1fa7566f40f93cdbafd5a029a231e06664219444debb59beec2fe3f19ca08b7e',
};
const NAVI_SHARED = {
  storage: '0xbb4e2f4b6205c2e2a2db47aeb4f830796ec7c005f88537ee775986639bc442fe',
  incentiveV2: '0xf87a8acb8b81d14307894d12595541a73f19933f88e1326d5be349c7a6f7559c',
  incentiveV3: '0x62982dad27fb10bb314b3384d5de8d2ac2d72ab2dbeae5d801dbdb9efa816c80',
  priceOracle: '0x1568865ed9a0b5ec414220e8f79b3d04c77acc82358f6e5ae4635687392ffbef',
};

export const MAINNET: SamConfig = {
  network: 'mainnet',
  rpcUrl: 'https://fullnode.mainnet.sui.io:443',
  packages: {
    sam: '0x5d3c06b2eecc3f8646d97e61cf2cee826070ec164ec73604d5ab38e51cde7ee4',
    samType: '0xd2550407673e08d06c4b1f16f31bb7313e5de02c5212f6e0627250e3bc72f282',
    apr: '0xb23208de702112f80bc9a36b441c9d5df3be072e7e7157be09d8818cefb57533',
    adapters: '0xa29a3f7a386f50baff8cf5ea98434b062a989c002f1d41186059411f8d335643',
    naviAdapter: '0x10a978aba7fa093bec1b435e2f34a447752ac77cf7ff4c87bc0d6553ba7adb27',
    samSui: '0x9529ce7cc17fe0c8b8f953126bcb0ddb82ac43788314457e92f1bb20024fc41c',
    samUsdc: '0x40e69ded27cd9172331ddee4b71acbd02624da1a4656de851ef66c4cb0655f2f',
  },
  allowedVersions: '0x48ad08b595355d0e088f840c68e6ec3749bbbb732380e4221d12edb3b19de19c',
  acl: '0xa3c2ec7bc61f9697763f380935af32bfa05a5ad98fe605387bcd964250b75b67',
  admin: '0x1a099119801a163f6cdcba6512e7dc9c3a550c46eb8c0b96c084dd69f5b9a76d',
  suiSystemState: '0x0000000000000000000000000000000000000000000000000000000000000005',
  clock: '0x0000000000000000000000000000000000000000000000000000000000000006',
  vaults: [
    {
      id: 'samSUI',
      symbol: 'samSUI',
      coinType: '0x2::sui::SUI',
      samCoinType: '0x9529ce7cc17fe0c8b8f953126bcb0ddb82ac43788314457e92f1bb20024fc41c::samsui::SAMSUI',
      decimals: 9,
      staked: true,
      state: '0xa9274e31a8d5e1bb3b0d951c0dc34771bf619cf4b214ff39d95bad14fc6c37b0',
      coinMetadata: '0x5ece76f0c36785c43e7a6b061d79cb0158dc454bafe43f010a3316d92b15189c',
      adapters: {
        scallop: '0x8932d3105b404fdb3917fff4bb751e7dd316d3759e4a03c75846cb2b444ea465',
        suilend: '0xf159cd50275851e92cd8de7494e19e05bd5b3fbe1afbd497c8f327435b4f30cb',
        navi: '0x04c10a9ffbaeca41fcc5f4056052e8586459476b3d913dc9b9d607b9f3d3b8e8',
      },
      scallop: { poolType: '0x2::sui::SUI', market: SCALLOP_MARKET, version: SCALLOP_VERSION },
      suilend: { lendingMarket: SUILEND_MARKET, poolType: SUILEND_MAIN_POOL },
      navi: {
        ...NAVI_SHARED,
        pool: '0x96df0fce3c471489f4debaaa762cf960b3d97820bd1f3f025ff8190730e958c5',
        asset: 0,
        staked: true,
        oracle: {
          ...NAVI_ORACLE,
          pythPriceInfo: '0x801dbc2f0053d34734814b2d6df491ce7807a725fe9a01ad74a07e9c51396c37',
          feedId: '0x2cab9b151ca1721624b09b421cc57d0bb26a1feb5da1f821492204b098ec35c9',
        },
      },
    },
    {
      id: 'samUSDC',
      symbol: 'samUSDC',
      coinType: USDC_TYPE,
      samCoinType: '0x40e69ded27cd9172331ddee4b71acbd02624da1a4656de851ef66c4cb0655f2f::samusdc::SAMUSDC',
      decimals: 6,
      staked: false,
      state: '0x91fe043eb05a6ddf85a3af17bc8cbdf986f721df21b0ae4230a7b70e2dc9fe92',
      coinMetadata: '0xad59c21560e8830efbcd7d4ba12cb740de4b47c7ba6193903d9d4ba7b4f69f45',
      adapters: {
        scallop: '0xc8be52630c61a0e12589d293363f4f87d383b07858253c36d8333a37d56ece65',
        suilend: '0x3e8be4e0af10bf03ef97d6de1f2ebc77f8f6659a627dd0960621cc1d350bd1f2',
        navi: '0xf32ab13613758fa6deda412b59621017b536d55eb1722dd8fea5ca3007221a37',
      },
      scallop: { poolType: USDC_TYPE, market: SCALLOP_MARKET, version: SCALLOP_VERSION },
      suilend: {
        lendingMarket: SUILEND_MARKET,
        poolType: SUILEND_MAIN_POOL,
        rewards: {
          cetusConfig: '0xdaa46292632c3c4d8f31f23ea0f9b36a28ff3677e9684980e4438403a67a3d8f',
          lstInfo: '0x15eda7330c8f99c30e430b4d82fd7ab2af3ead4ae17046fcb224aa9bad394f6b',
          midPool: '0xb8d7d9e66a60c239e7a60110efcf8de6c705580ed924d0dde141f4a0e2c90105',
          rewardType: '0x83556891f4a0f233ce7b05cfe7f957d4020492a34f5405b2cb9377d060bef4bf::spring_sui::SPRING_SUI',
        },
      },
      navi: {
        ...NAVI_SHARED,
        pool: '0xa3582097b4c57630046c0c49a88bfc6b202a3ec0a9db5597c31765f7563755a8',
        asset: 10,
        staked: false,
        oracle: {
          ...NAVI_ORACLE,
          pythPriceInfo: '0x5dec622733a204ca27f5a90d8c2fad453cc6665186fd5dff13a83d0b6c9027ab',
          feedId: '0xe120611435395f144b4bcc4466a00b6b26d7a27318f96e148648852a9dd6b31c',
        },
      },
    },
  ],
};

export const CONFIGS: Record<Network, SamConfig> = {
  mainnet: MAINNET,
  testnet: { ...MAINNET, network: 'testnet', rpcUrl: 'https://fullnode.testnet.sui.io:443', vaults: [] },
};

export function getVault(config: SamConfig, id: string): VaultConfig {
  const vault = config.vaults.find((v) => v.id === id || v.samCoinType === id);
  if (!vault) throw new Error(`Unknown vault: ${id}`);
  return vault;
}
