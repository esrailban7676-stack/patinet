import { escapeHtml } from '../utils/http.js';

export function renderLayout({ title, body, user = null, csrfToken = '', extraScripts = [], extraStyles = [] }) {
  const safeTitle = escapeHtml(title);
  const csrfMeta = csrfToken ? `<meta name="csrf-token" content="${escapeHtml(csrfToken)}">` : '';
  const navLinks = user
    ? `
      <nav class="nav" aria-label="Hesap menüsü">
        <a href="/dashboard" class="nav-link">Hayvanlarım</a>
        <a href="/map" class="nav-link">Harita</a>
        <a href="/profile" class="nav-link">Hesabım</a>
        <button type="button" id="logout-btn" class="btn btn-secondary btn-sm">Çıkış Yap</button>
      </nav>
    `
    : `
      <nav class="nav" aria-label="Giriş menüsü">
        <a href="/login" class="nav-link">Giriş Yap</a>
        <a href="/register" class="btn btn-primary btn-sm">Kayıt Ol</a>
      </nav>
    `;
  const stylesHtml = extraStyles
    .map((href) => `<link rel="stylesheet" href="${escapeHtml(href)}">`)
    .join('\n  ');
  const scriptsHtml = extraScripts
    .map((src) => `<script src="${escapeHtml(src)}" defer></script>`)
    .join('\n  ');

  return `<!DOCTYPE html>
<html lang="tr">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  ${csrfMeta}
  <title>${safeTitle} – PatiNet</title>
  ${stylesHtml}
  <link rel="stylesheet" href="/styles.css">
</head>
<body>
  <a href="#main-content" class="skip-link">İçeriğe atla</a>
  <header class="header">
    <div class="container header-inner">
      <a href="/" class="brand">🐾 PatiNet</a>
      ${navLinks}
    </div>
  </header>
  <main id="main-content" class="container main-content" tabindex="-1">
    ${body}
  </main>
  <script src="/auth.js" defer></script>
  ${scriptsHtml}
</body>
</html>`;
}

export function renderLoginPage() {
  const body = `
    <section class="card auth-card" aria-labelledby="login-heading">
      <h1 id="login-heading" class="card-title">Giriş Yap</h1>
      <p class="card-subtitle">Evcil hayvan profillerinizi yönetmek için hesabınıza giriş yapın.</p>
      <div id="form-feedback" class="alert hidden" role="alert" aria-live="polite"></div>
      <form id="login-form" class="form" novalidate>
        <div class="field">
          <label for="email">E-posta Adresi</label>
          <input id="email" name="email" type="email" autocomplete="email" required placeholder="ornek@eposta.com">
        </div>
        <div class="field">
          <label for="password">Şifre</label>
          <input id="password" name="password" type="password" autocomplete="current-password" required minlength="8" placeholder="En az 8 karakter">
        </div>
        <button type="submit" class="btn btn-primary btn-block">Giriş Yap</button>
      </form>
      <p class="card-footer">
        Hesabınız yok mu? <a href="/register">Hemen kayıt olun</a>.
      </p>
    </section>
  `;
  return renderLayout({ title: 'Giriş Yap', body });
}

export function renderRegisterPage() {
  const body = `
    <section class="card auth-card" aria-labelledby="register-heading">
      <h1 id="register-heading" class="card-title">Hesap Oluştur</h1>
      <p class="card-subtitle">PatiNet ile dostlarınız için güvenli QR kimlik kartı oluşturun.</p>
      <div id="form-feedback" class="alert hidden" role="alert" aria-live="polite"></div>
      <form id="register-form" class="form" novalidate>
        <div class="field">
          <label for="fullName">Ad Soyad</label>
          <input id="fullName" name="fullName" type="text" autocomplete="name" required minlength="2" maxlength="100" placeholder="Adınız Soyadınız">
        </div>
        <div class="field">
          <label for="email">E-posta Adresi</label>
          <input id="email" name="email" type="email" autocomplete="email" required placeholder="ornek@eposta.com">
        </div>
        <div class="field">
          <label for="phone">Telefon Numarası <span class="optional">(İsteğe bağlı)</span></label>
          <input id="phone" name="phone" type="tel" autocomplete="tel" maxlength="30" placeholder="05XX XXX XX XX">
        </div>
        <div class="field">
          <label for="password">Şifre</label>
          <input id="password" name="password" type="password" autocomplete="new-password" required minlength="8" maxlength="128" placeholder="En az 8 karakter">
        </div>
        <button type="submit" class="btn btn-primary btn-block">Kayıt Ol</button>
      </form>
      <p class="card-footer">
        Zaten hesabınız var mı? <a href="/login">Giriş yapın</a>.
      </p>
    </section>
  `;
  return renderLayout({ title: 'Kayıt Ol', body });
}

