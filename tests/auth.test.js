import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadConfig } from '../src/config/env.js';
import { createApp } from '../src/app.js';
import { initializeDatabase, petsRepo, usersRepo } from '../src/db/index.js';
import { createRateLimiter } from '../src/middleware/rateLimit.js';
import { hashPassword, verifyPassword } from '../src/services/auth.js';

function createTestContext(rateLimitMax = 20) {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'patinet-auth-'));
  const dbPath = path.join(tempDir, 'test.db');
  const db = initializeDatabase(dbPath);
  const config = loadConfig({
    NODE_ENV: 'test',
    PORT: '0',
    BASE_URL: 'http://127.0.0.1:3000',
    SESSION_SECRET: 'test-session-secret-for-faz-4-123456',
    DB_PATH: dbPath
  });
  const authRateLimiter = createRateLimiter({
    windowMs: 60_000,
    maxAttempts: rateLimitMax,
    message: 'Çok fazla deneme yaptınız.'
  });
  const server = http.createServer(createApp(config, { db, authRateLimiter }));

  return new Promise((resolve, reject) => {
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      resolve({
        db,
        server,
        baseUrl: `http://127.0.0.1:${address.port}`,
        cleanup: () =>
          new Promise((res) => {
            server.close(() => {
              db.close();
              fs.rmSync(tempDir, { recursive: true, force: true });
              res();
            });
          })
      });
    });
  });
}

function extractCookiePair(setCookieHeader) {
  assert.ok(setCookieHeader, 'Set-Cookie başlığı bulunmalıdır');
  return setCookieHeader.split(';')[0];
}

