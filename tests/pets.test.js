import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadConfig } from '../src/config/env.js';
import { createApp } from '../src/app.js';
import { initializeDatabase } from '../src/db/index.js';
import { createRateLimiter } from '../src/middleware/rateLimit.js';

const VALID_JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);
const VALID_PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);

function createTestContext({ maxUploadSizeMb = 2 } = {}) {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'patinet-pets-'));
  const dbPath = path.join(tempDir, 'test.db');
  const uploadDir = path.join(tempDir, 'uploads');
  const db = initializeDatabase(dbPath);
  const config = loadConfig({
    NODE_ENV: 'test',
    PORT: '0',
    BASE_URL: 'http://127.0.0.1:3000',
    SESSION_SECRET: 'test-session-secret-for-faz-5-123456',
    DB_PATH: dbPath,
    UPLOAD_DIR: uploadDir,
    MAX_UPLOAD_SIZE_MB: String(maxUploadSizeMb)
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
        uploadDir,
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

async function registerAndGetSession(baseUrl, email = 'sahip@example.com') {
  const res = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email,
      password: 'GucluPassword123',
      fullName: 'Test Sahip',
      phone: '05551234567'
    })
  });
  assert.equal(res.status, 201);
  const cookie = res.headers.get('set-cookie').split(';')[0];
  const body = await res.json();
  return { cookie, csrfToken: body.csrfToken, user: body.user };
}

