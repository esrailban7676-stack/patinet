import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadConfig } from '../src/config/env.js';
import { createApp } from '../src/app.js';
import { emergencyContactsRepo, initializeDatabase } from '../src/db/index.js';
import { createRateLimiter } from '../src/middleware/rateLimit.js';
import { buildSafeTelHref, normalizePhoneNumber } from '../src/services/contacts.js';
import { renderPublicPetProfilePage } from '../src/views/qrPages.js';

function createTestContext() {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'patinet-contacts-'));
  const dbPath = path.join(tempDir, 'test.db');
  const uploadDir = path.join(tempDir, 'uploads');
  const db = initializeDatabase(dbPath);
  const config = loadConfig({
    NODE_ENV: 'test',
    PORT: '0',
    BASE_URL: 'http://127.0.0.1:3000',
    SESSION_SECRET: 'test-session-secret-for-faz-10-123456',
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

async function registerAndGetSession(
  baseUrl,
  email = 'sahip@example.com',
  phone = '0532 100 20 30'
) {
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
      name: 'Zeytin',
      species: 'Kedi',
      breed: 'Tekir',
      ageText: '3 yaşında',
      description: 'Yeşil gözlü, mavi tasmalı.',
      showOwnerPhone: '1',
      ...overrides
    })
  });
  assert.equal(res.status, 201);
  return res.json();
}

