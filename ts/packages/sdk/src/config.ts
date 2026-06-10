/**
 * Static, on-chain configuration for the SAM protocol (mainnet).
 *
 * Each vault is a `SAMState<CoinIn, SamCoin>` deployed over Scallop + Suilend + NAVI. Each protocol lives
 * in its own adapter package (`scallop`, `suilend`, `naviAdapter`) because NAVI and Suilend pin
 * incompatible Switchboard oracle versions and so cannot share a Move package's linkage; the deposit /
 * withdraw / rebalance flow is composed across packages at the PTB level (see client.ts).
 */

export type Network = 'mainnet' | 'testnet';

/** One reward token a NAVI reserve emits, swapped to `CoinIn` via the 2-hop Cetus route
 * `RewardCoin -> Mid -> CoinIn` during approve (e.g. native USDC pays vSUI, routed vSUI -> SUI -> USDC). */
export interface NaviRewardConfig {
  /** Cetus GlobalConfig (shared). */
  cetusConfig: string;
  /** NAVI `RewardFund<RewardCoin>` the emission is paid out of. */
  rewardFund: string;
  /** Cetus `Pool<RewardCoin, Mid>` (first hop). */
  rewardPool: string;
  /** Cetus `Pool<CoinIn, Mid>` (second hop). */
  midPool: string;
  /** RewardCoin type (e.g. vSUI). */
  rewardType: string;
  /** Mid type (e.g. SUI). */
  midType: string;
  /** `set_reward_config` selectors: NAVI claim asset coin-type strings, ascii, NO `0x` prefix. */
  assetCoinTypes: string[];
  /** `set_reward_config` selectors: NAVI reward rule ids (parallel to `assetCoinTypes`). */
  ruleIds: string[];
}

export interface NaviRefs {
  storage: string;
  pool: string;
  incentiveV2: string;
  incentiveV3: string;
  priceOracle: string;
  /** NAVI reserve asset id (SUI = 0, native USDC = 10). */
  asset: number;
  /** Whether NAVI liquid-stakes this reserve (SUI) and so needs the staked withdraw flow. */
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
  /** Reward emission to harvest during approve (e.g. native USDC pays vSUI). Omitted if the reserve
   * pays no reward beyond base interest. */
  rewards?: NaviRewardConfig;
}

/** The reward a Suilend market emits (each `SAMState` can hold the main pool plus isolated markets, and
 * each market pays its own reward). */
export type SuilendReward =
  | { kind: 'none' }
  /** An LST reward (e.g. sSUI): redeemed back to SUI via its liquid-staking object, then SUI -> CoinIn. */
  | { kind: 'lst'; cetusConfig: string; lstInfo: string; midPool: string; rewardType: string }
  /** A plain token reward (e.g. BLUE, DEEP): swapped to CoinIn via the 2-hop Cetus route
   * `RewardCoin -> Mid -> CoinIn`. `rewardIndex` is the market's reward-emission slot (deploy-time). */
  | {
      kind: 'cetus';
      cetusConfig: string;
      rewardPool: string;
      midPool: string;
      rewardType: string;
      midType: string;
      rewardIndex: number;
    };

/** One Suilend market a vault is deployed across. Each market is a distinct `LendingMarket<Pool>` with a
 * unique `Pool` type, so it registers as its own protocol (witnessed by `SuilendWitness<Pool, SamCoin>`). */
export interface SuilendMarketConfig {
  /** Short label, e.g. 'main' | 'ember' | 'matrixdock'. */
  id: string;
  /** The `SuilendAdapter<Pool, CoinIn, SamCoin>` shared object for this market. */
  adapter: string;
  lendingMarket: string;
  /** The market's unique `Pool` type. */
  poolType: string;
  /** Reserve array index within the lending market (deploy-time `new()` param). */
  reserveArrayIndex: number;
  /** true => the staked-SUI market (uses the unstake flow on withdraw). */
  staked: boolean;
  reward: SuilendReward;
}

