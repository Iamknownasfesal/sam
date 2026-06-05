/// Minimal compile-time interface for Circle's native USDC coin type on Sui mainnet. Only the `USDC`
/// witness type is declared so the SAM USDC vault can reference it; linkage resolves to the real
/// on-chain package at publish.
module usdc::usdc;

public struct USDC has drop {}