describe('PatiNet FAZ 10 - Acil Durum Kişileri ve İletişim Sistemi', () => {
  it('Çoklu acil durum kişisi ve veteriner CRUD işlemleri, yönetim paneli ve QR tel: butonları çalışır', async () => {
    const ctx = await createTestContext();
    try {
      const session = await registerAndGetSession(ctx.baseUrl, 'coklu@example.com', '+90 (532) 111-22-33');
      const { pet, qrCode } = await createPet(ctx.baseUrl, session);

      // 1. İki farklı acil durum kişisi ve bir veteriner ekle
      const c1Res = await fetch(`${ctx.baseUrl}/api/pets/${pet.id}/contacts`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: session.cookie,
          'x-csrf-token': session.csrfToken
        },
        body: JSON.stringify({
          _csrf: session.csrfToken,
          contactType: 'emergency',
          name: 'Ayşe Yılmaz',
          phone: '0533 222 33 44',
          clinicOrNote: 'Kardeşi - Ev yedek anahtarı mevcut',
          isPublicOnQr: true
        })
      });
      assert.equal(c1Res.status, 201);
      const { contact: c1 } = await c1Res.json();
      assert.equal(c1.contactType, 'emergency');
      assert.equal(c1.telHref, 'tel:05332223344');
      assert.equal(c1.isPublicOnQr, true);

      const c2Res = await fetch(`${ctx.baseUrl}/api/pets/${pet.id}/contacts`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: session.cookie,
          'x-csrf-token': session.csrfToken
        },
        body: JSON.stringify({
          _csrf: session.csrfToken,
          contactType: 'emergency',
          name: 'Murat Demir',
          phone: '+90 544 555 66 77',
          clinicOrNote: 'Komşusu',
          isPublicOnQr: true
        })
      });
      assert.equal(c2Res.status, 201);
      const { contact: c2 } = await c2Res.json();
      assert.equal(c2.telHref, 'tel:+905445556677');

      const vetRes = await fetch(`${ctx.baseUrl}/api/pets/${pet.id}/contacts`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: session.cookie,
          'x-csrf-token': session.csrfToken
        },
        body: JSON.stringify({
          _csrf: session.csrfToken,
          contactType: 'vet',
          name: 'Dr. Selin Kaya',
          phone: '0216 444 55 66',
          clinicOrNote: 'Moda Pati Veteriner Kliniği (7/24 Açık)',
          isPublicOnQr: true
        })
      });
      assert.equal(vetRes.status, 201);
      const { contact: vet } = await vetRes.json();
      assert.equal(vet.contactType, 'vet');
      assert.equal(vet.telHref, 'tel:02164445566');

      // 2. Listeleme uç noktası 3 kaydı döndürür
      const listRes = await fetch(`${ctx.baseUrl}/api/pets/${pet.id}/contacts`, {
        headers: { Cookie: session.cookie }
      });
      assert.equal(listRes.status, 200);
      const listData = await listRes.json();
      assert.equal(listData.contacts.length, 3);
      assert.equal(listData.showOwnerPhone, true);

      // 3. Kişi güncelleme (PUT) çalışır
      const updateRes = await fetch(`${ctx.baseUrl}/api/pets/${pet.id}/contacts/${c2.id}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Cookie: session.cookie,
          'x-csrf-token': session.csrfToken
        },
        body: JSON.stringify({
          _csrf: session.csrfToken,
          contactType: 'emergency',
          name: 'Murat Demir (Güncel)',
          phone: '+90 544 999 88 77',
          clinicOrNote: 'Üst kat komşusu',
          isPublicOnQr: true
        })
      });
      assert.equal(updateRes.status, 200);
      const updatedBody = await updateRes.json();
      assert.equal(updatedBody.contact.name, 'Murat Demir (Güncel)');
      assert.equal(updatedBody.contact.telHref, 'tel:+905449998877');

      // 4. Yönetim paneli detay sayfasında tüm kişiler ve yönetim formu görünür
      const detailRes = await fetch(`${ctx.baseUrl}/pets/${pet.id}`, {
        headers: { Cookie: session.cookie }
      });
      assert.equal(detailRes.status, 200);
      const detailHtml = await detailRes.text();
      assert.match(detailHtml, /Acil Durum Kişileri, Veteriner ve İletişim Gizliliği/);
      assert.match(detailHtml, /Ayşe Yılmaz/);
      assert.match(detailHtml, /Murat Demir \(Güncel\)/);
      assert.match(detailHtml, /Dr\. Selin Kaya/);
      assert.match(detailHtml, /Moda Pati Veteriner Kliniği/);
      assert.match(detailHtml, /id="contact-form"/);

      // 5. Herkese açık QR profilinde temiz tel: bağlantılarıyla tüm izinli iletişim butonları yer alır
      const qrRes = await fetch(`${ctx.baseUrl}/p/${encodeURIComponent(qrCode.qr_token)}`);
      assert.equal(qrRes.status, 200);
      const qrHtml = await qrRes.text();
      assert.match(qrHtml, /href="tel:\+905321112233"/);
      assert.match(qrHtml, /href="tel:05332223344"/);
      assert.match(qrHtml, /href="tel:\+905449998877"/);
      assert.match(qrHtml, /href="tel:02164445566"/);
      assert.match(qrHtml, /🆘 Acil Durum Kişileri/);
      assert.match(qrHtml, /🩺 Veteriner Bilgisi/);

      // 6. Kişi silme (DELETE) çalışır ve QR profilinden kaldırılır
      const delRes = await fetch(`${ctx.baseUrl}/api/pets/${pet.id}/contacts/${c1.id}`, {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          Cookie: session.cookie,
          'x-csrf-token': session.csrfToken
        },
        body: JSON.stringify({ _csrf: session.csrfToken })
      });
      assert.equal(delRes.status, 200);

      const qrAfterDel = await (await fetch(`${ctx.baseUrl}/p/${encodeURIComponent(qrCode.qr_token)}`)).text();
      assert.doesNotMatch(qrAfterDel, /Ayşe Yılmaz/);
      assert.doesNotMatch(qrAfterDel, /05332223344/);
      assert.match(qrAfterDel, /Murat Demir \(Güncel\)/);
      assert.match(qrAfterDel, /Dr\. Selin Kaya/);
    } finally {
      await ctx.cleanup();
    }
  });

  it('Senaryo 1: Gizli işaretlenen (is_public_on_qr = 0 ve show_owner_phone = 0) kişiler QR profil HTML ve JSON çıktısında kesinlikle yer almaz', async () => {
    const ctx = await createTestContext();
    try {
      const session = await registerAndGetSession(ctx.baseUrl, 'gizlilik@example.com', '0532 777 88 99');
      const { pet, qrCode } = await createPet(ctx.baseUrl, session, { showOwnerPhone: '1' });

      // Gizli acil kişi (is_public_on_qr = 0)
      const hiddenEmergencyRes = await fetch(`${ctx.baseUrl}/api/pets/${pet.id}/contacts`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: session.cookie,
          'x-csrf-token': session.csrfToken
        },
        body: JSON.stringify({
          _csrf: session.csrfToken,
          contactType: 'emergency',
          name: 'Gizli Yedek Kişi',
          phone: '0535 911 22 33',
          clinicOrNote: 'Çok özel dahili not',
          isPublicOnQr: 0
        })
      });
      assert.equal(hiddenEmergencyRes.status, 201);
      const { contact: hiddenEmergency } = await hiddenEmergencyRes.json();
      assert.equal(hiddenEmergency.isPublicOnQr, false);

      // Gizli veteriner (başta açık ekleyip sonra PATCH ile gizliye çekelim)
      const vetRes = await fetch(`${ctx.baseUrl}/api/pets/${pet.id}/contacts`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: session.cookie,
          'x-csrf-token': session.csrfToken
        },
        body: JSON.stringify({
          _csrf: session.csrfToken,
          contactType: 'vet',
          name: 'Gizli Özel Veteriner',
          phone: '0212 888 77 66',
          clinicOrNote: 'Özel Klinik Kaydı',
          isPublicOnQr: 1
        })
      });
      assert.equal(vetRes.status, 201);
      const { contact: hiddenVet } = await vetRes.json();

      const toggleVetHide = await fetch(`${ctx.baseUrl}/api/pets/${pet.id}/contacts/${hiddenVet.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Cookie: session.cookie,
          'x-csrf-token': session.csrfToken
        },
        body: JSON.stringify({
          _csrf: session.csrfToken,
          isPublicOnQr: false
        })
      });
      assert.equal(toggleVetHide.status, 200);
      assert.equal((await toggleVetHide.json()).contact.isPublicOnQr, false);

      // Açık acil kişi (is_public_on_qr = 1)
      const publicContactRes = await fetch(`${ctx.baseUrl}/api/pets/${pet.id}/contacts`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: session.cookie,
          'x-csrf-token': session.csrfToken
        },
        body: JSON.stringify({
          _csrf: session.csrfToken,
          contactType: 'emergency',
          name: 'Açık İletişim Kişisi',
          phone: '0542 333 44 55',
          clinicOrNote: '7/24 aranabilir',
          isPublicOnQr: 1
        })
      });
      assert.equal(publicContactRes.status, 201);
      const { contact: publicContact } = await publicContactRes.json();

      // Sahibin kendi telefonunu da gizle (show_owner_phone = 0)
      const hideOwnerPhoneRes = await fetch(`${ctx.baseUrl}/api/pets/${pet.id}/privacy`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Cookie: session.cookie,
          'x-csrf-token': session.csrfToken
        },
        body: JSON.stringify({
          _csrf: session.csrfToken,
          showOwnerPhone: false
        })
      });
      assert.equal(hideOwnerPhoneRes.status, 200);
      assert.equal((await hideOwnerPhoneRes.json()).showOwnerPhone, false);

      // A) QR Profil HTML Çıktısı Kontrolü
      const htmlRes = await fetch(`${ctx.baseUrl}/p/${encodeURIComponent(qrCode.qr_token)}`);
      assert.equal(htmlRes.status, 200);
      const html = await htmlRes.text();

      // Açık kişi görünmeli
      assert.match(html, /Açık İletişim Kişisi/);
      assert.match(html, /0542 333 44 55/);
      assert.match(html, /href="tel:05423334455"/);

      // Gizli kişiler ve gizli sahip telefonu HTML'de KESİNLİKLE yer almamalı
      assert.doesNotMatch(html, /Gizli Yedek Kişi/);
      assert.doesNotMatch(html, /0535 911 22 33/);
      assert.doesNotMatch(html, /05359112233/);
      assert.doesNotMatch(html, /Çok özel dahili not/);
      assert.doesNotMatch(html, /Gizli Özel Veteriner/);
      assert.doesNotMatch(html, /0212 888 77 66/);
      assert.doesNotMatch(html, /02128887766/);
      assert.doesNotMatch(html, /Özel Klinik Kaydı/);
      assert.doesNotMatch(html, /0532 777 88 99/);
      assert.doesNotMatch(html, /05327778899/);
      assert.doesNotMatch(html, /gizlilik@example\.com/);

      // B) QR Profil JSON Çıktısı Kontrolü (/api/p/:qrToken ve Accept: application/json)
      for (const reqInfo of [
        { url: `${ctx.baseUrl}/api/p/${encodeURIComponent(qrCode.qr_token)}`, headers: {} },
        {
          url: `${ctx.baseUrl}/p/${encodeURIComponent(qrCode.qr_token)}`,
          headers: { Accept: 'application/json' }
        }
      ]) {
        const jsonRes = await fetch(reqInfo.url, { headers: reqInfo.headers });
        assert.equal(jsonRes.status, 200);
        const rawJsonText = await jsonRes.text();
        const payload = JSON.parse(rawJsonText);

        assert.equal(payload.contacts.ownerPhone, null);
        assert.equal(payload.contacts.ownerTelHref, null);
        assert.equal(payload.contacts.emergencyContacts.length, 1);
        assert.equal(payload.contacts.emergencyContacts[0].name, 'Açık İletişim Kişisi');
        assert.equal(payload.contacts.vetContacts.length, 0);

        // Ham JSON metninde gizli verilerin hiçbiri sızmamalı
        assert.equal(rawJsonText.includes('Gizli Yedek Kişi'), false);
        assert.equal(rawJsonText.includes('0535'), false);
        assert.equal(rawJsonText.includes('Gizli Özel Veteriner'), false);
        assert.equal(rawJsonText.includes('0212'), false);
        assert.equal(rawJsonText.includes('0532'), false);
        assert.equal(rawJsonText.includes('gizlilik@example.com'), false);
      }

      // C) Açık olan son kişiyi de gizlediğimizde QR profili tüm telefonları gizler ve sakin gizlilik mesajı gösterir
      await fetch(`${ctx.baseUrl}/api/pets/${pet.id}/contacts/${publicContact.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Cookie: session.cookie,
          'x-csrf-token': session.csrfToken
        },
        body: JSON.stringify({ _csrf: session.csrfToken, isPublicOnQr: 0 })
      });

      const allHiddenHtml = await (
        await fetch(`${ctx.baseUrl}/p/${encodeURIComponent(qrCode.qr_token)}`)
      ).text();
      assert.doesNotMatch(allHiddenHtml, /href="tel:/);
      assert.match(allHiddenHtml, /paylaşmamayı tercih etmiştir/);

      // D) Buna karşın sahip kendi yönetim panelinde 3 kaydın tamamını görmeye devam eder
      const ownerContactsRes = await fetch(`${ctx.baseUrl}/api/pets/${pet.id}/contacts`, {
        headers: { Cookie: session.cookie }
      });
      assert.equal(ownerContactsRes.status, 200);
      assert.equal((await ownerContactsRes.json()).contacts.length, 3);
    } finally {
      await ctx.cleanup();
    }
  });

  it('Senaryo 2: Başka bir kullanıcının acil kişisini silme, düzenleme, listeleme ve ekleme (IDOR) istekleri reddedilir', async () => {
    const ctx = await createTestContext();
    try {
      const ownerA = await registerAndGetSession(ctx.baseUrl, 'sahip-a@example.com', '0532 101 01 01');
      const ownerB = await registerAndGetSession(ctx.baseUrl, 'sahip-b@example.com', '0532 202 02 02');

      const { pet: petA } = await createPet(ctx.baseUrl, ownerA, { name: 'PatiA' });
      const { pet: petB } = await createPet(ctx.baseUrl, ownerB, { name: 'PatiB' });

      const createContactRes = await fetch(`${ctx.baseUrl}/api/pets/${petA.id}/contacts`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: ownerA.cookie,
          'x-csrf-token': ownerA.csrfToken
        },
        body: JSON.stringify({
          _csrf: ownerA.csrfToken,
          contactType: 'emergency',
          name: 'Sahip A Yakını',
          phone: '0532 303 03 03',
          isPublicOnQr: 1
        })
      });
      assert.equal(createContactRes.status, 201);
      const { contact: contactA } = await createContactRes.json();

      // 1. Oturumsuz silme isteği -> 401
      const unauthDel = await fetch(`${ctx.baseUrl}/api/pets/${petA.id}/contacts/${contactA.id}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({})
      });
      assert.equal(unauthDel.status, 401);

      // 2. CSRF olmadan silme isteği -> 403
      const noCsrfDel = await fetch(`${ctx.baseUrl}/api/pets/${petA.id}/contacts/${contactA.id}`, {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          Cookie: ownerA.cookie
        },
        body: JSON.stringify({})
      });
      assert.equal(noCsrfDel.status, 403);

      // 3. Kullanıcı B -> Kullanıcı A'nın petA üzerinden kişisini silme denemesi -> 403
      const idorDel1 = await fetch(`${ctx.baseUrl}/api/pets/${petA.id}/contacts/${contactA.id}`, {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          Cookie: ownerB.cookie,
          'x-csrf-token': ownerB.csrfToken
        },
        body: JSON.stringify({ _csrf: ownerB.csrfToken })
      });
      assert.equal(idorDel1.status, 403);

      // 4. Kullanıcı B -> Kendi petB ID'sini verip contactA ID'sini silme denemesi (çapraz IDOR) -> 403
      const idorDel2 = await fetch(`${ctx.baseUrl}/api/pets/${petB.id}/contacts/${contactA.id}`, {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          Cookie: ownerB.cookie,
          'x-csrf-token': ownerB.csrfToken
        },
        body: JSON.stringify({ _csrf: ownerB.csrfToken })
      });
      assert.equal(idorDel2.status, 403);

      // 5. Kullanıcı B -> Doğrudan /api/contacts/:id üzerinden silme ve güncelleme denemesi -> 403
      const idorDel3 = await fetch(`${ctx.baseUrl}/api/contacts/${contactA.id}`, {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          Cookie: ownerB.cookie,
          'x-csrf-token': ownerB.csrfToken
        },
        body: JSON.stringify({ _csrf: ownerB.csrfToken })
      });
      assert.equal(idorDel3.status, 403);

      const idorPatch = await fetch(`${ctx.baseUrl}/api/pets/${petA.id}/contacts/${contactA.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Cookie: ownerB.cookie,
          'x-csrf-token': ownerB.csrfToken
        },
        body: JSON.stringify({ _csrf: ownerB.csrfToken, phone: '0599 999 99 99' })
      });
      assert.equal(idorPatch.status, 403);

      // 6. Kullanıcı B -> Kullanıcı A'nın kişilerini listeleme, ekleme ve gizlilik ayarı değiştirme -> 403
      const idorList = await fetch(`${ctx.baseUrl}/api/pets/${petA.id}/contacts`, {
        headers: { Cookie: ownerB.cookie }
      });
      assert.equal(idorList.status, 403);

      const idorCreate = await fetch(`${ctx.baseUrl}/api/pets/${petA.id}/contacts`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: ownerB.cookie,
          'x-csrf-token': ownerB.csrfToken
        },
        body: JSON.stringify({
          _csrf: ownerB.csrfToken,
          contactType: 'vet',
          name: 'Sahte Veteriner',
          phone: '0532 000 00 00'
        })
      });
      assert.equal(idorCreate.status, 403);

      const idorPrivacy = await fetch(`${ctx.baseUrl}/api/pets/${petA.id}/privacy`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Cookie: ownerB.cookie,
          'x-csrf-token': ownerB.csrfToken
        },
        body: JSON.stringify({ _csrf: ownerB.csrfToken, showOwnerPhone: false })
      });
      assert.equal(idorPrivacy.status, 403);

      // Veritabanında kayıt değişmeden durmalı
      const untouched = emergencyContactsRepo.findById(ctx.db, contactA.id);
      assert.ok(untouched);
      assert.equal(untouched.name, 'Sahip A Yakını');
      assert.equal(untouched.phone, '0532 303 03 03');
    } finally {
      await ctx.cleanup();
    }
  });

  it('Güvenlik: Telefon alanlarında javascript: protokol enjeksiyonu engellenir ve XSS metinleri kaçışlanır', async () => {
    const ctx = await createTestContext();
    try {
      const session = await registerAndGetSession(ctx.baseUrl, 'sec-faz10@example.com', '0532 123 45 67');
      const { pet, qrCode } = await createPet(ctx.baseUrl, session);

      const maliciousPhones = [
        'javascript:alert(1)',
        'JAVASCRIPT:alert(document.cookie)',
        'javascript:alert(1)//05321234567',
        'data:text/html,<script>alert(1)</script>',
        'vbscript:msgbox(1)',
        'tel:javascript:alert(1)',
        '<script>05321234567</script>',
        '0532" onclick="alert(1)',
        '12345', // çok kısa
        '0532+1234567' // ortada + işareti
      ];

      for (const badPhone of maliciousPhones) {
        assert.equal(buildSafeTelHref(badPhone), null, `buildSafeTelHref null dönmeli: ${badPhone}`);
        assert.throws(() => normalizePhoneNumber(badPhone));

        const res = await fetch(`${ctx.baseUrl}/api/pets/${pet.id}/contacts`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Cookie: session.cookie,
            'x-csrf-token': session.csrfToken
          },
          body: JSON.stringify({
            _csrf: session.csrfToken,
            contactType: 'emergency',
            name: 'Test Kişi',
            phone: badPhone
          })
        });
        assert.equal(res.status, 400, `API 400 dönmeli: ${badPhone}`);
      }

      // Kullanıcı profil telefonunda da javascript: enjeksiyonu reddedilmeli
      const badProfileRes = await fetch(`${ctx.baseUrl}/api/profile`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Cookie: session.cookie,
          'x-csrf-token': session.csrfToken
        },
        body: JSON.stringify({
          _csrf: session.csrfToken,
          fullName: 'Test Sahip',
          phone: 'javascript:alert(1)//05321112233'
        })
      });
      assert.equal(badProfileRes.status, 400);

      // Savunma derinliği: Şablona doğrudan bozuk/zararlı telefon geçilse bile href="javascript:..." üretilmez
      const renderedDefenseHtml = renderPublicPetProfilePage({
        pet: { ...pet, show_owner_phone: 1 },
        ownerPhone: 'javascript:alert(1)//05329998877',
        emergencyContacts: [
          {
            name: 'Zararlı Kişi',
            phone: 'javascript:alert(2)//05329998877',
            is_public_on_qr: 1
          }
        ]
      });
      assert.doesNotMatch(renderedDefenseHtml, /javascript:/i);
      assert.doesNotMatch(renderedDefenseHtml, /href="tel:/i);

      // Ad ve klinik/not alanlarında XSS kaçışlama kontrolü
      const xssContactRes = await fetch(`${ctx.baseUrl}/api/pets/${pet.id}/contacts`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Cookie: session.cookie,
          'x-csrf-token': session.csrfToken
        },
        body: JSON.stringify({
          _csrf: session.csrfToken,
          contactType: 'vet',
          name: '<script>alert("vet-xss")</script>Dr. Can',
          phone: '+90 216 555 44 33',
          clinicOrNote: '<img src=x onerror=alert("note-xss")>Pati Kliniği',
          isPublicOnQr: 1
        })
      });
      assert.equal(xssContactRes.status, 201);

      for (const target of [
        { url: `/p/${encodeURIComponent(qrCode.qr_token)}`, headers: {} },
        { url: `/pets/${pet.id}`, headers: { Cookie: session.cookie } }
      ]) {
        const res = await fetch(`${ctx.baseUrl}${target.url}`, { headers: target.headers });
        assert.equal(res.status, 200);
        const html = await res.text();
        assert.doesNotMatch(html, /<script>alert\("vet-xss"\)<\/script>/);
        assert.doesNotMatch(html, /<img src=x onerror=alert\("note-xss"\)>/);
        assert.match(html, /&lt;script&gt;alert\(&quot;vet-xss&quot;\)&lt;\/script&gt;Dr\. Can/);
        assert.match(html, /href="tel:\+902165554433"/);
      }
    } finally {
      await ctx.cleanup();
    }
  });
});
