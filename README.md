<div align="center">

# 🐾 PatiNet
### QR Tabanlı Kayıp Hayvan Bulma ve Takip Sistemi

[![Durum](https://img.shields.io/badge/Durum-FAZ_12_Tamamlandı_(v1.0_Hazır)-2ea44f?style=for-the-badge)]()
[![Node.js](https://img.shields.io/badge/Node.js-v24.16.0-339933?style=for-the-badge&logo=node.js&logoColor=white)](TECH_STACK.md)
[![SQLite](https://img.shields.io/badge/Veritabanı-SQLite-003B57?style=for-the-badge&logo=sqlite&logoColor=white)](docs/DATABASE_SCHEMA.md)
[![Öncelik](https://img.shields.io/badge/1._Öncelik-Güvenlik-d73a49?style=for-the-badge)](docs/SECURITY.md)

**Ek donanım, şarj veya mobil uygulama gerektirmeden** evcil hayvanların tasmasındaki benzersiz QR kod aracılığıyla sahipleriyle hızlı ve güvenli iletişim kurulmasını sağlayan web tabanlı sistem.

[Yol Haritası](ROADMAP.md) • [AI Kuralları](AI_RULES.md) • [Teknoloji Yığını](TECH_STACK.md) • [Proje Makalesi](PROJE_MAKALESI.md) • [Sistem Mimarisi](docs/SYSTEM_ARCHITECTURE.md)

</div>

---

## 🎯 Neden PatiNet?

Evcil hayvanlar kaybolduğunda fiziksel künyelerdeki bilgiler eskiyebilir, GPS cihazları ise pahalı, ağır ve şarj bağımlıdır. **PatiNet**, pasif bir QR kimliği ile dinamik bir web altyapısını birleştirerek bulan kişinin standart telefon kamerasıyla saniyeler içinde hayvanın profiline ve sahibine ulaşmasını sağlar.

> [!IMPORTANT]
> **Önemli Teknik İlke (Canlı GPS Değildir):**
> QR kod kendi başına canlı GPS konumu üretemez. Konum bilgisi **yalnızca** QR kodu okutan kişinin tarayıcı üzerinden açıkça konum izni vermesi halinde, tarama anındaki konum olarak alınır. İzin verilmezse sistem alternatif iletişim kanallarını sunar.

---

## ✨ Temel Özellikler

| Özellik | Açıklama |
| :--- | :--- |
| 🐶 **Çoklu Hayvan Profili** | Tek hesaptan birden fazla hayvan ekleme, fotoğraf yükleme ve güncel bilgi yönetimi |
| 🚨 **Güvende / Kayıp Modu** | Tek tuşla durum değişimi ve herkese açık profilde anlık kayıp uyarısı |
| 🔐 **Tahmin Edilemez QR Kod** | Kriptografik rastgele `qr_token`, PNG/SVG indirme, yazdırma ve tarama geçmişi |
| 📍 **İsteğe Bağlı Konum & Harita** | Tarayıcı Geolocation izniyle anlık konum paylaşımı ve Leaflet / OpenStreetMap görünümü |
| 📲 **Telegram Bildirimleri** | QR tarandığında ve konum paylaşıldığında arayüzü bloklamayan asenkron bildirim |
| 🩺 **Acil Durum & Veteriner** | Gizlilik tercihlerine bağlı çoklu acil durum kişisi ve veteriner iletişim seçenekleri |
| 📄 **A4 Kayıp Hayvan Afişi** | Türkçe karakter destekli, fotoğraflı ve QR kodlu yazdırılabilir PDF afiş üretimi |

---

## 🧭 Geliştirme Kuralları ve Öncelik Sırası

Projedeki tüm teknik kararlar aşağıdaki **kesin öncelik sırasına** göre alınır:

1. **🛡️ Güvenlik (Security):** En yüksek öncelik. Sunucu tarafında sır yönetimi (`.env`), yetkilendirme/sahiplik kontrolleri, SQLi/XSS koruması, tahmin edilemez QR tokenlar ve sahibinin özel konumunun kesin gizliliği.
2. **⚡ Performans ve Hız (Performance):** Minimum bağımlılık, indeksli SQLite sorguları, mobil bağlantıda hızlı açılan QR profili ve asenkron Telegram bildirimleri.
3. **🤝 Kullanıcı Deneyimi (UX):** Mobil öncelikli, kurulumsuz, yaşlı ve teknik bilgisi sınırlı kullanıcıların bile kolayca kullanabileceği sade akışlar.
4. **🎨 Ön Yüz Tasarım Kalitesi (Front-End Design):** Tutarlı renk paleti, yüksek kontrastlı tipografi, responsive düzen ve erişilebilirlik standartları.

### Süreç Disiplini
- **Token Dostu Dokümantasyon:** Bilgiler tek dosyaya yığılmaz; her faz `phases/FAZ-X.md` altında modüler tutulur.
- **Test Edilmeden Tamamlandı Yok:** Her TODO maddesi (`[ ]`) çalıştırılıp doğrulandıktan sonra `[x]` olarak işaretlenir.
- **Faz Sırası:** Bir faz tamamlanmadan sonraki faza geçilmez.
- **Sürüm Güvenliği:** `.env` ve hassas dosyalar Git'e asla eklenmez.

---

## 🗂️ Proje ve Dokümantasyon Yapısı

```text
PatiNet/
├── README.md                 # Proje tanıtımı ve geliştirme kuralları
├── ROADMAP.md                # 12 fazlık yol haritası özeti ve durum tablosu
├── AI_RULES.md               # AI geliştirme asistanı kuralları
├── TECH_STACK.md             # Teknoloji seçimleri ve doğrulanmış sürümler
├── PROJE_MAKALESI.md         # Akademik tanıtım ve problem/çözüm analizi
├── .env.example              # Örnek ortam değişkenleri şablonu
├── deploy/
│   ├── Caddyfile             # Otomatik HTTPS ters vekil yapılandırması (Caddy)
│   └── nginx.conf            # TLS 1.2/1.3 ters vekil yapılandırması (Nginx)
├── phases/
│   ├── FAZ-1.md ... FAZ-12.md  # Her fazın görev, TODO, test ve güvenlik planı
└── docs/
    ├── SYSTEM_ARCHITECTURE.md  # Bileşen mimarisi ve veri akışı
    ├── DATABASE_SCHEMA.md      # SQLite şeması ve saklama politikaları
    └── SECURITY.md             # Tehdit modeli ve güvenlik kontrolleri
```

---

## 🛠️ Ortam, Kurulum ve Çalıştırma

Proje **FAZ 1 – FAZ 12** kapsamındaki tüm modülleriyle tamamlanmıştır: kimlik doğrulama ve oturum güvenliği, çoklu hayvan profili ve fotoğraf yükleme, kriptografik QR kod sistemi, tek tuşla Güvende/Kayıp modu, isteğe bağlı konum paylaşımı + Leaflet/OpenStreetMap harita, asenkron Telegram bildirimleri, gizlilik kontrollü acil durum kişileri/veteriner iletişimi, Türkçe karakter destekli A4 Kayıp Hayvan Afişi (PDF) ve otomatik SQLite bakım/yedekleme altyapısı.

### Yerel Kurulum ve Komutlar
```bash
npm install
cp .env.example .env   # SESSION_SECRET vb. ortam değişkenlerini düzenleyin
npm run db:migrate     # SQLite şemasını ve indeksleri uygular
npm start              # Uygulamayı başlatır (varsayılan http://localhost:3000)
npm test               # Tüm birim, entegrasyon ve E2E testlerini çalıştırır
npm run db:backup      # Çevrimiçi tutarlı SQLite yedeği alır ve eski yedekleri temizler
npm run db:maintain    # Süresi dolmuş oturum ve konum/tarama saklama temizliğini çalıştırır
```

### 🚀 Üretim (Production) Dağıtımı ve HTTPS
1. Güçlü bir oturum sırrı üretin ve `.env` dosyasını hazırlayın (`.env` Git'e asla eklenmez):
   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```
2. `.env` içinde üretim ayarlarını yapılandırın:
   ```env
   NODE_ENV=production
   PORT=3000
   BASE_URL=https://patinet.example.com
   TRUST_PROXY=1
   SESSION_SECRET=<üretilen-güçlü-rastgele-anahtar>
   BACKUP_DIR=./backups
   BACKUP_INTERVAL_HOURS=24
   BACKUP_RETENTION_COUNT=7
   ```
3. Tarayıcı Geolocation API ve `Secure` oturum çerezleri için TLS/HTTPS ters vekil ([Caddyfile](deploy/Caddyfile) veya [nginx.conf](deploy/nginx.conf)) arkasında çalıştırın ve sağlık durumunu `GET /health` uç noktasından doğrulayın.

> **Windows Notu:** PowerShell yürütme politikası kısıtı durumunda `npm` yerine `npm.cmd` kullanılabilir.
> **Geolocation ve HTTPS Notu:** Tarayıcı Geolocation API yerel geliştirmede `http://localhost` üzerinde çalışır; üretim ortamında HTTPS (`BASE_URL=https://...`) zorunludur. Konum verileri `LOCATION_RETENTION_DAYS` (varsayılan 30 gün) politikasına tabidir.
