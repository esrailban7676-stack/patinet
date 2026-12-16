# FAZ 2 – Proje Altyapısı ve Geliştirme Ortamı

## 1. Fazın Amacı
Node.js tabanlı uygulama iskeletini, klasör yapısını, ortam değişkeni yönetimini, temel HTTP sunucusunu ve Git/GitHub sürüm kontrolü altyapısını kurmak.

## 2. Kapsam
- `git init` ve uzak GitHub deposu bağlantısı
- `package.json` oluşturulması ve temel bağımlılıkların seçimi
- `src/` klasör yapısının (routes, controllers, services, db, views, public) kurulması
- `.env` ve `.env.example` yapılandırması
- Sağlık kontrolü (healthcheck) uç noktası ve temel test çalıştırıcısı

## 3. Teknik Gereksinimler
- Node.js `v24.16.0` (Windows ortamında `npm.cmd` uyumluluğu)
- Minimum bağımlılık ilkesi (Node yerleşik `node:test`, `--env-file` vb. öncelikli değerlendirilir)
- `.gitignore` ile `.env`, `node_modules/` ve veritabanı dosyalarının korunması

## 4. Yapılacak İşler
- Yerel Git deposunu başlatmak ve ilk temiz commit'i hazırlamak
- `package.json` ve temel `src/` dizin ağacını oluşturmak
- Sunucu başlangıç ve graceful shutdown yapısını kurmak
- `TECH_STACK.md` dosyasını kurulan gerçek paket sürümleriyle güncellemek

## 5. TODO Listesi
- [x] Yerel Git deposunu başlat (`git init`) ve `.gitignore` kurallarını doğrula
- [x] `package.json` oluştur ve `start`, `dev`, `test` betiklerini tanımla
- [x] Çekirdek HTTP sunucu çerçevesini kur ve temel güvenlik başlıklarını ekle
- [x] `src/` alt klasör yapısını oluştur (`routes`, `services`, `db`, `public`, `views`)
- [x] `.env.example` dosyasından yerel `.env` oluştur (Git'e eklenmediğini doğrula)
- [x] `/health` uç noktasını oluştur ve temel başlangıç testini yaz
- [x] Kurulan paket sürümlerini `package.json` üzerinden doğrulayarak `TECH_STACK.md` dosyasını güncelle

## 6. Tamamlanma Kriterleri
- `npm.cmd start` ve `npm.cmd test` komutları hatasız çalışmalıdır.
- `/health` uç noktası HTTP 200 yanıtı dönmelidir.
- `git status` çıktısında `.env` veya `node_modules/` izlenmiyor olmalıdır.

## 7. Test Senaryoları
- **Senaryo 1:** Sunucu başlatılır, `/health` isteğine 200 OK ve JSON durum yanıtı alınır.
- **Senaryo 2:** Eksik veya geçersiz ortam değişkeninde sunucunun güvenli hata mesajıyla durduğu doğrulanır.

## 8. Olası Problemler
- **Windows PowerShell ExecutionPolicy:** `npm` yerine `npm.cmd` gerekebilir → Dokümantasyon ve betiklerde uyumluluk notu tutulur.

## 9. Güvenlik Kontrolleri
- `.env` dosyasının `.gitignore` içinde olduğu ve Git'e eklenmediği `git status` ile doğrulanır.
- Hata yanıtlarında sunucu yığın izlerinin (stack trace) üretim modunda gizlendiği kontrol edilir.

## 10. Faz Çıktısı
Çalışan boş uygulama iskeleti, yapılandırılmış Git deposu ve güncellenmiş `TECH_STACK.md`.
