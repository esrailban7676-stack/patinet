import crypto from 'node:crypto';
import { usersRepo } from '../db/index.js';
import { classifyLocationAccuracy } from './location.js';
import { formatTurkishDateTime } from './pets.js';

const LINK_TOKEN_BYTES = 16; // 128-bit entropi -> 32 hex karakter
const START_COMMAND_REGEX = /^\/start(?:@[A-Za-z0-9_]+)?\s+([a-f0-9]{16,64})$/i;

/**
 * Telegram HTML parse_mode için kullanıcı girdilerini güvenli biçimde kaçışlar.
 */
export function escapeTelegramHtml(value) {
  if (value === null || value === undefined) {
    return '';
  }
  return String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/**
 * Hata veya log metinlerinde TELEGRAM_BOT_TOKEN sızıntısını tamamen temizler.
 */
export function redactTelegramToken(text, token) {
  if (!text) return '';
  let safe = String(text);
  if (token) {
    safe = safe.split(token).join('[REDACTED]');
  }
  safe = safe.replace(/\/bot[^/\s]+/gi, '/bot[REDACTED]');
  return safe;
}

/**
 * Telegram bot yapılandırmasının aktif olup olmadığını kontrol eder.
 */
export function isTelegramConfigured(config) {
  return Boolean(
    config &&
      typeof config.telegramBotToken === 'string' &&
      config.telegramBotToken.trim() !== '' &&
      config.telegramBotToken.trim() !== 'your_telegram_bot_token_here'
  );
}

/**
 * Tek kullanımlık, tahmin edilmesi zor Telegram eşleştirme kodu üretir.
 */
export function generateTelegramLinkCode(db, userId, config) {
  const linkToken = crypto.randomBytes(LINK_TOKEN_BYTES).toString('hex');
  usersRepo.setTelegramLinkToken(db, userId, linkToken);
  const botUsername = config?.telegramBotUsername || '';
  return {
    linkToken,
    command: `/start ${linkToken}`,
    botUsername,
    deepLinkUrl: botUsername ? `https://t.me/${encodeURIComponent(botUsername)}?start=${linkToken}` : null,
    configured: isTelegramConfigured(config)
  };
}

/**
 * Telegram Bot API isteğini zaman aşımı ve hata izolasyonuyla gerçekleştirir.
 * Hata durumunda asla fırlatmaz ve bot token'ını loglara/yanıtlara sızdırmaz.
 */
async function callTelegramApi(config, methodName, payload = {}, options = {}) {
  if (!isTelegramConfigured(config)) {
    return { ok: false, skipped: true, reason: 'not_configured' };
  }

  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const timeoutMs = Number(options.timeoutMs || config.telegramTimeoutMs || 4000);
  const apiBase = (config.telegramApiBaseUrl || 'https://api.telegram.org').replace(/\/+$/, '');
  const endpoint = `${apiBase}/bot${config.telegramBotToken}/${methodName}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  if (typeof timer.unref === 'function') {
    timer.unref();
  }

  try {
    const response = await fetchImpl(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal
    });

    let data = null;
    try {
      data = await response.json();
    } catch {
      data = null;
    }

    if (!response.ok || (data && data.ok === false)) {
      const safeDesc = redactTelegramToken(
        (data && data.description) || `HTTP ${response.status}`,
        config.telegramBotToken
      );
      if (config.nodeEnv !== 'test') {
        console.warn(`[PatiNet][Telegram] ${methodName} başarısız: ${safeDesc}`);
      }
      return {
        ok: false,
        status: response.status,
        error: 'Telegram bildirim servisine şu an ulaşılamıyor.'
      };
    }

    return {
      ok: true,
      status: response.status,
      result: data ? data.result : null
    };
  } catch (err) {
    const isAbort = err && err.name === 'AbortError';
    const safeMessage = redactTelegramToken(
      isAbort ? `Zaman aşımı (${timeoutMs} ms)` : err?.message || 'Ağ hatası',
      config.telegramBotToken
    );
    if (config.nodeEnv !== 'test') {
      console.warn(`[PatiNet][Telegram] ${methodName} hatası: ${safeMessage}`);
    }
    return {
      ok: false,
      timedOut: isAbort,
      error: isAbort
        ? 'Telegram bildirim servisi zaman aşımına uğradı.'
        : 'Telegram bildirim servisine bağlanılamadı.'
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Telegram Bot API sendMessage çağrısını güvenli şekilde yapar.
 */
export async function sendTelegramMessage(config, { chatId, text, parseMode = 'HTML' }, options = {}) {
  if (!chatId || !text) {
    return { ok: false, skipped: true, reason: 'missing_params' };
  }
  return callTelegramApi(
    config,
    'sendMessage',
    {
      chat_id: String(chatId),
      text: String(text),
      parse_mode: parseMode,
      disable_web_page_preview: false
    },
    options
  );
}

/**
 * OpenStreetMap koordinat bağlantısını oluşturur.
 */
export function buildOpenStreetMapUrl(latitude, longitude) {
  const lat = Number(latitude);
  const lon = Number(longitude);
  return `https://www.openstreetmap.org/?mlat=${encodeURIComponent(lat)}&mlon=${encodeURIComponent(lon)}#map=16/${encodeURIComponent(lat)}/${encodeURIComponent(lon)}`;
}

/**
 * QR tarama olayı için Güvende / Kayıp moduna özel bildirim metni oluşturur.
 */
export function buildScanNotificationMessage({ pet, scanLog, config }) {
  const scannedTime = formatTurkishDateTime(scanLog?.scanned_at) || scanLog?.scanned_at || 'Az önce';
  const petDetailUrl = `${config.baseUrl}/pets/${pet.id}`;
  const petName = escapeTelegramHtml(pet.name);
  const petSpecies = escapeTelegramHtml(pet.species);
  const safeTime = escapeTelegramHtml(scannedTime);
  const safeUrl = escapeTelegramHtml(petDetailUrl);

  if (pet.status === 'lost') {
    const lostNoteLine = pet.lost_note
      ? `\nKayıp Notu: ${escapeTelegramHtml(pet.lost_note)}`
      : '';
    return [
      '🚨 <b>ACİL KAYIP BİLDİRİMİ – PatiNet</b>',
      '',
      `Hayvan: <b>${petName}</b> (${petSpecies})`,
      'Durum: 🚨 <b>KAYIP MODU AKTİF</b>',
      `Tarama Zamanı: ${safeTime}${lostNoteLine}`,
      '',
      'Kayıp hayvanınızın QR kodu az önce okutuldu! Bulan kişi konum paylaşırsa harita bağlantısıyla yeni bir bildirim daha alacaksınız.',
      `📋 Detaylar: ${safeUrl}`
    ].join('\n');
  }

  return [
    '🐾 <b>PatiNet QR Tarama Bildirimi</b>',
    '',
    `Hayvan: <b>${petName}</b> (${petSpecies})`,
    'Durum: ✅ Güvende',
    `Tarama Zamanı: ${safeTime}`,
    '',
    'Hayvanınızın QR kimlik profili az önce görüntülendi.',
    `📋 Detaylar: ${safeUrl}`
  ].join('\n');
}

/**
 * Konum paylaşımı olayı için OpenStreetMap ve panel harita bağlantılı bildirim metni oluşturur.
 */
export function buildLocationNotificationMessage({ pet, scanLog, config }) {
  const scannedTime = formatTurkishDateTime(scanLog?.scanned_at) || scanLog?.scanned_at || 'Az önce';
  const petDetailUrl = `${config.baseUrl}/pets/${pet.id}`;
  const osmUrl = buildOpenStreetMapUrl(scanLog.latitude, scanLog.longitude);
  const accuracy = classifyLocationAccuracy(scanLog.accuracy_meters);

  const petName = escapeTelegramHtml(pet.name);
  const petSpecies = escapeTelegramHtml(pet.species);
  const safeTime = escapeTelegramHtml(scannedTime);
  const safeAccuracy = escapeTelegramHtml(accuracy.label);
  const safeOsmUrl = escapeTelegramHtml(osmUrl);
  const safeDetailUrl = escapeTelegramHtml(petDetailUrl);
  const noteLine = scanLog.finder_note
    ? `\n📝 Bulan Kişinin Notu: ${escapeTelegramHtml(scanLog.finder_note)}`
    : '';

  const header =
    pet.status === 'lost'
      ? '📍🚨 <b>ACİL KAYIP KONUM BİLDİRİMİ – PatiNet</b>'
      : '📍 <b>PatiNet Konum Bildirimi</b>';
  const statusLine =
    pet.status === 'lost' ? 'Durum: 🚨 <b>KAYIP MODU AKTİF</b>' : 'Durum: ✅ Güvende';

  return [
    header,
    '',
    `Hayvan: <b>${petName}</b> (${petSpecies})`,
    statusLine,
    `Paylaşım Zamanı: ${safeTime}`,
    `Konum: <code>${escapeTelegramHtml(scanLog.latitude)}, ${escapeTelegramHtml(scanLog.longitude)}</code> (${safeAccuracy})${noteLine}`,
    '',
    `🗺️ OpenStreetMap: ${safeOsmUrl}`,
    `📋 Panel Haritası: ${safeDetailUrl}`,
    '',
    'ℹ️ Bu konum bulan kişinin tarayıcı izniyle paylaştığı anlık tarama konumudur (canlı GPS değildir).'
  ].join('\n');
}

/**
 * Bildirim gönderimini HTTP yanıtını kesinlikle bloklamadan asenkron başlatır.
 */
function dispatchAsyncNotification(taskFn) {
  const promise = new Promise((resolve) => {
    setImmediate(async () => {
      try {
        resolve(await taskFn());
      } catch {
        resolve({ ok: false, error: 'Bildirim gönderilemedi.' });
      }
    });
  });
  return promise;
}

/**
 * QR taramasında sahibine asenkron Telegram bildirimi tetikler.
 */
export function notifyOwnerOnQrScan({ config, pet, owner, scanLog, telegramClient = null }) {
  if (!owner || !owner.telegram_chat_id) {
    return Promise.resolve({ ok: false, skipped: true, reason: 'not_linked' });
  }
  const text = buildScanNotificationMessage({ pet, scanLog, config });
  const sender = telegramClient?.sendMessage
    ? () => telegramClient.sendMessage({ chatId: owner.telegram_chat_id, text, parseMode: 'HTML' })
    : () => sendTelegramMessage(config, { chatId: owner.telegram_chat_id, text, parseMode: 'HTML' });

  return dispatchAsyncNotification(sender);
}

/**
 * Konum paylaşımında sahibine harita bağlantılı asenkron Telegram bildirimi tetikler.
 */
export function notifyOwnerOnLocationShare({ config, pet, owner, scanLog, telegramClient = null }) {
  if (!owner || !owner.telegram_chat_id) {
    return Promise.resolve({ ok: false, skipped: true, reason: 'not_linked' });
  }
  const text = buildLocationNotificationMessage({ pet, scanLog, config });
  const sender = telegramClient?.sendMessage
    ? () => telegramClient.sendMessage({ chatId: owner.telegram_chat_id, text, parseMode: 'HTML' })
    : () => sendTelegramMessage(config, { chatId: owner.telegram_chat_id, text, parseMode: 'HTML' });

  return dispatchAsyncNotification(sender);
}

/**
 * Telegram webhook veya getUpdates mesajını işler: /start <tek_kullanimlik_kod> ile hesabı bağlar.
 */
export async function processTelegramUpdate(db, config, update, { telegramClient = null } = {}) {
  const message = update && typeof update === 'object' ? update.message : null;
  const text = typeof message?.text === 'string' ? message.text.trim() : '';
  const rawChatId = message?.chat?.id;
  if (!text || (typeof rawChatId !== 'number' && typeof rawChatId !== 'string')) {
    return { handled: false, linked: false, reason: 'ignored_update' };
  }

  const chatId = String(rawChatId).trim();
  if (!/^-?\d+$/.test(chatId)) {
    return { handled: false, linked: false, reason: 'invalid_chat_id' };
  }

  const sendReply = (replyText) => {
    const sender = telegramClient?.sendMessage
      ? () => telegramClient.sendMessage({ chatId, text: replyText, parseMode: 'HTML' })
      : () => sendTelegramMessage(config, { chatId, text: replyText, parseMode: 'HTML' });
    return dispatchAsyncNotification(sender);
  };

  if (text === '/start' || /^\/start@[A-Za-z0-9_]+$/i.test(text)) {
    sendReply(
      '🐾 <b>PatiNet Bildirim Botuna Hoş Geldiniz!</b>\n\nHesabınızı bağlamak için PatiNet Hesabım sayfasından tek kullanımlık eşleştirme kodu alıp <code>/start KODUNUZ</code> şeklinde gönderin.'
    );
    return { handled: true, linked: false, reason: 'missing_token' };
  }

  const match = text.match(START_COMMAND_REGEX);
  if (!match) {
    return { handled: false, linked: false, reason: 'unsupported_command' };
  }

  const linkToken = match[1].toLowerCase();
  const linkedUser = usersRepo.consumeTelegramLinkToken(db, linkToken, chatId);
  if (!linkedUser) {
    sendReply(
      '⚠️ Geçersiz veya daha önce kullanılmış eşleştirme kodu. Lütfen PatiNet Hesabım sayfasından yeni bir kod oluşturun.'
    );
    return { handled: true, linked: false, reason: 'invalid_token' };
  }

  sendReply(
    `✅ <b>Telegram Bağlantısı Tamamlandı!</b>\n\nMerhaba ${escapeTelegramHtml(linkedUser.full_name)}, PatiNet hesabınız başarıyla bağlandı. Hayvanlarınızın QR kodu okutulduğunda veya konum paylaşıldığında buradan anında bildirim alacaksınız.`
  );
  return { handled: true, linked: true, userId: linkedUser.id };
}

/**
 * Yerel/webhook'suz ortamlarda Telegram getUpdates üzerinden kullanıcının bekleyen
 * eşleştirme kodunu kontrol edip bağlantıyı tamamlar.
 */
export async function syncPendingTelegramLink(db, config, userId, { telegramClient = null } = {}) {
  const user = usersRepo.findById(db, userId);
  if (!user) {
    return { ok: false, connected: false, error: 'Kullanıcı bulunamadı.' };
  }
  if (user.telegram_chat_id) {
    return { ok: true, connected: true, message: 'Telegram hesabınız zaten bağlı.' };
  }
  if (!user.telegram_link_token) {
    return {
      ok: false,
      connected: false,
      error: 'Önce "Eşleştirme Kodu Oluştur" butonuna tıklayarak tek kullanımlık kod üretin.'
    };
  }

  const updatesResponse = telegramClient?.getUpdates
    ? await telegramClient.getUpdates()
    : await callTelegramApi(config, 'getUpdates', { limit: 50, allowed_updates: ['message'] });

  if (!updatesResponse.ok) {
    return {
      ok: false,
      connected: false,
      error:
        updatesResponse.reason === 'not_configured'
          ? 'Sunucuda TELEGRAM_BOT_TOKEN henüz yapılandırılmamış.'
          : updatesResponse.error || 'Telegram güncellemeleri alınamadı.'
    };
  }

  const updates = Array.isArray(updatesResponse.result) ? updatesResponse.result : [];
  for (const update of updates) {
    const text = typeof update?.message?.text === 'string' ? update.message.text.trim() : '';
    const match = text.match(START_COMMAND_REGEX);
    if (match && match[1].toLowerCase() === user.telegram_link_token.toLowerCase()) {
      const result = await processTelegramUpdate(db, config, update, { telegramClient });
      if (result.linked && result.userId === user.id) {
        return {
          ok: true,
          connected: true,
          message: 'Telegram hesabınız başarıyla eşleştirildi!'
        };
      }
    }
  }

  return {
    ok: true,
    connected: false,
    message: 'Eşleştirme mesajı henüz alınmadı. Bota /start kodunuzu gönderdikten sonra tekrar kontrol edin.'
  };
}
