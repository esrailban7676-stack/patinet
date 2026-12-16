import { escapeHtml } from '../utils/http.js';
import { renderLayout } from './authPages.js';

function renderStatusBadge(status) {
  if (status === 'lost') {
    return '<span class="status-badge status-lost" aria-label="Durum: Kayıp">⚠️ Kayıp</span>';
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
          .map(
            (pet) => `
          <article class="card pet-card" data-pet-id="${pet.id}">
            <div class="pet-card-media">
              ${renderPetPhoto(pet, 'pet-card-img')}
              ${renderStatusBadge(pet.status)}
            </div>
            <div class="pet-card-body">
              <h2 class="pet-card-title">${escapeHtml(pet.name)}</h2>
              <p class="pet-card-meta">
                ${escapeHtml(pet.species)}${pet.breed ? ` • ${escapeHtml(pet.breed)}` : ''}${pet.age_text ? ` • ${escapeHtml(pet.age_text)}` : ''}
              </p>
              ${pet.description ? `<p class="pet-card-desc">${escapeHtml(pet.description)}</p>` : ''}
            </div>
            <div class="pet-card-actions">
              <a href="/pets/${pet.id}" class="btn btn-secondary btn-sm">Detay</a>
              <a href="/pets/${pet.id}/edit" class="btn btn-secondary btn-sm">Düzenle</a>
              <button type="button" class="btn btn-danger btn-sm js-delete-pet" data-pet-id="${pet.id}" data-pet-name="${escapeHtml(pet.name)}">Sil</button>
            </div>
          </article>
        `
          )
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

export function renderPetDetailPage({ user, csrfToken, pet }) {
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
            <button type="button" class="btn btn-danger js-delete-pet" data-pet-id="${pet.id}" data-pet-name="${escapeHtml(pet.name)}" data-redirect="/dashboard">Profili Sil</button>
            <a href="/dashboard" class="btn btn-secondary">Panele Dön</a>
          </div>
        </div>
      </div>
    </section>
  `;

  return renderLayout({
    title: pet.name,
    body,
    user,
    csrfToken,
    extraScripts: ['/pets.js']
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
