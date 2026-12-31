import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { loadConfig } from '../src/config/env.js';
import { createApp } from '../src/app.js';
import { initializeDatabase, scanLogsRepo } from '../src/db/index.js';
import { createRateLimiter } from '../src/middleware/rateLimit.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.resolve(__dirname, '..', 'src', 'public');

function createTestContext(options = {}) {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'patinet-location-'));
  const dbPath = path.join(tempDir, 'test.db');
  const uploadDir = path.join(tempDir, 'uploads');
  const db = initializeDatabase(dbPath);
  const config = loadConfig({
    NODE_ENV: 'test',
    PORT: '0',
    BASE_URL: 'http://127.0.0.1:3000',
    SESSION_SECRET: 'test-session-secret-for-faz-8-123456',
    DB_PATH: dbPath,
    UPLOAD_DIR: uploadDir,
    MAX_UPLOAD_SIZE_MB: '2'
  });
  const authRateLimiter = createRateLimiter({
    windowMs: 60_000,
    maxAttempts: 50,
    message: 'Çok fazla deneme.'
  });
  const locationRateLimiter =
    options.locationRateLimiter ||
    createRateLimiter({
      windowMs: 60_000,
      maxAttempts: 20,
      message: 'Çok fazla konum paylaşım isteği gönderdiniz.'
    });
  const server = http.createServer(createApp(config, { db, authRateLimiter, locationRateLimiter }));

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
      name: 'Karamel',
      species: 'Köpek',
      breed: 'Terrier',
      ageText: '4 yaşında',
      description: 'Sarı tüylü, mavi tasmalı.',
      showOwnerPhone: '1',
      ...overrides
    })
  });
  assert.equal(res.status, 201);
  return res.json();
}

async function setPetStatus(baseUrl, session, petId, status, lostNote = null) {
  const res = await fetch(`${baseUrl}/pets/${petId}/status`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Cookie: session.cookie,
      'x-csrf-token': session.csrfToken
    },
    body: JSON.stringify({
      _csrf: session.csrfToken,
      status,
      lostNote
    })
  });
  assert.equal(res.status, 200);
  return res.json();
}

function createFakeElement(tag = 'div', props = {}) {
  const classes = new Set((props.className || '').split(/\s+/).filter(Boolean));
  const listeners = new Map();
  const el = {
    tagName: tag.toUpperCase(),
    id: props.id || '',
    dataset: { ...(props.dataset || {}) },
    value: props.value || '',
    textContent: props.textContent || '',
    disabled: Boolean(props.disabled),
    href: '',
    children: [],
    focused: false,
    scrolledIntoView: false,
    get className() {
      return Array.from(classes).join(' ');
    },
    set className(val) {
      classes.clear();
      for (const c of String(val || '').split(/\s+/).filter(Boolean)) {
        classes.add(c);
      }
    },
    classList: {
      add(c) {
        classes.add(c);
      },
      remove(c) {
        classes.delete(c);
      },
      contains(c) {
        return classes.has(c);
      }
    },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    dispatchEvent(type, eventObj = {}) {
      const fns = listeners.get(type) || [];
      for (const fn of fns) {
        fn(eventObj);
      }
    },
    appendChild(child) {
      this.children.push(child);
      return child;
    },
    focus() {
      this.focused = true;
    },
    scrollIntoView() {
      this.scrolledIntoView = true;
    },
    closest() {
      return null;
    }
  };
  return el;
}

