/**
 * PTB orchestration for the multi-protocol vaults. Because NAVI and Suilend pin incompatible Switchboard
 * versions, each protocol's adapter lives in its own Move package (`scallop`, `suilend`, `naviAdapter`);
 * here we chain their `flow` modules across a single programmable transaction. A vault may hold several
 * Suilend markets (the main pool plus isolated markets, each its own `LendingMarket<Pool>`), so the
 * Suilend leg loops over `vault.suilendMarkets`. The hot-potato objects (ProtocolRequest, the
 * rebalance/withdraw request vectors) flow between commands.
 */
import type { Transaction, TransactionObjectArgument } from '@mysten/sui/transactions';
import type { CurrentApproveContext, SamConfig, SuilendMarketConfig, VaultConfig } from './config.js';

type Arg = TransactionObjectArgument;

// Suilend rotates reward emission slots and reuses freed indices; the adapters pin a static reward index,
// so once an emission rolls over a claim hits a now-None slot and aborts (option::borrow_mut, 262145),
// bricking every deposit/withdraw/rebalance that touches the market. Until the adapters resolve the active
// slot at call time, route every reward market through its no-reward approve path. The base lending yield
// is still snapshotted and compounded; only the bonus reward claim is skipped.
const HARVEST_REWARDS = true;

function refs(config: SamConfig, vault: VaultConfig) {
  const o = vault;
  return {
    SAM: config.packages.sam,
    SCA: config.packages.scallop,
    SUI: config.packages.suilend,
    NAV: config.packages.naviAdapter,
    CLOCK: config.clock,
    SYS: config.suiSystemState,
    state: o.state,
    scallop: o.adapters.scallop,
    navi: o.adapters.navi,
    market: o.scallop.market,
    version: o.scallop.version,
    storage: o.navi.storage,
    pool: o.navi.pool,
    iv2: o.navi.incentiveV2,
    iv3: o.navi.incentiveV3,
    oracle: o.navi.priceOracle,
    SCA_T: [o.scallop.poolType, o.coinType, o.samCoinType], // ScallopPool, CoinIn, SamCoin
    TCS: [o.coinType, o.samCoinType], // CoinIn, SamCoin (NAVI)
    staked: o.staked,
    coinType: o.coinType,
    samCoinType: o.samCoinType,
  };
}

/** `avs` = AllowedVersions value (used by-ref throughout). */
export function allowedVersions(tx: Transaction, config: SamConfig): Arg {
  return tx.moveCall({ target: `${config.packages.sam}::sam_allowed_versions::get_allowed_versions`, arguments: [tx.object(config.allowedVersions)] });
}

export function newRequest(tx: Transaction, config: SamConfig, vault: VaultConfig, avs: Arg): Arg {
  const r = refs(config, vault);
  return tx.moveCall({ target: `${r.SAM}::state::new_protocol_request`, typeArguments: r.TCS, arguments: [tx.object(r.state), avs] });
}

/** Refresh NAVI's price feed for this vault's asset - NAVI's withdraw/harvest values the account and
 * aborts (1502) on a stale price, so this must run in the same PTB before any NAVI withdraw. */
export function refreshNaviPrice(tx: Transaction, config: SamConfig, vault: VaultConfig) {
  const o = vault.navi.oracle;
  tx.moveCall({
    target: `${o.package}::oracle_pro::update_single_price_v2`,
    arguments: [
      tx.object(config.clock),
      tx.object(o.config),
      tx.object(vault.navi.priceOracle),
      tx.object(o.holder),
      tx.object(o.pythPriceInfo),
      tx.object(o.aggregator),
      tx.pure.address(o.feedId),
    ],
  });
}

/** Copy the (Pyth-keeper-fresh) PriceInfoObject for this vault's coin into Current's x_oracle. Current's
 * `withdraw_as_coin` reads the x_oracle and aborts on a stale price (8000010), so this must run in the same
 * PTB before any Current withdraw. No-op when the vault has no Current refs. */
