import { fetchText } from '../lib/http.js';

// The script behind HKO's regional weather map. It is only read as text, never run.
const CONFIG_URL = 'https://www.hko.gov.hk/tc/wxinfo/awsgis/files/irwip-station-config-aws.js';

const field = (text, name) => new RegExp(`\\b${name}:\\s*"([^"]*)"`).exec(text)?.[1] ?? '';

/** Station names by code, and every weather photo camera. */
export function parseStationConfig(source) {
  const names = new Map();
  const cameras = [];

  for (const block of source.split(/(?=stationConfigAWS\["\w+"\]\s*=)/)) {
    const code = /^stationConfigAWS\["(\w+)"\]/.exec(block)?.[1];
    if (!code) continue;
    names.set(code, field(block, 'name_TC'));

    const webcams = /webcam:\s*\[([\s\S]*?)\]/.exec(block)?.[1] ?? '';
    for (const [webcam] of webcams.matchAll(/\{[\s\S]*?\}/g)) {
      const direction = field(webcam, 'direction_TC');
      const name = field(webcam, 'name_TC');
      cameras.push({ code: field(webcam, 'code'), name: direction ? `${name} (${direction})` : name });
    }
  }
  return { names, cameras: cameras.filter(({ code, name }) => code && name) };
}

export async function fetchStationConfig() {
  return parseStationConfig(await fetchText(CONFIG_URL));
}
