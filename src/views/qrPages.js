import { formatTurkishDateTime } from '../services/pets.js';
import { escapeHtml } from '../utils/http.js';
import { renderLayout } from './authPages.js';

function sanitizePhoneHref(phone) {
  return String(phone || '').replace(/[^+\d]/g, '');
}

/**
 * Herkese açık hayvan profil sayfasını (QR tarama sonucu) render eder.
 * Yalnızca halka açık alanları içerir; e-posta veya gizli ayarları sızdırmaz.
 */
export function renderPublicPetProfilePage({ pet, ownerPhone = null }) {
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

  const cleanHrefPhone = ownerPhone ? sanitizePhoneHref(ownerPhone) : '';
  const callBtnClass = isLost ? 'btn btn-emergency btn-block public-call-btn' : 'btn btn-primary btn-block public-call-btn';
  const contactHtml =
    pet.show_owner_phone && ownerPhone && cleanHrefPhone
      ? `
        <div class="public-contact-box">
          <h2>Sahibi ile İletişim</h2>
          <a href="tel:${escapeHtml(cleanHrefPhone)}" class="${callBtnClass}">
            📞 ${isLost ? 'Hemen Sahibini Ara' : 'Sahibini Ara'} (${escapeHtml(ownerPhone)})
          </a>
        </div>
      `
      : `
        <div class="public-contact-box public-contact-muted">
          <h2>Sahibi ile İletişim</h2>
          <p>Hayvan sahibi telefon numarasını herkese açık profilde paylaşmamayı tercih etmiştir.</p>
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
      ${contactHtml}
    </article>
  `;

  return renderLayout({
    title: isLost ? `KAYIP: ${pet.name} – Acil Kimlik` : `${pet.name} – Kimlik Kartı`,
    body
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
