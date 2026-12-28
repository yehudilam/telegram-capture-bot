import { loadConfig } from './config.js';
import { pruneNotifications, sendPending } from './hko/notifier.js';
import { createRadar } from './hko/radar.js';
import { checkWarnings } from './hko/warnings.js';
import { createPool } from './lib/db.js';
import { syncLists } from './lib/lists.js';
import { log } from './lib/log.js';
import { migrate } from './lib/migrate.js';
import { repeat } from './lib/schedule.js';
import { createServer } from './server.js';
import { SYNCS } from './syncs.js';
import { ALLOWED_UPDATES, createBot } from './telegram/bot.js';

const SECOND = 1000;
const HOUR = 60 * 60 * SECOND;

const config = loadConfig();
await migrate(config.db);

const pool = createPool(config.db);
const radar = createRadar(config.cacheDir);
const state = { startedAt: Date.now(), lastWarningCheck: null };
const bot = createBot({
  token: config.token,
  pool,
  radar,
  state,
  botConfig: process.env.TELEGRAM_API_ROOT ? { client: { apiRoot: process.env.TELEGRAM_API_ROOT } } : undefined,
});
await bot.init();

const server = createServer({
  state,
  webhookSecret: config.webhookUrl ? config.webhookSecret : '',
  onUpdate: (update) => bot.handleUpdate(update),
});
await new Promise((resolve, reject) => {
  server.once('error', reject);
  server.listen(config.port, config.host, resolve);
});

if (config.webhookUrl) {
  await bot.api.setWebhook(`${config.webhookUrl}/webhook`, {
    secret_token: config.webhookSecret,
    allowed_updates: ALLOWED_UPDATES,
  });
  log.info('Receiving updates by webhook');
} else {
  bot.start({ allowed_updates: ALLOWED_UPDATES, onStart: () => log.info('Receiving updates by long polling') })
    .catch((error) => {
      log.error('Long polling stopped', error);
      process.exit(1);
    });
}

const stops = [
  repeat('Warning check', async () => {
    const { issued, changed, ended } = await checkWarnings(pool);
    state.lastWarningCheck = Date.now();
    if (issued.length + changed.length + ended.length > 0) {
      log.info(`Warnings: ${issued.length} issued, ${changed.length} changed, ${ended.length} ended`);
    }
  }, config.warningPollMs),
  repeat('Push', () => sendPending(pool, bot.api), 5 * SECOND, 15 * SECOND),
  // Each list is pulled once a day. The hourly run retries what failed.
  repeat('List update', () => syncLists(pool, SYNCS, 23), HOUR),
  repeat('Clean-up', async () => {
    await pruneNotifications(pool);
    await radar.prune();
  }, HOUR),
];

let stopping = false;
async function shutdown(signal) {
  if (stopping) return;
  stopping = true;
  log.info(`Stopping on ${signal}`);
  setTimeout(() => process.exit(1), 8 * SECOND).unref();
  server.close();
  if (!config.webhookUrl) await bot.stop();
  await Promise.all(stops.map((stop) => stop()));
  await pool.end();
  process.exit(0);
}
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
