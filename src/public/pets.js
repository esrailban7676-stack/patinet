(function () {
  function getCsrfToken() {
    const meta = document.querySelector('meta[name="csrf-token"]');
    return meta ? meta.getAttribute('content') || '' : '';
  }

  function showBox(id, message, isError) {
    const box = document.getElementById(id);
    if (!box) return;
    box.textContent = message;
    box.className = 'alert ' + (isError ? 'alert-error' : 'alert-success');
  }

  const petForm = document.getElementById('pet-form');
  if (petForm) {
    petForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const name = petForm.name.value.trim();
      const species = petForm.species.value.trim();
      const maxMb = Number(petForm.dataset.maxMb || '5');

      if (!name) {
        showBox('form-feedback', 'Lütfen hayvanın adını girin.', true);
        petForm.name.focus();
        return;
      }
      if (!species) {
        showBox('form-feedback', 'Lütfen hayvanın türünü girin.', true);
        petForm.species.focus();
        return;
      }

      const photoInput = petForm.photo;
      if (photoInput && photoInput.files && photoInput.files.length > 0) {
        const file = photoInput.files[0];
        const allowedTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);
        if (!allowedTypes.has((file.type || '').toLowerCase())) {
          showBox('form-feedback', 'Yalnızca JPEG, PNG veya WebP formatında fotoğraf yükleyebilirsiniz.', true);
          return;
        }
        if (file.size > maxMb * 1024 * 1024) {
          showBox('form-feedback', `Seçilen fotoğraf çok büyük. En fazla ${maxMb} MB yükleyebilirsiniz.`, true);
          return;
        }
      }

      const formData = new FormData();
      formData.append('_csrf', getCsrfToken());
      formData.append('name', name);
      formData.append('species', species);
      formData.append('breed', petForm.breed.value.trim());
      formData.append('ageText', petForm.ageText.value.trim());
      formData.append('description', petForm.description.value.trim());
      formData.append('showOwnerPhone', petForm.showOwnerPhone.checked ? '1' : '0');

      if (petForm.removePhoto && petForm.removePhoto.checked) {
        formData.append('removePhoto', '1');
      }
      if (photoInput && photoInput.files && photoInput.files.length > 0) {
        formData.append('photo', photoInput.files[0]);
      }

      const isEdit = petForm.dataset.mode === 'edit';
      const petId = petForm.dataset.petId;
      const url = isEdit ? `/api/pets/${petId}` : '/api/pets';
      const method = isEdit ? 'PUT' : 'POST';

      try {
        const res = await fetch(url, {
          method,
          headers: { 'x-csrf-token': getCsrfToken() },
          body: formData
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.error || 'Kayıt sırasında bir hata oluştu.');
        }
        window.location.assign(`/pets/${data.pet.id}`);
      } catch (err) {
        showBox('form-feedback', err.message, true);
      }
    });
  }

  document.addEventListener('click', async (e) => {
    const btn = e.target.closest('.js-delete-pet');
    if (!btn) return;

    const petId = btn.dataset.petId;
    const petName = btn.dataset.petName || 'bu hayvan';
    const confirmed = window.confirm(
      `"${petName}" profilini silmek istediğinize emin misiniz? Bu işlem geri alınamaz.`
    );
    if (!confirmed) return;

    try {
      const res = await fetch(`/api/pets/${petId}`, {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          'x-csrf-token': getCsrfToken()
        },
        body: JSON.stringify({ _csrf: getCsrfToken() })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Silme işlemi başarısız oldu.');
      }

      if (btn.dataset.redirect) {
        window.location.assign(btn.dataset.redirect);
        return;
      }

      const card = btn.closest('.pet-card');
      if (card) {
        card.remove();
      }
      if (!document.querySelector('.pet-card')) {
        window.location.reload();
        return;
      }
      showBox('dashboard-feedback', `"${petName}" profili silindi.`, false);
    } catch (err) {
      showBox('dashboard-feedback', err.message, true);
    }
  });

  document.addEventListener('click', async (e) => {
    const printBtn = e.target.closest('.js-print-qr');
    if (printBtn) {
      window.print();
      return;
    }

    const regenBtn = e.target.closest('.js-regenerate-qr');
    if (regenBtn) {
      const petId = regenBtn.dataset.petId;
      const confirmed = window.confirm(
        'QR kodu yenilediğinizde önceki basılı QR kodlar artık çalışmayacaktır. Devam etmek istiyor musunuz?'
      );
      if (!confirmed) return;

      try {
        const res = await fetch(`/api/pets/${petId}/qr/regenerate`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-csrf-token': getCsrfToken()
          },
          body: JSON.stringify({ _csrf: getCsrfToken() })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.error || 'QR kod yenilenemedi.');
        }
        window.location.reload();
      } catch (err) {
        showBox('dashboard-feedback', err.message, true);
      }
      return;
    }

    const toggleBtn = e.target.closest('.js-toggle-qr');
    if (toggleBtn) {
      const petId = toggleBtn.dataset.petId;
      const nextActive = toggleBtn.dataset.nextActive === '1';

      try {
        const res = await fetch(`/api/pets/${petId}/qr/toggle`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-csrf-token': getCsrfToken()
          },
          body: JSON.stringify({
            _csrf: getCsrfToken(),
            isActive: nextActive
          })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.error || 'QR durumu güncellenemedi.');
        }
        window.location.reload();
      } catch (err) {
        showBox('dashboard-feedback', err.message, true);
      }
    }
  });
})();
