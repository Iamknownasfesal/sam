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
  /** Cetus `Pool<RewardCoin, Mid>` (first hop). On a staked vault whose CoinIn is the Mid (e.g. samSUI,
   * where vSUI swaps straight to SUI), this is the single-hop `Pool<RewardCoin, CoinIn>` and `midPool`/
   * `midType` are omitted. */
  rewardPool: string;
  /** Cetus `Pool<CoinIn, Mid>` (second hop). Omitted for the single-hop staked route. */
  midPool?: string;
  /** RewardCoin type (e.g. vSUI). */
  rewardType: string;
  /** Mid type (e.g. SUI). Omitted for the single-hop staked route. */
  midType?: string;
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
  /** An LST reward on the staked-SUI reserve (CoinIn is SUI): redeemed back to SUI and folded directly, no
   * swap. Used for samSUI's Suilend sSUI emission. */
  | { kind: 'lst-native'; lstInfo: string; rewardType: string }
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
  /** Additional concurrent rewards this market emits beyond `reward` (Suilend can attach several reward
   * streams to one reserve, e.g. Ember USDC paying both BLUE and sSUI). Each is harvested and valued too. */
  extraRewards?: SuilendReward[];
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
    /** Suilend's own (core) package, for constructing its `RateLimiterExemption` type. */
    suilendCore: string;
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
    sam: '0x6f3c9ce6b1f496974066ab37640eb09017a6b9d392138039021db4e4e4c6032c',
    samType: '0x6f3c9ce6b1f496974066ab37640eb09017a6b9d392138039021db4e4e4c6032c',
    apr: '0xd4450b190660b6df4eeb7151dfc249e565ed727aea37bf9aea9266bcece6d8af',
    scallop: '0x13e5a8e8a29b62fed77dfd0cd8d35a08d55e690dba2b430437449f135cd09ec9',
    suilend: '0xf28ffed06bc7d07fca5d6044dd089ba8db46b0d97f506fe98c008cabc864fad5',
    suilendCore: '0xf95b06141ed4a174f239417323bde3f209b972f5930d8521ea38a52aff3a6ddf',
    naviAdapter: '0x90f21445ffb8786a327c31949a70d67c46576cb66c8913db1a689ab72829bf60',
    samSui: '0x35e9d80fae26caac6752d8d3c86ba3121bbbef0ba3c2640abc830c28e9363a8d',
    samUsdc: '0x7287f5a7f06e456252222302fdb4acbb4f410b9d2176d0eb8ab7c416303d348c',
  },
  allowedVersions: '0x4fd09a08e873756409d86ca8517dedcb8fb689e1db941bc675f95be5ee3fe819',
  acl: '0x5dc257aede5e9fa710a397b1a5e1584ce83b4dcbec3fa0b59fc3f09dd6aee06c',
  admin: '0xa349975343ccbbc7af0d20d69f0c634858a89f75bcc4139030d8739148327fa4',
  suiSystemState: '0x0000000000000000000000000000000000000000000000000000000000000005',
  clock: '0x0000000000000000000000000000000000000000000000000000000000000006',
  vaults: [
    {
      id: 'samSUI',
      symbol: 'samSUI',
      coinType: '0x2::sui::SUI',
      samCoinType: '0x35e9d80fae26caac6752d8d3c86ba3121bbbef0ba3c2640abc830c28e9363a8d::samsui::SAMSUI',
      decimals: 9,
      staked: true,
      state: '0x0f386c1f036d55b8d8d16b7a8738d6e51a5adf06707fbc236eb4fd3381bba6c1',
      coinMetadata: '0x5178b970e8675c052210cb589e556ce73628a3d48d718c0a71d1ce93baff98d2',
      adapters: {
        scallop: '0xa654194addc43608c8566ca3d7c985201af1288e93c431eb45a73182f4e5b7cd',
        navi: '0x377d1f4a67fa3de9b5a80b003b52e89e2cf06d663652c86916f6c8366190dce0',
      },
      scallop: { poolType: '0x2::sui::SUI', market: SCALLOP_MARKET, version: SCALLOP_VERSION },
      suilendMarkets: [
        {
          id: 'main',
          adapter: '0xd5fd236c410f43c0949f416905f083b7e03ab9a79bd3d260868b96478bf54034',
          lendingMarket: SUILEND_MARKET,
          poolType: SUILEND_MAIN_POOL,
          reserveArrayIndex: 0,
          staked: true,
          // Staked SUI reserve pays sSUI: redeem sSUI -> SUI (SpringSUI) and fold directly (vault coin is SUI).
          reward: { kind: 'lst-native', lstInfo: SSUI_LST_INFO, rewardType: SSUI_TYPE },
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
        // The staked SUI reserve pays a vSUI (Volo) supply reward, swapped vSUI -> SUI in a single Cetus hop
        // (vSUI is coin A of the pool, SUI is the vault's CoinIn).
        rewards: {
          cetusConfig: CETUS_GLOBAL_CONFIG,
          rewardFund: '0x7093cf7549d5e5b35bfde2177223d1050f71655c7f676a5e610ee70eb4d93b5c',
          rewardPool: VSUI_SUI_POOL,
          rewardType: VSUI_TYPE,
          assetCoinTypes: ['0000000000000000000000000000000000000000000000000000000000000002::sui::SUI'],
          ruleIds: ['0xd483f186fa678d5f93912f5960f97f29796c12902245b79b9b7a87a4ca407e5a'],
        },
      },
    },
    {
      id: 'samUSDC',
      symbol: 'samUSDC',
      coinType: USDC_TYPE,
      samCoinType: '0x7287f5a7f06e456252222302fdb4acbb4f410b9d2176d0eb8ab7c416303d348c::samusdc::SAMUSDC',
      decimals: 6,
      staked: false,
      state: '0x57b0fbc9b3d299015480b56ff7cee04b7191ac9c2f6a8f75f1044b4366b5b5ae',
      // coin_registry Currency (shared) for the SamCoin.
      coinMetadata: '0xf2d4f94469ec8a87c503dff36cbf7251163bc029630ddcb37f2252cf35348aa4',
      adapters: {
        scallop: '0xe2a2f9987e60d29b95748e26fa20e4b8cac4f2baf0217ec82aa8ca2dc2a8c3a7',
        navi: '0x3780231db7952541fc8ba057356ad9eac505ec6bc8dc955355686f58a76d904f',
      },
      scallop: { poolType: USDC_TYPE, market: SCALLOP_MARKET, version: SCALLOP_VERSION },
      suilendMarkets: [
        {
          id: 'main',
          adapter: '0x08014988e6d0e2af1458ef2e322f9dbf1fa7be3cdbc085ef1d90069232d64e04',
          lendingMarket: SUILEND_MARKET,
          poolType: SUILEND_MAIN_POOL,
          reserveArrayIndex: 7,
          staked: false,
          // Main USDC reserve pays sSUI: redeem sSUI -> SUI (SpringSUI), swap SUI -> USDC on Cetus.
          reward: { kind: 'lst', cetusConfig: CETUS_GLOBAL_CONFIG, lstInfo: SSUI_LST_INFO, midPool: USDC_SUI_POOL, rewardType: SSUI_TYPE },
        },
        {
          id: 'ember',
          adapter: '0xdd0928c590af39566f94382d241790b7e686dbc42e3d14774b940446e78667c0',
          lendingMarket: EMBER_MARKET,
          poolType: EMBER_POOL,
          reserveArrayIndex: 1,
          staked: false,
          // Ember reserve pays BLUE (swap BLUE -> SUI -> USDC on Cetus) and, since 2026-07, also sSUI
          // (redeem sSUI -> SUI via SpringSUI, then SUI -> USDC), harvested + valued as a second stream.
          reward: { kind: 'cetus', cetusConfig: CETUS_GLOBAL_CONFIG, rewardPool: BLUE_SUI_POOL, midPool: USDC_SUI_POOL, rewardType: BLUE_TYPE, midType: SUI_TYPE, rewardIndex: 4 },
          extraRewards: [{ kind: 'lst', cetusConfig: CETUS_GLOBAL_CONFIG, lstInfo: SSUI_LST_INFO, midPool: USDC_SUI_POOL, rewardType: SSUI_TYPE }],
        },
        {
          id: 'matrixdock',
          adapter: '0x2da576af891c96abcd30dcdc1cbe6d268d2261c06df0e44932a7624061b0e31f',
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
  const all = [market.reward, ...(market.extraRewards ?? [])];
  return all.filter((r) => r.kind !== 'none').map((r) => rewardSymbol((r as { rewardType: string }).rewardType));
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
