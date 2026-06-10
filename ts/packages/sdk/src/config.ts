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

/** One live Current reward stream resolved at build time from the reserve's deposit-side
 * `PoolRewardManager`. Current rotates its emission slots (a fixed index drifts out of date and the claim
 * aborts), so the active `(rewardType, rewardIndex)` is read fresh per transaction rather than pinned. A
 * stream paid in the vault's own coin folds directly (`native`); any other is swapped to `CoinIn` in a
 * single Cetus hop on the pinned `Pool<CoinIn, RewardCoin>`. */
export interface CurrentRewardStream {
  /** Reward-manager side: 0 = deposit (the only side a supply-only vault earns). */
  rewardType: number;
  /** Slot index into the manager's `pool_rewards` vector. */
  rewardIndex: number;
  rewardCoinType: string;
  /** true => `rewardCoinType === vault.coinType`, folded directly with no swap. */
  native: boolean;
  /** Cetus `Pool<CoinIn, RewardCoin>` for the swap (set only when `native` is false). */
  swapPool?: string;
}

/** Per-vault Current adapter wiring. Present once Current is deployed and registered for the vault; absent
 * vaults skip the Current leg entirely. */
export interface CurrentRefs {
  /** The `CurrentAdapter<CoinIn, SamCoin>` shared object. */
  adapter: string;
  /** The reserve's deposit-side `PoolRewardManager` (a `Field<TypeName, PoolRewardManager>` object), read
   * at build time to resolve the live reward-slot indices. */
  depositRewardManager: string;
  /** The reserve's `ReserveBalance` field (holds `underlying_balance`); read at build time for the depth +
   * available-liquidity snapshot, since Current exposes no public on-chain reserve-cash accessor. */
  reserveBalance: string;
  /** Pyth `PriceInfoObject` for this vault's coin. Current's `withdraw_as_coin` aborts on a stale x_oracle
   * price (8000010), so `refresh_usd_price` copies this (Pyth-keeper-fresh) feed into the x_oracle in the
   * same PTB before any withdraw. */
  pythPriceInfo: string;
  /** Reward coin types this reserve emits, for display (includes native rewards folded directly with no
   * swap, which carry no `rewardPools` entry). */
  rewardCoins: string[];
  /** Pinned Cetus `Pool<CoinIn, RewardCoin>` per reward coin that must be swapped to `CoinIn`. */
  rewardPools: { rewardCoinType: string; pool: string }[];
}

/** Resolved-at-build Current approve context: the live reward streams plus the reserve's withdrawable cash
 * (both read off-chain, since Current rotates slots and exposes no on-chain cash accessor). */
export interface CurrentApproveContext {
  streams: CurrentRewardStream[];
  reserveCash: bigint;
}

/** The Current protocol's shared singletons, common to every vault deployed over it. */
export interface CurrentShared {
  app: string;
  market: string;
  registry: string;
  xOracle: string;
  /** The x_oracle package id (target of `user_oracle::refresh_usd_price`). */
  xOraclePkg: string;
  mainMarketType: string;
  cetusConfig: string;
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
  /** Current adapter wiring, present once Current is deployed for this vault. */
  current?: CurrentRefs;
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
    current: string;
    samSui: string;
    samUsdc: string;
  };
  allowedVersions: string;
  acl: string;
  admin: string;
  suiSystemState: string;
  clock: string;
  /** Current protocol shared singletons (undefined until Current is deployed). */
  currentShared?: CurrentShared;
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