export function renderProfilePage({
  user,
  csrfToken,
  telegram = { configured: false, botUsername: '', connected: Boolean(user?.telegramConnected) }
}) {
  const isConnected = Boolean(telegram.connected);
  const statusBadge = isConnected
    ? '<span id="telegram-status-badge" class="status-badge status-safe">✅ Bağlı</span>'
    : '<span id="telegram-status-badge" class="status-badge status-neutral">⚪ Bağlı Değil</span>';

  const configNotice = !telegram.configured
    ? `<div class="alert alert-info" role="note">Sunucu ortamında <code>TELEGRAM_BOT_TOKEN</code> henüz tanımlanmamış. Test veya üretim için <code>.env</code> dosyasına bot bilgilerinizi ekleyin.</div>`
    : '';

  const botNameLine = telegram.botUsername
    ? `<p class="field-help">PatiNet Bot: <strong>@${escapeHtml(telegram.botUsername)}</strong></p>`
    : '';

  const body = `
    <div class="profile-stack">
      <section class="card profile-card" aria-labelledby="profile-heading">
        <h1 id="profile-heading" class="card-title">Hesap Profilim</h1>
        <p class="card-subtitle">İletişim bilgileriniz QR tarama ekranında yalnızca sizin izninizle paylaşılır.</p>
        <div id="form-feedback" class="alert hidden" role="alert" aria-live="polite"></div>
        <form id="profile-form" class="form" novalidate>
          <input type="hidden" name="_csrf" value="${escapeHtml(csrfToken)}">
          <div class="field">
            <label for="email">E-posta Adresi</label>
            <input id="email" type="email" value="${escapeHtml(user.email)}" disabled aria-describedby="email-help">
            <small id="email-help" class="field-help">E-posta adresi güvenlik nedeniyle değiştirilemez.</small>
          </div>
          <div class="field">
            <label for="fullName">Ad Soyad</label>
            <input id="fullName" name="fullName" type="text" required minlength="2" maxlength="100" value="${escapeHtml(user.fullName)}">
          </div>
          <div class="field">
            <label for="phone">Telefon Numarası</label>
            <input id="phone" name="phone" type="tel" maxlength="30" value="${escapeHtml(user.phone || '')}" placeholder="05XX XXX XX XX">
          </div>
          <button type="submit" class="btn btn-primary">Bilgileri Güncelle</button>
        </form>
      </section>

      <section class="card profile-card telegram-card" aria-labelledby="telegram-heading">
        <div class="telegram-header">
          <div>
            <h2 id="telegram-heading" class="section-title">📲 Telegram Bildirimleri</h2>
            <p class="card-subtitle">QR kod okutulduğunda ve konum paylaşıldığında anında Telegram bildirimi alın.</p>
          </div>
          ${statusBadge}
        </div>
        ${configNotice}
        ${botNameLine}
        <div id="telegram-feedback" class="alert hidden" role="status" aria-live="polite"></div>

        <ol class="telegram-steps">
          <li><strong>Eşleştirme Kodu Oluştur</strong> butonuna tıklayın (kod tek kullanımlıktır).</li>
          <li>Üretilen <code>/start ...</code> mesajını Telegram botuna gönderin.</li>
          <li>Eşleştirme tamamlandığında bildirimler otomatik olarak açılır.</li>
        </ol>

        <div id="telegram-code-box" class="telegram-code-box hidden">
          <p class="telegram-code-label">Tek Kullanımlık Bot Komutunuz:</p>
          <code id="telegram-command-text" class="telegram-command"></code>
          <div class="telegram-code-actions">
            <button type="button" id="btn-telegram-copy" class="btn btn-secondary btn-sm">📋 Kodu Kopyala</button>
            <a id="telegram-deeplink" href="#" target="_blank" rel="noopener noreferrer" class="btn btn-primary btn-sm hidden">
              Telegram'da Aç →
            </a>
            <button type="button" id="btn-telegram-sync" class="btn btn-secondary btn-sm">🔄 Bağlantıyı Kontrol Et</button>
          </div>
        </div>

        <div class="telegram-actions">
          <button type="button" id="btn-telegram-link" class="btn btn-primary btn-sm">
            ${isConnected ? 'Yeni Eşleştirme Kodu Oluştur' : '🔗 Eşleştirme Kodu Oluştur'}
          </button>
          <button type="button" id="btn-telegram-test" class="btn btn-secondary btn-sm${isConnected ? '' : ' hidden'}">
            📨 Test Bildirimi Gönder
          </button>
          <button type="button" id="btn-telegram-unlink" class="btn btn-danger btn-sm${isConnected ? '' : ' hidden'}">
            Bağlantıyı Kaldır
          </button>
        </div>
      </section>
    </div>
  `;
  return renderLayout({ title: 'Hesap Profilim', body, user, csrfToken });
}
