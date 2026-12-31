import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadConfig } from '../src/config/env.js';
import { createApp } from '../src/app.js';
import { initializeDatabase, petsRepo } from '../src/db/index.js';
import { createRateLimiter } from '../src/middleware/rateLimit.js';

function createTestContext() {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'patinet-status-'));
  const dbPath = path.join(tempDir, 'test.db');
  const uploadDir = path.join(tempDir, 'uploads');
  const db = initializeDatabase(dbPath);
  const config = loadConfig({
    NODE_ENV: 'test',
    PORT: '0',
    BASE_URL: 'http://127.0.0.1:3000',
    SESSION_SECRET: 'test-session-secret-for-faz-7-123456',
    DB_PATH: dbPath,
    UPLOAD_DIR: uploadDir,
    MAX_UPLOAD_SIZE_MB: '2'
  });
  const authRateLimiter = createRateLimiter({
    windowMs: 60_000,
    maxAttempts: 50,
    message: 'Çok fazla deneme.'
  });
  const server = http.createServer(createApp(config, { db, authRateLimiter }));

  return new Promise((resolve, reject) => {
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      resolve({
        db,
        config,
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

async function registerAndGetSession(baseUrl, email = 'sahip@example.com', phone = '05320001122') {
  const res = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email,
      password: 'GucluPassword123',
      fullName: 'Test Sahip',
      phone
    })
  });
  assert.equal(res.status, 201);
  const data = await res.json();
  const cookieHeader = res.headers.get('set-cookie').split(';')[0];
  return { user: data.user, csrfToken: data.csrfToken, cookie: cookieHeader };
}

async function createPet(baseUrl, session, overrides = {}) {
  const res = await fetch(`${baseUrl}/api/pets`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Cookie: session.cookie,
      'x-csrf-token': session.csrfToken
    },
    body: JSON.stringify({
      _csrf: session.csrfToken,
      name: 'Boncuk',
      species: 'Köpek',
      breed: 'Golden Retriever',
      ageText: '3 yaşında',
      description: 'Çok uysal, mavi tasmalı.',
      showOwnerPhone: '1',
      ...overrides
    })
  });
  assert.equal(res.status, 201);
  return res.json();
}

