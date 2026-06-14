/**
 * Turn a raw wallet/SDK/Move error into friendly copy. Returns `rejected: true` (with no message) when
 * the user dismissed the wallet prompt, so the UI can stay silent instead of flashing a scary banner.
 * SAM core abort codes (sam package): protocol_paused=11, zero_coin_value=12, zero_shares_minted=17.
 */
export function humanizeTxError(e: unknown): { msg: string; rejected: boolean } {
  const raw = (e instanceof Error ? e.message : String(e)) || '';
  const low = raw.toLowerCase();

  if (/reject|denied|cancell?ed|user refused|user rejected|declined/.test(low)) return { rejected: true, msg: '' };

  // SAM core Move aborts — match the code only inside a SAM module abort so we don't mis-map a
  // dependency's abort with the same number.
  if (/state_inner|exchange_rate|::sam|::ptr|::rbr|::wdr/.test(low)) {
    if (/,\s*11\)/.test(raw)) return { rejected: false, msg: 'This vault is paused right now — try again later.' };
    if (/,\s*17\)/.test(raw)) return { rejected: false, msg: 'Amount is too small to mint a share — try a larger amount.' };
    if (/,\s*12\)/.test(raw)) return { rejected: false, msg: 'Amount must be greater than zero.' };
  }

  if (low.includes('paused')) return { rejected: false, msg: 'This vault is paused right now — try again later.' };
  if (low.includes('insufficient') && low.includes('gas')) return { rejected: false, msg: 'Not enough SUI to cover the network fee.' };
  if (low.includes('insufficient') || low.includes('balance')) return { rejected: false, msg: 'Insufficient balance for this transaction.' };
  if (low.includes('budget') || low.includes('simulat') || low.includes('dry run')) return { rejected: false, msg: 'Could not estimate the transaction — please try again.' };
  if (low.includes('network') || low.includes('fetch') || low.includes('timeout') || low.includes('econn')) return { rejected: false, msg: 'Network error — please try again.' };

  return { rejected: false, msg: 'Transaction failed — please try again.' };
}
