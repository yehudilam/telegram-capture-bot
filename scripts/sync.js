// Pull all lists again now: stations, photo locations, traffic cameras and KMB interchanges.
import { loadDbConfig } from '../src/config.js';
import { createPool } from '../src/lib/db.js';
import { syncLists } from '../src/lib/lists.js';
import { SYNCS } from '../src/syncs.js';

const pool = createPool(loadDbConfig());
const failed = await syncLists(pool, SYNCS, 0);
await pool.end();
if (failed.length > 0) process.exitCode = 1;