// Current (cToken lending) shared singletons. `MainMarket` is the single market all our reserves live in;
// App / Market / Registry / XOracle are global shared objects passed by reference into deposit / withdraw /
// reward calls. The per-reserve deposit-side `PoolRewardManager`s (read to resolve live reward slots) are
// pinned per vault in `CurrentRefs.depositRewardManager`.
const CURRENT_PROTOCOL_PKG = '0xfe1d8929d13b00aaecd7642dec1c6d41cab82882a1b139efa46bf61dfd6380bf';
const CURRENT_SHARED: CurrentShared = {
  app: '0xd4395f77a48f6d64af2008280c8dc06ee0fe69953a141e683935f6086d849177',
  market: '0x41f3d76aee8b20e53f7d0d395fdc09e241e683c7bc5d0f69674b545ee42549df',
  registry: '0x53785858526d8ed3826cfc245b0fd53f16179036f38fc024c3851ef07b1538d7',
  xOracle: '0x7aca2c7d1aa11640f8de16c4b6a2c3a672eb69872eddd59ed22a073908840e1a',
  xOraclePkg: '0x144c57d6014488bc71c0902bddff482af090d13e2c61333ed903fe088220a92c',
  mainMarketType: `${CURRENT_PROTOCOL_PKG}::market_type::MainMarket`,
  cetusConfig: CETUS_GLOBAL_CONFIG,
};
// Pyth PriceInfoObjects per coin (kept fresh by Pyth keepers); same feeds NAVI reads.
const CURRENT_SUI_PYTH = '0x801dbc2f0053d34734814b2d6df491ce7807a725fe9a01ad74a07e9c51396c37';
const CURRENT_USDC_PYTH = '0x5dec622733a204ca27f5a90d8c2fad453cc6665186fd5dff13a83d0b6c9027ab';
// Deposit-side `PoolRewardManager` (Field<TypeName, PoolRewardManager>) per reserve, read at build time to
// resolve the active reward slot. Both reserves currently emit SUI on the deposit side.
const CURRENT_SUI_REWARD_MANAGER = '0xfb619cf2bd2980ebce1659abf9221d9b1b8ba0fa07b789aadc1b0c864c531ef7';
const CURRENT_USDC_REWARD_MANAGER = '0xa8ff2be08d9fa4c887de7d5abb254c3983c90dfc6147b767c9fce692824c55a1';
// `ReserveBalance` field per reserve (holds `underlying_balance`), read at build time for the depth snapshot.
const CURRENT_SUI_RESERVE = '0xfb094367ba02f778081335bc558f0ed735c63489a3eb9e8d13034558db5ee800';
const CURRENT_USDC_RESERVE = '0x296bad48a22775cf8e343acb2f33d2a6c0dfa1d160c40b6a2b0ba3cb92bf7e31';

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
    sam: '0x6ca43acc2a33139ec1cb6a3d09cc92e30568ba06601052e80a468955a0f0a8dc',
    samType: '0x6ca43acc2a33139ec1cb6a3d09cc92e30568ba06601052e80a468955a0f0a8dc',
    apr: '0xf502a782f074f486b3cf13f786ad5be818762902d9f1502b5fa4248aaba2081a',
    scallop: '0xacde5f7612bab1acd18de9e55b8ecc45dfc8ea3c4debc73bf728f6fcd88babe8',
    suilend: '0x08c569fb47138d7a5630f7c437b9db8d1362509f07b56d4624a8c4d6258a8dd5',
    naviAdapter: '0x00c845de19ba5127c2172c6a6680cb233fe0d8b8a86b88aeda79c589f23cc214',
    current: '0xbc56bc220a1bb28aeee63c23c9ea8eb3f3f9dd803d5c1ae27ffe472647259ffb',
    samSui: '0x3e0f023c619066160db6273de4d1e5f248f3e19178562a0351020f114ed0d4dd',
    samUsdc: '0x2db1de090f770991849ae3c81104b4e51c6f801095ce838ff8b8c96e3fa8c806',
  },
  allowedVersions: '0xeffbdcc67fbd9ced52e28907cbff19a0cbec2408cf4d6b487cbe3233e9cd8709',
  acl: '0x6442a9cf4ce685f5b542f6a26289b28537dd9951fa50f03d97c35f2aa30a7c04',
  admin: '0xf7d0d882500d63f9b0c2afeda55823e29b281ead4c8124a8cf532784b482516c',
  suiSystemState: '0x0000000000000000000000000000000000000000000000000000000000000005',
  clock: '0x0000000000000000000000000000000000000000000000000000000000000006',
  currentShared: CURRENT_SHARED,
  vaults: [
    {
      id: 'samSUI',
      symbol: 'samSUI',
      coinType: '0x2::sui::SUI',
      samCoinType: '0x3e0f023c619066160db6273de4d1e5f248f3e19178562a0351020f114ed0d4dd::samsui::SAMSUI',
      decimals: 9,
      staked: true,
      state: '0x4cf305997251a9c2dd841ec2859253182755dec7e20c5f8724c23037fb0b6cbb',
      coinMetadata: '0x77021fb8f00fc3e39b86f0842138ba02d98750f5bd29e68a16acb7977c1b2865',
      adapters: {
        scallop: '0xcfcef649187a20415b9e6937b5bb24fcf37d89996c7a8fb351fa828f25fbd8e4',
        navi: '0x2e2e279cbdbf95a49796b88e5dba03f748b3f828dcb3619364cea4b84b4ae3b9',
      },
      scallop: { poolType: '0x2::sui::SUI', market: SCALLOP_MARKET, version: SCALLOP_VERSION },
      suilendMarkets: [
        {
          id: 'main',
          adapter: '0x05727575db0e08bc7d7b14e546b07e390d85a3a7e47dda06cad55816e67b5c26',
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
      },
      // SUI reserve pays a SUI deposit reward, folded directly (no swap).
      current: {
        adapter: '0xbc62c719b2bb0e5915b24e3112431a5d06f43e4b3bfd091012bf5ae3593f1420',
        depositRewardManager: CURRENT_SUI_REWARD_MANAGER,
        reserveBalance: CURRENT_SUI_RESERVE,
        pythPriceInfo: CURRENT_SUI_PYTH,
        // SUI deposit reward, folded directly (native, no swap).
        rewardCoins: [SUI_TYPE],
        rewardPools: [],
      },
    },
    {
      id: 'samUSDC',
      symbol: 'samUSDC',
      coinType: USDC_TYPE,
      samCoinType: '0x2db1de090f770991849ae3c81104b4e51c6f801095ce838ff8b8c96e3fa8c806::samusdc::SAMUSDC',
      decimals: 6,
      staked: false,
      state: '0x978282378992e011ef3a563c57cc0a00c5bcf596b2e167bf8b06fa694cb99e4b',
      // coin_registry Currency (shared) for the SamCoin.
      coinMetadata: '0xe6054800c0b7e052a294ec5a0bb309de05b380798428619238a06c4deb13ff2a',
      adapters: {
        scallop: '0x52a4a2ab523acaa99a2bd5787de767803a85e07d886b6a24d3d9ae384772dc87',
        navi: '0xbd3540d9a3e533f542599731cefcd71073ca743ec0afa2f956259fdaf39187c8',
      },
      scallop: { poolType: USDC_TYPE, market: SCALLOP_MARKET, version: SCALLOP_VERSION },
      suilendMarkets: [
        {
          id: 'main',
          adapter: '0x7955facee8984ccd6d5efc0a2293d55e965b8314c71a4556647248c354192a28',
          lendingMarket: SUILEND_MARKET,
          poolType: SUILEND_MAIN_POOL,
          reserveArrayIndex: 7,
          staked: false,
          // Main USDC reserve pays sSUI: redeem sSUI -> SUI (SpringSUI), swap SUI -> USDC on Cetus.
          reward: { kind: 'lst', cetusConfig: CETUS_GLOBAL_CONFIG, lstInfo: SSUI_LST_INFO, midPool: USDC_SUI_POOL, rewardType: SSUI_TYPE },
        },
        {
          id: 'ember',
          adapter: '0xccae19040031831f70c9ed6268b0ab881e93ffedf69ad51db97a75ad6f7a7032',
          lendingMarket: EMBER_MARKET,
          poolType: EMBER_POOL,
          reserveArrayIndex: 1,
          staked: false,
          // Ember reserve pays BLUE: swap BLUE -> SUI -> USDC on Cetus.
          reward: { kind: 'cetus', cetusConfig: CETUS_GLOBAL_CONFIG, rewardPool: BLUE_SUI_POOL, midPool: USDC_SUI_POOL, rewardType: BLUE_TYPE, midType: SUI_TYPE, rewardIndex: 4 },
        },
        {
          id: 'matrixdock',
          adapter: '0x17c3e7322c4b9fe4f2998d6c3e58791f1a2c0e890850b0f68db63c1203eac3a8',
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
      // USDC reserve pays a SUI deposit reward, swapped SUI -> USDC on Cetus.
      current: {
        adapter: '0x6abe4915324ee42be223a54001abd6e4ac7a62c8d0e3e40bdb87fd5b525df29f',
        depositRewardManager: CURRENT_USDC_REWARD_MANAGER,
        reserveBalance: CURRENT_USDC_RESERVE,
        pythPriceInfo: CURRENT_USDC_PYTH,
        rewardCoins: [SUI_TYPE],
        rewardPools: [{ rewardCoinType: SUI_TYPE, pool: USDC_SUI_POOL }],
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
  if (vault.current) for (const c of vault.current.rewardCoins) set.add(rewardSymbol(c));
  return [...set];
}

/** Display label for a protocol-allocation key ('scallop' | 'suilend:<id>' | 'navi'). */
export function protocolLabel(key: string): string {
  if (key === 'scallop') return 'Scallop';
  if (key === 'navi') return 'NAVI';
  if (key === 'current') return 'Current';
  if (key.startsWith('suilend:')) {
    const m = key.slice('suilend:'.length);
    return m === 'main' ? 'Suilend' : `Suilend (${m.charAt(0).toUpperCase() + m.slice(1)})`;
  }
  return key;
}
