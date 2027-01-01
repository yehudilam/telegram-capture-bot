import { timingSafeEqual } from 'node:crypto';
import http from 'node:http';
import { log } from './lib/log.js';

const MAX_BODY = 1024 * 1024;
const HEALTHY_MS = 10 * 60 * 1000;

function sameSecret(given, expected) {
  const a = Buffer.from(given ?? '');
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

async function readJson(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > MAX_BODY) throw new Error('Body too large');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

/** GET /health, and POST /webhook when a secret is set. */
export function createServer({ state, webhookSecret, onUpdate }) {
  return http.createServer(async (request, response) => {
    const { pathname } = new URL(request.url, 'http://localhost');
    const end = (status, body = '') => response.writeHead(status).end(body);

    if (request.method === 'GET' && pathname === '/health') {
      const healthy = Date.now() - (state.lastWarningCheck ?? state.startedAt) < HEALTHY_MS;
      end(healthy ? 200 : 503, healthy ? 'ok' : 'HKO warnings have not been checked for 10 minutes');
      return;
    }
    // Accept a prefix too, in case the proxy passes on the full path.
    if (webhookSecret && request.method === 'POST' && pathname.endsWith('/webhook')) {
      if (!sameSecret(request.headers['x-telegram-bot-api-secret-token'], webhookSecret)) {
        end(401);
        return;
      }
      let update;
      try {
        update = await readJson(request);
      } catch {
        end(400);
        return;
      }
      // Answer first, because Telegram sends an update again when the answer is slow.
      end(200);
      onUpdate(update).catch((error) => log.error('Update failed', error));
      return;
    }
    end(404);
  });
}
