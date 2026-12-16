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
})();
