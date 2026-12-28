import { fetchImage } from '../lib/http.js';
import { replaceTable } from '../lib/lists.js';
import { fetchStationConfig } from './stationConfig.js';

export async function syncPhotos(pool) {
  const { cameras } = await fetchStationConfig();
  await replaceTable(pool, 'weather_photos', ['code', 'name'], cameras.map(({ code, name }) => [code.toUpperCase(), name]));
}

export async function listPhotos(pool) {
  const [rows] = await pool.query('SELECT code, name FROM weather_photos ORDER BY name');
  return rows;
}

export async function getPhoto(pool, code) {
  const [[photo]] = await pool.query('SELECT code, name FROM weather_photos WHERE code = ?', [code]);
  if (!photo) return null;
  const image = await fetchImage(
    `https://www.hko.gov.hk/wxinfo/aws/hko_mica/${photo.code.toLowerCase()}/latest_${photo.code}.jpg`,
  );
  return { image, name: photo.name };
}
