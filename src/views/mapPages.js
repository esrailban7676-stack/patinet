import { escapeHtml } from '../utils/http.js';
import { renderLayout } from './authPages.js';

function renderStatusChip(status) {
  if (status === 'lost') {
    return '<span class="status-badge status-lost">🚨 KAYIP</span>';
  }
  return '<span class="status-badge status-safe">✅ Güvende</span>';
}

/**
 * Hayvan sahibinin kendi hayvanlarına ait paylaşılan QR tarama konumlarını
 * Leaflet + OpenStreetMap üzerinde görüntülediği korumalı harita sayfası.
 */
export function renderOwnerMapPage({
  user,
  csrfToken,
  locations = [],
  filterStatus = 'all',
  lostPetCount = 0,
  totalPetCount = 0
}) {
  const onlyLost = filterStatus === 'lost';
  const endpoint = onlyLost ? '/api/map/locations?status=lost' : '/api/map/locations';

  const listHtml =
    locations.length === 0
      ? `
        <div class="empty-state map-empty-state">
          <h2>${onlyLost ? 'Kayıp hayvanlarınız için henüz konum bildirimi yok' : 'Henüz paylaşılan tarama konumu yok'}</h2>
          <p>
            ${
              onlyLost
                ? 'Kayıp modundaki hayvanlarınızın QR kodu okutulup bulan kişi konum paylaşımına izin verdiğinde haritada görünecektir.'
                : 'Bir hayvanınızın QR kodu okutulup bulan kişi tarayıcı izniyle konum paylaştığında bu haritada anında işaretlenir.'
            }
          </p>
          <a href="/dashboard" class="btn btn-primary">Hayvanlarıma Dön</a>
        </div>
      `
      : `
        <ul class="location-list" aria-label="Paylaşılan tarama konumları listesi">
          ${locations
            .map(
              (loc) => `
            <li class="location-item ${loc.petStatus === 'lost' ? 'location-item-lost' : 'location-item-safe'}">
              <div class="location-item-header">
                <div class="location-item-title-group">
                  <strong class="location-item-pet">${escapeHtml(loc.petName || 'Hayvan')}</strong>
                  ${renderStatusChip(loc.petStatus)}
                </div>
                <span class="location-item-time">${escapeHtml(loc.scannedAtFormatted || loc.scannedAt)}</span>
              </div>
              <p class="location-item-meta">
                📍 Koordinat: <code>${escapeHtml(String(loc.latitude))}, ${escapeHtml(String(loc.longitude))}</code>
                • ${escapeHtml(loc.accuracyLabel)}
              </p>
              ${
                loc.finderNote
                  ? `<p class="location-item-note"><strong>Bulan kişinin notu:</strong> ${escapeHtml(loc.finderNote)}</p>`
                  : ''
              }
              <p class="location-item-disclaimer">ℹ️ Doğrulanmamış anlık tarama konumudur (canlı GPS değildir).</p>
              <div class="location-item-actions">
                <button
                  type="button"
                  class="btn btn-secondary btn-sm js-focus-location"
                  data-location-id="${loc.id}"
                >
                  🗺️ Haritada Odakla
                </button>
                <a href="${escapeHtml(loc.petDetailUrl)}" class="btn btn-primary btn-sm">Hayvan Detayı</a>
              </div>
            </li>
          `
            )
            .join('')}
        </ul>
      `;

  const body = `
    <section class="dashboard-header">
      <div>
        <h1 class="page-title">Konum ve Harita Takibi</h1>
        <p class="page-subtitle">
          QR kodu okutan kişilerin açık izniyle paylaştığı tarama konumlarını harita üzerinde inceleyin.
        </p>
      </div>
      <div class="map-summary-pills" aria-label="Özet bilgiler">
        <span class="summary-pill">🐾 ${totalPetCount} Hayvan</span>
        <span class="summary-pill ${lostPetCount > 0 ? 'summary-pill-lost' : ''}">🚨 ${lostPetCount} Kayıp</span>
        <span class="summary-pill">📍 ${locations.length} Konum</span>
      </div>
    </section>

    <div class="alert alert-info map-privacy-notice" role="note">
      <strong>Gizlilik ve Doğruluk İlkesi:</strong>
      Bu harita yalnızca <strong>sizin hesabınıza ait</strong> hayvanların QR tarama konumlarını gösterir; hiçbir özel konum herkese açık yayınlanmaz.
      İşaretçiler canlı GPS değildir, bulan kişilerin paylaştığı doğrulanmamış anlık tarama bildirimleridir.
    </div>

    <section class="card map-card" aria-labelledby="owner-map-heading">
      <div class="map-toolbar">
        <div class="map-filter-group" role="group" aria-label="Hayvan durumu filtresi">
          <a href="/map" class="btn btn-sm ${!onlyLost ? 'btn-primary' : 'btn-secondary'}" aria-current="${!onlyLost ? 'page' : 'false'}">
            Tüm Hayvanlarım
          </a>
          <a href="/map?status=lost" class="btn btn-sm ${onlyLost ? 'btn-emergency' : 'btn-secondary'}" aria-current="${onlyLost ? 'page' : 'false'}">
            🚨 Yalnızca Kayıp Hayvanlar
          </a>
        </div>
        <div class="map-geo-controls">
          <button type="button" id="btn-show-my-location" class="btn btn-secondary btn-sm">
            📍 Mevcut Konumumu Haritada Göster
          </button>
        </div>
      </div>
      <p class="field-help map-geo-help">
        "Mevcut Konumumu Haritada Göster" isteğe bağlıdır; tarayıcı izninizle yalnızca sizin ekranınızda gösterilir ve sunucuya kaydedilmez.
      </p>

      <div id="map-geo-feedback" class="alert hidden" role="status" aria-live="polite"></div>
      <div id="map-error" class="alert alert-error hidden" role="alert"></div>
      <div id="map-loading" class="map-loading" role="status" aria-live="polite">Harita yükleniyor…</div>

      <div
        id="patinet-map"
        class="patinet-map"
        role="region"
        aria-label="Paylaşılan hayvan tarama konumları haritası"
        data-endpoint="${escapeHtml(endpoint)}"
        data-mode="owner-overview"
      ></div>

      <div class="map-legend" aria-label="Harita işaretçi açıklaması">
        <span class="legend-item"><span class="legend-dot legend-dot-lost" aria-hidden="true"></span> Kayıp Hayvan Taraması</span>
        <span class="legend-item"><span class="legend-dot legend-dot-safe" aria-hidden="true"></span> Güvende Hayvan Taraması</span>
        <span class="legend-item"><span class="legend-dot legend-dot-user" aria-hidden="true"></span> Mevcut Konumunuz (İsteğe Bağlı)</span>
      </div>
    </section>

    <section class="card map-list-card" aria-labelledby="map-list-heading">
      <h2 id="map-list-heading" class="section-title">Paylaşılan Tarama Konumları</h2>
      ${listHtml}
    </section>
  `;

  return renderLayout({
    title: 'Konum Haritası',
    body,
    user,
    csrfToken,
    extraStyles: ['/vendor/leaflet/leaflet.css'],
    extraScripts: ['/vendor/leaflet/leaflet.js', '/map.js']
  });
}
