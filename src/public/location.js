(function () {
  const card = document.getElementById('location-share-card');
  if (!card) return;

  const shareBtn = document.getElementById('btn-share-location');
  const skipBtn = document.getElementById('btn-skip-location');
  const noteInput = document.getElementById('finderNote');
  const feedbackBox = document.getElementById('location-feedback');
  const contactSection = document.getElementById('public-contact-section');

  const qrToken = card.dataset.qrToken || '';
  const scanLogId = card.dataset.scanLogId ? Number(card.dataset.scanLogId) : null;

  function showFeedback(message, type) {
    if (!feedbackBox) return;
    feedbackBox.textContent = message;
    if (type === 'error') {
      feedbackBox.className = 'alert alert-error';
    } else if (type === 'success') {
      feedbackBox.className = 'alert alert-success';
    } else {
      feedbackBox.className = 'alert alert-info';
    }
  }

  function highlightAlternativeContact() {
    if (!contactSection) return;
    contactSection.classList.add('public-contact-highlight');
    contactSection.scrollIntoView({ behavior: 'smooth', block: 'center' });
    contactSection.focus({ preventScroll: true });
  }

  function setBusy(isBusy) {
    if (!shareBtn) return;
    shareBtn.disabled = isBusy;
    shareBtn.textContent = isBusy ? '⏳ Konum alınıyor, lütfen bekleyin…' : '📍 Anlık Konumumu Paylaş';
  }

  if (skipBtn) {
    skipBtn.addEventListener('click', () => {
      showFeedback(
        'Konum paylaşımı yapılmadı. Aşağıdaki iletişim seçeneklerini kullanarak doğrudan sahibine ulaşabilirsiniz.',
        'info'
      );
      highlightAlternativeContact();
    });
  }

  if (shareBtn) {
    shareBtn.addEventListener('click', () => {
      if (!qrToken) {
        showFeedback('QR bağlantısı doğrulanamadı. Lütfen doğrudan iletişim bilgilerini kullanın.', 'error');
        highlightAlternativeContact();
        return;
      }

      const finderNote = noteInput ? noteInput.value.trim() : '';
      if (finderNote.length > 300) {
        showFeedback('Kısa not en fazla 300 karakter olabilir.', 'error');
        if (noteInput) noteInput.focus();
        return;
      }

      if (!navigator.geolocation || typeof navigator.geolocation.getCurrentPosition !== 'function') {
        showFeedback(
          'Tarayıcınız konum paylaşımını desteklemiyor. Sorun değil — aşağıdaki iletişim bilgileriyle doğrudan sahibine ulaşabilirsiniz.',
          'error'
        );
        highlightAlternativeContact();
        return;
      }

      setBusy(true);
      showFeedback(
        'Tarayıcınızdan konum izni isteniyor. Bu işlem yalnızca tek seferlik anlık konum alır, canlı takip yapmaz.',
        'info'
      );

      navigator.geolocation.getCurrentPosition(
        async (position) => {
          const coords = position && position.coords ? position.coords : null;
          if (!coords || !Number.isFinite(coords.latitude) || !Number.isFinite(coords.longitude)) {
            setBusy(false);
            showFeedback(
              'Geçerli bir konum bilgisi alınamadı. Aşağıdaki iletişim seçenekleriyle sahibine ulaşabilirsiniz.',
              'error'
            );
            highlightAlternativeContact();
            return;
          }

          try {
            const payload = {
              latitude: coords.latitude,
              longitude: coords.longitude,
              accuracyMeters: Number.isFinite(coords.accuracy) ? coords.accuracy : null,
              finderNote: finderNote || null
            };
            if (scanLogId && Number.isInteger(scanLogId) && scanLogId > 0) {
              payload.scanLogId = scanLogId;
            }

            const res = await fetch(`/p/${encodeURIComponent(qrToken)}/location`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(payload)
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
              throw new Error(data.error || 'Konum bilgisi kaydedilemedi.');
            }

            shareBtn.disabled = true;
            shareBtn.textContent = '✅ Anlık Konum Paylaşıldı';
            if (noteInput) noteInput.disabled = true;

            const accuracyInfo = data.accuracyLabel ? ` (${data.accuracyLabel})` : '';
            showFeedback(
              `Teşekkürler! Anlık konumunuz sahibine güvenli şekilde iletildi${accuracyInfo}. Konumunuz artık takip edilmemektedir.`,
              'success'
            );
          } catch (err) {
            setBusy(false);
            showFeedback(
              (err && err.message ? err.message : 'Konum gönderilirken bir hata oluştu.') +
                ' Aşağıdaki iletişim seçeneklerini kullanabilirsiniz.',
              'error'
            );
            highlightAlternativeContact();
          }
        },
        (geoError) => {
          setBusy(false);
          let reason = 'Konum bilgisi alınamadı.';
          if (geoError) {
            if (geoError.code === 1) {
              reason =
                'Konum izni reddedildi. Endişelenmeyin, konum paylaşmadan da aşağıdaki iletişim seçenekleriyle sahibine hemen ulaşabilirsiniz.';
            } else if (geoError.code === 2) {
              reason =
                'Cihazınızdan şu an konum bilgisi alınamıyor. Aşağıdaki iletişim seçenekleriyle sahibine bulunduğunuz yeri tarif edebilirsiniz.';
            } else if (geoError.code === 3) {
              reason =
                'Konum alma işlemi zaman aşımına uğradı. Tekrar deneyebilir veya aşağıdaki iletişim seçenekleriyle sahibine ulaşabilirsiniz.';
            }
          }
          showFeedback(reason, 'error');
          highlightAlternativeContact();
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
