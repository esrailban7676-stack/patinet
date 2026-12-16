# PatiNet – Sistem Mimarisi (SYSTEM_ARCHITECTURE)

Bu belge PatiNet uygulamasının yüksek seviyeli bileşen mimarisini, veri akışlarını ve tasarım kararlarını özetler.

---

## 1. Mimari Yaklaşım

PatiNet, bakım maliyeti düşük, mobil bağlantıda hızlı açılan ve ek harici servis bağımlılığı minimal olan **monolitik web uygulaması** olarak tasarlanmıştır:

- **Sunucu Katmanı (Node.js):** HTTP yönlendirme, oturum/kimlik doğrulama, yetkilendirme, dosya yükleme, QR üretimi, PDF afiş oluşturma ve Telegram Bot API çağrıları.
- **Veri Katmanı (SQLite):** Tek dosya üzerinde ilişkisel veri saklama, parametreli sorgular, indeksli erişim ve planlı yedekleme/temizleme.
- **İstemci Katmanı (Mobil Öncelikli Web):** Herkese açık QR profil sayfaları, sahip yönetim paneli, tarayıcı Geolocation API ve Leaflet/OpenStreetMap harita görünümü.

---

## 2. Temel Bileşenler

| Bileşen | Sorumluluk | Erişim Düzeyi |
| :--- | :--- | :--- |
| **Auth & Session Modülü** | Kayıt, giriş/çıkış, oturum doğrulama, sahiplik kontrolü | Özel / Kimlik doğrulamalı |
| **Pet Management Modülü** | Hayvan CRUD, fotoğraf yükleme, Güvende/Kayıp mod değişimi | Yalnızca sahip kullanıcı |
| **Public QR Profile Modülü** | `qr_token` ile hayvan profili sunumu, gizlilik filtresi | Herkese açık (salt okunur) |
| **Location & Scan Modülü** | Tarama kaydı, isteğe bağlı Geolocation koordinat alımı, harita verisi | Tarama herkese açık; geçmiş yalnızca sahibe |
| **Telegram Notification Modülü** | Asenkron bildirim kuyruğu/çağrısı, hata izolasyonu | Sunucu içi servis |
| **Emergency & Vet Modülü** | Acil durum kişileri ve veteriner yönetimi, görünürlük filtreleme | Yönetim sahibe; izinli alanlar halka açık |
| **Poster PDF Modülü** | Türkçe destekli A4 kayıp afişi üretimi (fotoğraf + bilgi + QR) | Yalnızca sahip kullanıcı |

---

## 3. Ana Veri Akışı: QR Tarama ve Konum Paylaşımı

1. Bulan kişi hayvanın tasmasındaki QR kodu okutur (`GET /p/:qrToken`).
2. Sunucu `qr_token` değerini doğrular, devre dışı veya geçersizse güvenli hata sayfası döner.
3. Aktif profil için yalnızca herkese açık alanlar (ad, fotoğraf, tür/ırk/yaş, mod durumu, izinli iletişim seçenekleri) döndürülür; sahibinin özel adresi/konumu asla gönderilmez.
4. Sunucu tarama olayını kaydeder ve varsa sahibine **asenkron** olarak Telegram bildirimi başlatır (Telegram hatası sayfanın açılmasını geciktirmez veya bozmaz).
5. Sayfa, canlı GPS takibi olmadığını açıklayarak bulan kişiden isteğe bağlı konum izni ister:
   - **İzin verilirse:** Tarayıcı koordinatları `POST /p/:qrToken/location` ile sunucuya iletilir, kaydedilir ve sahibine konum bağlantılı güncelleme gönderilir.
   - **İzin reddedilirse:** Hata verilmeden telefon/acil kişi veya iletişim alternatifleri öne çıkarılır.
