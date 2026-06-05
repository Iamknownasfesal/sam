/**
 * PTB orchestration for the 3-protocol vaults. Because NAVI and Suilend pin incompatible Switchboard
 * versions, the Scallop/Suilend (`adapters::flow`) and NAVI (`naviAdapter::flow`) halves live in
 * separate Move packages; here we chain them across a single programmable transaction. The hot-potato
 * objects (ProtocolRequest, the rebalance/withdraw request vectors) flow between commands.
 */
import type { Transaction, TransactionObjectArgument } from '@mysten/sui/transactions';
import type { SamConfig, VaultConfig } from './config.js';

type Arg = TransactionObjectArgument;

function refs(config: SamConfig, vault: VaultConfig) {
  const o = vault;
  return {
    SAM: config.packages.sam,
    ADP: config.packages.adapters,
    NAV: config.packages.naviAdapter,
    AV: config.allowedVersions,
    CLOCK: config.clock,
    SYS: config.suiSystemState,
    state: o.state,
    scallop: o.adapters.scallop,
    suilend: o.adapters.suilend,
    navi: o.adapters.navi,
    market: o.scallop.market,
    version: o.scallop.version,
    lm: o.suilend.lendingMarket,
    storage: o.navi.storage,
    pool: o.navi.pool,
    iv2: o.navi.incentiveV2,
    iv3: o.navi.incentiveV3,
    oracle: o.navi.priceOracle,
    naviOracle: o.navi.oracle,
    naviPriceOracle: o.navi.priceOracle,
    // type-arg tuples
    TSS: [o.scallop.poolType, o.suilend.poolType, o.samCoinType], // ScallopPool, SuilendPool, SamCoin
    TSSC: [o.scallop.poolType, o.suilend.poolType, o.coinType, o.samCoinType], // + CoinIn
    TCS: [o.coinType, o.samCoinType], // CoinIn, SamCoin
    staked: o.staked,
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

/** Approve all three protocols onto the shared request. */
export function approve(tx: Transaction, config: SamConfig, vault: VaultConfig, ptr: Arg, avs: Arg) {
  const r = refs(config, vault);
  const o = (id: string) => tx.object(id);
  // NAVI's approve harvests yield by withdrawing, which values the account against the oracle - refresh
  // the price first so it doesn't abort on staleness.
  refreshNaviPrice(tx, config, vault);
  if (r.staked) {
    tx.moveCall({ target: `${r.ADP}::flow::approve_sui`, typeArguments: r.TSS, arguments: [o(r.state), ptr, o(r.scallop), o(r.suilend), o(r.market), o(r.version), o(r.lm), o(r.SYS), o(r.CLOCK), avs] });
    tx.moveCall({ target: `${r.NAV}::navi_adapter::approve_protocol_request_sui`, typeArguments: r.TCS, arguments: [o(r.navi), o(r.state), o(r.CLOCK), o(r.oracle), o(r.storage), o(r.pool), o(r.iv2), o(r.iv3), o(r.SYS), ptr, avs] });
  } else {
    const rw = vault.suilend.rewards;
    if (rw) {
      // Suilend reserve pays sSUI emissions: accumulate, then redeem sSUI -> SUI (SpringSUI) and swap
      // SUI -> USDC on Cetus once the buffer crosses the floor.
      tx.moveCall({
        target: `${r.ADP}::flow::approve_usdc_lst`,
        typeArguments: [vault.scallop.poolType, vault.suilend.poolType, vault.coinType, vault.samCoinType, rw.rewardType],
        arguments: [o(r.state), ptr, o(r.scallop), o(r.suilend), o(r.market), o(r.version), o(r.lm), o(rw.cetusConfig), o(rw.lstInfo), o(r.SYS), o(rw.midPool), o(r.CLOCK), avs],
      });
    } else {
      tx.moveCall({ target: `${r.ADP}::flow::approve`, typeArguments: r.TSSC, arguments: [o(r.state), ptr, o(r.scallop), o(r.suilend), o(r.market), o(r.version), o(r.lm), o(r.CLOCK), avs] });
    }
    tx.moveCall({ target: `${r.NAV}::navi_adapter::approve_protocol_request`, typeArguments: r.TCS, arguments: [o(r.navi), o(r.state), o(r.CLOCK), o(r.oracle), o(r.storage), o(r.pool), o(r.iv2), o(r.iv3), ptr, avs] });
  }
}

/** Deploy the rebalance requests across all three protocols. */
export function allocate(tx: Transaction, config: SamConfig, vault: VaultConfig, requests: Arg, avs: Arg) {
  const r = refs(config, vault);
  const o = (id: string) => tx.object(id);
  const leftover = tx.moveCall({ target: `${r.ADP}::flow::allocate`, typeArguments: r.TSSC, arguments: [o(r.state), requests, o(r.scallop), o(r.suilend), o(r.market), o(r.version), o(r.lm), o(r.CLOCK), avs] });
  tx.moveCall({ target: `${r.NAV}::flow::allocate`, typeArguments: r.TCS, arguments: [o(r.state), leftover, o(r.navi), o(r.CLOCK), o(r.storage), o(r.pool), o(r.iv2), o(r.iv3), avs] });
}

/** Fill all three protocols' withdraw requests; returns the fully-filled vector to consume. */
export function fill(tx: Transaction, config: SamConfig, vault: VaultConfig, requests: Arg, avs: Arg): Arg {
  const r = refs(config, vault);
  const o = (id: string) => tx.object(id);
  if (r.staked) {
    const left = tx.moveCall({ target: `${r.ADP}::flow::fill_sui`, typeArguments: r.TSS, arguments: [o(r.state), requests, o(r.scallop), o(r.suilend), o(r.market), o(r.version), o(r.lm), o(r.SYS), o(r.CLOCK), avs] });
    return tx.moveCall({ target: `${r.NAV}::flow::fill_sui`, typeArguments: r.TCS, arguments: [o(r.state), left, o(r.navi), o(r.CLOCK), o(r.oracle), o(r.storage), o(r.pool), o(r.iv2), o(r.iv3), o(r.SYS), avs] });
  }
  const left = tx.moveCall({ target: `${r.ADP}::flow::fill`, typeArguments: r.TSSC, arguments: [o(r.state), requests, o(r.scallop), o(r.suilend), o(r.market), o(r.version), o(r.lm), o(r.CLOCK), avs] });
  return tx.moveCall({ target: `${r.NAV}::flow::fill`, typeArguments: r.TCS, arguments: [o(r.state), left, o(r.navi), o(r.CLOCK), o(r.oracle), o(r.storage), o(r.pool), o(r.iv2), o(r.iv3), avs] });
}