describe('PatiNet FAZ 8 - Konum Tabanlı Bulma ve Harita Sistemi', () => {
  it('Senaryo 1: Geçerli konum gönderildiğinde scan_logs güncellenir, sahip haritasında ve kayıp filtresinde görünür', async () => {
    const ctx = await createTestContext();
    try {
      const session = await registerAndGetSession(ctx.baseUrl, 'sahip-harita@example.com', '05321110099');
      const { pet: lostPet, qrCode: lostQr } = await createPet(ctx.baseUrl, session, { name: 'Karamel' });
      const { pet: safePet, qrCode: safeQr } = await createPet(ctx.baseUrl, session, { name: 'Mırnav', species: 'Kedi' });

      await setPetStatus(ctx.baseUrl, session, lostPet.id, 'lost', 'Kadıköy Moda civarında kayboldu.');

      // Herkese açık QR profilini aç -> bilgilendirme ve isteğe bağlı konum kartı görünmeli
      const publicRes = await fetch(`${ctx.baseUrl}/p/${encodeURIComponent(lostQr.qr_token)}`);
      assert.equal(publicRes.status, 200);
      const publicHtml = await publicRes.text();
      assert.match(publicHtml, /Canlı GPS takibi değildir/);
      assert.match(publicHtml, /Neden konum izni isteniyor\?/);
      assert.match(publicHtml, /id="btn-share-location"/);
      assert.match(publicHtml, /id="btn-skip-location"/);
      assert.match(publicHtml, /\/location\.js/);

      const scanLogsBefore = scanLogsRepo.listByPetId(ctx.db, lostPet.id);
      assert.equal(scanLogsBefore.length, 1);
      assert.equal(scanLogsBefore[0].location_shared, 0);

      // Kayıp hayvan için konum paylaşımı gönder (mevcut scanLogId üzerine bağlanır)
      const locRes = await fetch(`${ctx.baseUrl}/p/${encodeURIComponent(lostQr.qr_token)}/location`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          scanLogId: scanLogsBefore[0].id,
          latitude: 40.9876543,
          longitude: 29.0283456,
          accuracyMeters: 24.46,
          finderNote: 'Moda parkında güvende, yanımda bekliyor.'
        })
      });
      assert.equal(locRes.status, 201);
      const locData = await locRes.json();
      assert.equal(locData.ok, true);
      assert.equal(locData.scanLogId, scanLogsBefore[0].id);

      // scan_logs güncellenmiş ve mükerrer kayıt oluşmamış olmalı
      const scanLogsAfter = scanLogsRepo.listByPetId(ctx.db, lostPet.id);
      assert.equal(scanLogsAfter.length, 1);
      assert.equal(scanLogsAfter[0].location_shared, 1);
      assert.equal(scanLogsAfter[0].latitude, 40.987654);
      assert.equal(scanLogsAfter[0].longitude, 29.028346);
      assert.equal(scanLogsAfter[0].accuracy_meters, 24.5);
      assert.equal(scanLogsAfter[0].finder_note, 'Moda parkında güvende, yanımda bekliyor.');

      // Güvende hayvan için de bir konum paylaş
      const safeLocRes = await fetch(`${ctx.baseUrl}/p/${encodeURIComponent(safeQr.qr_token)}/location`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          latitude: 41.0082,
          longitude: 28.9784,
          accuracyMeters: 120
        })
      });
      assert.equal(safeLocRes.status, 201);

      // Sahip API: Tüm konumlar
      const allMapRes = await fetch(`${ctx.baseUrl}/api/map/locations`, {
        headers: { Cookie: session.cookie }
      });
      assert.equal(allMapRes.status, 200);
      const allMapData = await allMapRes.json();
      assert.equal(allMapData.count, 2);
      assert.equal(allMapData.locations[0].verificationStatus, 'unverified_finder_report');

      // Sahip API: Yalnızca Kayıp Hayvanlar filtresi (FAZ 7 + FAZ 8 entegrasyonu)
      const lostOnlyRes = await fetch(`${ctx.baseUrl}/api/map/locations?status=lost`, {
        headers: { Cookie: session.cookie }
      });
      assert.equal(lostOnlyRes.status, 200);
      const lostOnlyData = await lostOnlyRes.json();
      assert.equal(lostOnlyData.count, 1);
      assert.equal(lostOnlyData.locations[0].petId, lostPet.id);
      assert.equal(lostOnlyData.locations[0].petStatus, 'lost');
      assert.equal(lostOnlyData.locations[0].petDetailUrl, `/pets/${lostPet.id}`);

      // Sahip Harita HTML sayfası ve Hayvan Detay Haritası Leaflet + OSM ile yüklenmeli
      const mapPageRes = await fetch(`${ctx.baseUrl}/map`, {
        headers: { Cookie: session.cookie }
      });
      assert.equal(mapPageRes.status, 200);
      const mapPageHtml = await mapPageRes.text();
      assert.match(mapPageHtml, /\/vendor\/leaflet\/leaflet\.css/);
      assert.match(mapPageHtml, /\/vendor\/leaflet\/leaflet\.js/);
      assert.match(mapPageHtml, /\/map\.js/);
      assert.match(mapPageHtml, /id="patinet-map"/);
      assert.match(mapPageHtml, /40\.987654/);
      assert.match(mapPageHtml, new RegExp(`/pets/${lostPet.id}`));
      assert.match(mapPageHtml, /name="viewport"/);

      const detailPageRes = await fetch(`${ctx.baseUrl}/pets/${lostPet.id}`, {
        headers: { Cookie: session.cookie }
      });
      assert.equal(detailPageRes.status, 200);
      const detailHtml = await detailPageRes.text();
      assert.match(detailHtml, /Tarama Konumları Haritası/);
      assert.match(detailHtml, /\/vendor\/leaflet\/leaflet\.js/);
      assert.match(detailHtml, /40\.987654/);
    } finally {
      await ctx.cleanup();
    }
  });

  it('Senaryo 2: Geçersiz koordinatlar, hatalı doğruluk, devre dışı QR ve aşırı istek (rate limit) reddedilir', async () => {
    const strictLimiter = createRateLimiter({
      windowMs: 60_000,
      maxAttempts: 4,
      message: 'Çok fazla konum isteği.'
    });
    const ctx = await createTestContext({ locationRateLimiter: strictLimiter });
    try {
      const session = await registerAndGetSession(ctx.baseUrl);
      const { pet, qrCode } = await createPet(ctx.baseUrl, session);

      const invalidPayloads = [
        { latitude: 999, longitude: 29 },
        { latitude: -91, longitude: 29 },
        { latitude: 41, longitude: 181 },
        { latitude: 'gecersiz', longitude: 29 },
        { latitude: null, longitude: 29 },
        { latitude: true, longitude: 29 },
        { latitude: 41, longitude: 29, accuracyMeters: -10 },
        { latitude: 41, longitude: 29, accuracyMeters: 999_999 },
        { latitude: 41, longitude: 29, finderNote: 'X'.repeat(301) }
      ];

      // Rate limiter'ı sıfırlayarak her doğrulama hatasının HTTP 400 döndüğünü test et
      for (const payload of invalidPayloads) {
        strictLimiter.reset();
        const res = await fetch(`${ctx.baseUrl}/p/${encodeURIComponent(qrCode.qr_token)}/location`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        assert.equal(res.status, 400, `Beklenen 400, payload=${JSON.stringify(payload)}`);
      }

      // Hiçbir geçersiz koordinat kaydedilmemiş olmalı
      assert.equal(scanLogsRepo.listLocatedByPetId(ctx.db, pet.id).length, 0);

      // Rate limit testi (4 istekten sonra 5. istek 429 dönmeli)
      strictLimiter.reset();
      for (let i = 0; i < 4; i++) {
        const res = await fetch(`${ctx.baseUrl}/p/${encodeURIComponent(qrCode.qr_token)}/location`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ latitude: 41.01, longitude: 28.97 })
        });
        assert.equal(res.status, 201);
      }
      const blockedRes = await fetch(`${ctx.baseUrl}/p/${encodeURIComponent(qrCode.qr_token)}/location`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ latitude: 41.01, longitude: 28.97 })
      });
      assert.equal(blockedRes.status, 429);
      assert.ok(blockedRes.headers.get('retry-after'));

      // Geçersiz QR token ve sıralı pet_id -> 404
      strictLimiter.reset();
      const seqRes = await fetch(`${ctx.baseUrl}/p/${pet.id}/location`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ latitude: 41.01, longitude: 28.97 })
      });
      assert.equal(seqRes.status, 404);
    } finally {
      await ctx.cleanup();
    }
  });

  it('Gizlilik ve Güvenlik: Yetkisiz kullanıcı özel konumlara erişemez, herkese açık profil konum sızdırmaz, XSS kaçışlanır', async () => {
    const ctx = await createTestContext();
    try {
      const ownerA = await registerAndGetSession(ctx.baseUrl, 'gizli-a@example.com', '05320001111');
      const ownerB = await registerAndGetSession(ctx.baseUrl, 'gizli-b@example.com', '05320002222');

      const { pet: petA, qrCode: qrA } = await createPet(ctx.baseUrl, ownerA, { name: 'PatiA' });
      const { pet: petB, qrCode: qrB } = await createPet(ctx.baseUrl, ownerB, { name: 'PatiB' });

      // Pet A için XSS içerikli not ile konum paylaş
      const xssNote = '<script>alert("loc-xss")</script>Park yanındayız';
      const locRes = await fetch(`${ctx.baseUrl}/p/${encodeURIComponent(qrA.qr_token)}/location`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          latitude: 39.92077,
          longitude: 32.85411,
          accuracyMeters: 15,
          finderNote: xssNote
        })
      });
      assert.equal(locRes.status, 201);
      const { scanLogId: petALogId } = await locRes.json();

      // Oturumsuz erişim reddedilmeli
      const unauthApi = await fetch(`${ctx.baseUrl}/api/map/locations`);
      assert.equal(unauthApi.status, 401);
      const unauthPetApi = await fetch(`${ctx.baseUrl}/api/pets/${petA.id}/locations`);
      assert.equal(unauthPetApi.status, 401);
      const unauthMapPage = await fetch(`${ctx.baseUrl}/map`, {
        headers: { Accept: 'text/html' },
        redirect: 'manual'
      });
      assert.equal(unauthMapPage.status, 302);
      assert.equal(unauthMapPage.headers.get('location'), '/login');

      // IDOR: Owner B, Owner A'nın hayvanının konum API'sine erişememeli
      const idorRes = await fetch(`${ctx.baseUrl}/api/pets/${petA.id}/locations`, {
        headers: { Cookie: ownerB.cookie }
      });
      assert.equal(idorRes.status, 403);

      // Owner B'nin kendi haritası Owner A'nın konumlarını asla içermemeli
      const ownerBMap = await fetch(`${ctx.baseUrl}/api/map/locations`, {
        headers: { Cookie: ownerB.cookie }
      });
      assert.equal(ownerBMap.status, 200);
      const ownerBData = await ownerBMap.json();
      assert.equal(ownerBData.count, 0);

      // Pet B'nin QR konum uç noktasına Pet A'nın scanLogId'si gönderilirse Pet A kaydı ezilmemeli
      await fetch(`${ctx.baseUrl}/p/${encodeURIComponent(qrB.qr_token)}/location`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          scanLogId: petALogId,
          latitude: 38.4237,
          longitude: 27.1428
        })
      });
      const petALogAfter = scanLogsRepo.findById(ctx.db, petALogId);
      assert.equal(petALogAfter.pet_id, petA.id);
      assert.equal(petALogAfter.latitude, 39.92077);

      // Herkese açık QR profili önceki tarama koordinatlarını, bulan notunu ve sahibinin e-postasını asla sızdırmamalı
      const publicAfterRes = await fetch(`${ctx.baseUrl}/p/${encodeURIComponent(qrA.qr_token)}`);
      assert.equal(publicAfterRes.status, 200);
      const publicAfterHtml = await publicAfterRes.text();
      assert.doesNotMatch(publicAfterHtml, /39\.92077/);
      assert.doesNotMatch(publicAfterHtml, /32\.85411/);
      assert.doesNotMatch(publicAfterHtml, /Park yanındayız/);
      assert.doesNotMatch(publicAfterHtml, /gizli-a@example\.com/);

      // Owner A'nın harita ve detay sayfalarında XSS notu güvenli biçimde kaçışlanmalı
      for (const pageUrl of ['/map', `/pets/${petA.id}`]) {
        const res = await fetch(`${ctx.baseUrl}${pageUrl}`, { headers: { Cookie: ownerA.cookie } });
        assert.equal(res.status, 200);
        const html = await res.text();
        assert.doesNotMatch(html, /<script>alert\("loc-xss"\)<\/script>/);
        assert.match(html, /&lt;script&gt;alert\(&quot;loc-xss&quot;\)&lt;\/script&gt;/);
      }
    } finally {
      await ctx.cleanup();
    }
  });

  it('Leaflet statik varlıkları ve OpenStreetMap CSP başlığı doğru sunulur', async () => {
    const ctx = await createTestContext();
    try {
      const checks = [
        { path: '/vendor/leaflet/leaflet.js', type: /application\/javascript/ },
        { path: '/vendor/leaflet/leaflet.css', type: /text\/css/ },
        { path: '/vendor/leaflet/images/marker-icon.png', type: /image\/png/ },
        { path: '/location.js', type: /application\/javascript/ },
        { path: '/map.js', type: /application\/javascript/ }
      ];

      for (const item of checks) {
        const res = await fetch(`${ctx.baseUrl}${item.path}`);
        assert.equal(res.status, 200, `${item.path} 200 dönmeli`);
        assert.match(res.headers.get('content-type'), item.type);
        const csp = res.headers.get('content-security-policy');
        assert.match(csp, /script-src 'self'/);
        assert.match(csp, /https:\/\/tile\.openstreetmap\.org/);
      }
    } finally {
      await ctx.cleanup();
    }
  });

  it('Senaryo 3 (İstemci Geolocation): İzin verilince konum gönderilir, reddedilince veya hata olunca alternatif iletişim çalışır', async () => {
    const scriptSource = fs.readFileSync(path.join(PUBLIC_DIR, 'location.js'), 'utf8');

    function runLocationScript({ geolocationBehavior, fetchImpl }) {
      const card = createFakeElement('section', {
        id: 'location-share-card',
        dataset: { qrToken: 'tok_abc123', scanLogId: '42' }
      });
      const shareBtn = createFakeElement('button', { id: 'btn-share-location' });
      const skipBtn = createFakeElement('button', { id: 'btn-skip-location' });
      const noteInput = createFakeElement('textarea', { id: 'finderNote', value: 'Kapı önündeyiz' });
      const feedbackBox = createFakeElement('div', { id: 'location-feedback', className: 'alert hidden' });
      const contactSection = createFakeElement('div', { id: 'public-contact-section' });

      const byId = new Map([
        ['location-share-card', card],
        ['btn-share-location', shareBtn],
        ['btn-skip-location', skipBtn],
        ['finderNote', noteInput],
        ['location-feedback', feedbackBox],
        ['public-contact-section', contactSection]
      ]);

      let geoCallCount = 0;
      const sandbox = {
        document: {
          getElementById: (id) => byId.get(id) || null
        },
        navigator:
          geolocationBehavior === null
            ? {}
            : {
                geolocation: {
                  getCurrentPosition(success, error, opts) {
                    geoCallCount += 1;
                    geolocationBehavior(success, error, opts);
                  }
                }
              },
        fetch: fetchImpl || (async () => ({ ok: true, json: async () => ({ ok: true, accuracyLabel: '±18 m' }) })),
        encodeURIComponent
      };

      vm.runInNewContext(scriptSource, sandbox);
      return {
        shareBtn,
        skipBtn,
        noteInput,
        feedbackBox,
        contactSection,
        getGeoCallCount: () => geoCallCount
      };
    }

    // 1. Sayfa yüklenince otomatik konum istenmemeli
    let postedBody = null;
    const grantedEnv = runLocationScript({
      geolocationBehavior: (success) => {
        success({ coords: { latitude: 41.02, longitude: 29.01, accuracy: 18 } });
      },
      fetchImpl: async (url, opts) => {
        assert.equal(url, '/p/tok_abc123/location');
        postedBody = JSON.parse(opts.body);
        return { ok: true, json: async () => ({ ok: true, accuracyLabel: 'Yüksek doğruluk (±18 m)' }) };
      }
    });
    assert.equal(grantedEnv.getGeoCallCount(), 0, 'İzin istemeden otomatik konum çekilmemeli');

    // Kullanıcı tıklayınca konum alınmalı ve gönderilmeli
    grantedEnv.shareBtn.dispatchEvent('click');
    await new Promise((r) => setImmediate(r));
    assert.equal(grantedEnv.getGeoCallCount(), 1);
    assert.equal(postedBody.latitude, 41.02);
    assert.equal(postedBody.longitude, 29.01);
    assert.equal(postedBody.scanLogId, 42);
    assert.equal(postedBody.finderNote, 'Kapı önündeyiz');
    assert.match(grantedEnv.feedbackBox.textContent, /iletildi/);
    assert.match(grantedEnv.feedbackBox.className, /alert-success/);

    // 2. Konum izni reddedildiğinde (code: 1) alternatif iletişim öne çıkmalı, hata fırlatmamalı
    const deniedEnv = runLocationScript({
      geolocationBehavior: (_success, error) => {
        error({ code: 1 });
      }
    });
    deniedEnv.shareBtn.dispatchEvent('click');
    assert.equal(deniedEnv.shareBtn.disabled, false);
    assert.match(deniedEnv.feedbackBox.textContent, /Konum izni reddedildi/);
    assert.equal(deniedEnv.contactSection.classList.contains('public-contact-highlight'), true);
    assert.equal(deniedEnv.contactSection.focused, true);

    // 3. Zaman aşımı (code: 3) hata yönetimi
    const timeoutEnv = runLocationScript({
      geolocationBehavior: (_success, error) => {
        error({ code: 3 });
      }
    });
    timeoutEnv.shareBtn.dispatchEvent('click');
    assert.match(timeoutEnv.feedbackBox.textContent, /zaman aşımına uğradı/);
    assert.equal(timeoutEnv.contactSection.classList.contains('public-contact-highlight'), true);

    // 4. Konum paylaşmadan iletişime geç butonu Geolocation'ı hiç çağırmamalı
    const skipEnv = runLocationScript({
      geolocationBehavior: () => {
        throw new Error('Geolocation çağrılmamalıydı');
      }
    });
    skipEnv.skipBtn.dispatchEvent('click');
    assert.equal(skipEnv.getGeoCallCount(), 0);
    assert.equal(skipEnv.contactSection.classList.contains('public-contact-highlight'), true);
  });

  it('İstemci Harita (Leaflet/OSM): İşaretçiler, yakınlaştırma, hata yönetimi ve mevcut konum kontrolü çalışır', async () => {
    const mapSource = fs.readFileSync(path.join(PUBLIC_DIR, 'map.js'), 'utf8');

    function runMapScript({ withLeaflet = true, locations = [], triggerTileError = false, geoBehavior = null }) {
      const mapEl = createFakeElement('div', {
        id: 'patinet-map',
        dataset: { endpoint: '/api/map/locations', mode: 'owner-overview' }
      });
      const loadingEl = createFakeElement('div', { id: 'map-loading' });
      const errorEl = createFakeElement('div', { id: 'map-error', className: 'alert alert-error hidden' });
      const geoFeedbackEl = createFakeElement('div', { id: 'map-geo-feedback', className: 'alert hidden' });
      const myLocBtn = createFakeElement('button', { id: 'btn-show-my-location' });

      const byId = new Map([
        ['patinet-map', mapEl],
        ['map-loading', loadingEl],
        ['map-error', errorEl],
        ['map-geo-feedback', geoFeedbackEl],
        ['btn-show-my-location', myLocBtn]
      ]);

      const addedMarkers = [];
      const addedCircles = [];
      let tileUrlUsed = null;
      let zoomControlEnabled = false;
      let fitBoundsCalled = false;

      const fakeL = withLeaflet
        ? {
            Icon: { Default: { imagePath: '' } },
            map(_el, opts) {
              zoomControlEnabled = Boolean(opts && opts.zoomControl);
              return {
                setView() {
                  return this;
                },
                fitBounds() {
                  fitBoundsCalled = true;
                  return this;
                },
                getZoom() {
                  return 14;
                }
              };
            },
            tileLayer(url) {
              tileUrlUsed = url;
              const handlers = {};
              return {
                on(evt, fn) {
                  handlers[evt] = fn;
                  return this;
                },
                addTo() {
                  if (triggerTileError && handlers.tileerror) {
                    handlers.tileerror();
                  }
                  return this;
                }
              };
            },
            divIcon(opts) {
              return opts;
            },
            marker(latLng, opts) {
              const record = { latLng, opts, popupNode: null, removed: false, opened: false };
              addedMarkers.push(record);
              return {
                addTo() {
                  return this;
                },
                bindPopup(node) {
                  record.popupNode = node;
                  return this;
                },
                openPopup() {
                  record.opened = true;
                  return this;
                },
                remove() {
                  record.removed = true;
                }
              };
            },
            circle(latLng, opts) {
              addedCircles.push({ latLng, opts });
              return {
                addTo() {
                  return this;
                },
                remove() {}
              };
            }
          }
        : undefined;

      const docListeners = [];
      const sandbox = {
        window: {},
        document: {
          getElementById: (id) => byId.get(id) || null,
          createElement: (tag) => createFakeElement(tag),
          addEventListener: (_evt, fn) => docListeners.push(fn)
        },
        navigator: geoBehavior
          ? { geolocation: { getCurrentPosition: geoBehavior } }
          : {},
        fetch: async () => ({
          ok: true,
          json: async () => ({ locations })
        })
      };
      if (fakeL) {
        sandbox.window.L = fakeL;
      }

      vm.runInNewContext(mapSource, sandbox);
      return {
        loadingEl,
        errorEl,
        geoFeedbackEl,
        myLocBtn,
        addedMarkers,
        addedCircles,
        getTileUrl: () => tileUrlUsed,
        isZoomEnabled: () => zoomControlEnabled,
        isFitBoundsCalled: () => fitBoundsCalled
      };
    }

    // 1. Harita doğru yüklenir, OSM katmanı ve işaretçiler eklenir
    const okEnv = runMapScript({
      withLeaflet: true,
      locations: [
        {
          id: 1,
          petId: 10,
          petName: 'Karamel',
          petStatus: 'lost',
          petDetailUrl: '/pets/10',
          latitude: 40.98,
          longitude: 29.02,
          accuracyMeters: 25,
          accuracyLabel: 'Yüksek doğruluk (±25 m)',
          scannedAtFormatted: '31 Aralık 2026',
          finderNote: 'Parkta'
        },
        {
          id: 2,
          petId: 11,
          petName: 'Mırnav',
          petStatus: 'safe',
          petDetailUrl: '/pets/11',
          latitude: 41.01,
          longitude: 28.98,
          accuracyMeters: 80,
          accuracyLabel: 'Orta doğruluk (±80 m)',
          scannedAtFormatted: '31 Aralık 2026',
          finderNote: null
        }
      ],
      geoBehavior: (success) => {
        success({ coords: { latitude: 41.0, longitude: 29.0, accuracy: 30 } });
      }
    });
    await new Promise((r) => setImmediate(r));
    assert.equal(okEnv.isZoomEnabled(), true);
    assert.match(okEnv.getTileUrl(), /tile\.openstreetmap\.org/);
    assert.equal(okEnv.addedMarkers.length, 2);
    assert.equal(okEnv.addedCircles.length, 2);
    assert.equal(okEnv.isFitBoundsCalled(), true);
    assert.equal(okEnv.loadingEl.classList.contains('hidden'), true);
    assert.equal(okEnv.errorEl.classList.contains('hidden'), true);

    // Kullanıcının mevcut konumu isteğe bağlı butonla haritada gösterilebilmeli
    okEnv.myLocBtn.dispatchEvent('click');
    assert.equal(okEnv.addedMarkers.length, 3);
    assert.match(okEnv.geoFeedbackEl.textContent, /haritada işaretlendi/);

    // 2. Leaflet yüklenemezse uygun hata gösterilmeli
    const noLeafletEnv = runMapScript({ withLeaflet: false });
    assert.equal(noLeafletEnv.errorEl.classList.contains('hidden'), false);
    assert.match(noLeafletEnv.errorEl.textContent, /Harita bileşeni yüklenemedi/);

    // 3. OSM tile hatasında uygun uyarı gösterilmeli
    const tileErrEnv = runMapScript({ withLeaflet: true, triggerTileError: true });
    assert.equal(tileErrEnv.errorEl.classList.contains('hidden'), false);
    assert.match(tileErrEnv.errorEl.textContent, /OpenStreetMap/);
  });
});
