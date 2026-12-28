// Needs a MySQL or MariaDB server: TEST_DB_PORT=3307 TEST_DB_PASSWORD=... yarn test
import assert from 'node:assert/strict';
import test, { after, before, beforeEach } from 'node:test';
import { GrammyError } from 'grammy';
import mysql from 'mysql2/promise';
import { sendPending } from '../src/hko/notifier.js';
import { subscribe, unsubscribe } from '../src/hko/subscribers.js';
import { checkWarnings, diffWarnings, getActiveWarnings, parseSummary } from '../src/hko/warnings.js';
import { createPool } from '../src/lib/db.js';
import { replaceTable, syncLists } from '../src/lib/lists.js';
import { migrate } from '../src/lib/migrate.js';

const item = (code, extra = {}) => ({
  name: code, code, actionCode: 'ISSUE',
  issueTime: '2026-08-01T10:00:00+08:00', updateTime: '2026-08-01T10:00:00+08:00', ...extra,
});

test('a bad answer throws, so it is never read as "no warnings"', () => {
  assert.deepEqual(parseSummary({}), []);
  for (const bad of [null, [], 'x', { WTS: {} }, { WTS: { code: 'WTS' } }]) assert.throws(() => parseSummary(bad));
});

test('a missing warning ends only on the second miss, and CANCEL ends at once', () => {
  const row = { warning_key: 'WTS', code: 'WTS', missed_polls: 0 };
  assert.equal(diffWarnings([row], []).missed.length, 1);
  assert.equal(diffWarnings([{ ...row, missed_polls: 1 }], []).ended.length, 1);
  assert.equal(diffWarnings([row], parseSummary({ WTS: item('WTS', { actionCode: 'CANCEL' }) })).ended.length, 1);
  assert.equal(diffWarnings([], parseSummary({ WTS: item('WTS', { actionCode: 'CANCEL' }) })).issued.length, 0);
});

const port = process.env.TEST_DB_PORT;
const describeDb = port ? test : test.skip;
const db = { host: '127.0.0.1', port: Number(port), user: 'root', password: process.env.TEST_DB_PASSWORD, allowPublicKeyRetrieval: true, database: 'bot_test' };
let pool;
let summary;
const realFetch = globalThis.fetch;

before(async () => {
  if (!port) return;
  const connection = await mysql.createConnection({ ...db, database: undefined });
  await connection.query('DROP DATABASE IF EXISTS bot_test');
  await connection.query('CREATE DATABASE bot_test');
  await connection.end();
  await migrate(db);
  await migrate(db); // the second run must do nothing
  pool = createPool(db);
  globalThis.fetch = async () => (summary instanceof Error ? Promise.reject(summary) : Response.json(summary));
});
after(async () => {
  globalThis.fetch = realFetch;
  await pool?.end();
});
beforeEach(async () => {
  if (!port) return;
  for (const table of ['weather_warnings', 'notifications', 'subscribers', 'weather_photos', 'list_syncs']) await pool.query('DELETE FROM ??', [table]);
});

const texts = async () => (await pool.query('SELECT text FROM notifications ORDER BY id'))[0].map((row) => row.text);
async function poll(next) {
  summary = next;
  return checkWarnings(pool);
}

describeDb('warnings: first run is silent, then issue, change, and cancel', async () => {
  await subscribe(pool, 5_000_000_001, 'someone'); // larger than the old 32-bit column
  await poll({ WCOLD: item('WCOLD') });
  assert.deepEqual(await texts(), []);

  await poll({ WCOLD: item('WCOLD'), WTCSGNL: item('TC3') });
  await poll({ WCOLD: item('WCOLD'), WTCSGNL: item('TC3') });
  await poll({ WCOLD: item('WCOLD'), WTCSGNL: item('TC8NE', { updateTime: '2026-08-01T12:00:00+08:00' }) });
  await poll({ WTCSGNL: item('CANCEL', { actionCode: 'CANCEL', updateTime: '2026-08-01T18:00:00+08:00' }) });
  assert.deepEqual(await texts(), [
    '發出三號強風信號 (2026-08-01 10:00)',
    '改發八號東北烈風或暴風信號，取代三號強風信號 (2026-08-01 12:00)',
    '取消八號東北烈風或暴風信號 (2026-08-01 18:00)',
  ]);
  assert.deepEqual((await getActiveWarnings(pool)).map((row) => row.code), ['WCOLD']);

  await poll({});
  assert.deepEqual(await getActiveWarnings(pool), []);
  assert.match((await texts()).at(-1), /^取消寒冷天氣警告/);
});

describeDb('warnings: one empty answer or a failed request changes nothing', async () => {
  await subscribe(pool, 1);
  await poll({ WTS: item('WTS') });
  await poll({});
  await assert.rejects(poll(new Error('HKO is down')));
  await assert.rejects(poll([]));
  await poll({ WTS: item('WTS', { actionCode: 'EXTEND', expireTime: '2026-08-01T20:00:00+08:00' }) });
  await poll({});
  const [warning] = await getActiveWarnings(pool);
  assert.equal(warning.expires_at.toISOString(), '2026-08-01T12:00:00.000Z');
  assert.deepEqual(await texts(), []);
});

describeDb('push: delivers once, drops people who blocked the bot, and retries the rest', async () => {
  for (const id of [1, 2, 3, 4]) await subscribe(pool, id);
  await unsubscribe(pool, 4);
  await poll({ WCOLD: item('WCOLD') });
  await poll({ WCOLD: item('WCOLD'), WTS: item('WTS') });

  const sent = [];
  let failThird = true;
  const api = {
    async sendMessage(chatId) {
      if (chatId === 2) throw new GrammyError('blocked', { ok: false, error_code: 403, description: 'blocked' }, 'sendMessage', {});
      if (chatId === 3 && failThird) throw new Error('network');
      sent.push(chatId);
    },
    async sendSticker() { throw new Error('bad sticker'); },
  };
  await sendPending(pool, api);
  assert.deepEqual(sent, [1]);
  failThird = false;
  await sendPending(pool, api);
  await sendPending(pool, api);
  assert.deepEqual(sent, [1, 3]);
  const [active] = await pool.query('SELECT chat_id FROM subscribers WHERE active ORDER BY chat_id');
  assert.deepEqual(active.map((row) => row.chat_id), [1, 3]);
});

describeDb('lists: a much shorter list is refused, and one failure does not stop the others', async () => {
  const photos = (count) => Array.from({ length: count }, (_, i) => [`C${i}`, 'x']);
  const store = (rows) => () => replaceTable(pool, 'weather_photos', ['code', 'name'], rows);
  assert.deepEqual(await syncLists(pool, { photos: store(photos(10)) }, 23), []);
  assert.deepEqual(await syncLists(pool, { photos: store([]) }, 23), [], 'fresh, so not pulled again');
  assert.deepEqual(await syncLists(pool, { photos: store(photos(4)), other: async () => {} }, 0), ['photos']);
  const [[{ total }]] = await pool.query('SELECT COUNT(*) AS total FROM weather_photos');
  assert.equal(total, 10);
});
