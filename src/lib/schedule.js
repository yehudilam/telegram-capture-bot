import { log } from './log.js';

/**
 * Run a job now and then again `intervalMs` after each run ends, so runs never overlap.
 * A failed run is logged and retried after `retryMs`.
 */
export function repeat(name, job, intervalMs, retryMs = intervalMs) {
  let stopped = false;
  let timer;
  let current;

  const run = async () => {
    let delay = intervalMs;
    const started = Date.now();
    try {
      await job();
    } catch (error) {
      log.error(`${name} failed`, error);
      delay = retryMs;
    }
    if (!stopped) {
      timer = setTimeout(start, Math.max(0, delay - (Date.now() - started)));
    }
  };
  const start = () => { current = run(); };
  start();

  return async function stop() {
    stopped = true;
    clearTimeout(timer);
    await current;
  };
}
