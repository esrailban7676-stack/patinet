# PatiNet – AI Geliştirme Kuralları (AI_RULES)

Bu belge, Antigravity IDE ve diğer tüm AI kodlama asistanlarının PatiNet projesi boyunca kesin olarak uyması gereken teknik, mimari ve süreç kurallarını tanımlar.

---

## 1. Kesin Öncelik Sırası

Herhangi bir tasarım, mimari veya kodlama kararında aşağıdaki öncelik sırası bozulamaz:

### 1. SECURITY – GÜVENLİK (En Yüksek Öncelik)
- Kullanıcı verileri korunur; gereksiz hassas veri toplanmaz ve saklanmaz.
- Şifreler asla düz metin saklanmaz; güçlü tek yönlü hash algoritması (ör. `argon2` veya `bcrypt` / Node `crypto.scrypt`) kullanılır.
- API anahtarları ve `TELEGRAM_BOT_TOKEN` gibi gizli bilgiler yalnızca sunucu tarafında `.env` üzerinden okunur; istemci tarafına (HTML/JS/JSON yanıtları) asla gönderilmez.
- Tüm özel uç noktalarda (hayvan ekleme/düzenleme/silme, durum değiştirme, tarama/konum geçmişi) oturum ve kaynak sahipliği (ownership) kontrolü yapılır.
- SQL Injection (parametreli sorgular) ve XSS (çıktı kodlama / CSP / güvenli şablonlama) risklerine karşı önlem alınır.
- Konum bilgisi **yalnızca** QR okutan kişinin açık tarayıcı izniyle alınır; izinsiz konum çekilmez.
- Hayvan sahibinin özel/ev konumu hiçbir zaman herkese açık profilde veya API'de paylaşılmaz.
- QR kod tanımlayıcıları sıralı ID (`1, 2, 3`) yerine tahmin edilmesi zor kriptografik rastgele değerlerden (ör. UUIDv4 veya `crypto.randomBytes`) üretilir; bir QR kod başka bir hayvanın verisine erişim sağlayamaz.
- Konum ve tarama kayıtları için belirlenen saklama süresi (`LOCATION_RETENTION_DAYS`, `SCAN_LOG_RETENTION_DAYS`) sonunda otomatik temizleme uygulanır.

### 2. PERFORMANCE / SPEED – PERFORMANS VE HIZ
- Gereksiz API istekleri yapılmaz; istemci-sunucu trafiği sade tutulur.
- Veritabanı sorguları indekslenir ve optimize edilir (N+1 sorgu üretilmez).
- Gereksiz npm paketi veya ağır istemci kütüphanesi eklenmez.
- QR tarama sonucu açılan herkese açık profil sayfası mobil bağlantıda bile çok hızlı yüklenmelidir.
- Telegram Bot API bildirimleri **asenkron** çalıştırılır; API gecikmesi veya hatası kullanıcı arayüzünü bekletmez ve QR profilinin açılmasını engellemez.

### 3. UX – KULLANICI DENEYİMİ
- Mobil tarayıcı öncelikli (mobile-first) tasarım uygulanır; uygulama indirme zorunluluğu yoktur.
- QR okutan kişi minimum dokunuşla (tek bakışta durum + doğrudan iletişim/konum paylaşımı) sahibine ulaşabilmelidir.
- **Güvende** ve **Kayıp** modları renk, metin ve ikonlarla tereddütsüz ayırt edilmelidir.
- Konum izni istenmeden önce kullanıcıya **neden istendiği** ve **canlı GPS takibi olmadığı** açıkça anlatılır.
- Hata mesajları teknik jargon içermeyen, anlaşılır Türkçe ile sunulur; yaşlı ve teknik bilgisi sınırlı kullanıcılar gözetilir.

### 4. FRONT-END DESIGN QUALITY – ARAYÜZ TASARIM KALİTESİ
- Modern, sade ve güven veren görsel hiyerarşi kurulur.
- Tutarlı renk paleti ve yüksek kontrastlı, okunaklı tipografi kullanılır.
- Responsive tasarım ile hem dar mobil ekranlarda hem masaüstü yönetim panelinde sorunsuz çalışır.
- Gereksiz veya dikkat dağıtıcı animasyonlardan kaçınılır.
- Erişilebilirlik standartlarına (anlamlı HTML etiketleri, `alt` metinleri, yeterli dokunma alanı, klavye gezintisi) uyulur.

---

## 2. Token Dostu Çalışma ve Dokümantasyon Kuralları

- Tüm proje bilgisini tek bir dosyaya yığma; çalışırken yalnızca ilgili faz dosyasını (`phases/FAZ-X.md`) ve gereken `docs/*.md` dosyasını oku.
- Her faz bitiminde yalnızca ilgili fazdaki TODO maddelerini güncelle ve `ROADMAP.md` durumunu senkronize et.
- Gereksiz tekrar ve uzun açıklamalardan kaçın; net, uygulanabilir ve öz bilgi üret.

---

## 3. Geliştirme ve Doğrulama Kuralları

- **Doğrulanmamış Sürüm Yasak:** `TECH_STACK.md` dosyasına yazılacak tüm paket/araç sürümleri `package.json`, lockfile veya terminal çıktısından doğrulanmalıdır; asla tahmin edilmez.
- **Minimum Bağımlılık:** Mevcut Node.js yerleşik modülleri veya seçilmiş kütüphaneler ihtiyacı karşılıyorsa yeni paket eklenmez.
- **Test Edilmeden Tamamlandı Yok:** Bir TODO maddesi yalnızca kod yazıldığı için `[x]` yapılmaz; çalıştırılıp test edildikten sonra işaretlenir.
- **Faz Disiplini:** Bir fazın tüm tamamlanma kriterleri sağlanmadan sonraki faza geçilmez.
- **Sürüm Kontrolü:** Her faz tamamlandığında `.env` ve hassas dosyaların hariç tutulduğu doğrulanarak anlamlı bir Git commit oluşturulur.
