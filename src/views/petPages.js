import { buildSafeTelHref } from '../services/contacts.js';
import { classifyLocationAccuracy } from '../services/location.js';
import { formatTurkishDateTime } from '../services/pets.js';
import { escapeHtml } from '../utils/http.js';
import { renderLayout } from './authPages.js';

function renderStatusBadge(status) {
  if (status === 'lost') {
    return '<span class="status-badge status-lost" aria-label="Durum: Kayıp">🚨 KAYIP</span>';
  }
  return '<span class="status-badge status-safe" aria-label="Durum: Güvende">✅ Güvende</span>';
}

function renderPetPhoto(pet, className = 'pet-card-img') {
  if (pet.photo_path) {
    return `<img src="${escapeHtml(pet.photo_path)}" alt="${escapeHtml(pet.name)} fotoğrafı" class="${className}">`;
  }
  return `<div class="${className} pet-photo-placeholder" aria-hidden="true">🐾</div>`;
}

export function renderDashboardPage({ user, csrfToken, pets = [] }) {
  const cardsHtml =
    pets.length === 0
      ? `
      <div class="card empty-state">
        <h2>Henüz kayıtlı bir hayvanınız yok</h2>
        <p>İlk evcil hayvan profilinizi oluşturarak güvenli QR kimlik sistemini kullanmaya başlayabilirsiniz.</p>
        <a href="/pets/new" class="btn btn-primary">+ İlk Hayvanımı Ekle</a>
      </div>
    `
      : `<div class="pet-grid">
        ${pets
          .map((pet) => {
            const isLost = pet.status === 'lost';
            const lostSinceText = isLost && pet.lost_since ? formatTurkishDateTime(pet.lost_since) : '';
            const lostBoxHtml = isLost
              ? `
                <div class="pet-card-lost-box" role="status">
                  <div class="pet-card-lost-heading">🚨 Kayıp Modu Aktif</div>
                  ${lostSinceText ? `<div class="pet-card-lost-since">Kayıp zamanı: ${escapeHtml(lostSinceText)}</div>` : ''}
                  ${pet.lost_note ? `<p class="pet-card-lost-note">${escapeHtml(pet.lost_note)}</p>` : ''}
                </div>
              `
              : '';
            const statusToggleBtn = isLost
              ? `
                <button
                  type="button"
                  class="btn btn-safe btn-block btn-sm js-toggle-status"
                  data-pet-id="${pet.id}"
                  data-pet-name="${escapeHtml(pet.name)}"
                  data-next-status="safe"
                >
                  ✅ Güvende Moduna Al (Bulundu)
                </button>
              `
              : `
                <button
                  type="button"
                  class="btn btn-emergency btn-block btn-sm js-toggle-status"
                  data-pet-id="${pet.id}"
                  data-pet-name="${escapeHtml(pet.name)}"
                  data-next-status="lost"
                >
                  🚨 Kayıp Moduna Al
                </button>
              `;

            return `
          <article class="card pet-card${isLost ? ' pet-card-lost' : ''}" data-pet-id="${pet.id}" data-pet-status="${escapeHtml(pet.status)}">
            <div class="pet-card-media">
              ${renderPetPhoto(pet, 'pet-card-img')}
              ${renderStatusBadge(pet.status)}
            </div>
            <div class="pet-card-body">
              <h2 class="pet-card-title">${escapeHtml(pet.name)}</h2>
              <p class="pet-card-meta">
                ${escapeHtml(pet.species)}${pet.breed ? ` • ${escapeHtml(pet.breed)}` : ''}${pet.age_text ? ` • ${escapeHtml(pet.age_text)}` : ''}
              </p>
              ${lostBoxHtml}
              ${pet.description ? `<p class="pet-card-desc">${escapeHtml(pet.description)}</p>` : ''}
            </div>
            <div class="pet-card-status-action">
              ${statusToggleBtn}
            </div>
            <div class="pet-card-actions">
              <a href="/pets/${pet.id}" class="btn btn-secondary btn-sm">Detay</a>
              <a href="/pets/${pet.id}/edit" class="btn btn-secondary btn-sm">Düzenle</a>
              <a href="/pets/${pet.id}/poster.pdf" class="btn ${isLost ? 'btn-emergency-outline' : 'btn-secondary'} btn-sm">📄 Kayıp Afişi İndir (PDF)</a>
              <button type="button" class="btn btn-danger btn-sm js-delete-pet" data-pet-id="${pet.id}" data-pet-name="${escapeHtml(pet.name)}">Sil</button>
            </div>
          </article>
        `;
          })
          .join('')}
      </div>`;

  const body = `
    <section class="dashboard-header">
      <div>
        <h1 class="page-title">Hayvanlarım</h1>
        <p class="page-subtitle">Evcil hayvan profillerinizi buradan ekleyebilir, güncelleyebilir ve takip edebilirsiniz.</p>
      </div>
      <a href="/pets/new" class="btn btn-primary">+ Yeni Hayvan Ekle</a>
    </section>
    <div id="dashboard-feedback" class="alert hidden" role="alert" aria-live="polite"></div>
    ${cardsHtml}
  `;

  return renderLayout({
    title: 'Hayvanlarım',
    body,
    user,
    csrfToken,
    extraScripts: ['/pets.js']
  });
}

