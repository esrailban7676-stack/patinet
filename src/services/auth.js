import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { usersRepo, sessionsRepo } from '../db/index.js';
import { ContactValidationError, normalizePhoneNumber } from './contacts.js';

const scryptAsync = promisify(crypto.scrypt);
const SCRYPT_KEY_LENGTH = 64;
const SCRYPT_COST = { N: 16384, r: 8, p: 1 };
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DUMMY_HASH =
  'scrypt$00000000000000000000000000000000$' + '00'.repeat(SCRYPT_KEY_LENGTH);

export class AuthError extends Error {
  constructor(message, statusCode = 400) {
    super(message);
    this.name = 'AuthError';
    this.statusCode = statusCode;
  }
}

function toSqliteUtcTimestamp(date) {
  return date.toISOString().slice(0, 19).replace('T', ' ');
}

/**
 * Şifreyi tuzlu scrypt ile tek yönlü olarak hashler.
 */
export async function hashPassword(password) {
  if (typeof password !== 'string' || password.length < 8 || password.length > 128) {
    throw new AuthError('Şifre en az 8, en fazla 128 karakter olmalıdır.', 400);
  }
  const salt = crypto.randomBytes(16).toString('hex');
  const derivedKey = await scryptAsync(password, salt, SCRYPT_KEY_LENGTH, SCRYPT_COST);
  return `scrypt$${salt}$${Buffer.from(derivedKey).toString('hex')}`;
}

/**
 * Şifreyi zaman-sabitli (timingSafeEqual) karşılaştırma ile doğrular.
 */
export async function verifyPassword(password, storedHash) {
  if (typeof password !== 'string' || typeof storedHash !== 'string') {
    return false;
  }
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') {
    return false;
  }

  const [, salt, hashHex] = parts;
  if (!salt || !hashHex || hashHex.length !== SCRYPT_KEY_LENGTH * 2) {
    return false;
  }

  try {
    const expectedBuffer = Buffer.from(hashHex, 'hex');
    const derivedKey = await scryptAsync(password, salt, SCRYPT_KEY_LENGTH, SCRYPT_COST);
    const derivedBuffer = Buffer.from(derivedKey);
    if (expectedBuffer.length !== derivedBuffer.length) {
      return false;
    }
    return crypto.timingSafeEqual(derivedBuffer, expectedBuffer);
  } catch {
    return false;
  }
}

export function normalizeEmail(email) {
  if (typeof email !== 'string') {
    throw new AuthError('Geçerli bir e-posta adresi giriniz.', 400);
  }
  const clean = email.trim().toLowerCase();
  if (!clean || clean.length > 254 || !EMAIL_REGEX.test(clean)) {
    throw new AuthError('Geçerli bir e-posta adresi giriniz.', 400);
  }
  return clean;
}

/**
 * API yanıtlarında parola hash'i gibi hassas alanları temizler.
 */
export function sanitizeUser(user) {
  if (!user) {
    return null;
  }
  return {
    id: user.id,
    email: user.email,
    fullName: user.full_name,
    phone: user.phone || null,
    telegramConnected: Boolean(user.telegram_chat_id),
    createdAt: user.created_at,
    updatedAt: user.updated_at || null
  };
}

/**
 * Yeni kullanıcı kaydı oluşturur.
 */
export async function registerUser(db, { email, password, fullName, phone = null }) {
  const cleanEmail = normalizeEmail(email);
  if (typeof fullName !== 'string' || fullName.trim().length < 2 || fullName.trim().length > 100) {
    throw new AuthError('Ad soyad en az 2, en fazla 100 karakter olmalıdır.', 400);
  }

  let cleanPhone = null;
  try {
    cleanPhone = normalizePhoneNumber(phone, {
      required: false,
      fieldLabel: 'Telefon numarası'
    });
  } catch (err) {
    if (err instanceof ContactValidationError) {
      throw new AuthError(err.message, 400);
    }
    throw err;
  }

  const existing = usersRepo.findByEmail(db, cleanEmail);
  if (existing) {
    throw new AuthError('Bu e-posta adresi ile kayıtlı bir hesap zaten mevcut.', 409);
  }

  const passwordHash = await hashPassword(password);
  const created = usersRepo.create(db, {
    email: cleanEmail,
    passwordHash,
    fullName: fullName.trim(),
    phone: cleanPhone
  });
  return sanitizeUser(created);
}

/**
 * Kullanıcı kimlik bilgilerini doğrular. Başarısızsa null döner.
 */
export async function authenticateUser(db, { email, password }) {
  if (typeof email !== 'string' || typeof password !== 'string' || !email.trim() || !password) {
    return null;
  }

  const cleanEmail = email.trim().toLowerCase();
  const user = usersRepo.findByEmail(db, cleanEmail);
  if (!user) {
    // Zamanlama saldırılarına karşı sabit süreli sahte doğrulama
    await verifyPassword(password, DUMMY_HASH);
    return null;
  }

  const isValid = await verifyPassword(password, user.password_hash);
  if (!isValid) {
    return null;
  }
  return sanitizeUser(user);
}

export function signSessionId(sessionId, secret) {
  const sig = crypto.createHmac('sha256', secret).update(sessionId).digest('hex');
  return `${sessionId}.${sig}`;
}

export function verifySignedSessionId(cookieValue, secret) {
  if (typeof cookieValue !== 'string' || !cookieValue.includes('.')) {
    return null;
  }
  const dotIndex = cookieValue.lastIndexOf('.');
  const sessionId = cookieValue.slice(0, dotIndex);
  const providedSig = cookieValue.slice(dotIndex + 1);
  if (!sessionId || !providedSig) {
    return null;
  }

  const expectedSig = crypto.createHmac('sha256', secret).update(sessionId).digest('hex');
  const providedBuf = Buffer.from(providedSig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (providedBuf.length !== expectedBuf.length) {
    return null;
  }
  return crypto.timingSafeEqual(providedBuf, expectedBuf) ? sessionId : null;
}

/**
 * Oturum sabitlemeyi (session fixation) önlemek için her girişte yeni oturum üretir.
 */
export function createSession(db, userId, ttlMs = 7 * 24 * 60 * 60 * 1000) {
  sessionsRepo.deleteExpired(db);
  const id = crypto.randomBytes(32).toString('hex');
  const csrfToken = crypto.randomBytes(24).toString('hex');
  const expiresAt = toSqliteUtcTimestamp(new Date(Date.now() + ttlMs));
  return sessionsRepo.create(db, { id, userId, csrfToken, expiresAt });
}

export function getSessionAndUser(db, sessionId) {
  const session = sessionsRepo.findValidById(db, sessionId);
  if (!session) {
    return null;
  }
  const user = usersRepo.findById(db, session.user_id);
  if (!user) {
    sessionsRepo.deleteById(db, session.id);
    return null;
  }
  return {
    session,
    user: sanitizeUser(user)
  };
}

export function destroySession(db, sessionId) {
  return sessionsRepo.deleteById(db, sessionId);
}
