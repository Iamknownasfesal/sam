export interface FeeConfig {
  /** Basis points (1e4 = 100%). */
  depositBps: number;
  withdrawBps: number;
  protocolBps: number;
}

export interface ExchangeRate {
  /** Total samCoin shares minted. */
  sam: bigint;
  /** Total underlying backing those shares. */
  coinIn: bigint;
}

export interface VaultState {
  vaultId: string;
  paused: boolean;
  /** Total underlying tracked by the vault (idle + deployed), in base units. */
  totalCoinIn: bigint;
  /** Idle (undeployed) underlying balance, in base units. */
  idle: bigint;
  /** Deployed liquidity, Fixed18 raw. */
  deployedLiquidity: bigint;
  /** Available (withdrawable) liquidity, Fixed18 raw. */
  availableLiquidity: bigint;
  exchangeRate: ExchangeRate;
  /** Underlying per 1 samCoin (price of the share in underlying units), as a float. */
  coinInPerSam: number;
  /** samCoin per 1 underlying, as a float. */
  samPerCoinIn: number;
  fees: FeeConfig;
}

export interface ProtocolAllocation {
  /** Allocation key: 'scallop' | 'suilend:<market>' | 'navi' | 'current'. */
  protocol: 'scallop' | 'navi' | 'current' | string;
  /** Base protocol of this allocation. */
  protocolKind: 'scallop' | 'suilend' | 'navi' | 'current';
  /** Suilend market id ('main' | 'ember' | 'matrixdock'); undefined for scallop/navi/current. */
  market?: string;
  /** Human label, e.g. 'Suilend (Ember)'. */
  label: string;
  /** Bonus reward tickers this allocation harvests (e.g. ['BLUE']); [] if none. */
  rewards: string[];
  adapterId: string;
  /** Underlying deployed in this protocol (base units). */
  amount: bigint;
  /** Share of total deployed (0..1). */
  allocation: number;
  /** Learned APR for this protocol (0..1 float). */
  apr: number;
  /** Available depth, Fixed18 raw. */
  depth: bigint;
}

/** A live incentive stream: extra underlying that vests into the vault linearly over a window, lifting
 * the share price for everyone. Null when the deployed contract has no active incentive. */
export interface Incentive {
  /** Total underlying funded into the current stream (base units). */
  total: bigint;
  /** Amount already vested into earnings (base units). */
  released: bigint;
  /** Underlying still in the stream reserve, yet to vest (base units). */
  reserve: bigint;
  startMs: number;
  endMs: number;
  /** Whether the stream is still vesting right now. */
  active: boolean;
}

export type ActivityKind = 'deposit' | 'withdraw' | 'earnings' | 'rebalance';

/** A vault-level on-chain event, normalized for display / indexing. */
export interface ActivityEvent {
  /** Unique id: `${txDigest}:${eventSeq}`. */
  id: string;
  vaultId: string;
  kind: ActivityKind;
  /** Acting address (depositor/withdrawer/rebalancer); null for earnings. */
  sender: string | null;
  /** Underlying moved (base units): deposited, withdrawn, or earnings value. */
  coinInAmount: bigint;
  /** samCoin minted/burned (base units); 0 for earnings/rebalance. */
  samAmount: bigint;
  /** Fee taken (base units). */
  feeTaken: bigint;
  timestampMs: number;
  txDigest: string;
}

export interface VaultInfo extends VaultState {
  symbol: string;
  coinType: string;
  samCoinType: string;
  decimals: number;
  allocations: ProtocolAllocation[];
  /** Deployed-weighted average APR across protocols (0..1 float). */
  blendedApr: number;
}

export interface Quote {
  /** Input amount (base units). */
  amountIn: bigint;
  /** Expected output before slippage (base units). */
  amountOut: bigint;
  /** Fee taken (base units of the relevant coin). */
  fee: bigint;
  /** Effective price: output per 1 input (float). */
  price: number;
}