describe('PatiNet FAZ 5 - Hayvan Profili ve Yönetim Paneli', () => {
  it('Senaryo 1: Geçerli JPEG/PNG fotoğrafı ile çoklu hayvan oluşturulur, listelenir ve panelde görüntülenir', async () => {
    const ctx = await createTestContext();
    try {
      const { cookie, csrfToken } = await registerAndGetSession(ctx.baseUrl);

      // 1. Hayvan: JPEG ile oluşturma
      const fd1 = new FormData();
      fd1.append('_csrf', csrfToken);
      fd1.append('name', 'Pamuk');
      fd1.append('species', 'Kedi');
      fd1.append('breed', 'Van Kedisi');
      fd1.append('ageText', '2 yaşında');
      fd1.append('description', 'Gözleri farklı renk.');
      fd1.append('showOwnerPhone', '1');
      fd1.append('photo', new Blob([VALID_JPEG], { type: 'image/jpeg' }), 'pamuk.jpg');

      const create1 = await fetch(`${ctx.baseUrl}/api/pets`, {
        method: 'POST',
        headers: { Cookie: cookie, 'x-csrf-token': csrfToken },
        body: fd1
      });
      assert.equal(create1.status, 201);
      const body1 = await create1.json();
      assert.equal(body1.pet.name, 'Pamuk');
      assert.equal(body1.pet.status, 'safe');
      assert.match(body1.pet.photo_path, /^\/uploads\/pet-[a-f0-9-]+\.jpg$/);

      // Fotoğraf güvenli şekilde sunulur
      const photoRes = await fetch(`${ctx.baseUrl}${body1.pet.photo_path}`);
      assert.equal(photoRes.status, 200);
      assert.equal(photoRes.headers.get('content-type'), 'image/jpeg');
      assert.equal(photoRes.headers.get('x-content-type-options'), 'nosniff');
      const servedBuf = Buffer.from(await photoRes.arrayBuffer());
      assert.deepEqual(servedBuf, VALID_JPEG);

      // 2. Hayvan: PNG ile oluşturma
      const fd2 = new FormData();
      fd2.append('_csrf', csrfToken);
      fd2.append('name', 'Karabaş');
      fd2.append('species', 'Köpek');
      fd2.append('photo', new Blob([VALID_PNG], { type: 'image/png' }), 'karabas.png');

      const create2 = await fetch(`${ctx.baseUrl}/api/pets`, {
        method: 'POST',
        headers: { Cookie: cookie, 'x-csrf-token': csrfToken },
        body: fd2
      });
      assert.equal(create2.status, 201);
      const body2 = await create2.json();
      assert.match(body2.pet.photo_path, /^\/uploads\/pet-[a-f0-9-]+\.png$/);

      // Listeleme API'si her iki hayvanı da döner
      const listRes = await fetch(`${ctx.baseUrl}/api/pets`, {
        headers: { Cookie: cookie }
      });
      assert.equal(listRes.status, 200);
      const listBody = await listRes.json();
      assert.equal(listBody.pets.length, 2);

      // Yönetim paneli HTML'de hayvanlar ve durum rozetleri görünür
      const dashRes = await fetch(`${ctx.baseUrl}/dashboard`, {
        headers: { Cookie: cookie }
      });
      assert.equal(dashRes.status, 200);
      const dashHtml = await dashRes.text();
      assert.match(dashHtml, /Pamuk/);
      assert.match(dashHtml, /Karabaş/);
      assert.match(dashHtml, /Güvende/);
      assert.match(dashHtml, new RegExp(body1.pet.photo_path.replace(/\//g, '\\/')));
    } finally {
      await ctx.cleanup();
    }
  });

  it('Hayvan güncelleme eski fotoğrafı temizler, silme ise kaydı ve dosyayı kaldırır', async () => {
    const ctx = await createTestContext();
    try {
      const { cookie, csrfToken } = await registerAndGetSession(ctx.baseUrl);

      const fd1 = new FormData();
      fd1.append('_csrf', csrfToken);
      fd1.append('name', 'Boncuk');
      fd1.append('species', 'Kuş');
      fd1.append('photo', new Blob([VALID_JPEG], { type: 'image/jpeg' }), 'boncuk.jpg');

      const createRes = await fetch(`${ctx.baseUrl}/api/pets`, {
        method: 'POST',
        headers: { Cookie: cookie, 'x-csrf-token': csrfToken },
        body: fd1
      });
      const { pet } = await createRes.json();
      const oldFilename = path.basename(pet.photo_path);
      assert.equal(fs.existsSync(path.join(ctx.uploadDir, oldFilename)), true);

      // Fotoğrafı PNG ile güncelle
      const fdUpdate = new FormData();
      fdUpdate.append('_csrf', csrfToken);
      fdUpdate.append('name', 'Boncuk Güncel');
      fdUpdate.append('species', 'Muhabbet Kuşu');
      fdUpdate.append('photo', new Blob([VALID_PNG], { type: 'image/png' }), 'yeni.png');

      const updateRes = await fetch(`${ctx.baseUrl}/api/pets/${pet.id}`, {
        method: 'PUT',
        headers: { Cookie: cookie, 'x-csrf-token': csrfToken },
        body: fdUpdate
      });
      assert.equal(updateRes.status, 200);
      const updatedBody = await updateRes.json();
      assert.equal(updatedBody.pet.name, 'Boncuk Güncel');
      assert.notEqual(updatedBody.pet.photo_path, pet.photo_path);

      // Eski dosya diskten silinmiş, yeni dosya mevcut olmalı
      assert.equal(fs.existsSync(path.join(ctx.uploadDir, oldFilename)), false);
      const newFilename = path.basename(updatedBody.pet.photo_path);
      assert.equal(fs.existsSync(path.join(ctx.uploadDir, newFilename)), true);

      // Hayvanı sil
      const delRes = await fetch(`${ctx.baseUrl}/api/pets/${pet.id}`, {
        method: 'DELETE',
        headers: {
          Cookie: cookie,
          'Content-Type': 'application/json',
          'x-csrf-token': csrfToken
        },
        body: JSON.stringify({ _csrf: csrfToken })
      });
      assert.equal(delRes.status, 200);
      assert.equal(fs.existsSync(path.join(ctx.uploadDir, newFilename)), false);

      const getAfterDel = await fetch(`${ctx.baseUrl}/api/pets/${pet.id}`, {
        headers: { Cookie: cookie }
      });
      assert.equal(getAfterDel.status, 404);
    } finally {
      await ctx.cleanup();
    }
  });

  it('Senaryo 2: İzin verilmeyen dosya türleri (.html, .exe, .svg, sahte içerik) ve boyut aşımı reddedilir', async () => {
    const ctx = await createTestContext({ maxUploadSizeMb: 1 });
    try {
      const { cookie, csrfToken } = await registerAndGetSession(ctx.baseUrl);

      // .html dosyası reddedilir
      const fdHtml = new FormData();
      fdHtml.append('_csrf', csrfToken);
      fdHtml.append('name', 'Test');
      fdHtml.append('species', 'Kedi');
      fdHtml.append('photo', new Blob(['<h1>XSS</h1>'], { type: 'text/html' }), 'evil.html');
      const resHtml = await fetch(`${ctx.baseUrl}/api/pets`, {
        method: 'POST',
        headers: { Cookie: cookie, 'x-csrf-token': csrfToken },
        body: fdHtml
      });
      assert.equal(resHtml.status, 400);

      // .svg dosyası reddedilir
      const fdSvg = new FormData();
      fdSvg.append('_csrf', csrfToken);
      fdSvg.append('name', 'Test');
      fdSvg.append('species', 'Kedi');
      fdSvg.append('photo', new Blob(['<svg onload="alert(1)"></svg>'], { type: 'image/svg+xml' }), 'evil.svg');
      const resSvg = await fetch(`${ctx.baseUrl}/api/pets`, {
        method: 'POST',
        headers: { Cookie: cookie, 'x-csrf-token': csrfToken },
        body: fdSvg
      });
      assert.equal(resSvg.status, 400);

      // .jpg uzantılı ama içeriği HTML olan sahte dosya magic-byte kontrolüyle reddedilir
      const fdFake = new FormData();
      fdFake.append('_csrf', csrfToken);
      fdFake.append('name', 'Test');
      fdFake.append('species', 'Kedi');
      fdFake.append('photo', new Blob(['<html>not an image</html>'], { type: 'image/jpeg' }), 'fake.jpg');
      const resFake = await fetch(`${ctx.baseUrl}/api/pets`, {
        method: 'POST',
        headers: { Cookie: cookie, 'x-csrf-token': csrfToken },
        body: fdFake
      });
      assert.equal(resFake.status, 400);

      // Boyut aşımı (1 MB limitine karşı ~1.5 MB dosya) 413 ile reddedilir
      const oversized = Buffer.alloc(1.5 * 1024 * 1024, 0xff);
      VALID_JPEG.copy(oversized, 0);
      const fdBig = new FormData();
      fdBig.append('_csrf', csrfToken);
      fdBig.append('name', 'Büyük');
      fdBig.append('species', 'Köpek');
      fdBig.append('photo', new Blob([oversized], { type: 'image/jpeg' }), 'big.jpg');
      const resBig = await fetch(`${ctx.baseUrl}/api/pets`, {
        method: 'POST',
        headers: { Cookie: cookie, 'x-csrf-token': csrfToken },
        body: fdBig
      });
      assert.equal(resBig.status, 413);
    } finally {
      await ctx.cleanup();
    }
  });

  it('Güvenlik: Path traversal engellenir ve XSS girdileri zararsız metin olarak kaçışlanır', async () => {
    const ctx = await createTestContext();
    try {
      const { cookie, csrfToken } = await registerAndGetSession(ctx.baseUrl);

      // Dosya adında ../ gönderilse bile rastgele ad üretilir
      const fd = new FormData();
      fd.append('_csrf', csrfToken);
      fd.append('name', '<script>alert("xss")</script>');
      fd.append('species', 'Kedi');
      fd.append('description', '<img src=x onerror=alert(1)>');
      fd.append('photo', new Blob([VALID_JPEG], { type: 'image/jpeg' }), '../../etc/passwd.jpg');

      const createRes = await fetch(`${ctx.baseUrl}/api/pets`, {
        method: 'POST',
        headers: { Cookie: cookie, 'x-csrf-token': csrfToken },
        body: fd
      });
      assert.equal(createRes.status, 201);
      const { pet } = await createRes.json();
      assert.equal(pet.photo_path.includes('..'), false);
      assert.match(pet.photo_path, /^\/uploads\/pet-[a-f0-9-]+\.jpg$/);

      // Path traversal ile /uploads/ üzerinden dosya okuma engellenir
      const trav1 = await fetch(`${ctx.baseUrl}/uploads/..%2Fpackage.json`);
      assert.equal(trav1.status, 404);
      const trav2 = await fetch(`${ctx.baseUrl}/uploads/%2e%2e%2f.env`);
      assert.equal(trav2.status, 404);

      // Panel ve detay sayfasında XSS script etiketi ham HTML olarak değil escaped olarak yer alır
      const dashRes = await fetch(`${ctx.baseUrl}/dashboard`, { headers: { Cookie: cookie } });
      const dashHtml = await dashRes.text();
      assert.equal(dashHtml.includes('<script>alert("xss")</script>'), false);
      assert.equal(dashHtml.includes('&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;'), true);
      assert.equal(dashHtml.includes('<img src=x onerror=alert(1)>'), false);

      const detailRes = await fetch(`${ctx.baseUrl}/pets/${pet.id}`, { headers: { Cookie: cookie } });
      assert.equal(detailRes.status, 200);
      const detailHtml = await detailRes.text();
      assert.equal(detailHtml.includes('<script>alert("xss")</script>'), false);
      assert.equal(detailHtml.includes('&lt;img src=x onerror=alert(1)&gt;'), true);
    } finally {
      await ctx.cleanup();
    }
  });
});
