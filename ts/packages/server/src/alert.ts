import { config } from './config.js';

/**
 * Best-effort operational alert. Always logs; additionally POSTs to a Slack-compatible webhook
 * ({text}) when SAM_ALERT_WEBHOOK is set. Never throws so a failing webhook can't take down a tick.
 */
export async function alert(text: string): Promise<void> {
  console.error(`[alert] ${text}`);
  if (!config.alertWebhook) return;
  try {
    await fetch(config.alertWebhook, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: `[SAM ${config.network}] ${text}` }),
      signal: AbortSignal.timeout(5000),
    });
  } catch (e) {
    console.error('[alert] webhook failed:', e instanceof Error ? e.message : e);
  }
}
