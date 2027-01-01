import { buildSafeTelHref } from '../services/contacts.js';
import { formatTurkishDateTime } from '../services/pets.js';
import { escapeHtml } from '../utils/http.js';
import { renderLayout } from './authPages.js';

function prepareSafePublicContacts(items = []) {
  const result = [];
  for (const item of items) {
    if (!item) continue;
    if (item.is_public_on_qr !== undefined && Number(item.is_public_on_qr) !== 1) {
      continue;
    }
    if (item.isPublicOnQr !== undefined && !item.isPublicOnQr) {
      continue;
    }
    const telHref = item.telHref ? buildSafeTelHref(item.telHref.replace(/^tel:/, '')) : buildSafeTelHref(item.phone);
    if (!telHref) continue;
    result.push({
      name: item.name,
      phone: String(item.phone).trim(),
      telHref,
      clinicOrNote: (item.clinicOrNote ?? item.clinic_or_note) || null
    });
  }
  return result;
}

/**
 * Herkese açık hayvan profil sayfasını (QR tarama sonucu) render eder.
 * Yalnızca halka açık ve gizlilik izni verilmiş alanları içerir; e-posta, şifre veya gizli kişileri sızdırmaz.
 */
export function renderPublicPetProfilePage({
  pet,
  ownerPhone = null,
  ownerTelHref = null,
  emergencyContacts = [],
  vetContacts = [],
  qrToken = '',
  scanLogId = null
}) {
  const isLost = pet.status === 'lost';
  const lostSinceText = isLost && pet.lost_since ? formatTurkishDateTime(pet.lost_since) : '';
  const statusBanner = isLost
    ? `
      <div class="public-status-banner public-status-lost" role="alert" aria-live="assertive">
        <span class="public-status-icon" aria-hidden="true">🚨</span>
        <div class="public-status-content">
          <strong class="public-status-title">ACİL: KAYIP HAYVAN</strong>
          <p>Bu hayvan şu anda <strong>KAYIP</strong> olarak işaretlenmiştir. Lütfen güvende tutun ve aşağıdaki iletişim bilgileriyle hemen sahibine ulaşın.</p>
          ${
            lostSinceText
              ? `<p class="public-lost-since">Kayıp bildirim zamanı: ${escapeHtml(lostSinceText)}</p>`
              : ''
          }
        </div>
      </div>
    `
    : `
      <div class="public-status-banner public-status-safe" role="status" aria-live="polite">
        <span class="public-status-icon" aria-hidden="true">✅</span>
        <div class="public-status-content">
          <strong class="public-status-title">GÜVENDE — KAYIP DEĞİL</strong>
          <p>Bu hayvan şu anda kayıp olarak işaretlenmemiştir ve güvende görünmektedir. Bir sorun olduğunu düşünüyorsanız sahibine ulaşabilirsiniz.</p>
        </div>
      </div>
    `;

  const photoHtml = pet.photo_path
    ? `<img src="${escapeHtml(pet.photo_path)}" alt="${escapeHtml(pet.name)} fotoğrafı" class="public-pet-photo">`
    : `<div class="public-pet-photo pet-photo-placeholder" aria-hidden="true">🐾</div>`;

  const resolvedOwnerTelHref =
    pet.show_owner_phone && ownerPhone
      ? ownerTelHref
        ? buildSafeTelHref(String(ownerTelHref).replace(/^tel:/, ''))
        : buildSafeTelHref(ownerPhone)
      : null;
  const hasOwnerPhone = Boolean(pet.show_owner_phone && ownerPhone && resolvedOwnerTelHref);
  const safeEmergencyList = prepareSafePublicContacts(emergencyContacts);
  const safeVetList = prepareSafePublicContacts(vetContacts);
  const hasAnyContact = hasOwnerPhone || safeEmergencyList.length > 0 || safeVetList.length > 0;

  const callBtnClass = isLost
    ? 'btn btn-emergency btn-block public-call-btn'
    : 'btn btn-primary btn-block public-call-btn';
  const secondaryCallBtnClass = isLost
    ? 'btn btn-emergency-outline btn-block public-call-btn'
    : 'btn btn-secondary btn-block public-call-btn';

  const ownerCallHtml = hasOwnerPhone
    ? `
      <div class="public-owner-call">
        <a href="${escapeHtml(resolvedOwnerTelHref)}" class="${callBtnClass}">
          📞 ${isLost ? 'Hemen Sahibini Ara' : 'Sahibini Ara'} (${escapeHtml(ownerPhone)})
        </a>
      </div>
    `
    : safeEmergencyList.length > 0 || safeVetList.length > 0
      ? '<p class="field-help public-owner-hidden-note">Hayvan sahibinin şahsi telefon numarası gizlidir; aşağıdaki izinli iletişim kişilerine tek dokunuşla ulaşabilirsiniz.</p>'
      : '';

  const emergencyListHtml =
    safeEmergencyList.length > 0
      ? `
        <div class="public-contact-group" aria-label="Acil durum kişileri">
          <h3 class="public-contact-group-title">🆘 Acil Durum Kişileri</h3>
          <ul class="public-contact-cards">
            ${safeEmergencyList
              .map(
                (c) => `
              <li class="public-contact-item">
                <div class="public-contact-meta">
                  <strong class="public-contact-name">${escapeHtml(c.name)}</strong>
                  ${c.clinicOrNote ? `<span class="public-contact-note">${escapeHtml(c.clinicOrNote)}</span>` : ''}
                </div>
                <a href="${escapeHtml(c.telHref)}" class="${hasOwnerPhone ? secondaryCallBtnClass : callBtnClass}">
                  📞 ${escapeHtml(c.name)} Ara (${escapeHtml(c.phone)})
                </a>
              </li>
            `
              )
              .join('')}
          </ul>
        </div>
      `
      : '';

  const vetListHtml =
    safeVetList.length > 0
      ? `
        <div class="public-contact-group" aria-label="Veteriner bilgileri">
          <h3 class="public-contact-group-title">🩺 Veteriner Bilgisi</h3>
          <ul class="public-contact-cards">
            ${safeVetList
              .map(
                (c) => `
              <li class="public-contact-item public-contact-item-vet">
                <div class="public-contact-meta">
                  <strong class="public-contact-name">${escapeHtml(c.name)}</strong>
                  ${c.clinicOrNote ? `<span class="public-contact-note">${escapeHtml(c.clinicOrNote)}</span>` : ''}
                </div>
                <a href="${escapeHtml(c.telHref)}" class="btn btn-vet-call btn-block public-call-btn">
                  📞 Veterineri Ara (${escapeHtml(c.phone)})
                </a>
              </li>
            `
              )
              .join('')}
          </ul>
        </div>
      `
      : '';

  const contactHtml = hasAnyContact
    ? `
      <div id="public-contact-section" class="public-contact-box" tabindex="-1">
        <h2>${isLost ? 'Acil İletişim Seçenekleri' : 'İletişim Seçenekleri'}</h2>
        ${ownerCallHtml}
        ${emergencyListHtml}
        ${vetListHtml}
        <p id="manual-location-tip" class="field-help manual-location-tip">
          Konum paylaşmak istemezseniz yukarıdaki arama butonlarıyla doğrudan iletişime geçerek bulunduğunuz mahalle, cadde veya yakın bir noktayı iletebilirsiniz.
        </p>
      </div>
    `
    : `
      <div id="public-contact-section" class="public-contact-box public-contact-muted" tabindex="-1">
        <h2>Sahibi ile İletişim</h2>
        <p>Hayvan sahibi telefon numarasını ve iletişim kişilerini herkese açık profilde paylaşmamayı tercih etmiştir.</p>
        <p id="manual-location-tip" class="field-help manual-location-tip">
          Konum paylaşmak istemezseniz hayvanın tasmasında yer alan başka bir iletişim bilgisini kullanabilir veya yakındaki bir veteriner kliniğinden destek alabilirsiniz.
        </p>
      </div>
    `;

  const lostNoteHtml =
    isLost && pet.lost_note
      ? `
        <div class="public-lost-note" aria-label="Sahibinin kayıp notu">
          <h2>📝 Sahibinin Kayıp Notu</h2>
          <p class="public-lost-note-text">${escapeHtml(pet.lost_note)}</p>
        </div>
      `
      : '';

  const locationShareHtml = qrToken
    ? `
      <section
        id="location-share-card"
        class="public-location-box ${isLost ? 'public-location-box-lost' : ''}"
        aria-labelledby="location-share-heading"
        data-qr-token="${escapeHtml(qrToken)}"
        data-scan-log-id="${scanLogId ? escapeHtml(String(scanLogId)) : ''}"
      >
        <h2 id="location-share-heading">📍 Bulduğunuz Konumu Sahibine Bildirin <span class="optional">(İsteğe Bağlı)</span></h2>
        <div class="location-explainer">
          <p>
            <strong>Neden konum izni isteniyor?</strong> Hayvanı nerede bulduğunuzu sahibinin haritada görebilmesi için yalnızca tek seferlik anlık konum alınır.
          </p>
          <p>
            <strong>Canlı GPS takibi değildir:</strong> QR kod sizi sürekli takip etmez. Konumunuz yalnızca aşağıdaki butona basıp tarayıcınızdan onay verdiğinizde bir kez paylaşılır.
          </p>
        </div>
        <div id="location-feedback" class="alert hidden" role="status" aria-live="polite"></div>
        <div class="field location-note-field">
          <label for="finderNote">Kısa Not <span class="optional">(İsteğe bağlı – ör. bulunduğunuz bina/park)</span></label>
          <textarea
            id="finderNote"
            name="finderNote"
            rows="2"
            maxlength="300"
            placeholder="Örn: Parkın girişindeki bankta bekliyorum, güvende."
          ></textarea>
        </div>
        <div class="location-share-actions">
          <button type="button" id="btn-share-location" class="btn ${isLost ? 'btn-emergency' : 'btn-primary'} btn-block">
            📍 Anlık Konumumu Paylaş
          </button>
          <button type="button" id="btn-skip-location" class="btn btn-secondary btn-block btn-sm">
            Konum Paylaşmadan İletişime Geç
          </button>
        </div>
      </section>
    `
    : '';

  const body = `
    <article class="card public-pet-card ${isLost ? 'public-pet-card-lost' : 'public-pet-card-safe'}" data-pet-status="${escapeHtml(pet.status)}">
      ${statusBanner}
      <div class="public-pet-header">
        ${photoHtml}
        <div class="public-pet-title-block">
          <h1 class="public-pet-name">${escapeHtml(pet.name)}</h1>
          <p class="public-pet-meta">
            ${escapeHtml(pet.species)}${pet.breed ? ` • ${escapeHtml(pet.breed)}` : ''}${pet.age_text ? ` • ${escapeHtml(pet.age_text)}` : ''}
          </p>
        </div>
      </div>
      ${lostNoteHtml}
      ${
        pet.description
          ? `
        <div class="public-pet-desc">
          <h2>Ayırt Edici Özellikler</h2>
          <p>${escapeHtml(pet.description)}</p>
        </div>
      `
          : ''
      }
      ${locationShareHtml}
      ${contactHtml}
    </article>
  `;

  return renderLayout({
    title: isLost ? `KAYIP: ${pet.name} – Acil Kimlik` : `${pet.name} – Kimlik Kartı`,
    body,
    extraScripts: qrToken ? ['/location.js'] : []
  });
}

