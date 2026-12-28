import { autoRetry } from '@grammyjs/auto-retry';
import { Bot, GrammyError, InputFile } from 'grammy';
import { sendSticker } from '../hko/notifier.js';
import { getPhoto, listPhotos } from '../hko/photos.js';
import { FRAME_COUNTS, RANGES } from '../hko/radar.js';
import { getForecast, getLightning, getReadings, getTips } from '../hko/readings.js';
import { getSatelliteImage } from '../hko/satellite.js';
import { getGraph, GRAPH_TYPES, listStations } from '../hko/stations.js';
import { subscribe, unsubscribe } from '../hko/subscribers.js';
import { getUpperAirGraph } from '../hko/upperAir.js';
import { getActiveWarnings } from '../hko/warnings.js';
import { findInterchanges, formatInterchange, listBounds, listSecondRoutes } from '../kmb/interchanges.js';
import { log } from '../lib/log.js';
import { formatHk } from '../lib/time.js';
import { getSnapshot, listCameras, listDistricts, listRegions } from '../td/cameras.js';
import * as menus from './menus.js';

const MAX_TEXT = 4096;

const HELP = `Things you can do:
/start: Main menu
/subscribe: Get HKO weather warnings
/unsubscribe: Stop getting HKO weather warnings
/check: Weather warnings in force
/radar_<64, 128, 256>: Radar image
/radara_<64, 128, 256>_<10, 20>: Radar animation of the last 10 or 20 images
/weatherphoto: Weather photos by location
/weatherstation: 分區天氣, readings and graphs by station
/local: Local forecast
/tips: Special weather tips
/satimage: Satellite image
/lightning: Lightning count around Hong Kong
/upperair: Temperature and dew point by height
/tdcam: Traffic cameras
/bbi <route> <route>: KMB interchange discounts, such as /bbi 1A 2
/help: This list

Weather information and images come from the Hong Kong Observatory (hko.gov.hk), traffic cameras from the Transport Department (data.gov.hk) and interchange discounts from KMB (kmb.hk). This bot is not run by any of them.`;

/** "/radara_64_10@some_bot", "/bbi 1A 2" or button data "radara_64_10". Null if it isn't for this bot. */
export function parseCommand(text, username) {
  const match = /^\/([a-z]+)([^\s@]*)(?:@(\w+))?(?:\s+([\s\S]*))?$/i.exec(text.trim());
  if (!match) return null;
  const [, name, attached, mention, rest] = match;
  if (mention && mention.toLowerCase() !== username.toLowerCase()) return null;
  return {
    name: name.toLowerCase(),
    args: `${attached} ${rest ?? ''}`.split(/[_\s]+/).filter(Boolean),
  };
}

