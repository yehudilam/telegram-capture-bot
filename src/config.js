import { tmpdir } from 'node:os';
import path from 'node:path';

function required(env, name) {
  const value = env[name];
  if (!value) throw new Error(`Missing environment variable ${name}`);
  return value;
}

function number(env, name, fallback) {
  const value = env[name] ? Number(env[name]) : fallback;
  if (!Number.isFinite(value) || value <= 0) throw new Error(`${name} must be a positive number`);
  return value;
}

export function loadDbConfig(env = process.env) {
  const host = env.DB_HOST || '127.0.0.1';
  return {
    host,
    port: number(env, 'DB_PORT', 3306),
    user: required(env, 'DB_USERNAME'),
    password: env.DB_PASSWORD ?? '',
    database: env.DB_SCHEMA || 'telegram_bot',
    // MySQL 8's default login needs this without TLS. It's only safe if no network is in between.
    allowPublicKeyRetrieval: ['127.0.0.1', 'localhost', '::1'].includes(host),
  };
}

export function loadConfig(env = process.env) {
  const webhookUrl = (env.WEBHOOK_URL || '').replace(/\/+$/, '');
  const webhookSecret = env.WEBHOOK_SECRET || '';
  if (webhookUrl && !/^[\w-]{1,256}$/.test(webhookSecret)) {
    throw new Error('WEBHOOK_URL needs a WEBHOOK_SECRET of 1-256 characters (A-Z a-z 0-9 _ -)');
  }

  return {
    token: required(env, 'TELEGRAM_TOKEN'),
    webhookUrl,
    webhookSecret,
    host: env.HOST || '127.0.0.1',
    port: number(env, 'PORT', 8081),
    warningPollMs: number(env, 'WARNING_POLL_SECONDS', 60) * 1000,
    cacheDir: env.CACHE_DIR || path.join(tmpdir(), 'telegram-capture-bot'),
    db: loadDbConfig(env),
  };
}