describe('PatiNet FAZ 7 - Güvende ve Kayıp Modu', () => {
  it('Senaryo 1: Hayvan Kayıp moduna alınır, QR profilinde KAYIP uyarısı ve lost_note görünür; Güvende modunda temizlenir', async () => {
    const ctx = await createTestContext();
    try {
      const session = await registerAndGetSession(ctx.baseUrl);
      const { pet, qrCode } = await createPet(ctx.baseUrl, session);

      // Başlangıçta Güvende modunda olmalı
      assert.equal(pet.status, 'safe');
      assert.equal(pet.lost_since, null);
      assert.equal(pet.lost_note, null);

      const safeQrRes = await fetch(`${ctx.baseUrl}/p/${encodeURIComponent(qrCode.qr_token)}`);
      assert.equal(safeQrRes.status, 200);
      const safeQrHtml = await safeQrRes.text();
      assert.match(safeQrHtml, /GÜVENDE — KAYIP DEĞİL/);
      assert.match(safeQrHtml, /public-status-safe/);
      assert.doesNotMatch(safeQrHtml, /ACİL: KAYIP HAYVAN/);

      // Kayıp moduna geçiş (POST /pets/:id/status)
      const lostNote = 'En son Moda Parkı sahil yolunda görüldü, lütfen adıyla seslenin.';
      const toLostRes = await fetch(`${ctx.baseUrl}/pets/${pet.id}/status`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: session.cookie,
          'x-csrf-token': session.csrfToken
        },
        body: JSON.stringify({
          _csrf: session.csrfToken,
          status: 'lost',
          lostNote
        })
      });
      assert.equal(toLostRes.status, 200);
      const toLostData = await toLostRes.json();
      assert.equal(toLostData.pet.status, 'lost');
      assert.ok(toLostData.pet.lost_since, 'lost_since kaydedilmiş olmalı');
      assert.equal(toLostData.pet.lost_note, lostNote);
      const initialLostSince = toLostData.pet.lost_since;

      // Herkese açık QR profiline anında yansımalı
      const lostQrRes = await fetch(`${ctx.baseUrl}/p/${encodeURIComponent(qrCode.qr_token)}`);
      assert.equal(lostQrRes.status, 200);
      const lostQrHtml = await lostQrRes.text();
      assert.match(lostQrHtml, /ACİL: KAYIP HAYVAN/);
      assert.match(lostQrHtml, /public-status-lost/);
      assert.match(lostQrHtml, /Kayıp bildirim zamanı:/);
      assert.match(lostQrHtml, /Moda Parkı sahil yolunda görüldü/);

      // Panel ve detay sayfası kayıp durumunu ve tek tuşla dönüş butonunu göstermeli
      const dashRes = await fetch(`${ctx.baseUrl}/dashboard`, {
        headers: { Cookie: session.cookie }
      });
      assert.equal(dashRes.status, 200);
      const dashHtml = await dashRes.text();
      assert.match(dashHtml, /Kayıp Modu Aktif/);
      assert.match(dashHtml, /Güvende Moduna Al/);

      const detailRes = await fetch(`${ctx.baseUrl}/pets/${pet.id}`, {
        headers: { Cookie: session.cookie }
      });
      assert.equal(detailRes.status, 200);
      const detailHtml = await detailRes.text();
      assert.match(detailHtml, /Güvende \/ Kayıp Modu Yönetimi/);
      assert.match(detailHtml, /Moda Parkı sahil yolunda görüldü/);

      // Kayıp modundayken yalnızca kayıp notu güncellenirse lost_since korunmalı
      const updatedNote = 'Güncelleme: Kalamış Marina tarafında görüldüğü bildirildi.';
      const updateNoteRes = await fetch(`${ctx.baseUrl}/api/pets/${pet.id}/status`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: session.cookie,
          'x-csrf-token': session.csrfToken
        },
        body: JSON.stringify({
          _csrf: session.csrfToken,
          status: 'lost',
          lost_note: updatedNote
        })
      });
      assert.equal(updateNoteRes.status, 200);
      const updateNoteData = await updateNoteRes.json();
      assert.equal(updateNoteData.pet.lost_since, initialLostSince);
      assert.equal(updateNoteData.pet.lost_note, updatedNote);

      // Güvende moduna geri dönüş: lost_since ve lost_note temizlenmeli
      const toSafeRes = await fetch(`${ctx.baseUrl}/pets/${pet.id}/status`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: session.cookie,
          'x-csrf-token': session.csrfToken
        },
        body: JSON.stringify({
          _csrf: session.csrfToken,
          status: 'safe',
          lostNote: 'Bu not kaydedilmemeli'
        })
      });
      assert.equal(toSafeRes.status, 200);
      const toSafeData = await toSafeRes.json();
      assert.equal(toSafeData.pet.status, 'safe');
      assert.equal(toSafeData.pet.lost_since, null);
      assert.equal(toSafeData.pet.lost_note, null);

      // QR profili tekrar sakin Güvende görünümüne dönmeli ve eski kayıp notu görünmemeli
      const backSafeQrRes = await fetch(`${ctx.baseUrl}/p/${encodeURIComponent(qrCode.qr_token)}`);
      assert.equal(backSafeQrRes.status, 200);
      const backSafeQrHtml = await backSafeQrRes.text();
      assert.match(backSafeQrHtml, /GÜVENDE — KAYIP DEĞİL/);
      assert.doesNotMatch(backSafeQrHtml, /ACİL: KAYIP HAYVAN/);
      assert.doesNotMatch(backSafeQrHtml, /Kalamış Marina/);
    } finally {
      await ctx.cleanup();
    }
  });

  it('Senaryo 2: Yetkisiz kullanıcı, oturumsuz istek, CSRF eksikliği ve geçersiz ID engellenir', async () => {
    const ctx = await createTestContext();
    try {
      const ownerA = await registerAndGetSession(ctx.baseUrl, 'sahip-a@example.com');
      const ownerB = await registerAndGetSession(ctx.baseUrl, 'sahip-b@example.com');
      const { pet } = await createPet(ctx.baseUrl, ownerA);

      // Oturumsuz istek -> 401
      const unauthRes = await fetch(`${ctx.baseUrl}/pets/${pet.id}/status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'lost' })
      });
      assert.equal(unauthRes.status, 401);

      // CSRF token olmadan istek -> 403
      const noCsrfRes = await fetch(`${ctx.baseUrl}/pets/${pet.id}/status`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: ownerA.cookie
        },
        body: JSON.stringify({ status: 'lost' })
      });
      assert.equal(noCsrfRes.status, 403);

      // Başka bir kullanıcı (IDOR) -> 403
      const idorRes = await fetch(`${ctx.baseUrl}/pets/${pet.id}/status`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: ownerB.cookie,
          'x-csrf-token': ownerB.csrfToken
        },
        body: JSON.stringify({
          _csrf: ownerB.csrfToken,
          status: 'lost',
          lostNote: 'Yetkisiz değiştirme denemesi'
        })
      });
      assert.equal(idorRes.status, 403);

      // Veritabanında durum değişmemiş olmalı
      const unchangedPet = petsRepo.findById(ctx.db, pet.id);
      assert.equal(unchangedPet.status, 'safe');
      assert.equal(unchangedPet.lost_note, null);

      // Var olmayan hayvan ID -> 404
      const notFoundRes = await fetch(`${ctx.baseUrl}/pets/999999/status`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: ownerA.cookie,
          'x-csrf-token': ownerA.csrfToken
        },
        body: JSON.stringify({ _csrf: ownerA.csrfToken, status: 'lost' })
      });
      assert.equal(notFoundRes.status, 404);
    } finally {
      await ctx.cleanup();
    }
  });

  it('Geçersiz durum/uzun not reddedilir ve lost_note XSS saldırılarına karşı kaçışlanır', async () => {
    const ctx = await createTestContext();
    try {
      const session = await registerAndGetSession(ctx.baseUrl);
      const { pet, qrCode } = await createPet(ctx.baseUrl, session);

      // Geçersiz durum değeri -> 400
      const invalidStatusRes = await fetch(`${ctx.baseUrl}/pets/${pet.id}/status`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: session.cookie,
          'x-csrf-token': session.csrfToken
        },
        body: JSON.stringify({ _csrf: session.csrfToken, status: 'unknown' })
      });
      assert.equal(invalidStatusRes.status, 400);

      // 500 karakterden uzun kayıp notu -> 400
      const tooLongRes = await fetch(`${ctx.baseUrl}/pets/${pet.id}/status`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: session.cookie,
          'x-csrf-token': session.csrfToken
        },
        body: JSON.stringify({
          _csrf: session.csrfToken,
          status: 'lost',
          lostNote: 'A'.repeat(501)
        })
      });
      assert.equal(tooLongRes.status, 400);

      // XSS payload'ı kaçışlanarak render edilmeli
      const xssPayload = '<script>alert("xss")</script><img src=x onerror=alert(1)>';
      const xssRes = await fetch(`${ctx.baseUrl}/pets/${pet.id}/status`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: session.cookie,
          'x-csrf-token': session.csrfToken
        },
        body: JSON.stringify({
          _csrf: session.csrfToken,
          status: 'lost',
          lostNote: xssPayload
        })
      });
      assert.equal(xssRes.status, 200);

      // Herkese açık QR profili, dashboard ve detay sayfalarında ham <script> olmamalı
      for (const target of [
        { url: `/p/${encodeURIComponent(qrCode.qr_token)}`, headers: {} },
        { url: '/dashboard', headers: { Cookie: session.cookie } },
        { url: `/pets/${pet.id}`, headers: { Cookie: session.cookie } }
      ]) {
        const res = await fetch(`${ctx.baseUrl}${target.url}`, { headers: target.headers });
        assert.equal(res.status, 200);
        const html = await res.text();
        assert.doesNotMatch(html, /<script>alert\("xss"\)<\/script>/);
        assert.doesNotMatch(html, /<img src=x onerror=alert\(1\)>/);
        assert.match(html, /&lt;script&gt;alert\(&quot;xss&quot;\)&lt;\/script&gt;/);
      }
    } finally {
      await ctx.cleanup();
    }
  });
});
