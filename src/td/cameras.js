import { parse } from 'csv-parse/sync';
import { fetchImage, HttpError } from '../lib/http.js';
import { replaceTable } from '../lib/lists.js';

const LIST_URL = 'https://static.data.gov.hk/td/traffic-snapshot-images/code/Traffic_Camera_Locations_Tc.csv';

/** The file is tab-separated UTF-16. */
export function parseCameras(buffer) {
  const records = parse(new TextDecoder('utf-16le').decode(buffer), { bom: true, columns: true, delimiter: '\t', relax_quotes: true, skip_empty_lines: true });
  return records
    .filter(({ key, region, district, description }) => key && region && district && description)
    .map(({ key, region, district, description }) => [key, region, district, description.replace(`[${key}]`, '').trim()]);
}

export async function syncCameras(pool) {
  const response = await fetch(LIST_URL, { signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new HttpError(response.status, LIST_URL);
  const rows = parseCameras(await response.arrayBuffer());
  await replaceTable(pool, 'traffic_cameras', ['camera_key', 'region', 'district', 'description'], rows);
}

export async function listRegions(pool) {
  const [rows] = await pool.query('SELECT DISTINCT region FROM traffic_cameras ORDER BY region');
  return rows.map((row) => row.region);
}

export async function listDistricts(pool, region) {
  const [rows] = await pool.query('SELECT DISTINCT district FROM traffic_cameras WHERE region = ? ORDER BY district', [region]);
  return rows.map((row) => row.district);
}

export async function listCameras(pool, region, district) {
  const [rows] = await pool.query(
    'SELECT camera_key AS `key`, description FROM traffic_cameras WHERE region = ? AND district = ? ORDER BY description',
    [region, district],
  );
  return rows;
}

export async function getSnapshot(pool, key) {
  const [[camera]] = await pool.query('SELECT camera_key, description FROM traffic_cameras WHERE camera_key = ?', [key]);
  if (!camera) return null;
  const image = await fetchImage(`https://tdcctv.data.one.gov.hk/${encodeURIComponent(camera.camera_key)}.JPG`);
  return { image, description: camera.description };
}
