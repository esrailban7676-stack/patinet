# PatiNet – Teknoloji Yığını (TECH_STACK)

Bu belge, PatiNet projesinde kullanılan ve planlanan teknolojileri, seçim gerekçelerini ve doğrulanmış sürümlerini içerir.

> **Sürüm Doğrulama Kuralı:** Bu dosyada yalnızca terminal çıktısı, `package.json` veya lockfile üzerinden doğrudan doğrulanmış sürümler yer alır. Henüz kurulmamış paketler için sürüm tahmini yapılmaz.

---

## 1. Mevcut Ortamda Doğrulanmış Araçlar

Mevcut çalışma ortamında (`c:\Users\esrai\OneDrive\Desktop\patinet`) yapılan terminal kontrolleriyle doğrulanmış sürümler:

| Teknoloji | Rolü | Doğrulanmış Sürüm | Doğrulama Kaynağı |
| :--- | :--- | :--- | :--- |
| **Node.js** | Sunucu tarafı çalışma ortamı | `v24.16.0` | `node -v` |
| **npm** | Paket yöneticisi | `11.13.0` | `npm.cmd -v` |
| **Git** | Sürüm kontrol sistemi | `2.56.0.windows.2` | `git --version` |

> **Windows Notu:** PowerShell yürütme politikası `npm.ps1` betiğini engellediğinde terminalde `npm.cmd` kullanılmalıdır.

---

## 2. Uygulama Teknolojileri (Doğrulanmış ve Planlanan)

`package.json` (`patinet@0.1.0`) oluşturulmuş ve **FAZ 2** kapsamında sıfır harici bağımlılık ilkesiyle Node.js `v24.16.0` yerleşik modülleri devreye alınmıştır. Diğer katmanların kesin paket seçimleri ve sürümleri ilgili fazlarda `package.json` üzerinden doğrulanarak bu tabloya işlenecektir.

| Katman / İhtiyaç | Teknoloji | Değerlendirme ve Seçim Gerekçesi | Durum |
| :--- | :--- | :--- | :--- |
| **Web Sunucusu / API** | Node.js yerleşik `node:http` (`v24.16.0`) | Hafif, sıfır harici bağımlılık, tam başlık ve hata kontrolü | Aktif (FAZ 2) |
| **Ortam Değişkenleri** | Node.js yerleşik `--env-file-if-exists=.env` (`v24.16.0`) | Ek paket gerektirmeden `.env` yükleme ve doğrulama | Aktif (FAZ 2) |
| **Test Çalıştırıcısı** | Node.js yerleşik `node:test` (`v24.16.0`) | Sıfır ek bağımlılıkla hızlı birim ve entegrasyon testleri | Aktif (FAZ 2) |
| **Veritabanı** | Node.js yerleşik `node:sqlite` (`v24.16.0`) | Tek dosya, WAL modu, indeksli parametreli sorgular, çevrimiçi `backup` + otomatik yedek rotasyonu ve saklama temizliği | Aktif (FAZ 3–12) |
| **Şablonlama / Arayüz** | HTML5, CSS3, Vanilla JavaScript | Sıfır derleme karmaşıklığı, hızlı mobil yükleme (`ETag` + `Cache-Control`), 360px–430px uyumlu erişilebilir arayüz | Aktif (FAZ 4–12) |
| **Harita** | `leaflet` (`^1.9.4`) + OpenStreetMap | Ücretsiz, API anahtarı gerektirmeyen açık harita çözümü; Leaflet varlıkları yerel (`/vendor/leaflet/*`) sunulur | Aktif (FAZ 8) |
| **QR Kod Üretimi** | `qrcode` (`^1.5.4`) | PNG/SVG/DataURL çıktısı ile hem web hem PDF/yazdırma desteği | Aktif (FAZ 6) |
| **PDF Afiş Üretimi** | `pdfkit` (`^0.22.0`) + gömülü `Noto Sans` (`.ttf`, OFL) | Sunucu tarafında Türkçe karakter (`ÇĞİÖŞÜçğıöşü`, UTF-8) destekli, yazdırmaya hazır A4 PDF üretimi | Aktif (FAZ 11) |
| **Bildirim** | Telegram Bot API (Node yerleşik `fetch` + `AbortController`) | Ek SDK bağımlılığı olmadan asenkron, zaman aşımlı ve hata izolasyonlu HTTPS çağrısı | Aktif (FAZ 9) |
| **Üretim / Ters Vekil** | Caddy veya Nginx (TLS 1.2/1.3 HTTPS) | Geolocation API ve `Secure` çerezler için HTTPS sonlandırma, `HSTS` ve `TRUST_PROXY` entegrasyonu (`deploy/`) | Aktif (FAZ 12) |
| **Geliştirme Ortamı** | Antigravity IDE, GitHub | AI destekli geliştirme ve sürüm kontrolü | Aktif |

---

## 3. Bağımlılık Politikası

- Node.js `v24.16.0` içinde yerleşik gelen özellikler (`fetch`, `crypto`, `--env-file`, `node:test`, `node:sqlite`) öncelikle değerlendirilir; aynı işi yapan harici paketler gereksiz yere eklenmez.
- Eklenen her npm paketi için `package.json` ve `package-lock.json` güncellenir ve sürüm bu dosyaya işlenir.
