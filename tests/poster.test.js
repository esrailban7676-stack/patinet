import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import QRCode from 'qrcode';
import { loadConfig } from '../src/config/env.js';
import { createApp } from '../src/app.js';
import { initializeDatabase } from '../src/db/index.js';
import { createRateLimiter } from '../src/middleware/rateLimit.js';
import { resolveSafePetPhotoBuffer } from '../src/services/poster.js';

function createTestContext() {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'patinet-poster-'));
  const dbPath = path.join(tempDir, 'test.db');
  const uploadDir = path.join(tempDir, 'uploads');
  const db = initializeDatabase(dbPath);

  let serverPort = 3000;
  const baseConfig = loadConfig({
    NODE_ENV: 'test',
    PORT: '0',
    BASE_URL: 'http://127.0.0.1:3000',
    SESSION_SECRET: 'test-session-secret-for-faz-11-123456',
    DB_PATH: dbPath,
    UPLOAD_DIR: uploadDir,
    MAX_UPLOAD_SIZE_MB: '2'
  });

  const authRateLimiter = createRateLimiter({
    windowMs: 60_000,
    maxAttempts: 50,
    message: 'Çok fazla deneme.'
  });

  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const dynamicConfig = { ...baseConfig, baseUrl: `http://127.0.0.1:${serverPort}` };
      return createApp(dynamicConfig, { db, authRateLimiter })(req, res);
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      serverPort = server.address().port;
      const baseUrl = `http://127.0.0.1:${serverPort}`;
      resolve({
        db,
        tempDir,
        uploadDir,
        config: { ...baseConfig, baseUrl },
        baseUrl,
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

async function registerAndGetSession(baseUrl, email = 'sahip@example.com', phone = '05321112233') {
  const res = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email,
      password: 'GucluPassword123',
      fullName: 'Çağrı Öztürk',
      phone
    })
  });
  assert.equal(res.status, 201);
  const data = await res.json();
  const cookieHeader = res.headers.get('set-cookie').split(';')[0];
  return { user: data.user, csrfToken: data.csrfToken, cookie: cookieHeader };
}

/**
 * PDF içerisindeki tüm FlateDecode sıkıştırılmış akışları (ToUnicode CMap ve içerik akışları) açıp birleştirir.
 */
function inflateAllPdfStreams(pdfBuffer) {
  const raw = pdfBuffer.toString('latin1');
  const streamRegex = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  const decodedChunks = [];
  let match;
  while ((match = streamRegex.exec(raw)) !== null) {
    const chunkBuf = Buffer.from(match[1], 'latin1');
    try {
      decodedChunks.push(zlib.inflateSync(chunkBuf).toString('utf8'));
    } catch {
      // Görsel vb. ham akışlar zlib olmayabilir; yoksayılır
    }
  }
  return decodedChunks.join('\n');
}

