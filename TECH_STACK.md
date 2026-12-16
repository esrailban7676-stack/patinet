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

## 2. Planlanan Uygulama Teknolojileri (Henüz Kurulmadı)

Mevcut klasör analiz aşamasındadır (`package.json` henüz oluşturulmamıştır). Aşağıdaki teknolojiler gereksinimleri gereksiz bağımlılık eklemeden karşılamak üzere planlanmıştır; kesin paket seçimleri ve sürümleri **FAZ 2** ve **FAZ 3** kurulumları sırasında `package.json` üzerinden doğrulanarak bu tabloya işlenecektir.

| Katman / İhtiyaç | Planlanan Teknoloji | Değerlendirme ve Seçim Gerekçesi | Durum |
| :--- | :--- | :--- | :--- |
| **Web Sunucusu / API** | Express (veya Node yerleşik `http` + hafif yönlendirici) | Hafif, yaygın, orta katman (middleware) yönetimi kolay | Planlanan (FAZ 2) |
| **Veritabanı** | SQLite (Node `v24.16.0` yerleşik `node:sqlite` veya `better-sqlite3`) | Tek dosya, sıfır harici servis maliyeti; `node:sqlite` ek derleme gerektirmez | Planlanan (FAZ 3) |
| **Şablonlama / Arayüz** | HTML5, CSS3, Vanilla JavaScript | Sıfır derleme karmaşıklığı, hızlı mobil yükleme, düşük bakım maliyeti | Planlanan (FAZ 2) |
| **Harita** | Leaflet + OpenStreetMap | Ücretsiz, API anahtarı gerektirmeyen açık harita çözümü | Planlanan (FAZ 8) |
| **QR Kod Üretimi** | `qrcode` (npm paketi) | PNG/SVG/DataURL çıktısı ile hem web hem PDF/yazdırma desteği | Planlanan (FAZ 6) |
| **PDF Afiş Üretimi** | `pdfkit` (veya tarayıcı uyumlu hafif PDF kütüphanesi) | Sunucu tarafında Türkçe karakter (UTF-8 / uygun font) destekli A4 PDF üretimi | Planlanan (FAZ 11) |
| **Bildirim** | Telegram Bot API (Node yerleşik `fetch` ile doğrudan HTTPS) | Ek SDK bağımlılığı olmadan doğrudan API çağrısı yapılabilir | Planlanan (FAZ 9) |
| **Ortam Değişkenleri** | Node yerleşik `--env-file` veya `dotenv` | Node 24 yerleşik `.env` desteği sayesinde ek paket gerekmeyebilir | Planlanan (FAZ 2) |
| **Geliştirme Ortamı** | Antigravity IDE, GitHub | AI destekli geliştirme ve sürüm kontrolü | Aktif |

---

## 3. Bağımlılık Politikası

- Node.js `v24.16.0` içinde yerleşik gelen özellikler (`fetch`, `crypto`, `--env-file`, `node:test`, `node:sqlite`) öncelikle değerlendirilir; aynı işi yapan harici paketler gereksiz yere eklenmez.
- Eklenen her npm paketi için `package.json` ve `package-lock.json` güncellenir ve sürüm bu dosyaya işlenir.
