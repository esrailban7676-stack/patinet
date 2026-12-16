import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadConfig } from '../src/config/env.js';
import { createApp } from '../src/app.js';
import { initializeDatabase, scanLogsRepo } from '../src/db/index.js';
import { createRateLimiter } from '../src/middleware/rateLimit.js';

function createTestContext() {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'patinet-qr-'));
  const dbPath = path.join(tempDir, 'test.db');
  const uploadDir = path.join(tempDir, 'uploads');
  const db = initializeDatabase(dbPath);
  const config = loadConfig({
    NODE_ENV: 'test',
    PORT: '0',
    BASE_URL: 'http://127.0.0.1:3000',
    SESSION_SECRET: 'test-session-secret-for-faz-6-123456',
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
      name: 'Pamuk',
      species: 'Kedi',
      breed: 'Van Kedisi',
      ageText: '2 yaşında',
      description: 'Mavi-kehribar gözlü, boynunda kırmızı tasma var.',
      showOwnerPhone: '1',
      ...overrides
    })
  });
  assert.equal(res.status, 201);
  return res.json();
}

describe('PatiNet FAZ 6 - QR Kod Üretimi ve Tarama Sistemi', () => {
  it('Hayvan oluşturulduğunda kriptografik qr_token üretilir; PNG, SVG ve yazdırma sayfası çalışır', async () => {
    const ctx = await createTestContext();
    try {
      const session = await registerAndGetSession(ctx.baseUrl);
      const { pet, qrCode } = await createPet(ctx.baseUrl, session);

      assert.ok(qrCode.qr_token);
      assert.ok(qrCode.qr_token.length >= 24);
      assert.notEqual(qrCode.qr_token, String(pet.id));
      assert.equal(qrCode.is_active, 1);

      const pngRes = await fetch(`${ctx.baseUrl}/pets/${pet.id}/qr.png?download=1`, {
        headers: { Cookie: session.cookie }
      });
      assert.equal(pngRes.status, 200);
      assert.equal(pngRes.headers.get('content-type'), 'image/png');
      assert.match(pngRes.headers.get('content-disposition'), /attachment; filename="patinet-qr-\d+\.png"/);
      const pngBytes = Buffer.from(await pngRes.arrayBuffer());
      assert.deepEqual(pngBytes.subarray(0, 4), Buffer.from([0x89, 0x50, 0x4e, 0x47]));

      const svgRes = await fetch(`${ctx.baseUrl}/pets/${pet.id}/qr.svg?download=1`, {
        headers: { Cookie: session.cookie }
      });
      assert.equal(svgRes.status, 200);
      assert.match(svgRes.headers.get('content-type'), /image\/svg\+xml/);
      const svgText = await svgRes.text();
      assert.match(svgText, /<svg[\s>]/);

      const printRes = await fetch(`${ctx.baseUrl}/pets/${pet.id}/qr/print`, {
        headers: { Cookie: session.cookie }
      });
      assert.equal(printRes.status, 200);
      const printHtml = await printRes.text();
      assert.match(printHtml, /Pamuk/);
      assert.match(printHtml, /Yazdır/);
      assert.match(printHtml, /<svg[\s>]/);
    } finally {
      await ctx.cleanup();
    }
  });

  it('Senaryo 1: Geçerli QR URLsi açıldığında hayvan profili görüntülenir, scan_logs oluşur ve panelde görünür', async () => {
    const ctx = await createTestContext();
    try {
      const session = await registerAndGetSession(ctx.baseUrl, 'gizli-sahip@example.com', '05329998877');
      const { pet, qrCode } = await createPet(ctx.baseUrl, session);

      const publicRes = await fetch(`${ctx.baseUrl}/p/${encodeURIComponent(qrCode.qr_token)}`);
      assert.equal(publicRes.status, 200);
      assert.equal(publicRes.headers.get('cache-control'), 'no-store');
      const html = await publicRes.text();

      assert.match(html, /Pamuk/);
      assert.match(html, /Van Kedisi/);
      assert.match(html, /GÜVENDE/);
      assert.match(html, /05329998877/);

      // Güvenlik kontrolü: Sahibin e-postası veya gizli bilgileri herkese açık yanıtta sızmamalı
      assert.doesNotMatch(html, /gizli-sahip@example\.com/);
      assert.doesNotMatch(html, /password_hash/);

      // scan_logs kaydı oluşmuş olmalı
      const logs = scanLogsRepo.listByPetId(ctx.db, pet.id);
      assert.equal(logs.length, 1);
      assert.equal(logs[0].pet_id, pet.id);
      assert.equal(logs[0].qr_code_id, qrCode.id);

      // Sahibin detay panelinde son taramalar görünmeli
      const detailRes = await fetch(`${ctx.baseUrl}/pets/${pet.id}`, {
        headers: { Cookie: session.cookie }
      });
      assert.equal(detailRes.status, 200);
      const detailHtml = await detailRes.text();
      assert.match(detailHtml, /Son QR Taramaları/);
      assert.match(detailHtml, /Profil görüntülendi/);
    } finally {
      await ctx.cleanup();
    }
  });

  it('Senaryo 2: Rastgele, sıralı pet_id veya devre dışı bırakılmış qr_token ile 404 ve güvenli mesaj döner', async () => {
    const ctx = await createTestContext();
    try {
      const session = await registerAndGetSession(ctx.baseUrl);
      const { pet, qrCode } = await createPet(ctx.baseUrl, session);

      // Rastgele geçersiz token
      const badRes = await fetch(`${ctx.baseUrl}/p/rastgele-gecersiz-token-123456`);
      assert.equal(badRes.status, 404);
      const badHtml = await badRes.text();
      assert.match(badHtml, /QR Kod Geçersiz veya Devre Dışı/);

      // Sıralı pet_id ile erişim kesinlikle olmamalı
      const seqRes = await fetch(`${ctx.baseUrl}/p/${pet.id}`);
      assert.equal(seqRes.status, 404);

      // QR kodunu devre dışı bırak
      const toggleRes = await fetch(`${ctx.baseUrl}/api/pets/${pet.id}/qr/toggle`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: session.cookie,
          'x-csrf-token': session.csrfToken
        },
        body: JSON.stringify({ _csrf: session.csrfToken, isActive: false })
      });
      assert.equal(toggleRes.status, 200);
      const toggleData = await toggleRes.json();
      assert.equal(toggleData.qrCode.is_active, 0);

      // Devre dışı QR okutulduğunda profil açılmamalı
      const disabledRes = await fetch(`${ctx.baseUrl}/p/${encodeURIComponent(qrCode.qr_token)}`);
      assert.equal(disabledRes.status, 404);
      const disabledHtml = await disabledRes.text();
      assert.match(disabledHtml, /QR Kod Geçersiz veya Devre Dışı/);
      assert.doesNotMatch(disabledHtml, /Pamuk/);

      // Geçersiz/pasif denemelerde scan_logs oluşmamalı
      const logs = scanLogsRepo.listByPetId(ctx.db, pet.id);
      assert.equal(logs.length, 0);
    } finally {
      await ctx.cleanup();
    }
  });

  it('QR yenileme eski tokenı geçersiz kılar, telefon gizleme ayarına uyulur ve IDOR engellenir', async () => {
    const ctx = await createTestContext();
    try {
      const ownerA = await registerAndGetSession(ctx.baseUrl, 'a@example.com', '05321112233');
      const ownerB = await registerAndGetSession(ctx.baseUrl, 'b@example.com', '05324445566');

      const { pet, qrCode: oldQr } = await createPet(ctx.baseUrl, ownerA, { showOwnerPhone: '0' });

      // QR yenileme
      const regenRes = await fetch(`${ctx.baseUrl}/api/pets/${pet.id}/qr/regenerate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: ownerA.cookie,
          'x-csrf-token': ownerA.csrfToken
        },
        body: JSON.stringify({ _csrf: ownerA.csrfToken })
      });
      assert.equal(regenRes.status, 200);
      const regenData = await regenRes.json();
      assert.notEqual(regenData.qrCode.qr_token, oldQr.qr_token);

      // Eski token artık 404 dönmeli
      const oldRes = await fetch(`${ctx.baseUrl}/p/${encodeURIComponent(oldQr.qr_token)}`);
      assert.equal(oldRes.status, 404);

      // Yeni token açılmalı ve showOwnerPhone=0 olduğu için telefon gizli kalmalı
      const newRes = await fetch(`${ctx.baseUrl}/p/${encodeURIComponent(regenData.qrCode.qr_token)}`);
      assert.equal(newRes.status, 200);
      const newHtml = await newRes.text();
      assert.match(newHtml, /Pamuk/);
      assert.doesNotMatch(newHtml, /05321112233/);

      // Kullanıcı B, Kullanıcı A'nın QR'ını indirememeli veya yenileyememeli
      const idorPng = await fetch(`${ctx.baseUrl}/pets/${pet.id}/qr.png`, {
        headers: { Cookie: ownerB.cookie }
      });
      assert.equal(idorPng.status, 403);

      const idorRegen = await fetch(`${ctx.baseUrl}/api/pets/${pet.id}/qr/regenerate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: ownerB.cookie,
          'x-csrf-token': ownerB.csrfToken
        },
        body: JSON.stringify({ _csrf: ownerB.csrfToken })
      });
      assert.equal(idorRegen.status, 403);
    } finally {
      await ctx.cleanup();
    }
  });
});
