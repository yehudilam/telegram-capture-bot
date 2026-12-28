import { GRAPH_TYPES } from '../hko/stations.js';
import { FRAME_COUNTS, RANGES } from '../hko/radar.js';

const PAGE_SIZE = 30;

const button = (text, data) => ({ text, callback_data: data });

function grid(buttons, columns) {
  const rows = [];
  for (let i = 0; i < buttons.length; i += columns) rows.push(buttons.slice(i, i + columns));
  return rows;
}

const keyboard = (rows) => ({ inline_keyboard: rows });

/** Buttons with a Back row. Long lists get page buttons, whose data is `pageData` plus the page number. */
export function listMenu(buttons, { columns = 2, back = 'main', page = 0, pageData } = {}) {
  const pages = pageData ? Math.max(1, Math.ceil(buttons.length / PAGE_SIZE)) : 1;
  const current = Math.min(Math.max(Number(page) || 0, 0), pages - 1);
  const shown = pages > 1 ? buttons.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE) : buttons;

  const navigation = [button('Back', back)];
  if (current > 0) navigation.push(button('◀', `${pageData}_${current - 1}`));
  if (current < pages - 1) navigation.push(button(`▶ ${current + 1}/${pages}`, `${pageData}_${current + 1}`));
  return keyboard([...grid(shown, columns), navigation]);
}

export function mainMenu() {
  return keyboard(grid([
    button('Active warnings', 'check'),
    button('分區天氣', 'weatherstation_now'),
    button('Radar', 'radar_menu'),
    button('Radar animation', 'radara_menu'),
    button('Weather photo', 'weatherphoto'),
    button('Weather graph', 'weatherstation'),
    button('Local forecast', 'local'),
    button('Satellite image', 'satimage'),
    button('Lightning count', 'lightning'),
    button('Upper air', 'upperair'),
    button('Traffic camera', 'tdcam'),
    button('KMB interchange', 'bbi'),
  ], 2));
}

const rangeButtons = () => RANGES.map((range) => button(`${range} km`, `radar_${range}`));

/** Goes under a rain, thunderstorm or typhoon warning. */
export const radarButtons = () => keyboard([rangeButtons(), [button('Animation', 'radara_64_10')]]);

export const radarMenu = () => listMenu(rangeButtons(), { columns: 3 });

export const animationMenu = () => listMenu(
  FRAME_COUNTS.flatMap((frames) => RANGES.map((range) => button(`${range} km, ${frames} frames`, `radara_${range}_${frames}`))),
  { columns: 2 },
);

export const photoMenu = (photos) => listMenu(photos.map(({ code, name }) => button(name, `weatherphoto_${code}`)), { columns: 2 });

export const graphTypeMenu = () => listMenu([
  button('Current readings', 'weatherstation_now'),
  ...Object.entries(GRAPH_TYPES).map(([type, { label }]) => button(label, `weatherstation_${type}`)),
]);

export const stationMenu = (type, stations) => listMenu([
  ...Object.entries(GRAPH_TYPES[type].overviews).map(([code, [label]]) => button(label, `weatherstation_${type}_${code}`)),
  ...stations.map(({ code, name }) => button(name, `weatherstation_${type}_${code}`)),
], { columns: 3, back: 'weatherstation' });

export const regionMenu = (regions) => listMenu(regions.map((region) => button(region, `tdcam_region_${region}`)), { columns: 3 });

export const districtMenu = (region, districts) => listMenu(
  districts.map((district) => button(district, `tdcam_district_${region}_${district}`)),
  { columns: 3, back: 'tdcam' },
);

export const cameraMenu = (region, district, cameras, page) => listMenu(
  cameras.map(({ key, description }) => button(description, `tdcam_camera_${key}`)),
  { columns: 1, back: `tdcam_region_${region}`, page, pageData: `tdcam_district_${region}_${district}` },
);

export const boundMenu = (route1, bounds) => listMenu(
  bounds.map(({ bound, dest }) => button(`${route1} 往${dest}`, `bbi_from_${route1}_${bound}`)),
  { columns: 1 },
);

export const secondRouteMenu = (route1, bound, routes, page) => listMenu(
  routes.map((route2) => button(route2, `bbi_pair_${route1}_${bound}_${route2}`)),
  { columns: 5, back: `bbi_${route1}`, page, pageData: `bbi_from_${route1}_${bound}` },
);