export function createBot({ token, pool, radar, state, botConfig }) {
  const bot = new Bot(token, botConfig);
  // Wait when Telegram asks for it, but don't hold a chat forever.
  bot.api.config.use(autoRetry({ maxRetryAttempts: 3, maxDelaySeconds: 60 }));

  /** Change the menu that was tapped, or send a new one. */
  async function show(ctx, text, replyMarkup) {
    if (ctx.callbackQuery) {
      try {
        await ctx.editMessageText(text, { reply_markup: replyMarkup });
        return;
      } catch (error) {
        if (!(error instanceof GrammyError) || error.error_code !== 400) throw error;
        if (error.description.includes('not modified')) return;
        // Too old to edit, or not a text message.
      }
    }
    await ctx.reply(text, { reply_markup: replyMarkup });
  }

  const photo = (ctx, image, filename, caption) => ctx.replyWithPhoto(new InputFile(image, filename), { caption });

  async function replyLong(ctx, text) {
    let rest = text;
    while (rest.length > MAX_TEXT) {
      const cut = rest.lastIndexOf('\n', MAX_TEXT);
      const end = cut > 0 ? cut : MAX_TEXT;
      await ctx.reply(rest.slice(0, end));
      rest = rest.slice(end).trimStart();
    }
    if (rest) await ctx.reply(rest);
  }

  const mainMenu = (ctx) => show(ctx, 'Choose an action:', menus.mainMenu());
  const help = (ctx) => show(ctx, HELP, menus.mainMenu());

  const commands = {
    start: mainMenu,
    main: mainMenu,
    help,

    async wannaplaydrone(ctx) {
      await ctx.reply('...');
      await help(ctx);
    },

    async subscribe(ctx) {
      await subscribe(pool, ctx.chat.id, ctx.chat.username);
      await ctx.reply('Thank you for subscribing, you will receive HKO weather warnings from now on.');
    },

    async unsubscribe(ctx) {
      await unsubscribe(pool, ctx.chat.id);
      await ctx.reply('You have been removed from the HKO weather warning push list.');
    },

    async check(ctx) {
      const checked = state.lastWarningCheck ? `Last checked ${formatHk(state.lastWarningCheck)}` : 'HKO has not been checked since the bot started';
      const warnings = await getActiveWarnings(pool);
      if (warnings.length === 0) {
        await ctx.reply(`There are no active warnings.\n\n${checked}`);
        return;
      }
      const lines = warnings.map((warning) => {
        const expiry = warning.expires_at ? `，有效至 ${formatHk(warning.expires_at)}` : '';
        return `${warning.name} (${formatHk(warning.issued_at)}${expiry})`;
      });
      await ctx.reply(`Active warnings: ${warnings.length}\n\n${lines.join('\n')}\n\n${checked}`);
      for (const warning of warnings) await sendSticker(ctx.api, ctx.chat.id, warning.code);
    },

    async radar(ctx, [range]) {
      if (range === 'menu') {
        await show(ctx, 'Please choose a radar range', menus.radarMenu());
        return;
      }
      const chosen = RANGES.includes(range) ? range : RANGES[0];
      await photo(ctx, await radar.image(chosen), `radar-${chosen}.jpg`);
      if (chosen !== range) await show(ctx, 'Please choose a radar range', menus.radarMenu());
    },

    async radara(ctx, [range, frames]) {
      if (range === 'menu') {
        await show(ctx, 'Please choose a radar range', menus.animationMenu());
        return;
      }
      const chosen = RANGES.includes(range) ? range : RANGES[0];
      const count = FRAME_COUNTS.includes(Number(frames)) ? Number(frames) : FRAME_COUNTS[0];
      await ctx.replyWithChatAction('upload_video');
      await ctx.replyWithAnimation(new InputFile(await radar.animation(chosen, count), 'radar.mp4'));
      if (chosen !== range) await show(ctx, 'Please choose a radar range', menus.animationMenu());
    },

    async weatherphoto(ctx, [code]) {
      const found = code && code !== 'menu' ? await getPhoto(pool, code) : null;
      if (found) await photo(ctx, found.image, `${code}.jpg`, found.name);
      else await show(ctx, 'Please choose a location', menus.photoMenu(await listPhotos(pool)));
    },

    async weatherstation(ctx, [type, code]) {
      if (type === 'now') {
        await replyLong(ctx, await getReadings());
      } else if (!Object.hasOwn(GRAPH_TYPES, type ?? '')) {
        await show(ctx, 'Please choose a weather data type', menus.graphTypeMenu());
      } else {
        const graph = code ? await getGraph(pool, type, code) : null;
        if (graph) await photo(ctx, graph.image, `${type}-${code}.png`, graph.caption);
        else await show(ctx, 'Please choose a weather station', menus.stationMenu(type, await listStations(pool, type)));
      }
    },

    async local(ctx) {
      const forecast = await getForecast();
      const period = forecast.forecastPeriod ? `${forecast.forecastPeriod}：${forecast.forecastDesc}` : forecast.forecastDesc;
      await replyLong(ctx, [
        forecast.generalSituation, forecast.tcInfo, forecast.fireDangerWarning, period, forecast.outlook,
        forecast.updateTime && formatHk(forecast.updateTime),
      ].filter(Boolean).join('\n\n'));
    },

    async tips(ctx) {
      const tips = await getTips();
      await replyLong(ctx, tips.map((tip) => `${tip.desc} (${formatHk(tip.updateTime)})`).join('\n\n') || 'No special weather tips available');
    },

    async satimage(ctx) {
      await photo(ctx, await getSatelliteImage(), 'satellite.jpg');
    },

    async lightning(ctx) {
      await replyLong(ctx, await getLightning());
    },

    async upperair(ctx) {
      await photo(ctx, await getUpperAirGraph(), 'upper-air.png');
    },

    async tdcam(ctx, [action, first, second, page]) {
      if (action === 'camera' && first) {
        const snapshot = await getSnapshot(pool, first);
        if (snapshot) await photo(ctx, snapshot.image, `${first}.jpg`, snapshot.description);
        else await ctx.reply('That camera is no longer listed. Use /tdcam to see the current ones.');
      } else if (action === 'region' && first) {
        await show(ctx, `${first}: please choose a district`, menus.districtMenu(first, await listDistricts(pool, first)));
      } else if (action === 'district' && second) {
        await show(ctx, `${second}: please choose a camera`, menus.cameraMenu(first, second, await listCameras(pool, first, second), page));
      } else {
        await show(ctx, 'Please choose a region for traffic cameras', menus.regionMenu(await listRegions(pool)));
      }
    },

    async bbi(ctx, args) {
      const [first, ...rest] = args.map((arg) => arg.toUpperCase());
      if (!first) {
        await ctx.reply('Send one or two routes, such as /bbi 1A or /bbi 1A 2');
        return;
      }
      if (first === 'FROM' && rest.length >= 2) {
        const [route1, bound, page] = rest;
        await show(ctx, `${route1}: choose the second route`, menus.secondRouteMenu(route1, bound, await listSecondRoutes(pool, route1, bound), page));
        return;
      }
      if (first === 'PAIR' && rest.length >= 3) {
        const [route1, bound, route2] = rest;
        await replyInterchanges(ctx, await findInterchanges(pool, route1, route2, bound), route1, route2);
        return;
      }
      if (rest.length > 0) {
        await replyInterchanges(ctx, await findInterchanges(pool, first, rest[0]), first, rest[0]);
        return;
      }
      const bounds = await listBounds(pool, first);
      if (bounds.length === 0) await ctx.reply(`No interchange discounts found for route ${first}.`);
      else await show(ctx, 'Choose the direction of the first route', menus.boundMenu(first, bounds));
    },
  };

  async function replyInterchanges(ctx, rows, route1, route2) {
    await replyLong(ctx, rows.map(formatInterchange).join('\n\n') || `No interchange discount found from ${route1} to ${route2}.`);
  }

  async function run(ctx, command) {
    if (!command || !Object.hasOwn(commands, command.name)) return;
    try {
      await commands[command.name](ctx, command.args);
    } catch (error) {
      log.error(`/${command.name} failed`, error);
      await ctx.reply('Sorry, that is not available right now. Please try again later.')
        .catch((replyError) => log.error('Could not send the error message', replyError));
    }
  }

  bot.on('message:text', async (ctx) => {
    if (ctx.message.text.startsWith('/')) await run(ctx, parseCommand(ctx.message.text, ctx.me.username));
  });

  bot.on('callback_query:data', async (ctx) => {
    // Stops the button's loading state. It fails for an old tap, which is harmless.
    await ctx.answerCallbackQuery().catch(() => {});
    if (ctx.chat) await run(ctx, parseCommand(`/${ctx.callbackQuery.data}`, ctx.me.username));
  });

  bot.catch((error) => log.error('Update failed', error.error));
  return bot;
}

export const ALLOWED_UPDATES = ['message', 'callback_query'];
