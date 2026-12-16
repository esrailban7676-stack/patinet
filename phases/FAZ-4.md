# FAZ 4 – Kullanıcı Yönetimi ve Yetkilendirme

## 1. Fazın Amacı
Kullanıcıların güvenli şekilde kayıt olmasını, giriş/çıkış yapmasını, oturumlarının yönetilmesini ve yalnızca kendi hayvan verilerine erişebilmesini sağlamak.

## 2. Kapsam
- Kayıt, giriş, çıkış ve profil görüntüleme/güncelleme
- Şifre hashleme ve doğrulama
- Oturum yönetimi (HttpOnly cookie)
- Yetkilendirme ve sahiplik (ownership) ara katmanları (middleware)
- Giriş/kayıt hız sınırlama (rate limiting)

## 3. Teknik Gereksinimler
- Node yerleşik `crypto.scrypt` (veya `argon2`/`bcrypt`) ile tuzlu şifre hashleme
- `HttpOnly`, `SameSite=Lax` oturum çerezleri
- CSRF ve brute-force önlemleri

## 4. Yapılacak İşler
- Auth servislerini (kayıt, giriş, şifre kontrolü) yazmak
- Oturum oluşturma ve doğrulama middleware'ini hazırlamak
- Kaynak sahipliği kontrolü middleware'ini yazmak
- Mobil uyumlu giriş, kayıt ve hesap profili sayfalarını oluşturmak

## 5. TODO Listesi
- [ ] Şifre hashleme ve zaman-sabitli doğrulama (`timingSafeEqual`) yardımcılarını yaz
- [ ] Kayıt uç noktasını ve e-posta/şifre doğrulamasını uygula
- [ ] Giriş ve çıkış uç noktalarını güvenli oturum çereziyle uygula
- [ ] Kimlik doğrulama (`requireAuth`) ve sahiplik (`requirePetOwner`) middleware'lerini yaz
- [ ] Giriş/kayıt uç noktalarına hız sınırlama (rate limit) ekle
- [ ] Kullanıcı profili görüntüleme ve iletişim bilgisi güncelleme sayfasını yap
- [ ] Yetkilendirme ve IDOR engelleme testlerini yaz

## 6. Tamamlanma Kriterleri
- Giriş yapmamış kullanıcılar yönetim paneline erişememelidir.
- Kullanıcı A, Kullanıcı B'ye ait hayvan/profil uç noktalarına istek attığında HTTP 403/404 almalıdır.
- Şifreler veritabanında asla düz metin görünmemelidir.

## 7. Test Senaryoları
- **Senaryo 1:** Yanlış şifre ile ardışık denemelerde rate limit devreye girer.
- **Senaryo 2:** Kullanıcı A'nın oturumuyla `/pets/:b_id` düzenleme isteği reddedilir.

## 8. Olası Problemler
- **Oturum Sabitleme (Session Fixation):** Giriş sırasında her zaman yeni oturum kimliği üretilerek önlenir.

## 9. Güvenlik Kontrolleri
- Çerezlerde `HttpOnly` ve `SameSite` bayraklarının bulunduğu doğrulanır.
- API yanıtlarında `password_hash` alanının asla döndürülmediği kontrol edilir.

## 10. Faz Çıktısı
Güvenli kimlik doğrulama, oturum yönetimi ve yetkilendirme altyapısı.
