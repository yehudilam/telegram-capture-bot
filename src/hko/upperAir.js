import sharp from 'sharp';
import { fetchJson } from '../lib/http.js';

const ASCENT_URL = 'https://www.hko.gov.hk/out_photo/ascent/ascent_table.xml'; // JSON, whatever its name says
const MAX_HEIGHT = 1200;
const SUMMITS = [
  { name: '太平山', height: 552, color: '#16a34a' },
  { name: '大帽山', height: 957, color: '#704d25' },
];
const SERIES = [
  { key: 'Graph_temp', name: '氣溫 Temperature', color: '#dc2626' },
  { key: 'Graph_dp', name: '露點 Dew point', color: '#2563eb' },
];
const SIZE = { width: 1000, height: 1000 };
const PLOT = { left: 110, right: 960, top: 130, bottom: 900 };

export function ascentSvg(data) {
  const series = SERIES.map((item) => ({
    ...item,
    points: data[item.key].filter((point) => point.Height < MAX_HEIGHT && Number.isFinite(point.Value)),
  }));
  const values = series.flatMap((item) => item.points.map((point) => point.Value));
  if (values.length === 0) throw new Error('No upper-air data');

  const min = Math.floor(Math.min(...values) / 2) * 2 - 2;
  const max = Math.ceil(Math.max(...values) / 2) * 2 + 2;
  const step = max - min > 24 ? 5 : 2;
  const x = (value) => PLOT.left + ((value - min) / (max - min)) * (PLOT.right - PLOT.left);
  const y = (height) => PLOT.bottom - (height / MAX_HEIGHT) * (PLOT.bottom - PLOT.top);
  const line = (x1, y1, x2, y2, color, width = 1) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${color}" stroke-width="${width}"/>`;
  const text = (tx, ty, content, attrs = '') => `<text x="${tx}" y="${ty}" ${attrs}>${content}</text>`;

  const parts = [];
  for (let height = 0; height <= MAX_HEIGHT; height += 200) {
    parts.push(line(PLOT.left, y(height), PLOT.right, y(height), '#ddd'), text(PLOT.left - 12, y(height) + 8, height, 'text-anchor="end"'));
  }
  for (let value = Math.ceil(min / step) * step; value <= max; value += step) {
    parts.push(line(x(value), PLOT.top, x(value), PLOT.bottom, '#eee'), text(x(value), PLOT.bottom + 34, value, 'text-anchor="middle"'));
  }
  for (const { name, height, color } of SUMMITS) {
    parts.push(line(PLOT.left, y(height), PLOT.right, y(height), color, 2), text(PLOT.left + 10, y(height) - 10, `${name} ${height} m`, `fill="${color}"`));
  }
  series.forEach(({ name, color, points }, i) => {
    const coordinates = points.map((point) => `${x(point.Value).toFixed(1)},${y(point.Height).toFixed(1)}`);
    parts.push(`<polyline points="${coordinates.join(' ')}" fill="none" stroke="${color}" stroke-width="4"/>`);
    parts.push(...points.map((point) => `<circle cx="${x(point.Value).toFixed(1)}" cy="${y(point.Height).toFixed(1)}" r="5" fill="${color}"/>`));
    parts.push(line(PLOT.left + i * 330, 92, PLOT.left + 40 + i * 330, 92, color, 4), text(PLOT.left + 52 + i * 330, 100, name));
  });

  const updated = String(data.Updatedate).replace(/^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d).*$/, '$1-$2-$3 $4:$5').replace(/[<&]/g, '');
  parts.push(text(PLOT.right, 50, updated, 'text-anchor="end"'), text(PLOT.left, 50, 'King\'s Park upper-air', 'font-weight="bold"'));
  parts.push(text((PLOT.left + PLOT.right) / 2, 970, '°C', 'text-anchor="middle"'), text(30, 100, 'm'));

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE.width}" height="${SIZE.height}" font-family="WenQuanYi Zen Hei, sans-serif" font-size="24" fill="#333"><rect width="100%" height="100%" fill="#fff"/>${parts.join('')}</svg>`;
}

export async function getUpperAirGraph() {
  return sharp(Buffer.from(ascentSvg(await fetchJson(ASCENT_URL)))).png().toBuffer();
}