export function renderPetFormPage({ user, csrfToken, pet = null, maxUploadSizeMb = 5 }) {
  const isEdit = Boolean(pet);
  const title = isEdit ? `${pet.name} – Düzenle` : 'Yeni Hayvan Ekle';
  const heading = isEdit ? 'Hayvan Profilini Düzenle' : 'Yeni Hayvan Profili Oluştur';
  const submitLabel = isEdit ? 'Değişiklikleri Kaydet' : 'Hayvanı Kaydet';
  const showPhoneChecked = !pet || pet.show_owner_phone ? 'checked' : '';

  const currentPhotoHtml =
    isEdit && pet.photo_path
      ? `
      <div class="current-photo-box">
        <img src="${escapeHtml(pet.photo_path)}" alt="${escapeHtml(pet.name)} mevcut fotoğrafı" class="current-photo-preview">
        <label class="checkbox-label">
          <input type="checkbox" id="removePhoto" name="removePhoto" value="1">
          Mevcut fotoğrafı kaldır
        </label>
      </div>
    `
      : '';

  const body = `
    <section class="card pet-form-card" aria-labelledby="pet-form-heading">
      <div class="form-header-row">
        <h1 id="pet-form-heading" class="card-title">${escapeHtml(heading)}</h1>
        <a href="${isEdit ? `/pets/${pet.id}` : '/dashboard'}" class="btn btn-secondary btn-sm">Geri Dön</a>
      </div>
      <p class="card-subtitle">Bilgileri sade ve anlaşılır şekilde doldurun; daha sonra istediğiniz zaman güncelleyebilirsiniz.</p>
      <div id="form-feedback" class="alert hidden" role="alert" aria-live="polite"></div>
      <form
        id="pet-form"
        class="form"
        data-mode="${isEdit ? 'edit' : 'create'}"
        data-pet-id="${isEdit ? pet.id : ''}"
        data-max-mb="${maxUploadSizeMb}"
        novalidate
      >
        <input type="hidden" name="_csrf" value="${escapeHtml(csrfToken)}">
        <div class="field">
          <label for="name">Hayvanın Adı <span class="required">*</span></label>
          <input id="name" name="name" type="text" required maxlength="80" value="${isEdit ? escapeHtml(pet.name) : ''}" placeholder="Örn: Pamuk">
        </div>
        <div class="field">
          <label for="species">Türü <span class="required">*</span></label>
          <input id="species" name="species" type="text" list="species-list" required maxlength="50" value="${isEdit ? escapeHtml(pet.species) : ''}" placeholder="Örn: Kedi, Köpek">
          <datalist id="species-list">
            <option value="Kedi">
            <option value="Köpek">
            <option value="Kuş">
            <option value="Tavşan">
            <option value="Diğer">
          </datalist>
        </div>
        <div class="field-row">
          <div class="field">
            <label for="breed">Irk / Cins <span class="optional">(İsteğe bağlı)</span></label>
            <input id="breed" name="breed" type="text" maxlength="80" value="${isEdit && pet.breed ? escapeHtml(pet.breed) : ''}" placeholder="Örn: Tekir, Golden Retriever">
          </div>
          <div class="field">
            <label for="ageText">Yaş Bilgisi <span class="optional">(İsteğe bağlı)</span></label>
            <input id="ageText" name="ageText" type="text" maxlength="50" value="${isEdit && pet.age_text ? escapeHtml(pet.age_text) : ''}" placeholder="Örn: 2 yaşında">
          </div>
        </div>
        <div class="field">
          <label for="photo">Fotoğraf <span class="optional">(İsteğe bağlı)</span></label>
          ${currentPhotoHtml}
          <input id="photo" name="photo" type="file" accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp">
          <small class="field-help">En fazla ${maxUploadSizeMb} MB boyutunda JPEG, PNG veya WebP fotoğraf yükleyebilirsiniz.</small>
        </div>
        <div class="field">
          <label for="description">Açıklama ve Ayırt Edici Özellikler <span class="optional">(İsteğe bağlı)</span></label>
          <textarea id="description" name="description" rows="4" maxlength="1000" placeholder="Örn: Boynunda kırmızı tasma var, çok uysaldır, özel mamaya ihtiyacı vardır.">${isEdit && pet.description ? escapeHtml(pet.description) : ''}</textarea>
        </div>
        <div class="field">
          <label class="checkbox-label">
            <input type="checkbox" id="showOwnerPhone" name="showOwnerPhone" value="1" ${showPhoneChecked}>
            QR kod tarandığında telefon numaram bulan kişiye gösterilsin
          </label>
        </div>
        <div class="form-actions">
          <button type="submit" class="btn btn-primary">${submitLabel}</button>
          <a href="${isEdit ? `/pets/${pet.id}` : '/dashboard'}" class="btn btn-secondary">İptal</a>
        </div>
      </form>
    </section>
  `;

  return renderLayout({
    title,
    body,
    user,
    csrfToken,
    extraScripts: ['/pets.js']
  });
}

