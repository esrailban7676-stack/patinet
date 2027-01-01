import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import QRCode from 'qrcode';
import { loadConfig } from '../src/config/env.js';
import { createApp } from '../src/app.js';
import {
  backupDatabase,
  initializeDatabase,
  pruneOldBackups,
  runMaintenanceCycle,
  sessionsRepo,
  startBackgroundMaintenance
} from '../src/db/index.js';
import { createRateLimiter } from '../src/middleware/rateLimit.js';

function createE2ETestContext({ nodeEnv = 'production', httpsBaseUrl = null } = {}) {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'patinet-e2e-'));
  const dbPath = path.join(tempDir, 'patinet-prod.db');
  const uploadDir = path.join(tempDir, 'uploads');
  const backupDir = path.join(tempDir, 'backups');
  const db = initializeDatabase(dbPath);

  const sentTelegramMessages = [];
  const telegramClient = {
    async sendMessage({ chatId, text }) {
      sentTelegramMessages.push({ chatId, text });
      return { ok: true, result: { message_id: sentTelegramMessages.length } };
    }
  };

  let serverPort = 3000;
  const baseConfig = loadConfig({
    NODE_ENV: nodeEnv,
    PORT: '0',
    BASE_URL: httpsBaseUrl || 'http://127.0.0.1:3000',
    SESSION_SECRET: 'production-grade-random-session-secret-key-2027-patinet',
    DB_PATH: dbPath,
    UPLOAD_DIR: uploadDir,
    BACKUP_DIR: backupDir,
    BACKUP_INTERVAL_HOURS: '24',
    BACKUP_RETENTION_COUNT: '3',
    MAX_UPLOAD_SIZE_MB: '5',
    TELEGRAM_BOT_TOKEN: '123456789:TEST_BOT_TOKEN_DO_NOT_LEAK',
    TELEGRAM_BOT_USERNAME: 'patinet_test_bot',
    TELEGRAM_WEBHOOK_SECRET: 'webhook-secret-xyz-987'
  });

  const authRateLimiter = createRateLimiter({
    windowMs: 60_000,
    maxAttempts: 50,
    message: 'Çok fazla deneme.'
  });

  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const effectiveBaseUrl = httpsBaseUrl || `http://127.0.0.1:${serverPort}`;
      const dynamicConfig = { ...baseConfig, baseUrl: effectiveBaseUrl };
      return createApp(dynamicConfig, { db, authRateLimiter, telegramClient })(req, res);
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      serverPort = server.address().port;
      const localUrl = `http://127.0.0.1:${serverPort}`;
      resolve({
        db,
        tempDir,
        backupDir,
        sentTelegramMessages,
        config: { ...baseConfig, baseUrl: httpsBaseUrl || localUrl },
        localUrl,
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

function waitForCondition(predicate, timeoutMs = 1500) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    function tick() {
      if (predicate()) {
        resolve();
        return;
      }
      if (Date.now() - start > timeoutMs) {
        reject(new Error('Koşul zaman aşımına uğradı.'));
        return;
      }
      setTimeout(tick, 20);
    }
    tick();
  });
}

