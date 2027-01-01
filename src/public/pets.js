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

  const STATUS_FEEDBACK_KEY = 'patinet_status_feedback';

  async function updatePetStatus(petId, status, lostNote) {
    const payload = {
      _csrf: getCsrfToken(),
      status
    };
    if (status === 'lost' && typeof lostNote === 'string') {
      payload.lostNote = lostNote;
    }

    const res = await fetch(`/pets/${petId}/status`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-csrf-token': getCsrfToken()
      },
      body: JSON.stringify(payload)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || 'Durum güncellenemedi.');
    }
    return data;
  }

  function renderSavedStatusFeedback() {
    const box = document.getElementById('dashboard-feedback');
    if (!box) return;
    let raw = null;
    try {
      raw = window.sessionStorage.getItem(STATUS_FEEDBACK_KEY);
      if (raw) {
        window.sessionStorage.removeItem(STATUS_FEEDBACK_KEY);
      }
    } catch {
      return;
    }
    if (!raw) return;

    let info;
    try {
      info = JSON.parse(raw);
    } catch {
      return;
    }
    if (!info || !info.message) return;

    box.textContent = '';
    box.className = 'alert alert-feedback-row ' + (info.isLost ? 'alert-warning' : 'alert-success');

    const msgSpan = document.createElement('span');
    msgSpan.textContent = info.message;
    box.appendChild(msgSpan);

    if (info.undoPetId && info.undoStatus) {
      const undoBtn = document.createElement('button');
      undoBtn.type = 'button';
      undoBtn.className = 'btn btn-secondary btn-sm js-undo-status';
      undoBtn.textContent = info.undoStatus === 'safe' ? 'Yanlışlıkla Bastım – Güvende Yap' : 'Geri Al';
      undoBtn.dataset.petId = String(info.undoPetId);
      undoBtn.dataset.nextStatus = String(info.undoStatus);
      box.appendChild(undoBtn);
    }
  }

  renderSavedStatusFeedback();

  const statusForm = document.getElementById('pet-status-form');
  if (statusForm) {
    statusForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const petId = statusForm.dataset.petId;
      const currentStatus = statusForm.dataset.currentStatus;
      const lostNote = statusForm.lostNote ? statusForm.lostNote.value.trim() : '';

      if (lostNote.length > 500) {
        showBox('dashboard-feedback', 'Kayıp notu en fazla 500 karakter olabilir.', true);
        return;
      }

      try {
        const data = await updatePetStatus(petId, 'lost', lostNote);
        const message =
          currentStatus === 'lost'
            ? 'Kayıp notu güncellendi ve QR profiline yansıtıldı.'
            : data.message || 'Hayvan Kayıp moduna alındı.';
        try {
          window.sessionStorage.setItem(
            STATUS_FEEDBACK_KEY,
            JSON.stringify({
              message,
              isLost: true,
              undoPetId: currentStatus === 'safe' ? petId : null,
              undoStatus: currentStatus === 'safe' ? 'safe' : null
            })
          );
        } catch {
          // sessionStorage erişilemezse sessizce devam et
        }
        window.location.reload();
      } catch (err) {
        showBox('dashboard-feedback', err.message, true);
      }
    });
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
    const statusToggleBtn = e.target.closest('.js-toggle-status, .js-detail-status-safe, .js-undo-status');
    if (statusToggleBtn) {
      const petId = statusToggleBtn.dataset.petId;
      const nextStatus = statusToggleBtn.dataset.nextStatus || 'safe';
      const isUndo = statusToggleBtn.classList.contains('js-undo-status');

      statusToggleBtn.disabled = true;
      try {
        const data = await updatePetStatus(petId, nextStatus);
        try {
          window.sessionStorage.setItem(
            STATUS_FEEDBACK_KEY,
            JSON.stringify({
              message: data.message || 'Durum güncellendi.',
              isLost: nextStatus === 'lost',
              undoPetId: !isUndo && nextStatus === 'lost' ? petId : null,
              undoStatus: !isUndo && nextStatus === 'lost' ? 'safe' : null
            })
          );
        } catch {
          // sessionStorage erişilemezse sessizce devam et
        }
        window.location.reload();
      } catch (err) {
        statusToggleBtn.disabled = false;
        showBox('dashboard-feedback', err.message, true);
      }
      return;
    }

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
      return;
    }

    const ownerPhoneBtn = e.target.closest('.js-toggle-owner-phone');
    if (ownerPhoneBtn) {
      const petId = ownerPhoneBtn.dataset.petId;
      const nextShow = ownerPhoneBtn.dataset.nextShow === '1';
      ownerPhoneBtn.disabled = true;

      try {
        const res = await fetch(`/api/pets/${petId}/privacy`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            'x-csrf-token': getCsrfToken()
          },
          body: JSON.stringify({
            _csrf: getCsrfToken(),
            showOwnerPhone: nextShow
          })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.error || 'Telefon gizlilik ayarı güncellenemedi.');
        }
        window.location.reload();
      } catch (err) {
        ownerPhoneBtn.disabled = false;
        showBox('contacts-feedback', err.message, true);
      }
      return;
    }

    const contactVisBtn = e.target.closest('.js-toggle-contact-visibility');
    if (contactVisBtn) {
      const petId = contactVisBtn.dataset.petId;
      const contactId = contactVisBtn.dataset.contactId;
      const nextPublic = contactVisBtn.dataset.nextPublic === '1';
      contactVisBtn.disabled = true;

      try {
        const res = await fetch(`/api/pets/${petId}/contacts/${contactId}`, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            'x-csrf-token': getCsrfToken()
          },
          body: JSON.stringify({
            _csrf: getCsrfToken(),
            isPublicOnQr: nextPublic
          })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.error || 'Görünürlük ayarı güncellenemedi.');
        }
        window.location.reload();
      } catch (err) {
        contactVisBtn.disabled = false;
        showBox('contacts-feedback', err.message, true);
      }
      return;
    }

    const editContactBtn = e.target.closest('.js-edit-contact');
    if (editContactBtn) {
      const form = document.getElementById('contact-form');
      if (!form) return;
      const heading = document.getElementById('contact-form-heading');
      const submitBtn = document.getElementById('contact-submit-btn');
      const cancelBtn = document.getElementById('contact-cancel-edit');

      document.getElementById('contactId').value = editContactBtn.dataset.contactId || '';
      document.getElementById('contactType').value = editContactBtn.dataset.contactType || 'emergency';
      document.getElementById('contactName').value = editContactBtn.dataset.contactName || '';
      document.getElementById('contactPhone').value = editContactBtn.dataset.contactPhone || '';
      document.getElementById('contactNote').value = editContactBtn.dataset.contactNote || '';
      document.getElementById('contactIsPublic').checked = editContactBtn.dataset.contactPublic === '1';

      if (heading) heading.textContent = 'İletişim Kişisini Düzenle';
      if (submitBtn) submitBtn.textContent = 'Değişiklikleri Kaydet';
      if (cancelBtn) cancelBtn.classList.remove('hidden');

      form.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      document.getElementById('contactName').focus();
      return;
    }

    const deleteContactBtn = e.target.closest('.js-delete-contact');
    if (deleteContactBtn) {
      const petId = deleteContactBtn.dataset.petId;
      const contactId = deleteContactBtn.dataset.contactId;
      const contactName = deleteContactBtn.dataset.contactName || 'bu kişi';
      const confirmed = window.confirm(
        `"${contactName}" iletişim kaydını silmek istediğinize emin misiniz?`
      );
      if (!confirmed) return;

      deleteContactBtn.disabled = true;
      try {
        const res = await fetch(`/api/pets/${petId}/contacts/${contactId}`, {
          method: 'DELETE',
          headers: {
            'Content-Type': 'application/json',
            'x-csrf-token': getCsrfToken()
          },
          body: JSON.stringify({ _csrf: getCsrfToken() })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.error || 'İletişim kişisi silinemedi.');
        }
        window.location.reload();
      } catch (err) {
        deleteContactBtn.disabled = false;
        showBox('contacts-feedback', err.message, true);
      }
    }
  });

  const contactForm = document.getElementById('contact-form');
  if (contactForm) {
    const cancelBtn = document.getElementById('contact-cancel-edit');
    function resetContactFormMode() {
      contactForm.reset();
      const idInput = document.getElementById('contactId');
      if (idInput) idInput.value = '';
      const publicInput = document.getElementById('contactIsPublic');
      if (publicInput) publicInput.checked = true;
      const heading = document.getElementById('contact-form-heading');
      if (heading) heading.textContent = 'Yeni Acil Kişi veya Veteriner Ekle';
      const submitBtn = document.getElementById('contact-submit-btn');
      if (submitBtn) submitBtn.textContent = '+ Kişiyi Ekle';
      if (cancelBtn) cancelBtn.classList.add('hidden');
    }

    if (cancelBtn) {
      cancelBtn.addEventListener('click', () => {
        resetContactFormMode();
      });
    }

    contactForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const petId = contactForm.dataset.petId;
      const contactId = (document.getElementById('contactId')?.value || '').trim();
      const contactType = document.getElementById('contactType')?.value || 'emergency';
      const name = (document.getElementById('contactName')?.value || '').trim();
      const phone = (document.getElementById('contactPhone')?.value || '').trim();
      const clinicOrNote = (document.getElementById('contactNote')?.value || '').trim();
      const isPublicOnQr = Boolean(document.getElementById('contactIsPublic')?.checked);

      if (name.length < 2) {
        showBox('contacts-feedback', 'Lütfen kişi veya veteriner adını (en az 2 karakter) girin.', true);
        document.getElementById('contactName')?.focus();
        return;
      }
      if (!phone) {
        showBox('contacts-feedback', 'Lütfen telefon numarasını girin.', true);
        document.getElementById('contactPhone')?.focus();
        return;
      }

      const submitBtn = document.getElementById('contact-submit-btn');
      if (submitBtn) submitBtn.disabled = true;

      const isEdit = Boolean(contactId);
      const endpoint = isEdit
        ? `/api/pets/${petId}/contacts/${contactId}`
        : `/api/pets/${petId}/contacts`;
      const method = isEdit ? 'PUT' : 'POST';

      try {
        const res = await fetch(endpoint, {
          method,
          headers: {
            'Content-Type': 'application/json',
            'x-csrf-token': getCsrfToken()
          },
          body: JSON.stringify({
            _csrf: getCsrfToken(),
            contactType,
            name,
            phone,
            clinicOrNote,
            isPublicOnQr
          })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(data.error || 'İletişim kişisi kaydedilemedi.');
        }
        resetContactFormMode();
        window.location.reload();
      } catch (err) {
        showBox('contacts-feedback', err.message, true);
      } finally {
        if (submitBtn) submitBtn.disabled = false;
      }
    });
  }
})();
