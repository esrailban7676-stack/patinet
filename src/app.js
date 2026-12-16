import { applySecurityHeaders } from './middleware/security.js';
import { handleHealthCheck } from './routes/health.js';

function sendJson(res, statusCode, data) {
  res.writeHead(statusCode, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}

/**
 * Çekirdek HTTP istek yönlendiricisini ve hata yönetimini oluşturur.
 */
export function createApp(config) {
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

      sendJson(res, 404, {
        error: 'İstenen sayfa veya kaynak bulunamadı.'
      });
    } catch (err) {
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
