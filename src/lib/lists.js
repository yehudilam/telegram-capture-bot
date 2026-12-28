import { transaction } from './db.js';
import { log } from './log.js';

const INSERT_BATCH = 1000;

/**
 * Replace the whole content of a table, unless the new list is suspiciously short.
 * Then the old list stays, because a changed source page is likelier than half the stations closing.
 */
export async function replaceTable(pool, table, columns, rows) {
  await transaction(pool, async (connection) => {
    const [[{ total }]] = await connection.query('SELECT COUNT(*) AS total FROM ??', [table]);
    if (rows.length === 0 || rows.length < total / 2) {
      throw new Error(`Kept the old ${table}: the source has ${rows.length} rows and the table has ${total}`);
    }
    await connection.query('DELETE FROM ??', [table]);
    for (let i = 0; i < rows.length; i += INSERT_BATCH) {
      await connection.query('INSERT INTO ?? (??) VALUES ?', [table, columns, rows.slice(i, i + INSERT_BATCH)]);
    }
  });
  log.info(`Updated ${table}: ${rows.length} rows`);
}

/** Run every sync that has not succeeded in the last `maxAgeHours`. One failure doesn't stop the others. */
export async function syncLists(pool, syncs, maxAgeHours) {
  const [rows] = await pool.query('SELECT name FROM list_syncs WHERE synced_at > NOW() - INTERVAL ? HOUR', [maxAgeHours]);
  const fresh = new Set(rows.map((row) => row.name));
  const failed = [];

  for (const [name, sync] of Object.entries(syncs)) {
    if (fresh.has(name)) continue;
    try {
      await sync(pool);
      await pool.query('INSERT INTO list_syncs (name) VALUES (?) ON DUPLICATE KEY UPDATE synced_at = NOW()', [name]);
    } catch (error) {
      log.error(`Sync of ${name} failed`, error);
      failed.push(name);
    }
  }
  return failed;
}
