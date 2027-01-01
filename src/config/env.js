/**
 * Ortam değişkenlerini yükler, doğrular ve uygulama yapılandırmasını döndürür.
 * Eksik veya geçersiz değerlerde gizli bilgileri sızdırmadan hata fırlatır.
 */

const VALID_ENVS = new Set(['development', 'production', 'test']);
const DEFAULT_SESSION_SECRET = 'change_this_to_a_long_random_secret';

function parsePositiveInt(value, name, fallback) {
  if (value === undefined || value === '') {
    return fallback;
  }
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(`Geçersiz ortam değişkeni: ${name} pozitif bir tam sayı olmalıdır.`);
  }
  return parsed;
}

function parsePort(value) {
  if (value === undefined || value === '') {
    return 3000;
  }
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 0 || parsed > 65535) {
    throw new Error('Geçersiz ortam değişkeni: PORT 0 ile 65535 arasında bir tam sayı olmalıdır.');
  }
  return parsed;
}

function parseNonNegativeInt(value, name, fallback) {
  if (value === undefined || value === '') {
    return fallback;
  }
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 0) {
    throw new Error(`Geçersiz ortam değişkeni: ${name} sıfır veya pozitif bir tam sayı olmalıdır.`);
  }
  return parsed;
}

function parseBooleanFlag(value, fallback = false) {
  if (value === undefined || value === '') {
    return fallback;
  }
  const normalized = String(value).trim().toLowerCase();
  if (normalized === '1' || normalized === 'true' || normalized === 'yes' || normalized === 'on') {
    return true;
  }
  if (normalized === '0' || normalized === 'false' || normalized === 'no' || normalized === 'off') {
    return false;
  }
  throw new Error('Geçersiz ortam değişkeni: mantıksal bayrak yalnızca true/false veya 1/0 olabilir.');
}

function isLoopbackHost(hostname) {
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]' || hostname === '::1';
}

function parseBaseUrl(value, { nodeEnv = 'development', allowInsecureHttp = false } = {}) {
  const raw = value && value.trim() !== '' ? value.trim() : 'http://localhost:3000';
  let url;
  try {
    url = new URL(raw);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      throw new Error('invalid protocol');
    }
  } catch {
    throw new Error('Geçersiz ortam değişkeni: BASE_URL geçerli bir http/https URL olmalıdır.');
  }

  if (
    nodeEnv === 'production' &&
    url.protocol !== 'https:' &&
    !isLoopbackHost(url.hostname) &&
    !allowInsecureHttp
  ) {
    throw new Error(
      'Güvensiz ortam değişkeni: Üretim ortamında BASE_URL https:// protokolü kullanmalıdır (Geolocation ve çerez güvenliği için zorunludur).'
    );
  }

  return url.origin;
}

export function loadConfig(env = process.env) {
  const nodeEnv = (env.NODE_ENV || 'development').trim();
  if (!VALID_ENVS.has(nodeEnv)) {
    throw new Error('Geçersiz ortam değişkeni: NODE_ENV yalnızca development, production veya test olabilir.');
  }

  const port = parsePort(env.PORT);
  const allowInsecureHttp = parseBooleanFlag(env.ALLOW_INSECURE_HTTP, false);
  const baseUrl = parseBaseUrl(env.BASE_URL, { nodeEnv, allowInsecureHttp });
  const trustProxy = parseBooleanFlag(env.TRUST_PROXY, false);

  const sessionSecret = (env.SESSION_SECRET || '').trim();
  if (!sessionSecret) {
    throw new Error('Eksik ortam değişkeni: SESSION_SECRET tanımlanmalıdır.');
  }
  if (nodeEnv === 'production' && (sessionSecret === DEFAULT_SESSION_SECRET || sessionSecret.length < 16)) {
    throw new Error('Güvensiz ortam değişkeni: Üretim ortamında SESSION_SECRET varsayılan değer olamaz ve en az 16 karakter olmalıdır.');
  }

  const dbPath = (env.DB_PATH || './data/patinet.db').trim();
  const uploadDir = (env.UPLOAD_DIR || './uploads').trim();
  const maxUploadSizeMb = parsePositiveInt(env.MAX_UPLOAD_SIZE_MB, 'MAX_UPLOAD_SIZE_MB', 5);
  const locationRetentionDays = parsePositiveInt(env.LOCATION_RETENTION_DAYS, 'LOCATION_RETENTION_DAYS', 30);
  const scanLogRetentionDays = parsePositiveInt(env.SCAN_LOG_RETENTION_DAYS, 'SCAN_LOG_RETENTION_DAYS', 90);
  const backupDir = (env.BACKUP_DIR || './backups').trim();
  const backupIntervalHours = parseNonNegativeInt(env.BACKUP_INTERVAL_HOURS, 'BACKUP_INTERVAL_HOURS', 24);
  const backupRetentionCount = parsePositiveInt(env.BACKUP_RETENTION_COUNT, 'BACKUP_RETENTION_COUNT', 7);
  const telegramTimeoutMs = parsePositiveInt(env.TELEGRAM_TIMEOUT_MS, 'TELEGRAM_TIMEOUT_MS', 4000);
  const telegramApiBaseUrl = (env.TELEGRAM_API_BASE_URL || 'https://api.telegram.org').trim().replace(/\/+$/, '');
  const rawTelegramBotUsername = (env.TELEGRAM_BOT_USERNAME || '').trim().replace(/^@/, '');
  const telegramBotUsername = rawTelegramBotUsername === 'your_bot_username' ? '' : rawTelegramBotUsername;
  const rawTelegramBotToken = (env.TELEGRAM_BOT_TOKEN || '').trim();
  const telegramBotToken = rawTelegramBotToken === 'your_telegram_bot_token_here' ? '' : rawTelegramBotToken;
  const telegramWebhookSecret = (env.TELEGRAM_WEBHOOK_SECRET || '').trim();

  return Object.freeze({
    nodeEnv,
    port,
    baseUrl,
    trustProxy,
    sessionSecret,
    dbPath,
    uploadDir,
    maxUploadSizeMb,
    locationRetentionDays,
    scanLogRetentionDays,
    backupDir,
    backupIntervalHours,
    backupRetentionCount,
    telegramBotToken,
    telegramBotUsername,
    telegramApiBaseUrl,
    telegramWebhookSecret,
    telegramTimeoutMs
  });
}
