import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadConfig } from '../src/config/env.js';
import { createApp } from '../src/app.js';
import { initializeDatabase, usersRepo } from '../src/db/index.js';
import { createRateLimiter } from '../src/middleware/rateLimit.js';
import { redactTelegramToken, sendTelegramMessage } from '../src/services/telegram.js';

function startMockTelegramServer(handler) {
  const received = [];
  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      let body = null;
      try {
        body = raw ? JSON.parse(raw) : null;
      } catch {
        body = raw;
      }
      const record = { method: req.method, url: req.url, body };
      received.push(record);
      handler(record, res);
    });
  });

  return new Promise((resolve, reject) => {
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({
        baseUrl: `http://127.0.0.1:${port}`,
        received,
        close: () => new Promise((r) => server.close(() => r()))
      });
    });
  });
}

async function waitFor(predicate, timeoutMs = 1500) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (predicate()) return true;
    await new Promise((r) => setTimeout(r, 15));
  }
  return false;
}

function createTestContext(envOverrides = {}) {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'patinet-tg-'));
  const dbPath = path.join(tempDir, 'test.db');
  const uploadDir = path.join(tempDir, 'uploads');
  const db = initializeDatabase(dbPath);
  const config = loadConfig({
    NODE_ENV: 'test',
    PORT: '0',
    BASE_URL: 'http://127.0.0.1:3000',
    SESSION_SECRET: 'test-session-secret-for-faz-9-123456',
    DB_PATH: dbPath,
    UPLOAD_DIR: uploadDir,
    MAX_UPLOAD_SIZE_MB: '2',
    TELEGRAM_BOT_TOKEN: '999999:SUPER_SECRET_BOT_TOKEN_XYZ_DO_NOT_LEAK',
    TELEGRAM_BOT_USERNAME: 'PatiNetTestBot',
    TELEGRAM_WEBHOOK_SECRET: 'webhook-secret-987654',
    TELEGRAM_TIMEOUT_MS: '1500',
    ...envOverrides
  });
  const authRateLimiter = createRateLimiter({ windowMs: 60_000, maxAttempts: 50, message: 'Limit' });
  const locationRateLimiter = createRateLimiter({ windowMs: 60_000, maxAttempts: 50, message: 'Limit' });
  const server = http.createServer(createApp(config, { db, authRateLimiter, locationRateLimiter }));

  return new Promise((resolve, reject) => {
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({
        db,
        config,
        baseUrl: `http://127.0.0.1:${port}`,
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

async function registerAndGetSession(baseUrl, email = 'tg-sahip@example.com') {
  const res = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email,
      password: 'GucluPassword123',
      fullName: 'Telegram Sahibi',
      phone: '05320001122'
    })
  });
  assert.equal(res.status, 201);
  const data = await res.json();
  const cookie = res.headers.get('set-cookie').split(';')[0];
  return { user: data.user, csrfToken: data.csrfToken, cookie };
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
      name: 'Badem',
      species: 'Kedi',
      breed: 'British Shorthair',
      description: 'Gri tüylü, mavi tasmalı.',
      showOwnerPhone: '1',
      ...overrides
    })
  });
  assert.equal(res.status, 201);
  return res.json();
}

