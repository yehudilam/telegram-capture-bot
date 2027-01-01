import { readdir, readFile } from 'node:fs/promises';
import mysql from 'mysql2/promise';
import { log } from './log.js';

const MIGRATIONS = new URL('../../migrations/', import.meta.url);

/** Apply every migration that this database has not had yet, in file name order. */
export async function migrate(dbConfig) {
  const connection = await mysql.createConnection({ ...dbConfig, multipleStatements: true });
  try {
    await connection.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      name VARCHAR(191) PRIMARY KEY,
      applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    )`);
    const [rows] = await connection.query('SELECT name FROM schema_migrations');
    const applied = new Set(rows.map((row) => row.name));

    const files = (await readdir(MIGRATIONS)).filter((file) => file.endsWith('.sql')).sort();
    for (const file of files) {
      if (applied.has(file)) continue;
      await connection.query(await readFile(new URL(file, MIGRATIONS), 'utf8'));
      await connection.query('INSERT INTO schema_migrations (name) VALUES (?)', [file]);
      log.info(`Applied migration ${file}`);
    }
  } finally {
    await connection.end();
  }
}