export function renderPetDetailPage({
  user,
  csrfToken,
  pet,
  qrCode = null,
  publicUrl = '',
  recentScans = [],
  locatedScans = [],
  contacts = []
}) {
  const isLost = pet.status === 'lost';
  const lostSinceText = isLost && pet.lost_since ? formatTurkishDateTime(pet.lost_since) : '';
  const statusPanelHtml = `
    <section class="card status-panel-card ${isLost ? 'status-panel-lost' : 'status-panel-safe'}" aria-labelledby="status-panel-heading">
      <div class="status-panel-header">
        <div>
          <h2 id="status-panel-heading" class="section-title">Güvende / Kayıp Modu Yönetimi</h2>
          <p class="card-subtitle">
            ${
              isLost
                ? 'Bu hayvan şu anda KAYIP modundadır. Herkese açık QR profili acil durum uyarısı göstermektedir.'
                : 'Bu hayvan şu anda GÜVENDE modundadır. Tek tuşla kayıp moduna geçebilir veya istediğiniz zaman geri alabilirsiniz.'
            }
          </p>
        </div>
        ${renderStatusBadge(pet.status)}
      </div>
      ${
        isLost && lostSinceText
          ? `<p class="status-panel-meta"><strong>Kayıp bildirim zamanı:</strong> ${escapeHtml(lostSinceText)}</p>`
          : ''
      }
      <form
        id="pet-status-form"
        class="form"
        data-pet-id="${pet.id}"
        data-pet-name="${escapeHtml(pet.name)}"
        data-current-status="${escapeHtml(pet.status)}"
        novalidate
      >
        <input type="hidden" name="_csrf" value="${escapeHtml(csrfToken)}">
        <div class="field">
          <label for="lostNote">Kayıp Notu <span class="optional">(İsteğe bağlı – kayıp modunda QR profilinde görünür)</span></label>
          <textarea
            id="lostNote"
            name="lostNote"
            rows="3"
            maxlength="500"
            placeholder="Örn: En son Moda Parkı civarında görüldü. Ürkek olabilir, lütfen adıyla seslenip yaklaşın."
          >${isLost && pet.lost_note ? escapeHtml(pet.lost_note) : ''}</textarea>
          <small class="field-help">En fazla 500 karakter. Güvende moduna döndüğünüzde kayıp notu ve tarihi otomatik temizlenir.</small>
        </div>
        <div class="status-panel-actions">
          ${
            isLost
              ? `
                <button
                  type="button"
                  class="btn btn-safe js-detail-status-safe"
                  data-pet-id="${pet.id}"
                  data-pet-name="${escapeHtml(pet.name)}"
                >
                  ✅ Güvende Moduna Al (Bulundu)
                </button>
                <button type="submit" class="btn btn-secondary">Kayıp Notunu Güncelle</button>
              `
              : `
                <button type="submit" class="btn btn-emergency">🚨 Tek Tuşla Kayıp Moduna Al</button>
              `
          }
          <a href="/pets/${pet.id}/poster.pdf" class="btn ${isLost ? 'btn-emergency-outline' : 'btn-secondary'}">📄 Kayıp Afişi İndir (PDF)</a>
        </div>
      </form>
    </section>
  `;

  const ownerPhoneStatusHtml = user?.phone
    ? `<p class="owner-phone-line">Kayıtlı telefonunuz: <strong>${escapeHtml(user.phone)}</strong></p>`
    : `<p class="owner-phone-line owner-phone-missing">Hesabınızda kayıtlı bir telefon numarası bulunmuyor. QR ekranında doğrudan aranabilmek için <a href="/profile">Profilim</a> sayfasından numaranızı ekleyebilirsiniz.</p>`;

  const contactsListHtml =
    contacts.length === 0
      ? '<p class="field-help contacts-empty">Henüz acil durum kişisi veya veteriner eklenmemiş. Aşağıdaki formdan birden fazla acil kişi ve veteriner tanımlayabilirsiniz.</p>'
      : `
        <ul class="contact-manage-list">
          ${contacts
            .map((contact) => {
              const isVet = contact.contact_type === 'vet';
              const isPublic = Boolean(contact.is_public_on_qr);
              const safeTel = buildSafeTelHref(contact.phone);
              const typeBadge = isVet
                ? '<span class="contact-type-badge contact-type-vet">🩺 Veteriner</span>'
                : '<span class="contact-type-badge contact-type-emergency">🆘 Acil Durum Kişisi</span>';
              const visibilityBadge = isPublic
                ? '<span class="status-badge status-safe">👁️ QR\'da Görünür</span>'
                : '<span class="status-badge status-neutral">🔒 QR\'da Gizli</span>';
              const phoneDisplay = safeTel
                ? `<a href="${escapeHtml(safeTel)}" class="contact-manage-phone">📞 ${escapeHtml(contact.phone)}</a>`
                : `<span class="contact-manage-phone">📞 ${escapeHtml(contact.phone)}</span>`;

              return `
            <li class="contact-manage-item ${isPublic ? '' : 'contact-manage-item-private'}" data-contact-id="${contact.id}">
              <div class="contact-manage-main">
                <div class="contact-manage-badges">
                  ${typeBadge}
                  ${visibilityBadge}
                </div>
                <div class="contact-manage-title-row">
                  <strong class="contact-manage-name">${escapeHtml(contact.name)}</strong>
                  ${phoneDisplay}
                </div>
                ${
                  contact.clinic_or_note
                    ? `<p class="contact-manage-note">${escapeHtml(contact.clinic_or_note)}</p>`
                    : ''
                }
              </div>
              <div class="contact-manage-actions">
                <button
                  type="button"
                  class="btn btn-secondary btn-sm js-toggle-contact-visibility"
                  data-pet-id="${pet.id}"
                  data-contact-id="${contact.id}"
                  data-next-public="${isPublic ? '0' : '1'}"
                >
                  ${isPublic ? "QR'da Gizle" : "QR'da Göster"}
                </button>
                <button
                  type="button"
                  class="btn btn-secondary btn-sm js-edit-contact"
                  data-contact-id="${contact.id}"
                  data-contact-type="${escapeHtml(contact.contact_type)}"
                  data-contact-name="${escapeHtml(contact.name)}"
                  data-contact-phone="${escapeHtml(contact.phone)}"
                  data-contact-note="${contact.clinic_or_note ? escapeHtml(contact.clinic_or_note) : ''}"
                  data-contact-public="${isPublic ? '1' : '0'}"
                >
                  Düzenle
                </button>
                <button
                  type="button"
                  class="btn btn-danger btn-sm js-delete-contact"
                  data-pet-id="${pet.id}"
                  data-contact-id="${contact.id}"
                  data-contact-name="${escapeHtml(contact.name)}"
                >
                  Sil
                </button>
              </div>
            </li>
          `;
            })
            .join('')}
        </ul>
      `;

  const contactsSectionHtml = `
    <section class="card contacts-panel-card" aria-labelledby="contacts-panel-heading">
      <div class="status-panel-header">
        <div>
          <h2 id="contacts-panel-heading" class="section-title">Acil Durum Kişileri, Veteriner ve İletişim Gizliliği</h2>
          <p class="card-subtitle">
            Birden fazla acil durum kişisi ve veteriner ekleyebilir; QR kod okutulduğunda hangi numaraların görüneceğini tek tuşla kontrol edebilirsiniz.
          </p>
        </div>
      </div>

      <div id="contacts-feedback" class="alert hidden" role="alert" aria-live="polite"></div>

      <div class="owner-privacy-box">
        <div class="owner-privacy-info">
          <div class="owner-privacy-heading-row">
            <strong>Sahip Telefonu Görünürlüğü</strong>
            <span class="status-badge ${pet.show_owner_phone ? 'status-safe' : 'status-neutral'}">
              ${pet.show_owner_phone ? '👁️ QR Profilinde Görünür' : '🔒 QR Profilinde Gizli'}
            </span>
          </div>
          ${ownerPhoneStatusHtml}
        </div>
        <button
          type="button"
          class="btn ${pet.show_owner_phone ? 'btn-secondary' : 'btn-primary'} btn-sm js-toggle-owner-phone"
          data-pet-id="${pet.id}"
          data-next-show="${pet.show_owner_phone ? '0' : '1'}"
        >
          ${pet.show_owner_phone ? "Telefonumu QR'da Gizle" : "Telefonumu QR'da Göster"}
        </button>
      </div>

      <div class="contacts-list-section">
        <h3 class="subsection-title">Kayıtlı Acil Durum Kişileri ve Veterinerler (${contacts.length})</h3>
        ${contactsListHtml}
      </div>

      <form
        id="contact-form"
        class="form contact-form-box"
        data-pet-id="${pet.id}"
        novalidate
      >
        <h3 id="contact-form-heading" class="subsection-title">Yeni Acil Kişi veya Veteriner Ekle</h3>
        <input type="hidden" name="_csrf" value="${escapeHtml(csrfToken)}">
        <input type="hidden" id="contactId" name="contactId" value="">
        <div class="field-row">
          <div class="field">
            <label for="contactType">Kişi Türü <span class="required">*</span></label>
            <select id="contactType" name="contactType" required>
              <option value="emergency">🆘 Acil Durum Kişisi (Aile / Yakın / Komşu)</option>
              <option value="vet">🩺 Veteriner / Klinik</option>
            </select>
          </div>
          <div class="field">
            <label for="contactName">Ad Soyad / Veteriner Adı <span class="required">*</span></label>
            <input
              id="contactName"
              name="name"
              type="text"
              required
              maxlength="100"
              placeholder="Örn: Ayşe Yılmaz veya Dr. Mehmet Kaya"
            >
          </div>
        </div>
        <div class="field-row">
          <div class="field">
            <label for="contactPhone">Telefon Numarası <span class="required">*</span></label>
            <input
              id="contactPhone"
              name="phone"
              type="tel"
              inputmode="tel"
              required
              maxlength="30"
              placeholder="Örn: 0532 111 22 33 veya +90 216 333 44 55"
            >
          </div>
          <div class="field">
            <label for="contactNote">Klinik Adı / Yakınlık / Not <span class="optional">(İsteğe bağlı)</span></label>
            <input
              id="contactNote"
              name="clinicOrNote"
              type="text"
              maxlength="200"
              placeholder="Örn: Kardeşi veya Pati Veteriner Kliniği (7/24)"
            >
          </div>
        </div>
        <div class="field">
          <label class="checkbox-label">
            <input type="checkbox" id="contactIsPublic" name="isPublicOnQr" value="1" checked>
            Bu iletişim bilgisi herkese açık QR profilinde gösterilsin
          </label>
          <small class="field-help">İşaret kaldırılırsa bu kayıt yalnızca sizin panelinizde saklanır; QR okutan kişiler göremez.</small>
        </div>
        <div class="form-actions">
          <button type="submit" id="contact-submit-btn" class="btn btn-primary">+ Kişiyi Ekle</button>
          <button type="button" id="contact-cancel-edit" class="btn btn-secondary hidden">Vazgeç</button>
        </div>
      </form>
    </section>
  `;

  const qrSectionHtml = qrCode
    ? `
    <section class="card qr-panel-card" aria-labelledby="qr-panel-heading">
      <div class="qr-panel-header">
        <div>
          <h2 id="qr-panel-heading" class="section-title">QR Kimlik Kodu</h2>
          <p class="card-subtitle">Bu QR kodu tasmaya takabilir, indirebilir veya yazdırabilirsiniz.</p>
        </div>
        <span class="status-badge ${qrCode.is_active ? 'status-safe' : 'status-lost'}">
          ${qrCode.is_active ? '✅ QR Aktif' : '⛔ QR Devre Dışı'}
        </span>
      </div>
      <div class="qr-panel-body">
        <div class="qr-preview-box">
          <img src="/pets/${pet.id}/qr.png" alt="${escapeHtml(pet.name)} QR kodu" class="qr-preview-img">
        </div>
        <div class="qr-panel-info">
          <p class="qr-url-row">
            <strong>Herkese Açık Bağlantı:</strong><br>
            <a href="/p/${encodeURIComponent(qrCode.qr_token)}" target="_blank" rel="noopener noreferrer">${escapeHtml(publicUrl || `/p/${qrCode.qr_token}`)}</a>
          </p>
          <div class="qr-actions">
            <a href="/pets/${pet.id}/qr.png?download=1" class="btn btn-secondary btn-sm">PNG İndir</a>
            <a href="/pets/${pet.id}/qr.svg?download=1" class="btn btn-secondary btn-sm">SVG İndir</a>
            <a href="/pets/${pet.id}/qr/print" class="btn btn-primary btn-sm">Yazdır</a>
            <button type="button" class="btn btn-secondary btn-sm js-regenerate-qr" data-pet-id="${pet.id}">QR Yenile</button>
            <button
              type="button"
              class="btn ${qrCode.is_active ? 'btn-danger' : 'btn-primary'} btn-sm js-toggle-qr"
              data-pet-id="${pet.id}"
              data-next-active="${qrCode.is_active ? '0' : '1'}"
            >
              ${qrCode.is_active ? 'QR Devre Dışı Bırak' : 'QR Etkinleştir'}
            </button>
          </div>
        </div>
      </div>
    </section>
  `
    : '';

  const scanListHtml =
    recentScans.length === 0
      ? '<p class="field-help">Henüz QR tarama kaydı bulunmuyor.</p>'
      : `
        <ul class="scan-log-list">
          ${recentScans
            .map((scan) => {
              const accuracy = scan.location_shared ? classifyLocationAccuracy(scan.accuracy_meters) : null;
              const coordText =
                scan.location_shared && scan.latitude !== null && scan.longitude !== null
                  ? `<div class="scan-log-meta">📍 ${escapeHtml(String(scan.latitude))}, ${escapeHtml(String(scan.longitude))} • ${escapeHtml(accuracy.label)}</div>`
                  : '';
              const noteText = scan.finder_note
                ? `<div class="scan-log-note"><strong>Bulan kişi notu:</strong> ${escapeHtml(scan.finder_note)}</div>`
                : '';
              const focusBtn = scan.location_shared
                ? `<button type="button" class="btn btn-secondary btn-sm js-focus-location" data-location-id="${scan.id}">🗺️ Haritada Göster</button>`
                : '';
              return `
            <li class="scan-log-item">
              <div class="scan-log-main">
                <div class="scan-log-row">
                  <span class="scan-log-time">${escapeHtml(formatTurkishDateTime(scan.scanned_at) || scan.scanned_at)}</span>
                  <span class="scan-log-badge">${scan.location_shared ? '📍 Konum paylaşıldı' : '📱 Profil görüntülendi'}</span>
                </div>
                ${coordText}
                ${noteText}
              </div>
              ${focusBtn}
            </li>
          `;
            })
            .join('')}
        </ul>
      `;

  const mapSectionHtml = `
    <section class="card pet-map-card" aria-labelledby="pet-map-heading">
      <div class="status-panel-header">
        <div>
          <h2 id="pet-map-heading" class="section-title">Tarama Konumları Haritası</h2>
          <p class="card-subtitle">
            Bulan kişinin açık tarayıcı izniyle paylaştığı son tarama konumları burada işaretlenir (canlı GPS değildir).
          </p>
        </div>
        <a href="/map" class="btn btn-secondary btn-sm">Tüm Haritayı Aç</a>
      </div>
      <div id="map-error" class="alert alert-error hidden" role="alert"></div>
      <div id="map-loading" class="map-loading" role="status" aria-live="polite">Harita yükleniyor…</div>
      ${
        locatedScans.length === 0
          ? '<p class="field-help map-empty-inline">Bu hayvan için henüz paylaşılmış bir tarama konumu bulunmuyor.</p>'
          : ''
      }
      <div
        id="patinet-map"
        class="patinet-map patinet-map-detail"
        role="region"
        aria-label="${escapeHtml(pet.name)} paylaşılan tarama konumları haritası"
        data-endpoint="/api/pets/${pet.id}/locations"
        data-mode="pet-detail"
      ></div>
      <p class="field-help map-source-note">
        ℹ️ İşaretçiler bulan kişilerin paylaştığı doğrulanmamış anlık tarama konumlarıdır; yalnızca sizin hesabınızda görünür.
      </p>
    </section>
  `;

  const body = `
    <div id="dashboard-feedback" class="alert hidden" role="alert" aria-live="polite"></div>
    <section class="card pet-detail-card">
      <div class="pet-detail-top">
        <div class="pet-detail-media">
          ${renderPetPhoto(pet, 'pet-detail-img')}
        </div>
        <div class="pet-detail-info">
          <div class="pet-detail-title-row">
            <h1 class="card-title">${escapeHtml(pet.name)}</h1>
            ${renderStatusBadge(pet.status)}
          </div>
          <dl class="detail-list">
            <div>
              <dt>Türü</dt>
              <dd>${escapeHtml(pet.species)}</dd>
            </div>
            <div>
              <dt>Irk / Cins</dt>
              <dd>${pet.breed ? escapeHtml(pet.breed) : 'Belirtilmedi'}</dd>
            </div>
            <div>
              <dt>Yaş</dt>
              <dd>${pet.age_text ? escapeHtml(pet.age_text) : 'Belirtilmedi'}</dd>
            </div>
            <div>
              <dt>Telefon Paylaşımı</dt>
              <dd>${pet.show_owner_phone ? 'QR ekranında gösteriliyor' : 'Gizli'}</dd>
            </div>
          </dl>
          <div class="pet-detail-desc-box">
            <h2>Açıklama</h2>
            <p>${pet.description ? escapeHtml(pet.description) : 'Henüz açıklama eklenmemiş.'}</p>
          </div>
          <div class="pet-detail-actions">
            <a href="/pets/${pet.id}/edit" class="btn btn-primary">Düzenle</a>
            <a href="/pets/${pet.id}/poster.pdf" class="btn ${isLost ? 'btn-emergency' : 'btn-secondary'}">📄 Kayıp Afişi İndir (PDF)</a>
            <button type="button" class="btn btn-danger js-delete-pet" data-pet-id="${pet.id}" data-pet-name="${escapeHtml(pet.name)}" data-redirect="/dashboard">Profili Sil</button>
            <a href="/dashboard" class="btn btn-secondary">Panele Dön</a>
          </div>
        </div>
      </div>
    </section>
    ${statusPanelHtml}
    ${contactsSectionHtml}
    ${qrSectionHtml}
    ${mapSectionHtml}
    <section class="card scan-logs-card" aria-labelledby="scan-logs-heading">
      <h2 id="scan-logs-heading" class="section-title">Son QR Taramaları</h2>
      ${scanListHtml}
    </section>
  `;

  return renderLayout({
    title: pet.name,
    body,
    user,
    csrfToken,
    extraStyles: ['/vendor/leaflet/leaflet.css'],
    extraScripts: ['/vendor/leaflet/leaflet.js', '/pets.js', '/map.js']
  });
}

export function renderPetErrorPage({ user, csrfToken, title, message }) {
  const body = `
    <section class="card empty-state">
      <h1>${escapeHtml(title)}</h1>
      <p>${escapeHtml(message)}</p>
      <a href="/dashboard" class="btn btn-primary">Panele Dön</a>
    </section>
  `;
  return renderLayout({ title, body, user, csrfToken });
}
