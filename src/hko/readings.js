import { parse } from 'csv-parse/sync';
import { fetchJson, fetchText } from '../lib/http.js';

const CSV = 'https://data.weather.gov.hk/weatherAPI/hko_data/regional-weather';
const OPEN_DATA = 'https://data.weather.gov.hk/weatherAPI/opendata';

// Read by position, because the column names are long Chinese labels.
const readCsv = (text) => parse(text, { bom: true, from_line: 2, relax_column_count: true, skip_empty_lines: true });

const hkTime = (text) => text.replace(/^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)$/, '$1-$2-$3 $4:$5');

export function formatReadings({ temperature, humidity, wind }) {
  const stations = new Map();
  const at = (name) => stations.get(name) ?? stations.set(name, {}).get(name);
  const temperatures = readCsv(temperature);

  for (const [, name, value] of temperatures) if (value) at(name).temp = `${value}°C`;
  for (const [, name, value] of readCsv(humidity)) if (value) at(name).humidity = `${value}%`;
  for (const [, name, direction, speed, gust] of readCsv(wind)) {
    if (speed) at(name).wind = `${direction} ${speed} km/h${gust ? ` (陣風 ${gust})` : ''}`;
  }

  const lines = [...stations]
    .map(([name, reading]) => [name, [reading.temp, reading.humidity, reading.wind].filter(Boolean)])
    .filter(([, values]) => values.length > 0)
    .map(([name, values]) => `${name}: ${values.join(', ')}`);
  return `分區天氣 (${hkTime(temperatures[0]?.[0] ?? '')})\n\n${lines.join('\n')}`;
}

export async function getReadings() {
  const [temperature, humidity, wind] = await Promise.all(
    ['1min_temperature', '1min_humidity', '10min_wind'].map((name) => fetchText(`${CSV}/latest_${name}_uc.csv`)),
  );
  return formatReadings({ temperature, humidity, wind });
}

export function formatLightning(csv) {
  const byPeriod = Map.groupBy(readCsv(csv), ([period]) => period);
  return [...byPeriod].map(([period, rows]) => {
    const [from, to] = period.split('-').map(hkTime);
    return `${from} - ${to}\n${rows.map(([, type, region, count]) => `${region} ${type}: ${count}`).join('\n')}`;
  }).join('\n\n') || 'No lightning data available';
}

export async function getLightning() {
  return formatLightning(await fetchText(`${OPEN_DATA}/opendata.php?dataType=LHL&lang=en&rformat=csv`));
}

export async function getForecast() {
  return fetchJson(`${OPEN_DATA}/weather.php?dataType=flw&lang=tc`);
}

export async function getTips() {
  const { swt } = await fetchJson(`${OPEN_DATA}/weather.php?dataType=swt&lang=tc`);
  return swt ?? [];
}
