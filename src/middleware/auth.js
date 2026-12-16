import crypto from 'node:crypto';
import { petsRepo } from '../db/index.js';
import { getSessionAndUser, verifySignedSessionId } from '../services/auth.js';

export const SESSION_COOKIE_NAME = 'patinet_session';
const SESSION_MAX_AGE_SECONDS = 7 * 24 * 60 * 60;

export function parseCookies(req) {
  const header = req.headers?.cookie;
  if (!header || typeof header !== 'string') {
    return {};
  }
  const cookies = {};
  for (const part of header.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx <= 0) {
      continue;
    }
    const name = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    try {
      cookies[name] = decodeURIComponent(val);
    } catch {
      cookies[name] = val;
    }
  }
  return cookies;
}

export function buildSessionCookie(signedValue, config, maxAgeSeconds = SESSION_MAX_AGE_SECONDS) {
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(signedValue)}`,
    'HttpOnly',
    'SameSite=Lax',
    'Path=/',
    `Max-Age=${maxAgeSeconds}`
  ];
  if (config.baseUrl.startsWith('https://')) {
    parts.push('Secure');
  }
  return parts.join('; ');
}

export function clearSessionCookie(config) {
  return buildSessionCookie('', config, 0);
}

/**
 * İstek çerezinden oturum ve kullanıcı bilgisini çözer. Geçersizse null döner.
 */
export function resolveAuth(req, db, config) {
  if (!db) {
    return null;
  }
  const cookies = parseCookies(req);
  const rawCookie = cookies[SESSION_COOKIE_NAME];
  if (!rawCookie) {
    return null;
  }
  const sessionId = verifySignedSessionId(rawCookie, config.sessionSecret);
  if (!sessionId) {
    return null;
  }
  return getSessionAndUser(db, sessionId);
}

/**
 * Kimlik doğrulama zorunluluğu uygular.
 */
export function requireAuth(req, res, db, config, { redirectOnHtml = false } = {}) {
  const auth = resolveAuth(req, db, config);
  if (!auth) {
    if (redirectOnHtml && (req.headers?.accept || '').includes('text/html')) {
      res.writeHead(302, { Location: '/login' });
      res.end();
      return null;
    }
    res.writeHead(401, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: 'Bu işlem için giriş yapmanız gerekmektedir.' }));
    return null;
  }
  return auth;
}

/**
 * Oturuma bağlı CSRF token doğrulaması yapar.
 */
export function verifyCsrfToken(req, session, bodyToken = null) {
  const headerToken = req.headers?.['x-csrf-token'];
  const provided = typeof headerToken === 'string' && headerToken ? headerToken : bodyToken;
  if (typeof provided !== 'string' || !provided || !session?.csrf_token) {
    return false;
  }
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(session.csrf_token, 'utf8');
  if (a.length !== b.length) {
    return false;
  }
  return crypto.timingSafeEqual(a, b);
}

export function requireCsrf(req, res, session, bodyToken = null) {
  if (!verifyCsrfToken(req, session, bodyToken)) {
    res.writeHead(403, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: 'Güvenlik doğrulaması (CSRF) başarısız oldu. Sayfayı yenileyip tekrar deneyin.' }));
    return false;
  }
  return true;
}

/**
 * Kaynak sahipliği (ownership) kontrolü: yalnızca hayvanın sahibi erişebilir.
 */
export function requirePetOwner(res, db, user, rawPetId) {
  const petId = Number(rawPetId);
  if (!Number.isInteger(petId) || petId <= 0) {
    res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: 'Hayvan profili bulunamadı.' }));
    return null;
  }

  const pet = petsRepo.findById(db, petId);
  if (!pet) {
    res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: 'Hayvan profili bulunamadı.' }));
    return null;
  }

  if (pet.user_id !== user.id) {
    res.writeHead(403, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: 'Bu hayvan profiline erişim yetkiniz bulunmamaktadır.' }));
    return null;
  }

  return pet;
}
