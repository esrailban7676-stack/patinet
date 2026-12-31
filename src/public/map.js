(function () {
  const mapEl = document.getElementById('patinet-map');
  if (!mapEl) return;

  const loadingEl = document.getElementById('map-loading');
  const errorEl = document.getElementById('map-error');
  const geoFeedbackEl = document.getElementById('map-geo-feedback');
  const myLocationBtn = document.getElementById('btn-show-my-location');
  const endpoint = mapEl.dataset.endpoint || '/api/map/locations';
  const mode = mapEl.dataset.mode || 'owner-overview';

  // Varsayılan Türkiye görünümü (konum kaydı yoksa)
  const DEFAULT_CENTER = [39.0, 35.0];
  const DEFAULT_ZOOM = 6;

  function hideLoading() {
    if (loadingEl) {
      loadingEl.classList.add('hidden');
    }
  }

  function showMapError(message) {
    if (!errorEl) return;
    errorEl.textContent = message;
    errorEl.classList.remove('hidden');
  }

  function showGeoFeedback(message, type) {
    if (!geoFeedbackEl) return;
    geoFeedbackEl.textContent = message;
    if (type === 'error') {
      geoFeedbackEl.className = 'alert alert-error';
    } else if (type === 'success') {
      geoFeedbackEl.className = 'alert alert-success';
    } else {
      geoFeedbackEl.className = 'alert alert-info';
    }
  }

  function createPopupContent(loc) {
    const wrapper = document.createElement('div');
    wrapper.className = 'map-popup';

    const titleRow = document.createElement('div');
    titleRow.className = 'map-popup-header';

    const title = document.createElement('strong');
    title.textContent = loc.petName || 'Hayvan';
    titleRow.appendChild(title);

    const badge = document.createElement('span');
    badge.className = loc.petStatus === 'lost' ? 'status-badge status-lost' : 'status-badge status-safe';
    badge.textContent = loc.petStatus === 'lost' ? '🚨 KAYIP' : '✅ Güvende';
    titleRow.appendChild(badge);

    wrapper.appendChild(titleRow);

    const timeP = document.createElement('p');
    timeP.className = 'map-popup-line';
    timeP.textContent = `Tarama: ${loc.scannedAtFormatted || loc.scannedAt || '-'}`;
    wrapper.appendChild(timeP);

    const accP = document.createElement('p');
    accP.className = 'map-popup-line';
    accP.textContent = `Doğruluk: ${loc.accuracyLabel || 'Yaklaşık konum'}`;
    wrapper.appendChild(accP);

    if (loc.finderNote) {
      const noteP = document.createElement('p');
      noteP.className = 'map-popup-note';
      noteP.textContent = `Not: ${loc.finderNote}`;
      wrapper.appendChild(noteP);
    }

    const noticeP = document.createElement('p');
    noticeP.className = 'map-popup-disclaimer';
    noticeP.textContent = 'Doğrulanmamış anlık tarama konumudur (canlı GPS değildir).';
    wrapper.appendChild(noticeP);

    if (mode === 'owner-overview' && loc.petDetailUrl) {
      const link = document.createElement('a');
      link.href = loc.petDetailUrl;
      link.className = 'map-popup-link';
      link.textContent = 'Hayvan İlan Detayına Git →';
      wrapper.appendChild(link);
    }

    return wrapper;
  }

  function createPinIcon(L, status) {
    const isLost = status === 'lost';
    return L.divIcon({
      className: 'patinet-map-pin-wrapper',
      html: `<span class="patinet-map-pin ${isLost ? 'patinet-map-pin-lost' : 'patinet-map-pin-safe'}" aria-hidden="true">${isLost ? '🚨' : '🐾'}</span>`,
      iconSize: [34, 34],
      iconAnchor: [17, 17],
      popupAnchor: [0, -16]
    });
  }

  function createUserIcon(L) {
    return L.divIcon({
      className: 'patinet-map-pin-wrapper',
      html: '<span class="patinet-map-pin patinet-map-pin-user" aria-hidden="true">●</span>',
      iconSize: [24, 24],
      iconAnchor: [12, 12],
      popupAnchor: [0, -12]
    });
  }

  if (typeof window.L === 'undefined') {
    hideLoading();
    showMapError(
      'Harita bileşeni yüklenemedi. Aşağıdaki tarama konumları listesinden koordinatları incelemeye devam edebilirsiniz.'
    );
    return;
  }

  const L = window.L;
  if (L.Icon && L.Icon.Default) {
    L.Icon.Default.imagePath = '/vendor/leaflet/images/';
  }

  let map;
  try {
    map = L.map(mapEl, {
      zoomControl: true,
      scrollWheelZoom: true
    }).setView(DEFAULT_CENTER, DEFAULT_ZOOM);
  } catch {
    hideLoading();
    showMapError('Harita başlatılırken bir sorun oluştu. Sayfayı yenileyip tekrar deneyebilirsiniz.');
    return;
  }

  let tileErrorShown = false;
  const tileLayer = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> katkıcıları'
  });

  tileLayer.on('tileerror', () => {
    if (!tileErrorShown) {
      tileErrorShown = true;
      showMapError(
        'OpenStreetMap harita katmanı yüklenirken bağlantı sorunu oluştu. İnternet bağlantınızı kontrol edin; kayıtlı konumlar aşağıda listelenmeye devam etmektedir.'
      );
    }
  });
  tileLayer.addTo(map);

  const markersById = new Map();
  let userLocationMarker = null;
  let userAccuracyCircle = null;

  async function loadLocations() {
    try {
      const res = await fetch(endpoint, {
        headers: { Accept: 'application/json' }
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Konum verileri alınamadı.');
      }

      const locations = Array.isArray(data.locations) ? data.locations : [];
      const boundsPoints = [];

      for (const loc of locations) {
        if (!Number.isFinite(loc.latitude) || !Number.isFinite(loc.longitude)) {
          continue;
        }
        const latLng = [loc.latitude, loc.longitude];
        boundsPoints.push(latLng);

        const marker = L.marker(latLng, {
          icon: createPinIcon(L, loc.petStatus),
          title: `${loc.petName || 'Hayvan'} (${loc.petStatus === 'lost' ? 'Kayıp' : 'Güvende'})`
        }).addTo(map);

        marker.bindPopup(createPopupContent(loc), { maxWidth: 280 });
        markersById.set(String(loc.id), { marker, latLng });

        if (Number.isFinite(loc.accuracyMeters) && loc.accuracyMeters > 0) {
          const isLost = loc.petStatus === 'lost';
          L.circle(latLng, {
            radius: Math.min(loc.accuracyMeters, 5000),
            color: isLost ? '#b91c1c' : '#047857',
            fillColor: isLost ? '#dc2626' : '#10b981',
            fillOpacity: 0.12,
            weight: 1.5
          }).addTo(map);
        }
      }

      if (boundsPoints.length === 1) {
        map.setView(boundsPoints[0], 15);
      } else if (boundsPoints.length > 1) {
        map.fitBounds(boundsPoints, { padding: [36, 36], maxZoom: 16 });
      }
    } catch (err) {
      showMapError(err && err.message ? err.message : 'Konum verileri yüklenemedi.');
    } finally {
      hideLoading();
    }
  }

  loadLocations();

  document.addEventListener('click', (e) => {
    const focusBtn = e.target.closest('.js-focus-location');
    if (!focusBtn) return;
    const id = focusBtn.dataset.locationId;
    const entry = markersById.get(String(id));
    if (!entry) return;

    mapEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
    map.setView(entry.latLng, Math.max(map.getZoom(), 15), { animate: true });
    entry.marker.openPopup();
  });

  if (myLocationBtn) {
    myLocationBtn.addEventListener('click', () => {
      if (!navigator.geolocation || typeof navigator.geolocation.getCurrentPosition !== 'function') {
        showGeoFeedback(
          'Tarayıcınız konum özelliğini desteklemiyor. Haritayı yakınlaştırıp kaydırarak manuel olarak inceleyebilirsiniz.',
          'error'
        );
        return;
      }

      myLocationBtn.disabled = true;
      myLocationBtn.textContent = '⏳ Konumunuz alınıyor…';
      showGeoFeedback(
        'Tarayıcınızdan mevcut konum izni isteniyor. Konumunuz yalnızca haritanızda gösterilir, sunucuya kaydedilmez.',
        'info'
      );

      navigator.geolocation.getCurrentPosition(
        (position) => {
          myLocationBtn.disabled = false;
          myLocationBtn.textContent = '📍 Mevcut Konumumu Haritada Göster';

          const coords = position && position.coords ? position.coords : null;
          if (!coords || !Number.isFinite(coords.latitude) || !Number.isFinite(coords.longitude)) {
            showGeoFeedback('Geçerli konum alınamadı. Haritayı manuel kullanmaya devam edebilirsiniz.', 'error');
            return;
          }

          const latLng = [coords.latitude, coords.longitude];
          if (userLocationMarker) {
            userLocationMarker.remove();
          }
          if (userAccuracyCircle) {
            userAccuracyCircle.remove();
          }

          userLocationMarker = L.marker(latLng, {
            icon: createUserIcon(L),
            title: 'Mevcut konumunuz'
          }).addTo(map);

          const popupNode = document.createElement('div');
          popupNode.className = 'map-popup';
          const heading = document.createElement('strong');
          heading.textContent = 'Mevcut Konumunuz';
          popupNode.appendChild(heading);
          const desc = document.createElement('p');
          desc.className = 'map-popup-line';
          desc.textContent = 'Yalnızca tarayıcınızda görüntülenir; sunucuya kaydedilmez.';
          popupNode.appendChild(desc);
          userLocationMarker.bindPopup(popupNode).openPopup();

          if (Number.isFinite(coords.accuracy) && coords.accuracy > 0) {
            userAccuracyCircle = L.circle(latLng, {
              radius: Math.min(coords.accuracy, 5000),
              color: '#1d4ed8',
              fillColor: '#3b82f6',
              fillOpacity: 0.12,
              weight: 1.5
            }).addTo(map);
          }

          map.setView(latLng, 14, { animate: true });
          showGeoFeedback('Mevcut konumunuz haritada işaretlendi (sunucuya kaydedilmedi).', 'success');
        },
        (geoError) => {
          myLocationBtn.disabled = false;
          myLocationBtn.textContent = '📍 Mevcut Konumumu Haritada Göster';
          let msg = 'Konum alınamadı. Haritayı manuel olarak incelemeye devam edebilirsiniz.';
          if (geoError && geoError.code === 1) {
            msg = 'Konum izni reddedildi. Harita ve kayıtlı tarama konumları normal şekilde çalışmaya devam etmektedir.';
          } else if (geoError && geoError.code === 3) {
            msg = 'Konum alma isteği zaman aşımına uğradı. Tekrar deneyebilir veya haritayı manuel kullanabilirsiniz.';
          }
          showGeoFeedback(msg, 'error');
        },
        {
          enableHighAccuracy: true,
          timeout: 10000,
          maximumAge: 0
        }
      );
    });
  }
})();