export function refreshCurrentPrice(tx: Transaction, config: SamConfig, vault: VaultConfig) {
  if (!vault.current || !config.currentShared) return;
  const cur = config.currentShared;
  tx.moveCall({
    target: `${cur.xOraclePkg}::user_oracle::refresh_usd_price`,
    typeArguments: [vault.coinType],
    arguments: [tx.object(cur.xOracle), tx.object(vault.current.pythPriceInfo), tx.object(config.clock)],
  });
}

/** Approve one Suilend market onto the shared request, picking the wrapper that matches its reward kind. */
function approveSuilendMarket(tx: Transaction, r: ReturnType<typeof refs>, m: SuilendMarketConfig, ptr: Arg, avs: Arg) {
  const o = (id: string) => tx.object(id);
  const base = [o(r.state), ptr, o(m.adapter), o(m.lendingMarket)];
  if (m.staked) {
    const sr = m.reward;
    if (HARVEST_REWARDS && sr.kind === 'lst-native') {
      // Staked SUI reserve paying sSUI: claim, redeem sSUI -> SUI, fold directly (no swap).
      tx.moveCall({ target: `${r.SUI}::flow::approve_suilend_sui_lst`, typeArguments: [m.poolType, r.samCoinType, sr.rewardType], arguments: [...base, o(sr.lstInfo), o(r.SYS), o(r.CLOCK), avs] });
    } else {
      tx.moveCall({ target: `${r.SUI}::flow::approve_suilend_sui`, typeArguments: [m.poolType, r.samCoinType], arguments: [...base, o(r.SYS), o(r.CLOCK), avs] });
    }
    return;
  }
  const rw = m.reward;
  if (HARVEST_REWARDS && rw.kind === 'lst') {
    tx.moveCall({ target: `${r.SUI}::flow::approve_suilend_lst`, typeArguments: [m.poolType, r.coinType, r.samCoinType, rw.rewardType], arguments: [...base, o(rw.cetusConfig), o(rw.lstInfo), o(r.SYS), o(rw.midPool), o(r.CLOCK), avs] });
  } else if (HARVEST_REWARDS && rw.kind === 'cetus') {
    tx.moveCall({ target: `${r.SUI}::flow::approve_suilend_reward`, typeArguments: [m.poolType, r.coinType, r.samCoinType, rw.rewardType, rw.midType], arguments: [...base, o(rw.cetusConfig), o(rw.rewardPool), o(rw.midPool), o(r.CLOCK), avs] });
  } else {
    tx.moveCall({ target: `${r.SUI}::flow::approve_suilend`, typeArguments: [m.poolType, r.coinType, r.samCoinType], arguments: [...base, o(r.CLOCK), avs] });
  }
}

/** Approve all protocols onto the shared request. `current` carries the off-chain-resolved Current context
 * (live reward slots + reserve cash); omit it to approve Current's base yield without harvesting or depth
 * (reserve cash 0 means Current reports no routable capacity that round, but the approval still lands). */