describe('PatiNet FAZ 4 - Kullanıcı Yönetimi ve Yetkilendirme', () => {
  it('Şifreler scrypt ile tuzlu hashlenir ve timingSafeEqual ile doğrulanır', async () => {
    const hash = await hashPassword('GucluSifre123!');
    assert.ok(hash.startsWith('scrypt$'));
    assert.equal(hash.includes('GucluSifre123!'), false);

    assert.equal(await verifyPassword('GucluSifre123!', hash), true);
    assert.equal(await verifyPassword('YanlisSifre123!', hash), false);
    assert.equal(await verifyPassword('GucluSifre123!', 'gecersiz-format'), false);
  });

  it('Kayıt, giriş, HttpOnly/SameSite çerezleri, oturum sabitleme önlemi ve çıkış çalışır', async () => {
    const ctx = await createTestContext();
    try {
      const regRes = await fetch(`${ctx.baseUrl}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'ayse@example.com',
          password: 'AysePassword123',
          fullName: 'Ayşe Yılmaz',
          phone: '05551112233'
        })
      });
      assert.equal(regRes.status, 201);
      const regSetCookie = regRes.headers.get('set-cookie');
      assert.match(regSetCookie, /HttpOnly/i);
      assert.match(regSetCookie, /SameSite=Lax/i);

      const regBody = await regRes.json();
      assert.equal(regBody.user.email, 'ayse@example.com');
      assert.equal(regBody.user.password_hash, undefined);
      assert.equal(regBody.user.passwordHash, undefined);
      assert.ok(regBody.csrfToken);

      const dbUser = usersRepo.findByEmail(ctx.db, 'ayse@example.com');
      assert.notEqual(dbUser.password_hash, 'AysePassword123');
      assert.ok(dbUser.password_hash.startsWith('scrypt$'));

      const dupRes = await fetch(`${ctx.baseUrl}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'ayse@example.com',
          password: 'AysePassword123',
          fullName: 'Ayşe Yılmaz'
        })
      });
      assert.equal(dupRes.status, 409);

      // Giriş sırasında yeni oturum kimliği üretilir (Session Fixation önlemi)
      const loginRes = await fetch(`${ctx.baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'ayse@example.com',
          password: 'AysePassword123'
        })
      });
      assert.equal(loginRes.status, 200);
      const loginSetCookie = loginRes.headers.get('set-cookie');
      const loginCookie = extractCookiePair(loginSetCookie);
      const regCookie = extractCookiePair(regSetCookie);
      assert.notEqual(loginCookie, regCookie);

      const loginBody = await loginRes.json();
      assert.equal(loginBody.user.password_hash, undefined);

      // Çıkış CSRF olmadan reddedilir, CSRF ile oturumu sonlandırır
      const badLogout = await fetch(`${ctx.baseUrl}/api/auth/logout`, {
        method: 'POST',
        headers: { Cookie: loginCookie, 'Content-Type': 'application/json' },
        body: '{}'
      });
      assert.equal(badLogout.status, 403);

      const okLogout = await fetch(`${ctx.baseUrl}/api/auth/logout`, {
        method: 'POST',
        headers: {
          Cookie: loginCookie,
          'Content-Type': 'application/json',
          'x-csrf-token': loginBody.csrfToken
        },
        body: '{}'
      });
      assert.equal(okLogout.status, 200);

      const meAfterLogout = await fetch(`${ctx.baseUrl}/api/auth/me`, {
        headers: { Cookie: loginCookie }
      });
      assert.equal(meAfterLogout.status, 401);
    } finally {
      await ctx.cleanup();
    }
  });

  it('Giriş yapmamış kullanıcılar korumalı API ve profil sayfasına erişemez', async () => {
    const ctx = await createTestContext();
    try {
      const apiRes = await fetch(`${ctx.baseUrl}/api/profile`);
      assert.equal(apiRes.status, 401);

      const pageRes = await fetch(`${ctx.baseUrl}/profile`, {
        headers: { Accept: 'text/html' },
        redirect: 'manual'
      });
      assert.equal(pageRes.status, 302);
      assert.equal(pageRes.headers.get('location'), '/login');
    } finally {
      await ctx.cleanup();
    }
  });

  it('Profil görüntüleme ve iletişim bilgisi güncelleme CSRF korumalı çalışır', async () => {
    const ctx = await createTestContext();
    try {
      const regRes = await fetch(`${ctx.baseUrl}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'mehmet@example.com',
          password: 'MehmetPassword123',
          fullName: 'Mehmet Kaya'
        })
      });
      const cookie = extractCookiePair(regRes.headers.get('set-cookie'));
      const { csrfToken } = await regRes.json();

      const profileHtmlRes = await fetch(`${ctx.baseUrl}/profile`, {
        headers: { Cookie: cookie, Accept: 'text/html' }
      });
      assert.equal(profileHtmlRes.status, 200);
      const html = await profileHtmlRes.text();
      assert.match(html, /Mehmet Kaya/);
      assert.match(html, /mehmet@example\.com/);

      const updateRes = await fetch(`${ctx.baseUrl}/api/profile`, {
        method: 'PUT',
        headers: {
          Cookie: cookie,
          'Content-Type': 'application/json',
          'x-csrf-token': csrfToken
        },
        body: JSON.stringify({
          fullName: 'Mehmet Kaya Güncel',
          phone: '05329998877'
        })
      });
      assert.equal(updateRes.status, 200);
      const updated = await updateRes.json();
      assert.equal(updated.user.fullName, 'Mehmet Kaya Güncel');
      assert.equal(updated.user.phone, '05329998877');
      assert.equal(updated.user.password_hash, undefined);
    } finally {
      await ctx.cleanup();
    }
  });

  it('Senaryo 1: Yanlış şifre ile ardışık denemelerde rate limit devreye girer', async () => {
    const ctx = await createTestContext(3);
    try {
      for (let i = 0; i < 3; i += 1) {
        const res = await fetch(`${ctx.baseUrl}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: 'yok@example.com',
            password: 'YanlisPassword123'
          })
        });
        assert.equal(res.status, 401);
      }

      const blockedRes = await fetch(`${ctx.baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'yok@example.com',
          password: 'YanlisPassword123'
        })
      });
      assert.equal(blockedRes.status, 429);
      assert.ok(blockedRes.headers.get('retry-after'));
    } finally {
      await ctx.cleanup();
    }
  });

  it('Senaryo 2: Kullanıcı A oturumuyla Kullanıcı B hayvanına erişim ve düzenleme (IDOR) reddedilir', async () => {
    const ctx = await createTestContext();
    try {
      const regA = await fetch(`${ctx.baseUrl}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'usera@example.com',
          password: 'UserAPassword123',
          fullName: 'Kullanıcı A'
        })
      });
      const cookieA = extractCookiePair(regA.headers.get('set-cookie'));
      const bodyA = await regA.json();

      const regB = await fetch(`${ctx.baseUrl}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'userb@example.com',
          password: 'UserBPassword123',
          fullName: 'Kullanıcı B'
        })
      });
      const bodyB = await regB.json();

      const petA = petsRepo.create(ctx.db, {
        userId: bodyA.user.id,
        name: 'Pamuk',
        species: 'Kedi'
      });
      const petB = petsRepo.create(ctx.db, {
        userId: bodyB.user.id,
        name: 'Karabaş',
        species: 'Köpek'
      });

      // Kullanıcı A kendi hayvanına erişebilir
      const ownRes = await fetch(`${ctx.baseUrl}/api/pets/${petA.id}`, {
        headers: { Cookie: cookieA }
      });
      assert.equal(ownRes.status, 200);

      // Kullanıcı A, Kullanıcı B'nin hayvanına GET veya PUT/POST ile erişemez
      const idorGet = await fetch(`${ctx.baseUrl}/api/pets/${petB.id}`, {
        headers: { Cookie: cookieA }
      });
      assert.equal(idorGet.status, 403);

      const idorEdit = await fetch(`${ctx.baseUrl}/pets/${petB.id}`, {
        method: 'PUT',
        headers: {
          Cookie: cookieA,
          'Content-Type': 'application/json',
          'x-csrf-token': bodyA.csrfToken
        },
        body: JSON.stringify({ name: 'Ele Geçirildi' })
      });
      assert.equal(idorEdit.status, 403);

      // Olmayan hayvan ID'si 404 döner
      const notFoundRes = await fetch(`${ctx.baseUrl}/api/pets/999999`, {
        headers: { Cookie: cookieA }
      });
      assert.equal(notFoundRes.status, 404);
    } finally {
      await ctx.cleanup();
    }
  });
});
