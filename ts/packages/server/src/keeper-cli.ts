import { SamClient } from '@usesamxyz/sdk';
import { config } from './config.js';
import { Keeper, loadKeeperSigner } from './keeper.js';

const signer = loadKeeperSigner();
if (!signer) {
  console.error('[keeper] no signer; set SAM_KEEPER_SECRET (or a keystore + SAM_KEEPER_ADDRESS)');
  process.exit(1);
}

const sam = new SamClient({ network: config.network });
const keeper = new Keeper(sam, sam.sui, signer);
keeper.start(config.keeperIntervalMs);

const shutdown = () => {
  keeper.stop();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
