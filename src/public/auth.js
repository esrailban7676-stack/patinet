(function () {
  function getCsrfToken() {
    const meta = document.querySelector('meta[name="csrf-token"]');
    return meta ? meta.getAttribute('content') || '' : '';
  }

  function showFeedback(message, isError) {
    const box = document.getElementById('form-feedback');
    if (!box) return;
    box.textContent = message;
    box.className = 'alert ' + (isError ? 'alert-error' : 'alert-success');
  }

  async function submitJson(url, method, payload) {
    const headers = { 'Content-Type': 'application/json' };
    const csrf = getCsrfToken();
    if (csrf) {
      headers['x-csrf-token'] = csrf;
    }
    const res = await fetch(url, {
      method,
      headers,
      body: JSON.stringify(payload)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || 'İşlem sırasında bir hata oluştu.');
    }
    return data;
  }

  const loginForm = document.getElementById('login-form');
  if (loginForm) {
    loginForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await submitJson('/api/auth/login', 'POST', {
          email: loginForm.email.value,
          password: loginForm.password.value
        });
        window.location.assign('/dashboard');
      } catch (err) {
        showFeedback(err.message, true);
      }
    });
  }

  const registerForm = document.getElementById('register-form');
  if (registerForm) {
    registerForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await submitJson('/api/auth/register', 'POST', {
          fullName: registerForm.fullName.value,
          email: registerForm.email.value,
          phone: registerForm.phone.value,
          password: registerForm.password.value
        });
        window.location.assign('/dashboard');
      } catch (err) {
        showFeedback(err.message, true);
      }
    });
  }

  const profileForm = document.getElementById('profile-form');
  if (profileForm) {
    profileForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await submitJson('/api/profile', 'PUT', {
          fullName: profileForm.fullName.value,
          phone: profileForm.phone.value
        });
        showFeedback('Profil bilgileriniz başarıyla güncellendi.', false);
      } catch (err) {
        showFeedback(err.message, true);
      }
    });
  }

  const logoutBtn = document.getElementById('logout-btn');
  if (logoutBtn) {
    logoutBtn.addEventListener('click', async () => {
      try {
        await submitJson('/api/auth/logout', 'POST', {});
      } finally {
        window.location.assign('/login');
      }
    });
  }

  function showTelegramFeedback(message, isError) {
    const box = document.getElementById('telegram-feedback');
    if (!box) return;
    box.textContent = message;
    box.className = 'alert ' + (isError ? 'alert-error' : 'alert-success');
  }

  function setTelegramConnectedUi(connected) {
    const badge = document.getElementById('telegram-status-badge');
    const testBtn = document.getElementById('btn-telegram-test');
    const unlinkBtn = document.getElementById('btn-telegram-unlink');
    const linkBtn = document.getElementById('btn-telegram-link');
    const codeBox = document.getElementById('telegram-code-box');

    if (badge) {
      badge.textContent = connected ? '✅ Bağlı' : '⚪ Bağlı Değil';
      badge.className = 'status-badge ' + (connected ? 'status-safe' : 'status-neutral');
    }
    if (testBtn) testBtn.classList.toggle('hidden', !connected);
    if (unlinkBtn) unlinkBtn.classList.toggle('hidden', !connected);
    if (linkBtn) {
      linkBtn.textContent = connected ? 'Yeni Eşleştirme Kodu Oluştur' : '🔗 Eşleştirme Kodu Oluştur';
    }
    if (connected && codeBox) {
      codeBox.classList.add('hidden');
    }
  }

  const tgLinkBtn = document.getElementById('btn-telegram-link');
  if (tgLinkBtn) {
    tgLinkBtn.addEventListener('click', async () => {
      tgLinkBtn.disabled = true;
      try {
        const data = await submitJson('/api/profile/telegram/link', 'POST', {});
        const codeBox = document.getElementById('telegram-code-box');
        const cmdText = document.getElementById('telegram-command-text');
        const deepLink = document.getElementById('telegram-deeplink');

        if (cmdText) cmdText.textContent = data.command || '';
        if (deepLink) {
          if (data.deepLinkUrl) {
            deepLink.href = data.deepLinkUrl;
            deepLink.classList.remove('hidden');
          } else {
            deepLink.classList.add('hidden');
          }
        }
        if (codeBox) codeBox.classList.remove('hidden');
        showTelegramFeedback(
          'Tek kullanımlık eşleştirme kodunuz üretildi. Aşağıdaki komutu Telegram botuna gönderin.',
          false
        );
      } catch (err) {
        showTelegramFeedback(err.message, true);
      } finally {
        tgLinkBtn.disabled = false;
      }
    });
  }

  const tgCopyBtn = document.getElementById('btn-telegram-copy');
  if (tgCopyBtn) {
    tgCopyBtn.addEventListener('click', async () => {
      const cmdText = document.getElementById('telegram-command-text');
      const value = cmdText ? cmdText.textContent : '';
      if (!value) return;
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(value);
          showTelegramFeedback('Komut panoya kopyalandı. Şimdi Telegram botuna yapıştırıp gönderin.', false);
        } else {
          showTelegramFeedback('Kodu seçip kopyalayabilirsiniz: ' + value, false);
        }
      } catch {
        showTelegramFeedback('Kopyalama yapılamadı. Kodu elle seçip kopyalayabilirsiniz.', true);
      }
    });
  }

  const tgSyncBtn = document.getElementById('btn-telegram-sync');
  if (tgSyncBtn) {
    tgSyncBtn.addEventListener('click', async () => {
      tgSyncBtn.disabled = true;
      try {
        const data = await submitJson('/api/profile/telegram/sync', 'POST', {});
        if (data.connected) {
          setTelegramConnectedUi(true);
        }
        showTelegramFeedback(data.message || 'Bağlantı kontrol edildi.', !data.connected);
      } catch (err) {
        showTelegramFeedback(err.message, true);
      } finally {
        tgSyncBtn.disabled = false;
      }
    });
  }

  const tgTestBtn = document.getElementById('btn-telegram-test');
  if (tgTestBtn) {
    tgTestBtn.addEventListener('click', async () => {
      tgTestBtn.disabled = true;
      try {
        const data = await submitJson('/api/profile/telegram/test', 'POST', {});
        showTelegramFeedback(data.message || 'Test bildirimi gönderildi.', false);
      } catch (err) {
        showTelegramFeedback(err.message, true);
      } finally {
        tgTestBtn.disabled = false;
      }
    });
  }

  const tgUnlinkBtn = document.getElementById('btn-telegram-unlink');
  if (tgUnlinkBtn) {
    tgUnlinkBtn.addEventListener('click', async () => {
      const confirmed = window.confirm('Telegram bildirim bağlantısını kaldırmak istediğinize emin misiniz?');
      if (!confirmed) return;
      tgUnlinkBtn.disabled = true;
      try {
        const data = await submitJson('/api/profile/telegram', 'DELETE', {});
        setTelegramConnectedUi(false);
        showTelegramFeedback(data.message || 'Telegram bağlantısı kaldırıldı.', false);
      } catch (err) {
        showTelegramFeedback(err.message, true);
      } finally {
        tgUnlinkBtn.disabled = false;
      }
    });
  }
})();