export function approve(tx: Transaction, config: SamConfig, vault: VaultConfig, ptr: Arg, avs: Arg, current?: CurrentApproveContext) {
  const r = refs(config, vault);
  const o = (id: string) => tx.object(id);
  // NAVI's approve harvests yield by withdrawing, which values the account against the oracle - refresh
  // the price first so it doesn't abort on staleness.
  refreshNaviPrice(tx, config, vault);

  // Scallop pays no reward; the same approve serves staked and non-staked reserves.
  tx.moveCall({ target: `${r.SCA}::flow::approve_scallop`, typeArguments: r.SCA_T, arguments: [o(r.state), ptr, o(r.scallop), o(r.market), o(r.version), o(r.CLOCK), avs] });

  // Suilend: one approve per market.
  for (const m of vault.suilendMarkets) approveSuilendMarket(tx, r, m, ptr, avs);

  // NAVI.
  if (r.staked && HARVEST_REWARDS && vault.navi.rewards) {
    const rw = vault.navi.rewards;
    // Staked SUI reserve vSUI emission: claim vSUI and swap vSUI -> SUI in a single Cetus hop (reward is A).
    tx.moveCall({
      target: `${r.NAV}::flow::approve_navi_sui_reward`,
      typeArguments: [...r.TCS, rw.rewardType],
      arguments: [o(r.state), ptr, o(r.navi), o(r.CLOCK), o(r.oracle), o(r.storage), o(r.pool), o(r.iv2), o(r.iv3), o(r.SYS), o(rw.rewardFund), o(rw.cetusConfig), o(rw.rewardPool), avs],
    });
  } else if (r.staked) {
    tx.moveCall({ target: `${r.NAV}::flow::approve_navi_sui`, typeArguments: r.TCS, arguments: [o(r.state), ptr, o(r.navi), o(r.CLOCK), o(r.oracle), o(r.storage), o(r.pool), o(r.iv2), o(r.iv3), o(r.SYS), avs] });
  } else if (HARVEST_REWARDS && vault.navi.rewards) {
    const rw = vault.navi.rewards;
    // vSUI emissions: claim vSUI and swap vSUI -> SUI -> USDC on Cetus once over the floor.
    tx.moveCall({
      target: `${r.NAV}::flow::approve_navi_reward`,
      typeArguments: [...r.TCS, rw.rewardType, rw.midType!],
      arguments: [o(r.state), ptr, o(r.navi), o(r.CLOCK), o(r.oracle), o(r.storage), o(r.pool), o(r.iv2), o(r.iv3), o(rw.rewardFund), o(rw.cetusConfig), o(rw.rewardPool), o(rw.midPool!), avs],
    });
  } else {
    tx.moveCall({ target: `${r.NAV}::flow::approve_navi`, typeArguments: r.TCS, arguments: [o(r.state), ptr, o(r.navi), o(r.CLOCK), o(r.oracle), o(r.storage), o(r.pool), o(r.iv2), o(r.iv3), avs] });
  }

  // Current (if deployed for this vault).
  approveCurrent(tx, config, vault, ptr, avs, current);
}

/** Approve the Current reserve onto the shared request: open the cycle (reporting the reserve's withdrawable
 * cash as depth), fold each live reward, finalize. The `RewardHarvest` hot potato is threaded across the PTB
 * (begin -> harvest* -> end), so any number of native / swap rewards compose. No-op when the vault has no
 * Current refs; with no context, reserve cash 0 (no routable capacity) and no harvests. */
export function approveCurrent(tx: Transaction, config: SamConfig, vault: VaultConfig, ptr: Arg, avs: Arg, ctx?: CurrentApproveContext) {
  if (!vault.current || !config.currentShared) return;
  const cur = config.currentShared;
  const cap = vault.current;
  const C = config.packages.current;
  const o = (id: string) => tx.object(id);
  const T = [vault.coinType, vault.samCoinType];
  const reserveCash = ctx?.reserveCash ?? 0n;
  const streams = ctx?.streams ?? [];

  // Current's withdraw_as_coin aborts on a stale x_oracle price. Approve runs first in every PTB that can
  // withdraw from Current (harvest growth, rebalance-out, user redeem), so one refresh here covers the tx.
  refreshCurrentPrice(tx, config, vault);

  const harvest = tx.moveCall({
    target: `${C}::current_adapter::begin_approve_with_depth`,
    typeArguments: T,
    arguments: [o(cap.adapter), o(vault.state), o(cur.app), o(cur.market), o(cur.registry), o(cur.xOracle), tx.pure.u64(reserveCash), o(config.clock)],
  });
  for (const s of streams) {
    if (s.native) {
      tx.moveCall({
        target: `${C}::current_adapter::harvest_reward_native`,
        typeArguments: T,
        arguments: [o(cap.adapter), harvest, o(cur.app), o(cur.market), tx.pure.u8(s.rewardType), tx.pure.u64(s.rewardIndex), o(config.clock)],
      });
    } else {
      tx.moveCall({
        target: `${C}::current_adapter::harvest_reward_swap`,
        typeArguments: [...T, s.rewardCoinType],
        arguments: [o(cap.adapter), harvest, o(cur.app), o(cur.market), o(cur.cetusConfig), o(s.swapPool!), tx.pure.u8(s.rewardType), tx.pure.u64(s.rewardIndex), o(config.clock)],
      });
    }
  }
  tx.moveCall({
    target: `${C}::current_adapter::end_approve`,
    typeArguments: T,
    arguments: [o(cap.adapter), o(vault.state), ptr, harvest, o(config.clock), avs],
  });
}

