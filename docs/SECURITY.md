# PatiNet – Güvenlik ve Gizlilik Politikası (SECURITY)

Güvenlik, PatiNet projesinin **1 numaralı önceliğidir**. Bu belge tehdit modelini ve zorunlu koruma önlemlerini tanımlar.

---

## 1. Kimlik Doğrulama ve Oturum Güvenliği
- **Şifre Saklama:** Parolalar güçlü tek yönlü hash (`scrypt` / `argon2` / `bcrypt`) ve kullanıcıya özel tuz (salt) ile saklanır.
- **Oturum Çerezleri:** `HttpOnly`, `SameSite=Lax` (ve üretimde HTTPS üzerinde `Secure`) bayraklarıyla korunur.
- **Kaba Kuvvet (Brute-Force) Koruması:** Giriş ve kayıt uç noktalarında hız sınırlama (rate limiting) uygulanır.

## 2. Yetkilendirme ve IDOR Koruması
- Her korumalı işlemde (hayvan güncelleme, fotoğraf silme, durum değiştirme, tarama geçmişi görüntüleme, PDF afiş indirme) `pet.user_id === session.userId` doğrulaması zorunludur.
- Herkese açık QR profili yalnızca `qr_token` üzerinden erişilir; sıralı `pet_id` değerleri herkese açık URL'lerde kullanılmaz.
- `qr_token` en az 128-bit entropiye sahip kriptografik rastgele değer (`crypto.randomBytes(16).toString('hex')` veya benzeri) olarak üretilir.

## 3. Gizlilik ve Konum Koruması
- **Sahibin Konumu Kesinlikle Gizlidir:** Sahibin ev adresi veya özel konumu veritabanında tutulmaz ve hiçbir API/sayfa üzerinden yayınlanmaz.
- **İsteğe Bağlı Bulan Konumu:** Bulan kişiden konum yalnızca tarayıcı Geolocation API izniyle alınır. Konum alınmadan önce amacın ne olduğu ve canlı GPS takibi yapılmadığı açıkça belirtilir.
- **Güvende Modunda Gizlilik:** Hayvan `safe` (Güvende) modundayken gereksiz kişisel bilgiler gizlenir; sahibin belirlediği iletişim tercihlerine uyulur.
- **Veri Saklama Süresi:** Konum koordinatları `LOCATION_RETENTION_DAYS` sonunda otomatik temizlenir.

## 4. Enjeksiyon, XSS ve Dosya Yükleme Güvenliği
- **SQL Injection:** Tüm veritabanı işlemleri parametreli sorgularla yapılır; string birleştirme ile SQL oluşturulmaz.
- **XSS:** Kullanıcı tarafından girilen tüm metinler (hayvan adı, açıklama, bulan kişi notu vb.) HTML çıktısında kaçış karakterlerine dönüştürülür (escape); uygun `Content-Security-Policy` başlıkları uygulanır.
- **Dosya Yükleme (Fotoğraf):** Yalnızca izin verilen MIME türleri ve uzantılar (`image/jpeg`, `image/png`, `image/webp`) kabul edilir; dosya boyutu sınırlandırılır (`MAX_UPLOAD_SIZE_MB`) ve dosya adları sunucu tarafından yeniden oluşturulur.

## 5. Sır Yönetimi ve Harici API Güvenliği
- `TELEGRAM_BOT_TOKEN` ve `SESSION_SECRET` yalnızca `.env` dosyasında ve sunucu belleğinde tutulur; istemci koduna veya Git geçmişine asla yazılmaz.
- Telegram eşleştirmesi tahmin edilemez tek kullanımlık doğrulama kodu ile yapılır; başka bir kullanıcının sohbetine bildirim bağlanması engellenir.
