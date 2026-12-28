import { fetchImage, fetchText } from '../lib/http.js';
import { replaceTable } from '../lib/lists.js';
import { fetchStationConfig } from './stationConfig.js';

const BASE = 'https://www.hko.gov.hk/wxinfo';

// index: HKO's list of the stations on each overview map.
export const GRAPH_TYPES = {
  temp: {
    label: 'Temperature and humidity',
    index: 'temp',
    graph: (code) => `ts/temp/${code}temp.png`,
    overviews: { overview: ['Temperature map', 'ts/temp/tempchk.png'], humidity: ['Humidity map', 'ts/temp/humidchk.png'] },
  },
  wind: {
    label: 'Wind',
    index: 'wind',
    graph: (code) => `ts/windbarb/${code}hrwind.png`,
    overviews: { overview: ['Wind map', 'ts/windchk.png'], gust: ['Max gust map', 'ts/windgust/gustchk.png'] },
  },
  visibility: {
    label: 'Visibility',
    index: 'vis',
    graph: (code) => `ts/vis/${code}vis.png`,
    overviews: { overview: ['Visibility map', 'ts/vis/vischk.png'] },
  },
  pressure: {
    label: 'Pressure',
    index: 'pre',
    graph: (code) => `ts/pre/${code}pre.png`,
    overviews: { overview: ['Pressure map', 'ts/pre/prechk.png'] },
  },
  solarRadiation: {
    label: 'Solar radiation',
    // HKO has no index for these two.
    fixed: { kp: ['京士柏', 'aws/kpsolar.png'], ksc: ['滘西洲', 'ts/solar/kscsolar.png'] },
    overviews: {},
  },
};

// Wind masts that HKO's config doesn't list. Its display_graph.htm shows them for these stations.
const EXTRA_NAMES = { bhd: '赤柱', shl: '青衣', tun: '屯門' };

/** Station codes from links such as "display_graph.htm?hks&menu=otherwxi". */
export function parseIndex(text) {
  return [...new Set([...text.matchAll(/\.htm\?(\w+)/g)].map((match) => match[1]))];
}

export async function syncStations(pool) {
  const { names } = await fetchStationConfig();
  const rows = [];
  for (const [type, { index, fixed }] of Object.entries(GRAPH_TYPES)) {
    if (fixed) {
      for (const [code, [name]] of Object.entries(fixed)) rows.push([type, code, name]);
      continue;
    }
    const codes = parseIndex(await fetchText(`${BASE}/ts/index_${index}_c.json`));
    if (codes.length === 0) throw new Error(`No stations in HKO's ${index} index`);
    for (const code of codes) rows.push([type, code, names.get(code) || EXTRA_NAMES[code] || code.toUpperCase()]);
  }
  await replaceTable(pool, 'weather_stations', ['type', 'code', 'name'], rows);
}

export async function listStations(pool, type) {
  const [rows] = await pool.query('SELECT code, name FROM weather_stations WHERE type = ? ORDER BY name', [type]);
  return rows;
}

export async function getGraph(pool, type, code) {
  const config = GRAPH_TYPES[type];
  if (!config) return null;

  if (Object.hasOwn(config.overviews, code)) {
    const [caption, path] = config.overviews[code];
    return { image: await fetchImage(`${BASE}/${path}`), caption };
  }

  const [[station]] = await pool.query('SELECT code, name FROM weather_stations WHERE type = ? AND code = ?', [type, code]);
  if (!station) return null;
  const path = config.fixed ? config.fixed[station.code][1] : config.graph(station.code);
  return { image: await fetchImage(`${BASE}/${path}`), caption: `${station.name} - ${config.label}` };
}
