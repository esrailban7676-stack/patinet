import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { applySecurityHeaders } from './middleware/security.js';
import { createRateLimiter } from './middleware/rateLimit.js';
import { handleHealthCheck } from './routes/health.js';
import { handleAuthAndProfileRoutes } from './routes/auth.js';
import { handlePetRoutes } from './routes/pets.js';
import { handleQrRoutes } from './routes/qr.js';
import { HttpBodyError, sendJson } from './utils/http.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, 'public');

const STATIC_FILES = new Map([
  ['/styles.css', { file: 'styles.css', contentType: 'text/css; charset=utf-8' }],
  ['/auth.js', { file: 'auth.js', contentType: 'application/javascript; charset=utf-8' }],
  ['/pets.js', { file: 'pets.js', contentType: 'application/javascript; charset=utf-8' }]
]);

async function tryServeStatic(req, res, pathname) {
  if (req.method !== 'GET') {
    return false;
  }
  const asset = STATIC_FILES.get(pathname);
  if (!asset) {
    return false;
  }
  const content = await fs.readFile(path.join(PUBLIC_DIR, asset.file), 'utf8');
  res.writeHead(200, { 'Content-Type': asset.contentType });
  res.end(content);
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

  return async function appHandler(req, res) {
    applySecurityHeaders(res);

    try {
      const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);

      if (req.method === 'GET' && url.pathname === '/health') {
        handleHealthCheck(req, res, config);
        return;
      }

      if (req.method === 'GET' && url.pathname === '/__test-error' && config.nodeEnv === 'test') {
        throw new Error('Test amaçlı dahili sunucu hatası');
      }

      if (await tryServeStatic(req, res, url.pathname)) {
        return;
      }

      if (db && (await handleAuthAndProfileRoutes(req, res, url, { db, config, authRateLimiter }))) {
        return;
      }

      if (db && (await handleQrRoutes(req, res, url, { db, config }))) {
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