describe('PatiNet FAZ 12 - Uçtan Uca (E2E), Güvenlik, Performans ve Üretim Denetimi', () => {
  it('Senaryo 1 (Uçtan Uca): Kayıt -> Telegram eşleştirme -> Hayvan & İletişim -> QR indirme -> Hızlı QR tarama -> Konum -> Telegram bildirimi -> Kayıp modu -> A4 PDF afiş', async () => {
    const ctx = await createE2ETestContext({ nodeEnv: 'production' });
    try {
      // 0. Canlı /health kontrolü (SQLite doğrulaması dahil, gizli anahtar sızdırmaz)
      const healthRes = await fetch(`${ctx.localUrl}/health`);
      assert.equal(healthRes.status, 200);
      const healthBody = await healthRes.json();
      assert.equal(healthBody.status, 'ok');
      assert.equal(healthBody.database, 'ok');
      assert.equal(healthBody.environment, 'production');
      assert.equal(JSON.stringify(healthBody).includes('TEST_BOT_TOKEN'), false);

      // 1. Yeni kullanıcı kaydı
      const regRes = await fetch(`${ctx.localUrl}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'e2e-sahip@example.com',
          password: 'GucluSifre_2027_PatiNet!',
          fullName: 'Özgür Şahin',
          phone: '05328887766'
        })
      });
      assert.equal(regRes.status, 201);
      const regData = await regRes.json();
      const cookie = regRes.headers.get('set-cookie').split(';')[0];
      const csrfToken = regData.csrfToken;

      // 2. Telegram eşleştirme (tek kullanımlık kod + webhook onayı)
      const linkRes = await fetch(`${ctx.localUrl}/api/profile/telegram/link`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: cookie,
          'x-csrf-token': csrfToken
        },
        body: JSON.stringify({ _csrf: csrfToken })
      });
      assert.equal(linkRes.status, 200);
      const { linkToken } = await linkRes.json();

      const webhookRes = await fetch(`${ctx.localUrl}/api/telegram/webhook`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-telegram-bot-api-secret-token': 'webhook-secret-xyz-987'
        },
        body: JSON.stringify({
          update_id: 1001,
          message: {
            chat: { id: 99887766 },
            text: `/start ${linkToken}`
          }
        })
      });
      assert.equal(webhookRes.status, 200);

      // 3. Hayvan ekleme (geçerli PNG fotoğrafı ve Türkçe karakterlerle)
      const petPhotoPng = await QRCode.toBuffer('e2e-pet-photo', { type: 'png', width: 200 });
      const fd = new FormData();
      fd.append('_csrf', csrfToken);
      fd.append('name', 'Çakıl');
      fd.append('species', 'Kedi');
      fd.append('breed', 'Tekir');
      fd.append('ageText', '1.5 yaşında');
      fd.append('description', 'Sol kulağında küçük çentik ve yeşil tasma var.');
      fd.append('showOwnerPhone', '1');
      fd.append('photo', new Blob([petPhotoPng], { type: 'image/png' }), 'cakil.png');

      const petRes = await fetch(`${ctx.localUrl}/api/pets`, {
        method: 'POST',
        headers: { Cookie: cookie, 'x-csrf-token': csrfToken },
        body: fd
      });
      assert.equal(petRes.status, 201);
      const { pet, qrCode } = await petRes.json();

      // Acil durum kişisi (açık) ve gizli yedek kişi ekle
      await fetch(`${ctx.localUrl}/api/pets/${pet.id}/contacts`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: cookie,
          'x-csrf-token': csrfToken
        },
        body: JSON.stringify({
          _csrf: csrfToken,
          contactType: 'vet',
          name: 'PatiŞifa Veteriner',
          phone: '02165554433',
          clinicOrNote: '7/24 Açık',
          isPublicOnQr: true
        })
      });

      await fetch(`${ctx.localUrl}/api/pets/${pet.id}/contacts`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: cookie,
          'x-csrf-token': csrfToken
        },
        body: JSON.stringify({
          _csrf: csrfToken,
          contactType: 'emergency',
          name: 'Gizli Kişi',
          phone: '05009990011',
          isPublicOnQr: false
        })
      });

      // 4. QR PNG indirme
      const qrPngRes = await fetch(`${ctx.localUrl}/pets/${pet.id}/qr.png?download=1`, {
        headers: { Cookie: cookie }
      });
      assert.equal(qrPngRes.status, 200);
      assert.equal(qrPngRes.headers.get('content-type'), 'image/png');
      const qrBytes = Buffer.from(await qrPngRes.arrayBuffer());
      assert.ok(qrBytes.length > 200);

      // 5. QR Tarama + Mobil Uyumluluk / Erişilebilirlik + Hız kontrolü
      const scanStart = performance.now();
      const publicRes = await fetch(`${ctx.localUrl}/p/${encodeURIComponent(qrCode.qr_token)}`);
      const scanDurationMs = performance.now() - scanStart;
      assert.equal(publicRes.status, 200);
      assert.ok(scanDurationMs < 250, `QR profil sayfası hızlı açılmalıdır (${scanDurationMs.toFixed(1)}ms)`);

      const publicHtml = await publicRes.text();
      assert.match(publicHtml, /<meta name="viewport" content="width=device-width, initial-scale=1">/);
      assert.match(publicHtml, /class="skip-link"/);
      assert.match(publicHtml, /Çakıl/);
      assert.match(publicHtml, /GÜVENDE/);
      assert.match(publicHtml, /tel:05328887766/);
      assert.match(publicHtml, /tel:02165554433/);
      assert.doesNotMatch(publicHtml, /05009990011/);
      assert.doesNotMatch(publicHtml, /e2e-sahip@example\.com/);
      assert.doesNotMatch(publicHtml, /TEST_BOT_TOKEN/);

      const scanLogMatch = publicHtml.match(/data-scan-log-id="(\d+)"/);
      assert.ok(scanLogMatch, 'QR tarama kaydı ID’si sayfada bulunmalıdır');
      const scanLogId = Number(scanLogMatch[1]);

      // Asenkron QR tarama Telegram bildirimi ulaşmış olmalı
      await waitForCondition(() => ctx.sentTelegramMessages.length >= 2);

      // 6. Bulan kişinin isteğe bağlı konum paylaşımı
      const locRes = await fetch(`${ctx.localUrl}/p/${encodeURIComponent(qrCode.qr_token)}/location`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          scanLogId,
          latitude: 40.9876,
          longitude: 29.0285,
          accuracy: 18,
          finderNote: 'Moda Sahili yürüyüş yolunda güvende bekliyor.'
        })
      });
      assert.equal(locRes.status, 201);

      // Konum paylaşıldığında Telegram harita bağlantılı bildirim iletilmeli
      await waitForCondition(() => ctx.sentTelegramMessages.length >= 3);
      const lastTgMsg = ctx.sentTelegramMessages[ctx.sentTelegramMessages.length - 1];
      assert.match(lastTgMsg.text, /40\.9876/);
      assert.match(lastTgMsg.text, /29\.0285/);

      // Sahibin harita API'sinde konum görünmeli
      const ownerLocRes = await fetch(`${ctx.localUrl}/api/pets/${pet.id}/locations`, {
        headers: { Cookie: cookie }
      });
      assert.equal(ownerLocRes.status, 200);
      const ownerLocData = await ownerLocRes.json();
      assert.equal(ownerLocData.locations.length, 1);
      assert.equal(ownerLocData.locations[0].finderNote, 'Moda Sahili yürüyüş yolunda güvende bekliyor.');

      // 7. Kayıp moduna geçiş
      const lostRes = await fetch(`${ctx.localUrl}/api/pets/${pet.id}/status`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: cookie,
          'x-csrf-token': csrfToken
        },
        body: JSON.stringify({
          _csrf: csrfToken,
          status: 'lost',
          lostNote: 'Moda İskelesi yakınında tasmasıyla kayboldu, lütfen hemen arayın.'
        })
      });
      assert.equal(lostRes.status, 200);

      // Herkese açık QR profili anında ACİL KAYIP görünümüne geçmeli
      const lostPublicHtml = await (
        await fetch(`${ctx.localUrl}/p/${encodeURIComponent(qrCode.qr_token)}`)
      ).text();
      assert.match(lostPublicHtml, /ACİL: KAYIP HAYVAN/);
      assert.match(lostPublicHtml, /Moda İskelesi yakınında/);

      // 8. A4 PDF Kayıp Hayvan Afişi indirme
      const posterRes = await fetch(`${ctx.localUrl}/pets/${pet.id}/poster.pdf`, {
        headers: { Cookie: cookie }
      });
      assert.equal(posterRes.status, 200);
      assert.equal(posterRes.headers.get('content-type'), 'application/pdf');
      const posterBuf = Buffer.from(await posterRes.arrayBuffer());
      const posterRaw = posterBuf.toString('latin1');
      assert.ok(posterRaw.startsWith('%PDF-1.'));
      assert.match(posterRaw, /\/MediaBox \[0 0 595\.28 841\.89\]/);
      assert.match(posterRaw, /\/Type \/Pages[\s\S]*?\/Count 1\b/);
    } finally {
      await ctx.cleanup();
    }
  });

  it('Üretim Güvenliği ve Performans: HTTPS zorunluluğu, HSTS, Secure çerez, ETag/304 statik önbellek ve 360px-430px mobil kurallar çalışır', async () => {
    // 1. Üretimde dış alan adında HTTP BASE_URL reddedilir, HTTPS kabul edilir
    assert.throws(
      () =>
        loadConfig({
          NODE_ENV: 'production',
          BASE_URL: 'http://patinet.example.com',
          SESSION_SECRET: 'production-grade-random-session-secret-key-2027'
        }),
      /https:\/\//
    );

    const httpsConfig = loadConfig({
      NODE_ENV: 'production',
      BASE_URL: 'https://patinet.example.com',
      TRUST_PROXY: '1',
      SESSION_SECRET: 'production-grade-random-session-secret-key-2027'
    });
    assert.equal(httpsConfig.baseUrl, 'https://patinet.example.com');
    assert.equal(httpsConfig.trustProxy, true);

    const ctx = await createE2ETestContext({
      nodeEnv: 'production',
      httpsBaseUrl: 'https://patinet.example.com'
    });

    try {
      // 2. HTTPS üretimde HSTS başlığı ve Secure oturum çerezi kontrolü
      const regRes = await fetch(`${ctx.localUrl}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'https-user@example.com',
          password: 'GucluSifre_2027_Https!',
          fullName: 'Deniz Kaya'
        })
      });
      assert.equal(regRes.status, 201);
      assert.match(regRes.headers.get('strict-transport-security') || '', /max-age=31536000/);
      assert.match(regRes.headers.get('set-cookie') || '', /\bSecure\b/);
      assert.match(regRes.headers.get('set-cookie') || '', /\bHttpOnly\b/);

      // 3. Statik varlık ETag, 304 Not Modified ve mobil (360px-430px) responsive/dokunma alanı kuralları
      const cssRes = await fetch(`${ctx.localUrl}/styles.css`);
      assert.equal(cssRes.status, 200);
      const etag = cssRes.headers.get('etag');
      assert.ok(etag, 'Statik CSS yanıtında ETag bulunmalıdır');
      assert.match(cssRes.headers.get('cache-control') || '', /max-age=300/);

      const cssText = await cssRes.text();
      assert.match(cssText, /@media \(max-width: 480px\)/);
      assert.match(cssText, /min-height: 44px/);
      assert.match(cssText, /\.skip-link/);

      const cachedRes = await fetch(`${ctx.localUrl}/styles.css`, {
        headers: { 'If-None-Match': etag }
      });
      assert.equal(cachedRes.status, 304);
      const cachedBody = await cachedRes.text();
      assert.equal(cachedBody, '');
    } finally {
      await ctx.cleanup();
    }
  });

  it('Otomatik SQLite Yedekleme Rotasyonu, Bakım Döngüsü ve Git Gizli Dosya Denetimi doğrulanır', async () => {
    const ctx = await createE2ETestContext({ nodeEnv: 'production' });
    try {
      // 1. Otomatik yedekleme ve eski yedek rotasyonu (en güncel 2 yedeği tut)
      const b1 = await backupDatabase(ctx.db, ctx.backupDir);
      await new Promise((r) => setTimeout(r, 15));
      const b2 = await backupDatabase(ctx.db, ctx.backupDir);
      await new Promise((r) => setTimeout(r, 15));
      const b3 = await backupDatabase(ctx.db, ctx.backupDir);
      assert.ok(fs.existsSync(b1) && fs.existsSync(b2) && fs.existsSync(b3));

      const removed = pruneOldBackups(ctx.backupDir, 2);
      assert.equal(removed.length, 1);
      const remainingFiles = fs
        .readdirSync(ctx.backupDir)
        .filter((f) => f.startsWith('patinet-backup-'));
      assert.equal(remainingFiles.length, 2);

      // 2. Süresi dolmuş oturumların ve saklama politikasının bakım döngüsüyle temizlenmesi
      const userId = Number(
        ctx.db
          .prepare(
            "INSERT INTO users (email, password_hash, full_name) VALUES ('maint@example.com', 'hash', 'Bakım Test')"
          )
          .run().lastInsertRowid
      );
      sessionsRepo.create(ctx.db, {
        id: 'expired-session-1',
        userId,
        csrfToken: 'csrf-1',
        expiresAt: '2020-01-01 00:00:00'
      });

      const cycleResult = runMaintenanceCycle(ctx.db, {
        locationRetentionDays: 30,
        scanLogRetentionDays: 90
      });
      assert.equal(cycleResult.expiredSessions, 1);

      const scheduler = startBackgroundMaintenance(ctx.db, ctx.config, {
        cleanupIntervalMs: 60_000
      });
      scheduler.stop();

      // 3. Git deposunda .env, .db veya gizli anahtar dosyasının izlenmediğini denetle
      const gitignoreText = fs.readFileSync(path.resolve('.gitignore'), 'utf8');
      assert.match(gitignoreText, /^\.env$/m);
      assert.match(gitignoreText, /^\*\.db$/m);
      assert.match(gitignoreText, /^backups\/$/m);
      assert.match(gitignoreText, /^uploads\/$/m);

      const trackedFiles = execFileSync('git', ['ls-files'], { encoding: 'utf8' })
        .split(/\r?\n/)
        .filter(Boolean);
      assert.equal(trackedFiles.includes('.env'), false, '.env Git tarafından izlenmemelidir');
      assert.equal(
        trackedFiles.some((f) => f.endsWith('.db') || f.endsWith('.sqlite')),
        false,
        'SQLite veritabanı dosyaları Git tarafından izlenmemelidir'
      );
    } finally {
      await ctx.cleanup();
    }
  });
});
