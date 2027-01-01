import crypto from 'node:crypto';
import { usersRepo } from '../db/index.js';
import { requireAuth, requireCsrf } from '../middleware/auth.js';
import { getClientIp } from '../middleware/rateLimit.js';
import {
  generateTelegramLinkCode,
  isTelegramConfigured,
  processTelegramUpdate,
  sendTelegramMessage,
  syncPendingTelegramLink
} from '../services/telegram.js';
import { readRequestBody, sendJson } from '../utils/http.js';

function verifyWebhookSecret(req, expectedSecret) {
  if (!expectedSecret) {
    return true;
  }
  const provided = req.headers?.['x-telegram-bot-api-secret-token'];
  if (typeof provided !== 'string' || !provided) {
    return false;
  }
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expectedSecret, 'utf8');
  if (a.length !== b.length) {
    return false;
  }
  return crypto.timingSafeEqual(a, b);
}

/**
 * Telegram hesap eşleştirme, test bildirimi, bağlantı kesme ve webhook rotalarını işler.
 */
export async function handleTelegramRoutes(
  req,
  res,
  url,
  { db, config, telegramClient = null, telegramWebhookRateLimiter = null }
) {
  const { pathname } = url;
  const method = req.method;

  // Telegram Bot Webhook: POST /api/telegram/webhook
  if (method === 'POST' && pathname === '/api/telegram/webhook') {
    res.setHeader('Cache-Control', 'no-store');
    if (telegramWebhookRateLimiter) {
      const limit = telegramWebhookRateLimiter.check(
        `tg-webhook:${getClientIp(req, Boolean(config?.trustProxy))}`
      );
      if (!limit.allowed) {
        sendJson(
          res,
          429,
          { error: limit.message },
          { 'Retry-After': String(limit.retryAfterSeconds) }
        );
        return true;
      }
    }

    if (!verifyWebhookSecret(req, config.telegramWebhookSecret)) {
      sendJson(res, 403, { error: 'Geçersiz Telegram webhook doğrulama başlığı.' });
      return true;
    }

    const body = await readRequestBody(req);
    const result = await processTelegramUpdate(db, config, body, { telegramClient });
    sendJson(res, 200, {
      ok: true,
      linked: Boolean(result.linked)
    });
    return true;
  }

  // Telegram bağlantı durumunu görüntüle: GET /api/profile/telegram
  if (method === 'GET' && pathname === '/api/profile/telegram') {
    const auth = requireAuth(req, res, db, config);
    if (!auth) return true;
    const rawUser = usersRepo.findById(db, auth.user.id);
    sendJson(
      res,
      200,
      {
        configured: isTelegramConfigured(config),
        botUsername: config.telegramBotUsername || '',
        connected: Boolean(rawUser?.telegram_chat_id),
        hasPendingLink: Boolean(rawUser?.telegram_link_token)
      },
      { 'Cache-Control': 'no-store' }
    );
    return true;
  }

  // Tek kullanımlık eşleştirme kodu üret: POST /api/profile/telegram/link
  if (method === 'POST' && pathname === '/api/profile/telegram/link') {
    const auth = requireAuth(req, res, db, config);
    if (!auth) return true;
    const body = await readRequestBody(req);
    if (!requireCsrf(req, res, auth.session, body._csrf)) return true;

    const generated = generateTelegramLinkCode(db, auth.user.id, config);
    sendJson(res, 200, generated, { 'Cache-Control': 'no-store' });
    return true;
  }

  // Yerel/webhook'suz ortamda bekleyen eşleştirmeyi kontrol et: POST /api/profile/telegram/sync
  if (method === 'POST' && pathname === '/api/profile/telegram/sync') {
    const auth = requireAuth(req, res, db, config);
    if (!auth) return true;
    const body = await readRequestBody(req);
    if (!requireCsrf(req, res, auth.session, body._csrf)) return true;

    const syncResult = await syncPendingTelegramLink(db, config, auth.user.id, { telegramClient });
    if (!syncResult.ok) {
      sendJson(res, 400, {
        connected: false,
        error: syncResult.error
      });
      return true;
    }
    sendJson(res, 200, {
      connected: syncResult.connected,
      message: syncResult.message
    });
    return true;
  }

  // Bağlı hesaba test bildirimi gönder: POST /api/profile/telegram/test
  if (method === 'POST' && pathname === '/api/profile/telegram/test') {
    const auth = requireAuth(req, res, db, config);
    if (!auth) return true;
    const body = await readRequestBody(req);
    if (!requireCsrf(req, res, auth.session, body._csrf)) return true;

    const rawUser = usersRepo.findById(db, auth.user.id);
    if (!rawUser || !rawUser.telegram_chat_id) {
      sendJson(res, 400, { error: 'Önce Telegram hesabınızı eşleştirmeniz gerekmektedir.' });
      return true;
    }

    const testText =
      '🐾 <b>PatiNet Test Bildirimi</b>\n\nTelegram bildirim bağlantınız aktif ve sorunsuz çalışıyor!';
    const delivery = telegramClient?.sendMessage
      ? await telegramClient.sendMessage({
          chatId: rawUser.telegram_chat_id,
          text: testText,
          parseMode: 'HTML'
        })
      : await sendTelegramMessage(config, {
          chatId: rawUser.telegram_chat_id,
          text: testText,
          parseMode: 'HTML'
        });

    if (!delivery || !delivery.ok) {
      const reasonMsg =
        delivery?.reason === 'not_configured'
          ? 'Sunucuda TELEGRAM_BOT_TOKEN henüz yapılandırılmamış.'
          : delivery?.error || 'Test bildirimi gönderilemedi.';
      sendJson(res, 502, { error: reasonMsg });
      return true;
    }

    sendJson(res, 200, {
      ok: true,
      message: 'Test bildirimi Telegram hesabınıza gönderildi.'
    });
    return true;
  }

  // Telegram bağlantısını kaldır: DELETE /api/profile/telegram
  if (method === 'DELETE' && pathname === '/api/profile/telegram') {
    const auth = requireAuth(req, res, db, config);
    if (!auth) return true;
    const body = await readRequestBody(req);
    if (!requireCsrf(req, res, auth.session, body._csrf)) return true;

    usersRepo.unlinkTelegramChat(db, auth.user.id);
    sendJson(res, 200, {
      ok: true,
      connected: false,
      message: 'Telegram bağlantısı hesabınızdan kaldırıldı.'
    });
    return true;
  }

  return false;
}
