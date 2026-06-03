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
  /** Adapter witness / protocol type name. */
  protocol: 'scallop' | 'suilend' | string;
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
