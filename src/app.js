import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { applySecurityHeaders } from './middleware/security.js';
import { createRateLimiter } from './middleware/rateLimit.js';
import { handleHealthCheck } from './routes/health.js';
import { handleAuthAndProfileRoutes } from './routes/auth.js';
import { handleContactRoutes } from './routes/contacts.js';
import { handleLocationRoutes } from './routes/location.js';
import { handlePetRoutes } from './routes/pets.js';
import { handleQrRoutes } from './routes/qr.js';
import { handleTelegramRoutes } from './routes/telegram.js';
import { HttpBodyError, sendJson } from './utils/http.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, 'public');
const LEAFLET_DIST_DIR = path.resolve(__dirname, '..', 'node_modules', 'leaflet', 'dist');

const STATIC_FILES = new Map([
  ['/styles.css', { dir: PUBLIC_DIR, file: 'styles.css', contentType: 'text/css; charset=utf-8', cache: 'public, max-age=300' }],
  ['/auth.js', { dir: PUBLIC_DIR, file: 'auth.js', contentType: 'application/javascript; charset=utf-8', cache: 'public, max-age=300' }],
  ['/pets.js', { dir: PUBLIC_DIR, file: 'pets.js', contentType: 'application/javascript; charset=utf-8', cache: 'public, max-age=300' }],
  ['/location.js', { dir: PUBLIC_DIR, file: 'location.js', contentType: 'application/javascript; charset=utf-8', cache: 'public, max-age=300' }],
  ['/map.js', { dir: PUBLIC_DIR, file: 'map.js', contentType: 'application/javascript; charset=utf-8', cache: 'public, max-age=300' }],
  [
    '/vendor/leaflet/leaflet.css',
    { dir: LEAFLET_DIST_DIR, file: 'leaflet.css', contentType: 'text/css; charset=utf-8', cache: 'public, max-age=86400' }
  ],
  [
    '/vendor/leaflet/leaflet.js',
    { dir: LEAFLET_DIST_DIR, file: 'leaflet.js', contentType: 'application/javascript; charset=utf-8', cache: 'public, max-age=86400' }
  ],
  [
    '/vendor/leaflet/images/marker-icon.png',
    { dir: LEAFLET_DIST_DIR, file: path.join('images', 'marker-icon.png'), contentType: 'image/png', cache: 'public, max-age=86400' }
  ],
  [
    '/vendor/leaflet/images/marker-icon-2x.png',
    { dir: LEAFLET_DIST_DIR, file: path.join('images', 'marker-icon-2x.png'), contentType: 'image/png', cache: 'public, max-age=86400' }
  ],
  [
    '/vendor/leaflet/images/marker-shadow.png',
    { dir: LEAFLET_DIST_DIR, file: path.join('images', 'marker-shadow.png'), contentType: 'image/png', cache: 'public, max-age=86400' }
  ],
  [
    '/vendor/leaflet/images/layers.png',
    { dir: LEAFLET_DIST_DIR, file: path.join('images', 'layers.png'), contentType: 'image/png', cache: 'public, max-age=86400' }
  ],
  [
    '/vendor/leaflet/images/layers-2x.png',
    { dir: LEAFLET_DIST_DIR, file: path.join('images', 'layers-2x.png'), contentType: 'image/png', cache: 'public, max-age=86400' }
  ]
]);

const STATIC_MEMORY_CACHE = new Map();

async function loadStaticAsset(pathname, asset, useMemoryCache) {
  if (useMemoryCache && STATIC_MEMORY_CACHE.has(pathname)) {
    return STATIC_MEMORY_CACHE.get(pathname);
  }
  const content = await fs.readFile(path.join(asset.dir, asset.file));
  const etag = `"${crypto.createHash('sha256').update(content).digest('hex').slice(0, 16)}"`;
  const entry = { content, etag };
  if (useMemoryCache) {
    STATIC_MEMORY_CACHE.set(pathname, entry);
  }
  return entry;
}