/** Deploy the to-side of the rebalance requests across all protocols. Each adapter consumes its own
 * requests (deploys and incoming moves) and passes the leftover vector to the next; the final leftover is
 * the idle-bound reclaim requests (to = None), returned for `reclaim` to settle. */
export function allocate(tx: Transaction, config: SamConfig, vault: VaultConfig, requests: Arg, avs: Arg): Arg {
  const r = refs(config, vault);
  const o = (id: string) => tx.object(id);
  let leftover = tx.moveCall({ target: `${r.SCA}::flow::allocate_scallop`, typeArguments: r.SCA_T, arguments: [o(r.state), requests, o(r.scallop), o(r.market), o(r.version), o(r.CLOCK), avs] });
  for (const m of vault.suilendMarkets) {
    leftover = tx.moveCall({ target: `${r.SUI}::flow::allocate_suilend`, typeArguments: [m.poolType, r.coinType, r.samCoinType], arguments: [o(r.state), leftover, o(m.adapter), o(m.lendingMarket), o(r.CLOCK), avs] });
  }
  leftover = tx.moveCall({ target: `${r.NAV}::flow::allocate`, typeArguments: r.TCS, arguments: [o(r.state), leftover, o(r.navi), o(r.CLOCK), o(r.storage), o(r.pool), o(r.iv2), o(r.iv3), avs] });
  if (vault.current && config.currentShared) {
    const cur = config.currentShared;
    leftover = tx.moveCall({ target: `${config.packages.current}::flow::allocate_current`, typeArguments: r.TCS, arguments: [o(r.state), leftover, o(vault.current.adapter), o(cur.app), o(cur.market), o(r.CLOCK), avs] });
  }
  return leftover;
}

/** Fill the from-side of the rebalance requests across all protocols (withdraw_rbr), so move and reclaim
 * requests carry their source funds before `allocate`/`reclaim` consume them. Returns the threaded vector
 * (each adapter fills its own source requests in place and passes the rest through). */
export function fillRebalance(tx: Transaction, config: SamConfig, vault: VaultConfig, requests: Arg, avs: Arg): Arg {
  const r = refs(config, vault);
  const o = (id: string) => tx.object(id);
  let reqs = tx.moveCall({ target: `${r.SCA}::flow::fill_rebalance_scallop`, typeArguments: r.SCA_T, arguments: [o(r.state), requests, o(r.scallop), o(r.market), o(r.version), o(r.CLOCK), avs] });
  for (const m of vault.suilendMarkets) {
    if (m.staked) {
      reqs = tx.moveCall({ target: `${r.SUI}::flow::fill_rebalance_suilend_sui`, typeArguments: [m.poolType, r.samCoinType], arguments: [o(r.state), reqs, o(m.adapter), o(m.lendingMarket), o(r.SYS), o(r.CLOCK), avs] });
    } else {
      reqs = tx.moveCall({ target: `${r.SUI}::flow::fill_rebalance_suilend`, typeArguments: [m.poolType, r.coinType, r.samCoinType], arguments: [o(r.state), reqs, o(m.adapter), o(m.lendingMarket), o(r.CLOCK), avs] });
    }
  }
  if (r.staked) {
    reqs = tx.moveCall({ target: `${r.NAV}::flow::fill_rebalance_sui`, typeArguments: r.TCS, arguments: [o(r.state), reqs, o(r.navi), o(r.CLOCK), o(r.oracle), o(r.storage), o(r.pool), o(r.iv2), o(r.iv3), o(r.SYS), avs] });
  } else {
    reqs = tx.moveCall({ target: `${r.NAV}::flow::fill_rebalance`, typeArguments: r.TCS, arguments: [o(r.state), reqs, o(r.navi), o(r.CLOCK), o(r.oracle), o(r.storage), o(r.pool), o(r.iv2), o(r.iv3), avs] });
  }
  if (vault.current && config.currentShared) {
    const cur = config.currentShared;
    reqs = tx.moveCall({ target: `${config.packages.current}::flow::fill_rebalance_current`, typeArguments: r.TCS, arguments: [o(r.state), reqs, o(vault.current.adapter), o(cur.app), o(cur.market), o(cur.registry), o(cur.xOracle), o(r.CLOCK), avs] });
  }
  return reqs;
}

