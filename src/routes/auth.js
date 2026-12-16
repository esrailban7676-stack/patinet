import { usersRepo } from '../db/index.js';
import {
  AuthError,
  authenticateUser,
  createSession,
  destroySession,
  registerUser,
  sanitizeUser,
  signSessionId
} from '../services/auth.js';
import {
  buildSessionCookie,
  clearSessionCookie,
  requireAuth,
  requireCsrf,
  requirePetOwner,
  resolveAuth
} from '../middleware/auth.js';
import { getClientIp } from '../middleware/rateLimit.js';
import { readRequestBody, sendHtml, sendJson } from '../utils/http.js';
import { renderLoginPage, renderProfilePage, renderRegisterPage } from '../views/authPages.js';

function applyRateLimit(req, res, rateLimiter, actionKey) {
  if (!rateLimiter) {
    return true;
  }
  const clientKey = `${actionKey}:${getClientIp(req)}`;
  const result = rateLimiter.check(clientKey);
  res.setHeader('X-RateLimit-Remaining', String(result.remaining));
  if (!result.allowed) {
    res.setHeader('Retry-After', String(result.retryAfterSeconds));
    sendJson(res, 429, { error: result.message });
    return false;
  }
  return true;
}

function issueSessionResponse(res, statusCode, db, config, user) {
  const session = createSession(db, user.id);
  const signed = signSessionId(session.id, config.sessionSecret);
  res.setHeader('Set-Cookie', buildSessionCookie(signed, config));
  sendJson(res, statusCode, {
    user,
    csrfToken: session.csrf_token
  });
}

function matchPetPath(pathname) {
  const match = pathname.match(/^\/(?:api\/)?pets\/([^/]+)$/);
  return match ? match[1] : null;
}

/**
 * Kimlik doğrulama, oturum, profil ve sahiplik korumalı rotaları işler.
 * Eşleşen rota işlenirse true, aksi halde false döner.
 */
export async function handleAuthAndProfileRoutes(req, res, url, { db, config, authRateLimiter }) {
  const { pathname } = url;
  const method = req.method;

  if (method === 'GET' && pathname === '/') {
    const auth = resolveAuth(req, db, config);
    res.writeHead(302, { Location: auth ? '/profile' : '/login' });
    res.end();
    return true;
  }

  if (method === 'GET' && pathname === '/login') {
    const auth = resolveAuth(req, db, config);
    if (auth) {
      res.writeHead(302, { Location: '/profile' });
      res.end();
      return true;
    }
    sendHtml(res, 200, renderLoginPage());
    return true;
  }

  if (method === 'GET' && pathname === '/register') {
    const auth = resolveAuth(req, db, config);
    if (auth) {
      res.writeHead(302, { Location: '/profile' });
      res.end();
      return true;
    }
    sendHtml(res, 200, renderRegisterPage());
    return true;
  }

  if (method === 'GET' && pathname === '/profile') {
    const auth = requireAuth(req, res, db, config, { redirectOnHtml: true });
    if (!auth) return true;
    sendHtml(res, 200, renderProfilePage({ user: auth.user, csrfToken: auth.session.csrf_token }));
    return true;
  }

  if (method === 'POST' && pathname === '/api/auth/register') {
    if (!applyRateLimit(req, res, authRateLimiter, 'register')) return true;
    const body = await readRequestBody(req);
    try {
      const user = await registerUser(db, {
        email: body.email,
        password: body.password,
        fullName: body.fullName,
        phone: body.phone
      });
      issueSessionResponse(res, 201, db, config, user);
    } catch (err) {
      if (err instanceof AuthError) {
        sendJson(res, err.statusCode, { error: err.message });
        return true;
      }
      throw err;
    }
    return true;
  }

  if (method === 'POST' && pathname === '/api/auth/login') {
    if (!applyRateLimit(req, res, authRateLimiter, 'login')) return true;
    const body = await readRequestBody(req);
    const user = await authenticateUser(db, {
      email: body.email,
      password: body.password
    });
    if (!user) {
      sendJson(res, 401, { error: 'E-posta adresi veya şifre hatalı.' });
      return true;
    }
    issueSessionResponse(res, 200, db, config, user);
    return true;
  }

  if (method === 'POST' && pathname === '/api/auth/logout') {
    const auth = requireAuth(req, res, db, config);
    if (!auth) return true;
    const body = await readRequestBody(req);
    if (!requireCsrf(req, res, auth.session, body._csrf)) return true;

    destroySession(db, auth.session.id);
    res.setHeader('Set-Cookie', clearSessionCookie(config));
    sendJson(res, 200, { ok: true });
    return true;
  }

  if (method === 'GET' && pathname === '/api/auth/me') {
    const auth = requireAuth(req, res, db, config);
    if (!auth) return true;
    sendJson(res, 200, { user: auth.user, csrfToken: auth.session.csrf_token });
    return true;
  }

  if (method === 'GET' && pathname === '/api/profile') {
    const auth = requireAuth(req, res, db, config);
    if (!auth) return true;
    sendJson(res, 200, { user: auth.user });
    return true;
  }

  if ((method === 'PUT' || method === 'PATCH') && pathname === '/api/profile') {
    const auth = requireAuth(req, res, db, config);
    if (!auth) return true;
    const body = await readRequestBody(req);
    if (!requireCsrf(req, res, auth.session, body._csrf)) return true;

    const fullName = typeof body.fullName === 'string' ? body.fullName.trim() : '';
    if (fullName.length < 2 || fullName.length > 100) {
      sendJson(res, 400, { error: 'Ad soyad en az 2, en fazla 100 karakter olmalıdır.' });
      return true;
    }
    const phone = body.phone === undefined || body.phone === null ? null : String(body.phone).trim();
    if (phone && phone.length > 30) {
      sendJson(res, 400, { error: 'Telefon numarası en fazla 30 karakter olabilir.' });
      return true;
    }

    const updated = usersRepo.updateProfile(db, auth.user.id, { fullName, phone });
    sendJson(res, 200, { user: sanitizeUser(updated) });
    return true;
  }

  const rawPetId = matchPetPath(pathname);
  if (rawPetId !== null) {
    const auth = requireAuth(req, res, db, config);
    if (!auth) return true;

    if (method === 'GET') {
      const pet = requirePetOwner(res, db, auth.user, rawPetId);
      if (!pet) return true;
      sendJson(res, 200, { pet });
      return true;
    }

    if (method === 'PUT' || method === 'PATCH' || method === 'POST' || method === 'DELETE') {
      const body = await readRequestBody(req);
      if (!requireCsrf(req, res, auth.session, body._csrf)) return true;
      const pet = requirePetOwner(res, db, auth.user, rawPetId);
      if (!pet) return true;
      sendJson(res, 200, { pet });
      return true;
    }
  }

  return false;
}
