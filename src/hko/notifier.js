import { GrammyError } from 'grammy';
import { log } from '../lib/log.js';
import { radarButtons } from '../telegram/menus.js';
import stickers from './stickers.json' with { type: 'json' };
import { WARNING_TYPES } from './warningTypes.js';

const BATCH = 200;
const CONCURRENCY = 10;

// Ids that Telegram refused. A sticker id works only for the bot that it was made with.
const refused = new Set();

export async function sendSticker(api, chatId, code) {
  const sticker = stickers[code];
  if (!sticker || refused.has(sticker)) return;
  try {
    await api.sendSticker(chatId, sticker);
  } catch (error) {
    // The text has already arrived, so a bad sticker id must not cause a resend.
    if (error instanceof GrammyError && error.error_code === 400) {
      refused.add(sticker);
      log.error(`Telegram refused the sticker for ${code}, see "Stickers" in docs/configuration.md: ${error.description}`);
    } else {
      log.error(`Sticker for ${code} failed`, error);
    }
  }
}

/** Returns false when the message should be tried again later. */
async function deliver(pool, api, { id, chat_id: chatId, code, action, text }) {
  const setStatus = (status) => pool.query(
    "UPDATE notifications SET status = ?, sent_at = IF(? = 'sent', NOW(), NULL) WHERE id = ?",
    [status, status, id],
  );
  const withRadar = action !== 'cancel' && WARNING_TYPES[code]?.radar;

  try {
    await api.sendMessage(chatId, text, withRadar ? { reply_markup: radarButtons() } : {});
  } catch (error) {
    const status = error instanceof GrammyError ? error.error_code : undefined;
    if (status === 403) {
      await pool.query('UPDATE subscribers SET active = FALSE WHERE chat_id = ?', [chatId]);
      log.info('Deactivated a subscriber who blocked the bot');
    } else {
      log.error(`Notification ${id} failed`, error);
    }
    if (status !== 400 && status !== 403) return false;
    await setStatus('failed');
    return true;
  }

  await setStatus('sent');
  if (action !== 'cancel') await sendSticker(api, chatId, code);
  return true;
}

/** Send queued messages, in order for each chat. What fails for now stays queued for the next run. */
export async function sendPending(pool, api) {
  // Old warnings are worse than none after a long outage.
  await pool.query("UPDATE notifications SET status = 'failed' WHERE status = 'pending' AND created_at < NOW() - INTERVAL 1 HOUR");

  const blocked = new Set();
  let afterId = 0;
  for (;;) {
    const [rows] = await pool.query(
      "SELECT id, chat_id, code, action, text FROM notifications WHERE status = 'pending' AND id > ? ORDER BY id LIMIT ?",
      [afterId, BATCH],
    );
    if (rows.length === 0) return;
    afterId = rows.at(-1).id;

    const queues = [...Map.groupBy(rows, (row) => row.chat_id)];
    await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
      for (let next = queues.shift(); next; next = queues.shift()) {
        const [chatId, notifications] = next;
        for (const notification of notifications) {
          if (blocked.has(chatId)) break;
          if (!(await deliver(pool, api, notification))) blocked.add(chatId);
        }
      }
    }));
  }
}

export async function pruneNotifications(pool) {
  await pool.query("DELETE FROM notifications WHERE status <> 'pending' AND created_at < NOW() - INTERVAL 30 DAY");
}
