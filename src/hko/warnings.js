import { transaction } from '../lib/db.js';
import { fetchJson } from '../lib/http.js';
import { formatHk } from '../lib/time.js';
import { WARNING_TYPES } from './warningTypes.js';

const SUMMARY_URL = 'https://data.weather.gov.hk/weatherAPI/opendata/weather.php?dataType=warnsum&lang=tc';

// How many polls in a row must miss a warning before it counts as ended. HKO normally
// says CANCEL, which is acted on at once. This guards against one bad empty answer.
const MISSED_POLLS_TO_END = 2;

/** Throws on an unexpected answer, so that it is never mistaken for "no warnings". */
export function parseSummary(json) {
  if (!json || typeof json !== 'object' || Array.isArray(json)) {
    throw new Error('Unexpected warning summary');
  }

  return Object.entries(json).map(([key, item]) => {
    const issuedAt = new Date(item?.issueTime);
    if (!item?.code || Number.isNaN(issuedAt.getTime())) {
      throw new Error(`Unexpected warning summary entry ${key}`);
    }
    return {
      key,
      code: item.code,
      name: WARNING_TYPES[item.code]?.name ?? item.name ?? item.code,
      issuedAt,
      expiresAt: item.expireTime ? new Date(item.expireTime) : null,
      updatedAt: new Date(item.updateTime ?? item.issueTime),
      cancelled: item.actionCode === 'CANCEL' || item.code === 'CANCEL',
    };
  });
}

/**
 * Compare what HKO reports with the active database rows.
 * `ended` and `changed` carry the row they replace.
 */
export function diffWarnings(rows, reported) {
  const byKey = new Map(reported.map((warning) => [warning.key, warning]));
  const activeKeys = new Set(rows.map((row) => row.warning_key));
  const diff = { issued: [], changed: [], ended: [], missed: [], unchanged: [] };

  for (const warning of reported) {
    if (!warning.cancelled && !activeKeys.has(warning.key)) diff.issued.push(warning);
  }
  for (const row of rows) {
    const warning = byKey.get(row.warning_key);
    if (warning?.cancelled) {
      diff.ended.push({ row, at: warning.updatedAt });
    } else if (!warning) {
      if (row.missed_polls + 1 >= MISSED_POLLS_TO_END) diff.ended.push({ row, at: null });
      else diff.missed.push(row);
    } else if (warning.code !== row.code) {
      diff.changed.push({ row, warning });
    } else {
      diff.unchanged.push({ row, warning });
    }
  }
  return diff;
}

const messages = {
  issue: (name, at) => `發出${name} (${formatHk(at)})`,
  change: (name, at, previous) => `改發${name}，取代${previous} (${formatHk(at)})`,
  cancel: (name, at) => `取消${name} (${formatHk(at)})`,
};

async function insertWarning(connection, { key, code, name, issuedAt, expiresAt }) {
  await connection.query(
    `INSERT INTO weather_warnings (warning_key, active_key, code, name, issued_at, expires_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [key, key, code, name, issuedAt, expiresAt],
  );
}

async function endWarning(connection, id, at) {
  await connection.query('UPDATE weather_warnings SET active_key = NULL, ended_at = ? WHERE id = ?', [at, id]);
}

async function notifySubscribers(connection, action, code, text) {
  await connection.query(
    `INSERT INTO notifications (chat_id, code, action, text)
     SELECT chat_id, ?, ?, ? FROM subscribers WHERE active`,
    [code, action, text],
  );
}

/** Poll HKO once, store what changed and queue a message to every subscriber for each change. */
export async function checkWarnings(pool, now = new Date()) {
  const reported = parseSummary(await fetchJson(SUMMARY_URL));

  return transaction(pool, async (connection) => {
    const [[{ total }]] = await connection.query('SELECT COUNT(*) AS total FROM weather_warnings');
    const [rows] = await connection.query('SELECT * FROM weather_warnings WHERE active_key IS NOT NULL FOR UPDATE');
    const diff = diffWarnings(rows, reported);

    // On the very first run, everything in force looks new. Save it without telling everyone.
    const notify = total === 0 ? async () => {} : notifySubscribers;

    for (const warning of diff.issued) {
      await insertWarning(connection, warning);
      await notify(connection, 'issue', warning.code, messages.issue(warning.name, warning.issuedAt));
    }
    for (const { row, warning } of diff.changed) {
      await endWarning(connection, row.id, warning.updatedAt);
      await insertWarning(connection, warning);
      await notify(connection, 'change', warning.code, messages.change(warning.name, warning.updatedAt, row.name));
    }
    for (const { row, at } of diff.ended) {
      await endWarning(connection, row.id, at ?? now);
      await notify(connection, 'cancel', row.code, messages.cancel(row.name, at ?? now));
    }
    for (const row of diff.missed) {
      await connection.query('UPDATE weather_warnings SET missed_polls = missed_polls + 1 WHERE id = ?', [row.id]);
    }
    for (const { row, warning } of diff.unchanged) {
      await connection.query('UPDATE weather_warnings SET missed_polls = 0, expires_at = ? WHERE id = ?', [warning.expiresAt, row.id]);
    }
    return diff;
  });
}

export async function getActiveWarnings(pool) {
  const [rows] = await pool.query(
    'SELECT code, name, issued_at, expires_at FROM weather_warnings WHERE active_key IS NOT NULL ORDER BY issued_at',
  );
  return rows;
}