/**
 * Geçersiz veya devre dışı bırakılmış QR kodlar için kullanıcı dostu bilgi sayfası.
 */
export function renderInvalidQrPage() {
  const body = `
    <section class="card empty-state public-invalid-qr">
      <div class="public-invalid-icon" aria-hidden="true">🔎</div>
      <h1>QR Kod Geçersiz veya Devre Dışı</h1>
      <p>
        Okuttuğunuz QR kod artık aktif değil, sahibi tarafından yenilenmiş veya geçersiz bir bağlantıya ait olabilir.
      </p>
      <p class="field-help">
        Hayvanın tasmasında başka bir iletişim bilgisi varsa lütfen onu kullanın.
      </p>
    </section>
  `;

  return renderLayout({
    title: 'QR Kod Bulunamadı',
    body
  });
}

/**
 * Tasma veya kimlik kartı olarak yazdırılabilir QR kod sayfası.
 */
export function renderQrPrintPage({ user, csrfToken, pet, publicUrl, qrSvg }) {
  const body = `
    <div class="print-controls no-print">
      <a href="/pets/${pet.id}" class="btn btn-secondary">← Hayvan Detayına Dön</a>
      <button type="button" class="btn btn-primary js-print-qr">🖨️ Yazdır / PDF Kaydet</button>
    </div>
    <section class="card qr-print-sheet" aria-label="Yazdırılabilir QR Kimlik Kartı">
      <div class="qr-print-badge">🐾 PatiNet Akıllı Kimlik</div>
      <h1 class="qr-print-name">${escapeHtml(pet.name)}</h1>
      <p class="qr-print-meta">${escapeHtml(pet.species)}${pet.breed ? ` • ${escapeHtml(pet.breed)}` : ''}</p>
      <div class="qr-print-code" role="img" aria-label="${escapeHtml(pet.name)} için QR kod">
        ${qrSvg}
      </div>
      <p class="qr-print-cta">Beni bulduysan telefon kameranla QR kodu okut!</p>
      <p class="qr-print-url">${escapeHtml(publicUrl)}</p>
    </section>
  `;

  return renderLayout({
    title: `${pet.name} – QR Yazdır`,
    body,
    user,
    csrfToken,
    extraScripts: ['/pets.js']
  });
}