export interface VaultConfig {
  id: string;
  symbol: string;
  coinType: string;
  samCoinType: string;
  decimals: number;
  /** Whether the Scallop/NAVI reserves are the staked-SUI flow (true) or non-staked (USDC). */
  staked: boolean;
  state: string;
  coinMetadata: string;
  adapters: { scallop: string; navi: string };
  scallop: { poolType: string; market: string; version: string };
  /** The Suilend markets this vault is deployed across (main pool plus any isolated markets). */
  suilendMarkets: SuilendMarketConfig[];
  navi: NaviRefs;
}

export interface SamConfig {
  network: Network;
  rpcUrl: string;
  packages: {
    sam: string;
    samType: string;
    apr: string;
    scallop: string;
    suilend: string;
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
const SUI_TYPE = '0x0000000000000000000000000000000000000000000000000000000000000002::sui::SUI';
const VSUI_TYPE = '0x549e8b69270defbfafd4f94e17ec44cdbdd99820b33bda2278dea3b9a32d3f55::cert::CERT';
const CETUS_GLOBAL_CONFIG = '0xdaa46292632c3c4d8f31f23ea0f9b36a28ff3677e9684980e4438403a67a3d8f';
/** Cetus Pool<USDC, SUI> (USDC = coin A); shared by the Suilend sSUI and NAVI vSUI reward routes. */
const USDC_SUI_POOL = '0xb8d7d9e66a60c239e7a60110efcf8de6c705580ed924d0dde141f4a0e2c90105';
/** Cetus Pool<vSUI, SUI> (vSUI = coin A); deepest vSUI/SUI pool, first hop of the NAVI vSUI route. */
const VSUI_SUI_POOL = '0x6c545e78638c8c1db7a48b282bb8ca79da107993fcb185f75cedc1f5adb2f535';

// Suilend isolated markets (USDC vault) and their Cetus reward pools (A/B order matches the adapter's
// `CetusPool<Reward, Mid>`).
const EMBER_POOL = '0x423f05ea163ae1bc5c03d75ef70d3e5d887455084118e46c4f76878530a03619::ember_market::EMBER_MARKET';
const EMBER_MARKET = '0x74d92cb095b618f344486f77bcce87fbffc0fe0b46584bb1828bb291a222dda8';
const MATRIXDOCK_POOL = '0xd382f7d6e7596585b3063d5f4607de30a7a81adeb521d6b862b4c57defca746e::Matrixdock_gold::MATRIXDOCK_GOLD';
const MATRIXDOCK_MARKET = '0x8a8d8e138a28de1c637d0b0955e621b017da7010de388db5a18493eca99c5e82';
const BLUE_TYPE = '0xe1b45a0e641b9955a20aa0ad1c1f4ad86aad8afb07296d4085e349a50e90bdca::blue::BLUE';
const DEEP_TYPE = '0xdeeb7a4662eec9f2f3def03fb937a663dddaa2e215b8078a284d026b7946c270::deep::DEEP';
const BLUE_SUI_POOL = '0x040dc6a93bd4f26ea9507c70f19eb1a060fd5cb9c3718db372f4ae711ffbbb29';
const DEEP_SUI_POOL = '0xe01243f37f712ef87e556afb9b1d03d0fae13f96d324ec912daffc339dfdcbd2';
/** SpringSUI sSUI reward on the Suilend main USDC reserve. */
const SSUI_TYPE = '0x83556891f4a0f233ce7b05cfe7f957d4020492a34f5405b2cb9377d060bef4bf::spring_sui::SPRING_SUI';
const SSUI_LST_INFO = '0x15eda7330c8f99c30e430b4d82fd7ab2af3ead4ae17046fcb224aa9bad394f6b';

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
    sam: '0xaa203358f8f1a0cb1842f3a2897c19a8f3f9f25610e439d1125cb62d57cbdd58',
    samType: '0x5ac0f948102c72f09f048d83d817feb26288edf035e71e3e59b74260f4df806d',
    apr: '0xf31c521a1031735e5557f16eafb1b5f884390e4ba7d81790443b7af9b79ac518',
    scallop: '0x6e581aee69eed6b8b5126d637c0ee5343fc91f2bb15773df71a0d50764ffac15',
    suilend: '0x02fb3c19deeefd3adc87c40631d10be89bd8fa22934936f16782ee415a2a6fdd',
    naviAdapter: '0xe0d3c395ad1d54d11d295688b6db0f80180c7563ed1e62103294ddba9f150481',
    samSui: '0x7e27219b5615f53c84c6b4d15b8a2bc63359a54789d8f1350a4f1131fad4a1a2',
    samUsdc: '0x116c4d84ddd4329da6274d153a8ff52d3d6150273b7c8b38621174211bc8f044',
  },
  allowedVersions: '0xdf7292e06610cfa981c91467ad16d377421ee3f3532f867e7dc5278b75e4d89e',
  acl: '0x54dc87e294ee716e9d719aa20fd7b46efa1c03948f0f560e10727f355cb055ac',
  admin: '0xe600eaa4b4da8fa258e693a621f250dff18539af5caacf4cf74847410c1e7448',
  suiSystemState: '0x0000000000000000000000000000000000000000000000000000000000000005',
  clock: '0x0000000000000000000000000000000000000000000000000000000000000006',
  vaults: [
    {
      id: 'samSUI',
      symbol: 'samSUI',
      coinType: '0x2::sui::SUI',
      samCoinType: '0x7e27219b5615f53c84c6b4d15b8a2bc63359a54789d8f1350a4f1131fad4a1a2::samsui::SAMSUI',
      decimals: 9,
      staked: true,
      state: '0x495af1a97c8954e2a7c2a50762e162416d2bd45916c2d011968f1e691909314f',
      coinMetadata: '0x1f2eaf6aaa8b2bff073e7b19cc549f29595bef0545ca18fed0afdb194703bdeb',
      adapters: {
        scallop: '0x1a322347757a542fbfe0657e871e7e048d81040ff3daba5f3e3f1b535971a6d3',
        navi: '0x5d7987151245dabfe8ea072725e39dd5369a3e0654860e225d60824c769a0b45',
      },
      scallop: { poolType: '0x2::sui::SUI', market: SCALLOP_MARKET, version: SCALLOP_VERSION },
      suilendMarkets: [
        {
          id: 'main',
          adapter: '0x0b2ace792cd0f9f81ed8a907c2376551b4cbf9a7ba7758f78459b7bdb3ff0bb6',
          lendingMarket: SUILEND_MARKET,
          poolType: SUILEND_MAIN_POOL,
          reserveArrayIndex: 0,
          staked: true,
          reward: { kind: 'none' },
        },
      ],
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
      samCoinType: '0x116c4d84ddd4329da6274d153a8ff52d3d6150273b7c8b38621174211bc8f044::samusdc::SAMUSDC',
      decimals: 6,
      staked: false,
      state: '0x4edbcc8dc54d9733fa6f2301d083069d324b685cdd9375446996c8c7ea5b8bbd',
      // coin_registry Currency (shared) for the SamCoin.
      coinMetadata: '0x0113affa852187234bd4b1ebda03096e830a50885d80c3601d17a4b977e89c5c',
      adapters: {
        scallop: '0xc9945e52b4c9fedce0e64e7940d23fe5a23845916a75a45cb566fa08062c3290',
        navi: '0xe2ec6f59c341f18d15bbeda0fceedc26b34b15a6b415cf541b98040d938c6d0f',
      },
      scallop: { poolType: USDC_TYPE, market: SCALLOP_MARKET, version: SCALLOP_VERSION },
      suilendMarkets: [
        {
          id: 'main',
          adapter: '0x4dda4f42beddcafbec53ae22b474ca08988b338b2aab328d68c48723e3c6028d',
          lendingMarket: SUILEND_MARKET,
          poolType: SUILEND_MAIN_POOL,
          reserveArrayIndex: 7,
          staked: false,
          // Main USDC reserve pays sSUI: redeem sSUI -> SUI (SpringSUI), swap SUI -> USDC on Cetus.
          reward: { kind: 'lst', cetusConfig: CETUS_GLOBAL_CONFIG, lstInfo: SSUI_LST_INFO, midPool: USDC_SUI_POOL, rewardType: SSUI_TYPE },
        },
        {
          id: 'ember',
          adapter: '0xdf25a63003971e46a5e9f8b10c519dd765efebd1e6f797f6f111ef49be07f88c',
          lendingMarket: EMBER_MARKET,
          poolType: EMBER_POOL,
          reserveArrayIndex: 1,
          staked: false,
          // Ember reserve pays BLUE: swap BLUE -> SUI -> USDC on Cetus.
          reward: { kind: 'cetus', cetusConfig: CETUS_GLOBAL_CONFIG, rewardPool: BLUE_SUI_POOL, midPool: USDC_SUI_POOL, rewardType: BLUE_TYPE, midType: SUI_TYPE, rewardIndex: 4 },
        },
        {
          id: 'matrixdock',
          adapter: '0xd1bdaa676b2bfc990078f2acf234de95d4f7563a84c84c6815f87ed2da3923f5',
          lendingMarket: MATRIXDOCK_MARKET,
          poolType: MATRIXDOCK_POOL,
          reserveArrayIndex: 1,
          staked: false,
          // Matrixdock reserve pays DEEP: swap DEEP -> SUI -> USDC on Cetus.
          reward: { kind: 'cetus', cetusConfig: CETUS_GLOBAL_CONFIG, rewardPool: DEEP_SUI_POOL, midPool: USDC_SUI_POOL, rewardType: DEEP_TYPE, midType: SUI_TYPE, rewardIndex: 14 },
        },
      ],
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
        // Native USDC reserve pays a vSUI (Volo) supply reward, routed vSUI -> SUI -> USDC on Cetus.
        rewards: {
          cetusConfig: CETUS_GLOBAL_CONFIG,
          rewardFund: '0x7093cf7549d5e5b35bfde2177223d1050f71655c7f676a5e610ee70eb4d93b5c',
          rewardPool: VSUI_SUI_POOL,
          midPool: USDC_SUI_POOL,
          rewardType: VSUI_TYPE,
          midType: SUI_TYPE,
          assetCoinTypes: ['dba34672e30cb065b1f93e3ab55318768fd6fef66c15942c9f7cb846e2f900e7::usdc::USDC'],
          ruleIds: ['0xae82946d6cae4d5e7a779325394959fd7c2505405de71b2c01a2aac6ec3ab9da'],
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

/** Human ticker for a reward coin type (the adapters harvest these and swap them to the underlying). */
export function rewardSymbol(coinType: string): string {
  const last = coinType.split('::').pop() ?? coinType;
  const known: Record<string, string> = { SPRING_SUI: 'sSUI', CERT: 'vSUI', BLUE: 'BLUE', DEEP: 'DEEP' };
  return known[last] ?? last;
}

/** Reward symbols a suilend market emits ([] for a no-reward market). */
export function marketRewards(market: SuilendMarketConfig): string[] {
  return market.reward.kind === 'none' ? [] : [rewardSymbol(market.reward.rewardType)];
}

/** The distinct set of bonus reward tokens a vault harvests across all its markets + NAVI. */
export function vaultRewards(vault: VaultConfig): string[] {
  const set = new Set<string>();
  for (const m of vault.suilendMarkets) for (const r of marketRewards(m)) set.add(r);
  if (vault.navi.rewards) set.add(rewardSymbol(vault.navi.rewards.rewardType));
  return [...set];
}

/** Display label for a protocol-allocation key ('scallop' | 'suilend:<id>' | 'navi'). */
export function protocolLabel(key: string): string {
  if (key === 'scallop') return 'Scallop';
  if (key === 'navi') return 'NAVI';
  if (key.startsWith('suilend:')) {
    const m = key.slice('suilend:'.length);
    return m === 'main' ? 'Suilend' : `Suilend (${m.charAt(0).toUpperCase() + m.slice(1)})`;
  }
  return key;
}