describe('PatiNet FAZ 11 - Kayıp Hayvan Afişi ve PDF Sistemi', () => {
  it('Senaryo 1: Türkçe karakterli hayvan ("Şımarık Çiğdem"), fotoğraf, iletişim ve QR ile geçerli A4 PDF üretilir', async () => {
    const ctx = await createTestContext();
    try {
      const owner = await registerAndGetSession(ctx.baseUrl, 'cigdem-sahip@example.com', '05329998877');

      // Gerçek, geçerli bir PNG görseli oluşturup hayvan fotoğrafı olarak yükle
      const validPhotoPng = await QRCode.toBuffer('mock-pet-photo-image', {
        type: 'png',
        width: 220,
        margin: 1
      });

      const fd = new FormData();
      fd.append('_csrf', owner.csrfToken);
      fd.append('name', 'Şımarık Çiğdem');
      fd.append('species', 'Köpek');
      fd.append('breed', 'Çoban Köpeği');
      fd.append('ageText', '3 yaşında');
      fd.append(
        'description',
        'Türkçe karakter testi: ÇĞİÖŞÜ çğıöşü. Göğsünde beyaz üçgen leke ve mavi çıngıraklı tasma vardır.'
      );
      fd.append('showOwnerPhone', '1');
      fd.append('photo', new Blob([validPhotoPng], { type: 'image/png' }), 'simarik.png');

      const createRes = await fetch(`${ctx.baseUrl}/api/pets`, {
        method: 'POST',
        headers: { Cookie: owner.cookie, 'x-csrf-token': owner.csrfToken },
        body: fd
      });
      assert.equal(createRes.status, 201);
      const { pet, qrCode } = await createRes.json();

      // Kayıp moduna al ve Türkçe kayıp notu ekle
      const statusRes = await fetch(`${ctx.baseUrl}/api/pets/${pet.id}/status`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: owner.cookie,
          'x-csrf-token': owner.csrfToken
        },
        body: JSON.stringify({
          _csrf: owner.csrfToken,
          status: 'lost',
          lostNote: 'Kadıköy Yoğurtçu Parkı çıkışında akşamüstü kayboldu.'
        })
      });
      assert.equal(statusRes.status, 200);

      // 1 açık acil kişi + 1 gizli acil kişi ekle (gizli olan PDF'e sızmamalı)
      const publicContactRes = await fetch(`${ctx.baseUrl}/api/pets/${pet.id}/contacts`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: owner.cookie,
          'x-csrf-token': owner.csrfToken
        },
        body: JSON.stringify({
          _csrf: owner.csrfToken,
          contactType: 'vet',
          name: 'Şifa Veteriner Kliniği',
          phone: '02164445566',
          clinicOrNote: 'Nöbetçi Hekim',
          isPublicOnQr: true
        })
      });
      assert.equal(publicContactRes.status, 201);

      const hiddenContactRes = await fetch(`${ctx.baseUrl}/api/pets/${pet.id}/contacts`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: owner.cookie,
          'x-csrf-token': owner.csrfToken
        },
        body: JSON.stringify({
          _csrf: owner.csrfToken,
          contactType: 'emergency',
          name: 'Gizli Yedek Kişi',
          phone: '05990009900',
          isPublicOnQr: false
        })
      });
      assert.equal(hiddenContactRes.status, 201);

      // Yönetim paneli ve detay sayfasında "Kayıp Afişi İndir (PDF)" butonu bulunmalı
      const dashHtml = await (
        await fetch(`${ctx.baseUrl}/dashboard`, { headers: { Cookie: owner.cookie } })
      ).text();
      assert.match(dashHtml, /Kayıp Afişi İndir \(PDF\)/);
      assert.match(dashHtml, new RegExp(`/pets/${pet.id}/poster\\.pdf`));

      const detailHtml = await (
        await fetch(`${ctx.baseUrl}/pets/${pet.id}`, { headers: { Cookie: owner.cookie } })
      ).text();
      assert.match(detailHtml, /Kayıp Afişi İndir \(PDF\)/);

      // PDF İndirme isteği
      const pdfRes = await fetch(`${ctx.baseUrl}/pets/${pet.id}/poster.pdf`, {
        headers: { Cookie: owner.cookie }
      });
      assert.equal(pdfRes.status, 200);
      assert.equal(pdfRes.headers.get('content-type'), 'application/pdf');
      assert.equal(pdfRes.headers.get('x-content-type-options'), 'nosniff');
      assert.equal(pdfRes.headers.get('cache-control'), 'no-store');

      const disposition = pdfRes.headers.get('content-disposition') || '';
      assert.match(disposition, /attachment; filename="patinet-kayip-afisi-simarik-cigdem-\d+\.pdf"/);
      assert.match(disposition, /filename\*=UTF-8''/);

      const pdfBuffer = Buffer.from(await pdfRes.arrayBuffer());
      assert.ok(pdfBuffer.length > 5000, 'PDF boyutu 0’dan ve anlamlı eşikten büyük olmalıdır');

      const pdfRaw = pdfBuffer.toString('latin1');
      assert.ok(pdfRaw.startsWith('%PDF-1.'), 'Geçerli PDF başlığı (%PDF-1.x) içermelidir');
      assert.ok(pdfRaw.trimEnd().endsWith('%%EOF'), 'Geçerli PDF sonlandırıcısı (%%EOF) içermelidir');

      // A4 Boyutu (595.28 x 841.89 pt = 210mm x 297mm) ve tek sayfa uyumluluğu
      assert.match(pdfRaw, /\/MediaBox \[0 0 595\.28 841\.89\]/);
      assert.match(pdfRaw, /\/Type \/Pages[\s\S]*?\/Count 1\b/);

      // Gömülü NotoSans TrueType fontunun yer aldığını doğrula
      assert.match(pdfRaw, /\/BaseFont \/[A-Z]{6}\+NotoSans/);

      // Hem hayvan fotoğrafı (/I1) hem QR görseli (/I2) sayfa XObject kaynaklarına gömülmüş olmalı
      const xObjectRefs = pdfRaw.match(/\/I\d+\s+\d+\s+0\s+R\b/g) || [];
      assert.equal(xObjectRefs.length, 2);

      // QR kod bağlantısı doğrudan hayvanın herkese açık profil URL'sine işaret etmeli ve çalışmalı
      const expectedPublicUrl = `${ctx.baseUrl}/p/${encodeURIComponent(qrCode.qr_token)}`;
      assert.ok(
        pdfRaw.includes(`/URI (${expectedPublicUrl})`),
        'PDF üzerindeki QR/URL bağlantısı doğrudan hayvanın profil sayfasını hedeflemelidir'
      );
      const scannedProfileRes = await fetch(expectedPublicUrl);
      assert.equal(scannedProfileRes.status, 200);
      const scannedProfileHtml = await scannedProfileRes.text();
      assert.match(scannedProfileHtml, /Şımarık Çiğdem/);

      // Türkçe karakterlerin tümünün (ÇĞİÖŞÜçğıöşü) PDF ToUnicode CMap tablosunda gömülü olduğunu doğrula
      const inflatedStreams = inflateAllPdfStreams(pdfBuffer);
      const requiredTurkishCodePoints = [
        '00C7', // Ç
        '011E', // Ğ
        '0130', // İ
        '00D6', // Ö
        '015E', // Ş
        '00DC', // Ü
        '00E7', // ç
        '011F', // ğ
        '0131', // ı
        '00F6', // ö
        '015F', // ş
        '00FC'  // ü
      ];
      for (const hexCode of requiredTurkishCodePoints) {
        assert.match(
          inflatedStreams,
          new RegExp(`<${hexCode}>`, 'i'),
          `Türkçe karakter Unicode eşlemesi (<${hexCode}>) PDF içinde bulunmalıdır`
        );
      }

      // Gizlilik kontrolü: sahibinin e-postası veya gizli kişi bilgileri PDF ham/açık akışlarında yer almamalı
      assert.equal(pdfRaw.includes('cigdem-sahip@example.com'), false);
      assert.equal(inflatedStreams.includes('cigdem-sahip@example.com'), false);
      assert.equal(pdfRaw.includes('05990009900'), false);
    } finally {
      await ctx.cleanup();
    }
  });

  it('Senaryo 2: Fotoğrafı olmayan veya çok uzun açıklamalı hayvan için PDF çökmeden tek sayfa A4 üretilir', async () => {
    const ctx = await createTestContext();
    try {
      const owner = await registerAndGetSession(ctx.baseUrl, 'fotosuz@example.com', '');
      const longDescription = 'Çok uysal ve çağrıldığında hemen bakar. '.repeat(22);

      const createRes = await fetch(`${ctx.baseUrl}/api/pets`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: owner.cookie,
          'x-csrf-token': owner.csrfToken
        },
        body: JSON.stringify({
          _csrf: owner.csrfToken,
          name: 'Üzüm',
          species: 'Kedi',
          description: longDescription,
          showOwnerPhone: '0'
        })
      });
      assert.equal(createRes.status, 201);
      const { pet } = await createRes.json();
      assert.equal(pet.photo_path, null);

      const pdfRes = await fetch(`${ctx.baseUrl}/pets/${pet.id}/poster.pdf?inline=1`, {
        headers: { Cookie: owner.cookie }
      });
      assert.equal(pdfRes.status, 200);
      assert.equal(pdfRes.headers.get('content-type'), 'application/pdf');
      assert.match(pdfRes.headers.get('content-disposition') || '', /^inline;/);

      const pdfBuffer = Buffer.from(await pdfRes.arrayBuffer());
      assert.ok(pdfBuffer.length > 3000);

      const pdfRaw = pdfBuffer.toString('latin1');
      assert.match(pdfRaw, /\/MediaBox \[0 0 595\.28 841\.89\]/);
      assert.match(pdfRaw, /\/Type \/Pages[\s\S]*?\/Count 1\b/);

      // Fotoğraf olmadığında sayfa XObject kaynaklarında yalnızca QR görseli (/I1) yer almalı
      const xObjectRefs = pdfRaw.match(/\/I\d+\s+\d+\s+0\s+R\b/g) || [];
      assert.equal(xObjectRefs.length, 1);
    } finally {
      await ctx.cleanup();
    }
  });

  it('Güvenlik: Kimlik doğrulama (401), sahiplik/IDOR (403) ve photo_path rastgele dosya okuma engellenir', async () => {
    const ctx = await createTestContext();
    try {
      const ownerA = await registerAndGetSession(ctx.baseUrl, 'owner-a@example.com', '05321001010');
      const ownerB = await registerAndGetSession(ctx.baseUrl, 'owner-b@example.com', '05322002020');

      const createRes = await fetch(`${ctx.baseUrl}/api/pets`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: ownerA.cookie,
          'x-csrf-token': ownerA.csrfToken
        },
        body: JSON.stringify({
          _csrf: ownerA.csrfToken,
          name: 'Karabaş',
          species: 'Köpek'
        })
      });
      assert.equal(createRes.status, 201);
      const { pet } = await createRes.json();

      // 1. Oturumsuz erişim 401 ile reddedilir
      const unauthRes = await fetch(`${ctx.baseUrl}/pets/${pet.id}/poster.pdf`);
      assert.equal(unauthRes.status, 401);

      // 2. Başka bir kullanıcının (IDOR) PDF indirme denemesi 403 ile reddedilir
      const idorRes = await fetch(`${ctx.baseUrl}/pets/${pet.id}/poster.pdf`, {
        headers: { Cookie: ownerB.cookie }
      });
      assert.equal(idorRes.status, 403);

      // 3. Var olmayan hayvan ID'si 404 döner
      const notFoundRes = await fetch(`${ctx.baseUrl}/pets/99999/poster.pdf`, {
        headers: { Cookie: ownerA.cookie }
      });
      assert.equal(notFoundRes.status, 404);

      // 4. photo_path doğrulaması: sunucu içi rastgele dosya okuma (path traversal) kesinlikle engellenir
      const secretOutsideFile = path.join(ctx.tempDir, 'secret.png');
      const validPng = await QRCode.toBuffer('top-secret-outside-upload-dir', { type: 'png' });
      fs.writeFileSync(secretOutsideFile, validPng);

      const maliciousPaths = [
        '../../package.json',
        '/uploads/../secret.png',
        '/uploads/..%2Fsecret.png',
        '/uploads/..\\secret.png',
        secretOutsideFile,
        '/etc/passwd',
        'C:\\Windows\\win.ini'
      ];

      for (const badPath of maliciousPaths) {
        const buf = await resolveSafePetPhotoBuffer(badPath, ctx.config);
        assert.equal(buf, null, `Zararlı photo_path reddedilmelidir: ${badPath}`);
      }

      // Veritabanındaki photo_path bozulmuş/manipüle edilmiş olsa dahi PDF dış dosyayı okumaz ve çökmez
      ctx.db.prepare('UPDATE pets SET photo_path = ? WHERE id = ?').run('/uploads/../secret.png', pet.id);

      const safePdfRes = await fetch(`${ctx.baseUrl}/pets/${pet.id}/poster.pdf`, {
        headers: { Cookie: ownerA.cookie }
      });
      assert.equal(safePdfRes.status, 200);
      const safePdfRaw = Buffer.from(await safePdfRes.arrayBuffer()).toString('latin1');
      // Dış PNG okunmadığı için sayfa XObject kaynaklarında yalnızca QR görseli (/I1) yer almalı
      const xObjectRefs = safePdfRaw.match(/\/I\d+\s+\d+\s+0\s+R\b/g) || [];
      assert.equal(xObjectRefs.length, 1);
    } finally {
      await ctx.cleanup();
    }
  });
});