async function tryServeStatic(req, res, pathname, config) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return false;
  }
  const asset = STATIC_FILES.get(pathname);
  if (!asset) {
    return false;
  }
  const useMemoryCache = config?.nodeEnv !== 'development';
  const { content, etag } = await loadStaticAsset(pathname, asset, useMemoryCache);
  const headers = {
    'Content-Type': asset.contentType,
    ETag: etag
  };
  if (asset.cache) {
    headers['Cache-Control'] = asset.cache;
  }

  const ifNoneMatch = req.headers?.['if-none-match'];
  if (typeof ifNoneMatch === 'string' && ifNoneMatch.split(',').map((s) => s.trim()).includes(etag)) {
    res.writeHead(304, headers);
    res.end();
    return true;
  }

  headers['Content-Length'] = String(content.length);
  res.writeHead(200, headers);
  res.end(req.method === 'HEAD' ? undefined : content);
  return true;
}

/**
 * Çekirdek HTTP istek yönlendiricisini ve hata yönetimini oluşturur.
 */
export function createApp(config, options = {}) {
  const db = options.db || null;
  const authRateLimiter =
    options.authRateLimiter ||
    createRateLimiter({
      windowMs: 15 * 60 * 1000,
      maxAttempts: 10,
      message: 'Çok fazla giriş veya kayıt denemesi yaptınız. Lütfen biraz bekleyip tekrar deneyin.'
    });
  const locationRateLimiter =
    options.locationRateLimiter ||
    createRateLimiter({
      windowMs: 10 * 60 * 1000,
      maxAttempts: 5,
      message: 'Çok fazla konum paylaşım isteği gönderdiniz. Lütfen birkaç dakika sonra tekrar deneyin.'
    });
  const telegramWebhookRateLimiter =
    options.telegramWebhookRateLimiter ||
    createRateLimiter({
      windowMs: 60 * 1000,
      maxAttempts: 60,
      message: 'Çok fazla Telegram webhook isteği alındı.'
    });
  const telegramClient = options.telegramClient || null;

  return async function appHandler(req, res) {
    applySecurityHeaders(res, config);

    try {
      const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);

      if (req.method === 'GET' && url.pathname === '/health') {
        handleHealthCheck(req, res, config, db);
        return;
      }

      if (req.method === 'GET' && url.pathname === '/__test-error' && config.nodeEnv === 'test') {
        throw new Error('Test amaçlı dahili sunucu hatası');
      }

      if (await tryServeStatic(req, res, url.pathname, config)) {
        return;
      }

      if (db && (await handleAuthAndProfileRoutes(req, res, url, { db, config, authRateLimiter }))) {
        return;
      }

      if (
        db &&
        (await handleTelegramRoutes(req, res, url, {
          db,
          config,
          telegramClient,
          telegramWebhookRateLimiter
        }))
      ) {
        return;
      }

      if (
        db &&
        (await handleLocationRoutes(req, res, url, {
          db,
          config,
          locationRateLimiter,
          telegramClient
        }))
      ) {
        return;
      }

      if (db && (await handleQrRoutes(req, res, url, { db, config, telegramClient }))) {
        return;
      }

      if (db && (await handleContactRoutes(req, res, url, { db, config }))) {
        return;
      }

      if (db && (await handlePetRoutes(req, res, url, { db, config }))) {
        return;
      }

      sendJson(res, 404, {
        error: 'İstenen sayfa veya kaynak bulunamadı.'
      });
    } catch (err) {
      if (err instanceof HttpBodyError) {
        if (!res.headersSent) {
          sendJson(res, err.statusCode, { error: err.message });
        }
        return;
      }

      if (config.nodeEnv !== 'production') {
        console.error('[PatiNet] İstek hatası:', err);
      } else {
        console.error('[PatiNet] Sunucu hatası:', err.message);
      }

      if (!res.headersSent) {
        const body = { error: 'Sunucu tarafında beklenmeyen bir hata oluştu.' };
        if (config.nodeEnv === 'development' && err instanceof Error) {
          body.detail = err.message;
        }
        sendJson(res, 500, body);
      } else if (!res.writableEnded) {
        res.end();
      }
    }
  };
}