describe('PatiNet FAZ 9 - Telegram Bot ve Bildirim Entegrasyonu', () => {
  it('Eşleştirme, QR tarama (Güvende/Kayıp), haritalı konum bildirimi ve bağlantı kaldırma uçtan uca çalışır', async () => {
    const mockTg = await startMockTelegramServer((record, res) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, result: { message_id: 101 } }));
    });
    const ctx = await createTestContext({ TELEGRAM_API_BASE_URL: mockTg.baseUrl });

    try {
      const session = await registerAndGetSession(ctx.baseUrl);
      const { pet, qrCode } = await createPet(ctx.baseUrl, session);

      // 1. Tek kullanımlık eşleştirme kodu üret
      const linkRes = await fetch(`${ctx.baseUrl}/api/profile/telegram/link`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: session.cookie,
          'x-csrf-token': session.csrfToken
        },
        body: JSON.stringify({ _csrf: session.csrfToken })
      });
      assert.equal(linkRes.status, 200);
      const linkData = await linkRes.json();
      assert.ok(linkData.linkToken && linkData.linkToken.length === 32);
      assert.equal(linkData.command, `/start ${linkData.linkToken}`);
      assert.match(linkData.deepLinkUrl, /^https:\/\/t\.me\/PatiNetTestBot\?start=/);

      // 2. Webhook üzerinden /start <kod> ile hesabı bağla
      const webhookRes = await fetch(`${ctx.baseUrl}/api/telegram/webhook`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-telegram-bot-api-secret-token': ctx.config.telegramWebhookSecret
        },
        body: JSON.stringify({
          update_id: 1,
          message: {
            chat: { id: 77889900 },
            text: `/start ${linkData.linkToken}`
          }
        })
      });
      assert.equal(webhookRes.status, 200);
      const webhookData = await webhookRes.json();
      assert.equal(webhookData.linked, true);

      // DB'de chat_id kaydedilmiş ve tek kullanımlık token temizlenmiş olmalı
      const linkedUser = usersRepo.findById(ctx.db, session.user.id);
      assert.equal(linkedUser.telegram_chat_id, '77889900');
      assert.equal(linkedUser.telegram_link_token, null);

      // Aynı kod ikinci kez kullanılamamalı
      const replayRes = await fetch(`${ctx.baseUrl}/api/telegram/webhook`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-telegram-bot-api-secret-token': ctx.config.telegramWebhookSecret
        },
        body: JSON.stringify({
          update_id: 2,
          message: {
            chat: { id: 11223344 },
            text: `/start ${linkData.linkToken}`
          }
        })
      });
      assert.equal(replayRes.status, 200);
      const replayData = await replayRes.json();
      assert.equal(replayData.linked, false);
      assert.equal(usersRepo.findById(ctx.db, session.user.id).telegram_chat_id, '77889900');

      // 3. Güvende modunda QR tarama bildirimi
      const scanSafeRes = await fetch(`${ctx.baseUrl}/p/${encodeURIComponent(qrCode.qr_token)}`);
      assert.equal(scanSafeRes.status, 200);
      const findSafeMsg = () =>
        mockTg.received.find(
          (m) => m.body?.chat_id === '77889900' && /PatiNet QR Tarama Bildirimi/.test(m.body?.text || '')
        );
      assert.equal(await waitFor(() => Boolean(findSafeMsg())), true);
      const safeMsg = findSafeMsg();
      assert.equal(safeMsg.body.chat_id, '77889900');
      assert.match(safeMsg.body.text, /PatiNet QR Tarama Bildirimi/);
      assert.match(safeMsg.body.text, /Badem/);
      assert.match(safeMsg.body.text, /Güvende/);

      // 4. Kayıp moduna geçir -> QR taraması acil kayıp şablonuyla gitmeli
      const statusRes = await fetch(`${ctx.baseUrl}/pets/${pet.id}/status`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: session.cookie,
          'x-csrf-token': session.csrfToken
        },
        body: JSON.stringify({
          _csrf: session.csrfToken,
          status: 'lost',
          lostNote: 'Bostancı sahilde kayboldu <acil>'
        })
      });
      assert.equal(statusRes.status, 200);

      const scanLostRes = await fetch(`${ctx.baseUrl}/p/${encodeURIComponent(qrCode.qr_token)}`);
      assert.equal(scanLostRes.status, 200);
      const findLostMsg = () =>
        mockTg.received.find(
          (m) => m.body?.chat_id === '77889900' && /ACİL KAYIP BİLDİRİMİ/.test(m.body?.text || '')
        );
      assert.equal(await waitFor(() => Boolean(findLostMsg())), true);
      const lostMsg = findLostMsg();
      assert.match(lostMsg.body.text, /ACİL KAYIP BİLDİRİMİ/);
      assert.match(lostMsg.body.text, /Bostancı sahilde kayboldu &lt;acil&gt;/);

      // 5. Konum paylaşımı -> OpenStreetMap + panel bağlantısı ve kaçışlanmış finder_note gitmeli
      const locRes = await fetch(`${ctx.baseUrl}/p/${encodeURIComponent(qrCode.qr_token)}/location`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          latitude: 40.96321,
          longitude: 29.09234,
          accuracyMeters: 22,
          finderNote: '<b>Market önü</b> & <script>alert(1)</script>'
        })
      });
      assert.equal(locRes.status, 201);
      const findLocMsg = () =>
        mockTg.received.find(
          (m) => m.body?.chat_id === '77889900' && /ACİL KAYIP KONUM BİLDİRİMİ/.test(m.body?.text || '')
        );
      assert.equal(await waitFor(() => Boolean(findLocMsg())), true);
      const locMsg = findLocMsg();
      assert.match(locMsg.body.text, /ACİL KAYIP KONUM BİLDİRİMİ/);
      assert.match(locMsg.body.text, /https:\/\/www\.openstreetmap\.org\/\?mlat=40\.96321&amp;mlon=29\.09234/);
      assert.match(locMsg.body.text, new RegExp(`/pets/${pet.id}`));
      assert.match(locMsg.body.text, /&lt;b&gt;Market önü&lt;\/b&gt; &amp; &lt;script&gt;alert\(1\)&lt;\/script&gt;/);

      // 6. Test bildirimi ve bağlantı kaldırma
      const testRes = await fetch(`${ctx.baseUrl}/api/profile/telegram/test`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: session.cookie,
          'x-csrf-token': session.csrfToken
        },
        body: JSON.stringify({ _csrf: session.csrfToken })
      });
      assert.equal(testRes.status, 200);

      const unlinkRes = await fetch(`${ctx.baseUrl}/api/profile/telegram`, {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          Cookie: session.cookie,
          'x-csrf-token': session.csrfToken
        },
        body: JSON.stringify({ _csrf: session.csrfToken })
      });
      assert.equal(unlinkRes.status, 200);
      assert.equal(usersRepo.findById(ctx.db, session.user.id).telegram_chat_id, null);
    } finally {
      await ctx.cleanup();
      await mockTg.close();
    }
  });

  it('Senaryo 1: Telegram API 500 hatası döndüğünde veya yavaş/zaman aşımı olduğunda QR sayfası gecikmeden 200 OK döner', async () => {
    // 500 hatası dönen mock Telegram sunucusu
    const failingTg = await startMockTelegramServer((_record, res) => {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          ok: false,
          description: 'Internal Server Error /bot999999:SUPER_SECRET_BOT_TOKEN_XYZ_DO_NOT_LEAK/sendMessage'
        })
      );
    });
    const ctxFail = await createTestContext({ TELEGRAM_API_BASE_URL: failingTg.baseUrl });

    try {
      const session = await registerAndGetSession(ctxFail.baseUrl, 'fail@example.com');
      const { pet, qrCode } = await createPet(ctxFail.baseUrl, session);
      const linkRes = await fetch(`${ctxFail.baseUrl}/api/profile/telegram/link`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: session.cookie,
          'x-csrf-token': session.csrfToken
        },
        body: JSON.stringify({ _csrf: session.csrfToken })
      });
      const { linkToken } = await linkRes.json();
      usersRepo.consumeTelegramLinkToken(ctxFail.db, linkToken, '555666777');

      // QR tarama yine 200 OK dönmeli
      const qrRes = await fetch(`${ctxFail.baseUrl}/p/${encodeURIComponent(qrCode.qr_token)}`);
      assert.equal(qrRes.status, 200);
      const qrHtml = await qrRes.text();
      assert.match(qrHtml, /Badem/);
      assert.equal(await waitFor(() => failingTg.received.length >= 1), true);

      // Konum gönderimi yine 201 Created dönmeli
      const locRes = await fetch(`${ctxFail.baseUrl}/p/${encodeURIComponent(qrCode.qr_token)}/location`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ latitude: 41.0, longitude: 29.0 })
      });
      assert.equal(locRes.status, 201);

      // Test bildirimi hata döndürse bile bot token'ı yanıtta ASLA yer almamalı
      const testRes = await fetch(`${ctxFail.baseUrl}/api/profile/telegram/test`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: session.cookie,
          'x-csrf-token': session.csrfToken
        },
        body: JSON.stringify({ _csrf: session.csrfToken })
      });
      assert.equal(testRes.status, 502);
      const testBody = await testRes.text();
      assert.doesNotMatch(testBody, /SUPER_SECRET_BOT_TOKEN_XYZ_DO_NOT_LEAK/);
      assert.ok(pet.id);
    } finally {
      await ctxFail.cleanup();
      await failingTg.close();
    }

    // Yavaş yanıt veren (timeout) mock Telegram sunucusu: QR yanıtı bekletilmemeli, sendTelegramMessage timeout ile kesilmeli
    const slowTimers = [];
    const slowTg = await startMockTelegramServer((_record, res) => {
      const t = setTimeout(() => {
        if (!res.writableEnded) {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: true }));
        }
      }, 1200);
      t.unref();
      slowTimers.push(t);
    });
    const ctxSlow = await createTestContext({
      TELEGRAM_API_BASE_URL: slowTg.baseUrl,
      TELEGRAM_TIMEOUT_MS: '150'
    });

    try {
      const session = await registerAndGetSession(ctxSlow.baseUrl, 'slow@example.com');
      const { qrCode } = await createPet(ctxSlow.baseUrl, session);
      const linkRes = await fetch(`${ctxSlow.baseUrl}/api/profile/telegram/link`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: session.cookie,
          'x-csrf-token': session.csrfToken
        },
        body: JSON.stringify({ _csrf: session.csrfToken })
      });
      const { linkToken } = await linkRes.json();
      usersRepo.consumeTelegramLinkToken(ctxSlow.db, linkToken, '888999000');

      const started = Date.now();
      const qrRes = await fetch(`${ctxSlow.baseUrl}/p/${encodeURIComponent(qrCode.qr_token)}`);
      const elapsedMs = Date.now() - started;
      assert.equal(qrRes.status, 200);
      assert.ok(elapsedMs < 600, `QR yanıtı Telegram gecikmesiyle bloklanmamalıydı (${elapsedMs} ms)`);

      const directResult = await sendTelegramMessage(ctxSlow.config, {
        chatId: '888999000',
        text: 'Zaman aşımı testi'
      });
      assert.equal(directResult.ok, false);
      assert.equal(directResult.timedOut, true);
    } finally {
      for (const t of slowTimers) clearTimeout(t);
      await ctxSlow.cleanup();
      await slowTg.close();
    }
  });

  it('Senaryo 2 ve Güvenlik: Geçersiz kod, hatalı webhook secret engellenir; getUpdates sync çalışır; bot token sızmaz', async () => {
    let pendingUpdates = [];
    const mockTg = await startMockTelegramServer((record, res) => {
      if (record.url.endsWith('/getUpdates')) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true, result: pendingUpdates }));
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, result: { message_id: 202 } }));
    });
    const ctx = await createTestContext({ TELEGRAM_API_BASE_URL: mockTg.baseUrl });
    const secretToken = ctx.config.telegramBotToken;

    try {
      const userA = await registerAndGetSession(ctx.baseUrl, 'a-tg@example.com');
      const userB = await registerAndGetSession(ctx.baseUrl, 'b-tg@example.com');
      const { qrCode } = await createPet(ctx.baseUrl, userA);

      // 1. Yanlış webhook secret -> 403
      const badSecretRes = await fetch(`${ctx.baseUrl}/api/telegram/webhook`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-telegram-bot-api-secret-token': 'yanlis-secret'
        },
        body: JSON.stringify({
          message: { chat: { id: 12345 }, text: '/start aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' }
        })
      });
      assert.equal(badSecretRes.status, 403);

      // 2. Geçersiz eşleştirme kodu ile hiçbir kullanıcı bağlanamaz
      const invalidCodeRes = await fetch(`${ctx.baseUrl}/api/telegram/webhook`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-telegram-bot-api-secret-token': ctx.config.telegramWebhookSecret
        },
        body: JSON.stringify({
          message: { chat: { id: 999999 }, text: '/start deadbeefdeadbeefdeadbeefdeadbeef' }
        })
      });
      assert.equal(invalidCodeRes.status, 200);
      assert.equal((await invalidCodeRes.json()).linked, false);
      assert.equal(usersRepo.findById(ctx.db, userA.user.id).telegram_chat_id, null);
      assert.equal(usersRepo.findById(ctx.db, userB.user.id).telegram_chat_id, null);

      // 3. Yerel ortamda /api/profile/telegram/sync yalnızca kullanıcının kendi kodunu eşleştirir
      const linkARes = await fetch(`${ctx.baseUrl}/api/profile/telegram/link`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: userA.cookie,
          'x-csrf-token': userA.csrfToken
        },
        body: JSON.stringify({ _csrf: userA.csrfToken })
      });
      const { linkToken: tokenA } = await linkARes.json();

      pendingUpdates = [
        { update_id: 10, message: { chat: { id: 444555666 }, text: `/start ${tokenA}` } }
      ];

      // User B sync çağırsa User A'nın token'ını sahiplenemez
      const syncBRes = await fetch(`${ctx.baseUrl}/api/profile/telegram/sync`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: userB.cookie,
          'x-csrf-token': userB.csrfToken
        },
        body: JSON.stringify({ _csrf: userB.csrfToken })
      });
      assert.equal(syncBRes.status, 400);
      assert.equal(usersRepo.findById(ctx.db, userB.user.id).telegram_chat_id, null);

      // User A sync çağırdığında kendi hesabı bağlanır
      const syncARes = await fetch(`${ctx.baseUrl}/api/profile/telegram/sync`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: userA.cookie,
          'x-csrf-token': userA.csrfToken
        },
        body: JSON.stringify({ _csrf: userA.csrfToken })
      });
      assert.equal(syncARes.status, 200);
      assert.equal((await syncARes.json()).connected, true);
      assert.equal(usersRepo.findById(ctx.db, userA.user.id).telegram_chat_id, '444555666');

      // 4. Bot token hiçbir sayfa, API veya log çıktısında yer almamalı
      const endpointsToAudit = [
        { url: '/profile', headers: { Cookie: userA.cookie } },
        { url: '/api/profile', headers: { Cookie: userA.cookie } },
        { url: '/api/profile/telegram', headers: { Cookie: userA.cookie } },
        { url: `/p/${encodeURIComponent(qrCode.qr_token)}`, headers: {} },
        { url: '/health', headers: {} }
      ];
      for (const ep of endpointsToAudit) {
        const res = await fetch(`${ctx.baseUrl}${ep.url}`, { headers: ep.headers });
        const text = await res.text();
        assert.equal(text.includes(secretToken), false, `${ep.url} yanıtında TELEGRAM_BOT_TOKEN sızmamalı`);
        assert.equal(text.includes('444555666'), false, `${ep.url} yanıtında telegram_chat_id sızmamalı`);
      }

      // redactTelegramToken güvenlik kontrolü
      const redacted = redactTelegramToken(
        `Fetch failed for https://api.telegram.org/bot${secretToken}/sendMessage`,
        secretToken
      );
      assert.equal(redacted.includes(secretToken), false);
      assert.match(redacted, /\[REDACTED\]/);
    } finally {
      await ctx.cleanup();
      await mockTg.close();
    }
  });
});
