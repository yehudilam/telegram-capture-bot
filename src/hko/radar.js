import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fetchImage, HttpError } from '../lib/http.js';
import { compactHk } from '../lib/time.js';

const MINUTE = 60_000;
const STEP_MINUTES = { 64: 6, 128: 12, 256: 12 };
const LOOK_BACK = 4; // HKO publishes each image some minutes late.
const FFMPEG_TIMEOUT_MS = 60_000;
const KEEP_MS = 24 * 60 * MINUTE;

export const RANGES = Object.keys(STEP_MINUTES);
export const FRAME_COUNTS = [10, 20];

/** Image times for a range, newest first. */
export function radarTimes(range, count, now = Date.now()) {
  const step = STEP_MINUTES[range] * MINUTE;
  const newest = Math.floor(now / step) * step;
  return Array.from({ length: count }, (_, i) => compactHk(newest - i * step));
}

export function createRadar(cacheDir) {
  const animations = new Map();

  /** The path of a cached image, or null if HKO doesn't have it. */
  async function frame(range, time) {
    const file = path.join(cacheDir, `${range}-${time}.jpg`);
    if (await stat(file).catch(() => null)) return file;
    let image;
    try {
      image = await fetchImage(`https://www.hko.gov.hk/wxinfo/radars/rad_${range.padStart(3, '0')}_png/2d${range.padStart(3, '0')}nradar_${time}.jpg`);
    } catch (error) {
      if (error instanceof HttpError && error.status === 404) return null;
      throw error;
    }
    await mkdir(cacheDir, { recursive: true });
    // Rename at the end, so that nobody reads a half-written file.
    const partial = `${file}.${crypto.randomUUID()}`;
    await writeFile(partial, image);
    await rename(partial, file);
    return file;
  }

  async function image(range) {
    for (const time of radarTimes(range, LOOK_BACK)) {
      const file = await frame(range, time);
      if (file) return readFile(file);
    }
    throw new Error(`No recent ${range} km radar image`);
  }

  async function render(range, count) {
    const times = radarTimes(range, count + LOOK_BACK);
    const settled = await Promise.allSettled(times.map((time) => frame(range, time)));
    const files = settled.map((result) => result.value).filter(Boolean).slice(0, count).reverse();
    if (files.length < 2) throw new Error(`Not enough ${range} km radar images`);

    const dir = await mkdtemp(path.join(cacheDir, 'video-'));
    try {
      const list = path.join(dir, 'frames.txt');
      const output = path.join(dir, 'radar.mp4');
      await writeFile(list, files.map((file) => `file '${file}'\nduration 0.2\n`).join(''));
      await runFfmpeg([
        '-f', 'concat', '-safe', '0', '-i', list,
        // H.264 needs even sizes. Hold the newest image for a second before the loop restarts.
        '-vf', 'fps=10,scale=trunc(iw/2)*2:trunc(ih/2)*2,tpad=stop_mode=clone:stop_duration=1',
        '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-an', output,
      ]);
      return await readFile(output);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }

  /** People who ask for the same animation at the same time share one ffmpeg run. */
  function animation(range, count) {
    const key = `${range}-${count}-${radarTimes(range, 1)[0]}`;
    if (!animations.has(key)) {
      animations.set(key, render(range, count).finally(() => animations.delete(key)));
    }
    return animations.get(key);
  }

  async function prune(now = Date.now()) {
    for (const name of await readdir(cacheDir).catch(() => [])) {
      const file = path.join(cacheDir, name);
      const info = await stat(file).catch(() => null);
      if (info && now - info.mtimeMs > KEEP_MS) await rm(file, { recursive: true, force: true });
    }
  }

  return { image, animation, prune };
}

function runFfmpeg(args) {
  return new Promise((resolve, reject) => {
    const child = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], {
      stdio: ['ignore', 'ignore', 'pipe'],
      timeout: FFMPEG_TIMEOUT_MS,
    });
    let errors = '';
    child.stderr.on('data', (chunk) => { errors = (errors + chunk).slice(-2000); });
    child.on('error', reject);
    child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg ended with ${code}: ${errors}`))));
  });
}