/** Consume the idle-bound reclaim requests (to = None), crediting each back to idle. */
export function reclaim(tx: Transaction, config: SamConfig, vault: VaultConfig, requests: Arg, avs: Arg) {
  const r = refs(config, vault);
  tx.moveCall({ target: `${r.SAM}::state::reclaim_requests`, typeArguments: r.TCS, arguments: [tx.object(r.state), requests, avs] });
}

/** Settle a full rebalance request vector: fill every source (from-side), deploy/move every protocol-bound
 * request (to-side), then reclaim the idle-bound leftover. Handles deploys, moves, and reclaims uniformly. */
export function settleRebalance(tx: Transaction, config: SamConfig, vault: VaultConfig, requests: Arg, avs: Arg) {
  const filled = fillRebalance(tx, config, vault, requests, avs);
  const leftover = allocate(tx, config, vault, filled, avs);
  reclaim(tx, config, vault, leftover, avs);
}

/** Fill all protocols' withdraw requests; returns the fully-filled vector to consume. */
export function fill(tx: Transaction, config: SamConfig, vault: VaultConfig, requests: Arg, avs: Arg): Arg {
  const r = refs(config, vault);
  const o = (id: string) => tx.object(id);
  let leftover = tx.moveCall({ target: `${r.SCA}::flow::fill_scallop`, typeArguments: r.SCA_T, arguments: [o(r.state), requests, o(r.scallop), o(r.market), o(r.version), o(r.CLOCK), avs] });
  for (const m of vault.suilendMarkets) {
    if (m.staked) {
      leftover = tx.moveCall({ target: `${r.SUI}::flow::fill_suilend_sui`, typeArguments: [m.poolType, r.samCoinType], arguments: [o(r.state), leftover, o(m.adapter), o(m.lendingMarket), o(r.SYS), o(r.CLOCK), avs] });
    } else {
      leftover = tx.moveCall({ target: `${r.SUI}::flow::fill_suilend`, typeArguments: [m.poolType, r.coinType, r.samCoinType], arguments: [o(r.state), leftover, o(m.adapter), o(m.lendingMarket), o(r.CLOCK), avs] });
    }
  }
  if (r.staked) {
    leftover = tx.moveCall({ target: `${r.NAV}::flow::fill_sui`, typeArguments: r.TCS, arguments: [o(r.state), leftover, o(r.navi), o(r.CLOCK), o(r.oracle), o(r.storage), o(r.pool), o(r.iv2), o(r.iv3), o(r.SYS), avs] });
  } else {
    leftover = tx.moveCall({ target: `${r.NAV}::flow::fill`, typeArguments: r.TCS, arguments: [o(r.state), leftover, o(r.navi), o(r.CLOCK), o(r.oracle), o(r.storage), o(r.pool), o(r.iv2), o(r.iv3), avs] });
  }
  if (vault.current && config.currentShared) {
    const cur = config.currentShared;
    leftover = tx.moveCall({ target: `${config.packages.current}::flow::fill_current`, typeArguments: r.TCS, arguments: [o(r.state), leftover, o(vault.current.adapter), o(cur.app), o(cur.market), o(cur.registry), o(cur.xOracle), o(r.CLOCK), avs] });
  }
  return leftover;
}
