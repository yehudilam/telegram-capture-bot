import { fetchJson } from '../lib/http.js';
import { replaceTable } from '../lib/lists.js';

// F and B are the two directions of the first route.
const url = (bound) => `https://www.kmb.hk/storage/BBI_route${bound}1.js`;

export function parseInterchanges(json, bound) {
  const rows = new Map();
  for (const [route1, { bus_arr: buses, Records: records }] of Object.entries(json)) {
    const destination = buses?.[0]?.dest;
    if (!destination || !Array.isArray(records)) continue;
    for (const record of records) {
      const discount = [record.xchange, record.discount_max, record.detail, record.spec_remark_chi]
        .map((part) => (part ?? '').trim())
        .filter((part) => part && part !== '--')
        .join(' ');
      const row = [route1, bound, destination, record.sec_routeno, record.sec_dest ?? '', discount];
      rows.set(row.join('\0'), row);
    }
  }
  return [...rows.values()];
}

export async function syncInterchanges(pool) {
  const rows = [];
  for (const bound of ['F', 'B']) rows.push(...parseInterchanges(await fetchJson(url(bound)), bound));
  await replaceTable(pool, 'kmb_interchanges', ['route1', 'route1_bound', 'route1_dest', 'route2', 'route2_dest', 'discount'], rows);
}

export async function listBounds(pool, route1) {
  const [rows] = await pool.query(
    'SELECT DISTINCT route1_bound AS bound, route1_dest AS dest FROM kmb_interchanges WHERE route1 = ? ORDER BY route1_bound DESC',
    [route1],
  );
  return rows;
}

export async function listSecondRoutes(pool, route1, bound) {
  const [rows] = await pool.query(
    'SELECT DISTINCT route2 FROM kmb_interchanges WHERE route1 = ? AND route1_bound = ?',
    [route1, bound],
  );
  return rows.map((row) => row.route2).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
}

/** Leave out `bound` to search both directions. */
export async function findInterchanges(pool, route1, route2, bound) {
  const [rows] = await pool.query(
    `SELECT route1, route1_dest, route2, route2_dest, discount FROM kmb_interchanges
     WHERE route1 = ? AND route2 = ? ${bound ? 'AND route1_bound = ?' : ''} ORDER BY id`,
    bound ? [route1, route2, bound] : [route1, route2],
  );
  return rows;
}

export function formatInterchange(row) {
  return `${row.route1} (往${row.route1_dest}) > ${row.route2} (往${row.route2_dest})\n${row.discount}`;
}
