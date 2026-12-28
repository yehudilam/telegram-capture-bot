import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { loadConfig } from '../src/config.js';
import { radarTimes } from '../src/hko/radar.js';
import { formatLightning, formatReadings } from '../src/hko/readings.js';
import { parseStationConfig } from '../src/hko/stationConfig.js';
import { parseIndex } from '../src/hko/stations.js';
import { ascentSvg } from '../src/hko/upperAir.js';
import { formatInterchange, parseInterchanges } from '../src/kmb/interchanges.js';
import { parseCameras } from '../src/td/cameras.js';
import { parseCommand } from '../src/telegram/bot.js';
import { cameraMenu, listMenu, mainMenu } from '../src/telegram/menus.js';

const fixture = (name) => readFile(new URL(`fixtures/${name}`, import.meta.url));

test('commands: text, button data and mentions', () => {
  const parse = (text) => parseCommand(text, 'captureinfo2_bot');
  assert.deepEqual(parse('/radara_64_10@captureinfo2_bot'), { name: 'radara', args: ['64', '10'] });
  assert.deepEqual(parse('/bbi 1A  2'), { name: 'bbi', args: ['1A', '2'] });
  assert.deepEqual(parse('/tdcam_camera_H429F'), { name: 'tdcam', args: ['camera', 'H429F'] });
  assert.deepEqual(parse('/START'), { name: 'start', args: [] });
  assert.equal(parse('/radar@another_bot'), null);
  assert.equal(parse('hello /radar'), null);
});

test('station config: names, and cameras with their direction', async () => {
  const { names, cameras } = parseStationConfig((await fixture('station-config.js.txt')).toString());
  assert.equal(names.get('hko'), '香港天文台');
  assert.deepEqual(cameras, [{ code: 'hk2', name: '尖沙咀 (西)' }, { code: 'hko', name: '尖沙咀 (東)' }]);
});

test('station index: codes without repeats', () => {
  assert.deepEqual(parseIndex('"windbarb.htm?cp1&menu" "display_graph.htm?hks&x" "windbarb.htm?cp1&menu"'), ['cp1', 'hks']);
});

test('traffic cameras: UTF-16, tab-separated', async () => {
  const cameras = parseCameras(await fixture('cameras.csv'));
  assert.deepEqual(cameras[0], ['H429F', '香港島', '南區', '香港仔海傍道近魚市場']);
  assert.equal(cameras.length, 3);
});

test('KMB interchanges', async () => {
  const [row] = parseInterchanges(JSON.parse(await fixture('kmb.json')), 'F');
  assert.deepEqual(row.slice(0, 5), ['1', 'F', '尖沙咀碼頭', '1A', '尖沙咀碼頭']);
  assert.match(row[5], /尖沙咀轉車站.*減 \$4\.2/);
  assert.doesNotMatch(row[5], /--/);
  assert.match(formatInterchange({ route1: '1', route1_dest: 'A', route2: '2', route2_dest: 'B', discount: 'free' }), /^1 \(往A\) > 2 \(往B\)\nfree$/);
});

test('district readings join three files by station', () => {
  const text = formatReadings({
    temperature: '\ufeffa,b,c\n202612290620,長洲,14.5\n',
    humidity: '\ufeffa,b,c\n202612290620,長洲,62\n202612290620,沙洲,\n',
    wind: '\ufeffa,b,c,d,e\n202612290620,長洲,東,20,31\n',
  });
  assert.equal(text, '分區天氣 (2026-12-29 06:20)\n\n長洲: 14.5°C, 62%, 東 20 km/h (陣風 31)');
});

test('lightning counts are grouped by period', () => {
  assert.equal(
    formatLightning('\ufeffDateTime,Type,Region,"lightning count"\n202612290500-202612290559,Cloud-to-ground,Lantau,3\n'),
    '2026-12-29 05:00 - 2026-12-29 05:59\nLantau Cloud-to-ground: 3',
  );
});

test('radar times are Hong Kong time, on the step of the range', () => {
  const now = Date.parse('2026-12-28T16:05:00Z');
  assert.deepEqual(radarTimes('64', 2, now), ['202612290000', '202612282354']);
  assert.deepEqual(radarTimes('256', 2, now), ['202612290000', '202612282348']);
});

test('upper-air graph', async () => {
  const svg = ascentSvg(JSON.parse(await fixture('ascent.json')));
  assert.match(svg, /大帽山 957 m/);
  assert.doesNotMatch(svg, /NaN|undefined/);
});

test('menus stay inside Telegram limits', () => {
  const cameras = Array.from({ length: 95 }, (_, i) => ({ key: `TDSCEN${10000 + i}`, description: '某路近某街' }));
  const pages = [0, 1, 3].map((page) => cameraMenu('香港島', '中西區', cameras, page).inline_keyboard);
  assert.deepEqual(pages.map((rows) => rows.length - 1), [30, 30, 5]);
  assert.equal(pages[0].at(-1).length, 2);
  assert.equal(pages[1].at(-1).length, 3);
  for (const { callback_data: data } of [...pages, mainMenu().inline_keyboard].flat(2)) {
    assert.ok(Buffer.byteLength(data) <= 64, data);
  }
  assert.equal(listMenu([], { pageData: 'x' }).inline_keyboard.length, 1);
});

test('config: webhook needs a secret, and key retrieval is only for a local database', () => {
  const env = { TELEGRAM_TOKEN: 'x', DB_USERNAME: 'x' };
  assert.equal(loadConfig(env).db.allowPublicKeyRetrieval, true);
  assert.equal(loadConfig({ ...env, DB_HOST: 'db.example.com' }).db.allowPublicKeyRetrieval, false);
  assert.throws(() => loadConfig({ ...env, WEBHOOK_URL: 'https://example.com' }), /WEBHOOK_SECRET/);
  assert.equal(loadConfig({ ...env, WEBHOOK_URL: 'https://example.com/node/', WEBHOOK_SECRET: 'a' }).webhookUrl, 'https://example.com/node');
});
