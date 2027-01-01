# FAZ 9 – Telegram Bot ve Bildirim Entegrasyonu

## 1. Fazın Amacı
QR kod okutulduğunda ve konum paylaşıldığında hayvan sahibine Telegram Bot API üzerinden hızlı, güvenilir ve arayüzü bloklamayan bildirimler göndermek.

## 2. Kapsam
- Telegram Bot oluşturma ve `.env` üzerinden `TELEGRAM_BOT_TOKEN` yönetimi
- Kullanıcı hesabını Telegram sohbetiyle (`telegram_chat_id`) güvenli eşleştirme
- QR tarama ve kayıp modu bildirim şablonları (hayvan adı, tarama zamanı, varsa konum bağlantısı)
- Asenkron gönderim ve hata izolasyonu (Telegram API çökse bile sistemin çalışmaya devam etmesi)

## 3. Teknik Gereksinimler
- Node yerleşik `fetch` ile Telegram Bot API (`sendMessage`) kullanımı
- `TELEGRAM_BOT_TOKEN` değerinin yalnızca sunucu tarafında tutulması
- Tek kullanımlık eşleştirme kodu (`telegram_link_token`) ile güvenli hesap bağlama

## 4. Yapılacak İşler
- Telegram servis modülünü (zaman aşımı ve try/catch hata izolasyonuyla) yazmak
- Kullanıcının panelden tek kullanımlık kod alıp bota `/start <kod>` göndererek bağlanmasını sağlamak
- QR tarama olayında asenkron bildirim tetiklemek
- Konum paylaşıldığında OpenStreetMap/harita bağlantısını bildirime eklemek

## 5. TODO Listesi
- [x] Telegram Bot API `sendMessage` servisini zaman aşımı (timeout) ve hata yakalama ile yaz
- [x] Kullanıcı-Telegram eşleştirme akışını (`telegram_link_token` -> `telegram_chat_id`) uygula
- [x] QR tarama anında hayvan adı ve tarama zamanını içeren asenkron bildirimi bağla
- [x] Kayıp modu ve konum paylaşımı için ayrı, net bildirim şablonları hazırla
- [x] Telegram API erişilemez olduğunda uygulamanın hata vermeden devam ettiğini test et
- [x] Bot tokenının istemciye ve loglara sızmadığını doğrula

## 6. Tamamlanma Kriterleri
- Bağlı kullanıcıya QR taraması sonrası Telegram bildirimi ulaşmalıdır.
- Konum paylaşıldığında bildirimin içinde harita bağlantısı yer almalıdır.
- Telegram API yanıt vermediğinde QR profil sayfası gecikmeden ve hatasız açılmalıdır.

## 7. Test Senaryoları
- **Senaryo 1:** Sahte/mock Telegram sunucusu 500 hatası döndürdüğünde QR tarama sayfası yine 200 OK döner.
- **Senaryo 2:** Geçersiz eşleştirme kodu ile başka bir kullanıcının Telegram hesabı bağlanamaz.

## 8. Olası Problemler
- **Telegram Ağ Gecikmesi / Engeli:** `AbortController` ile kısa timeout (örn. 3-5 sn) ve fire-and-forget asenkron yapı kullanılarak kullanıcı deneyimi korunur.

## 9. Güvenlik Kontrolleri
- `TELEGRAM_BOT_TOKEN` hiçbir HTML, JS veya hata yanıtında yer almaz.
- Bildirim metinlerindeki kullanıcı girdileri (örn. `finder_note`) güvenli biçimlendirilir.

## 10. Faz Çıktısı
Hata toleranslı, asenkron ve güvenli Telegram bildirim sistemi.

## 11. Uygulama Notları ve Test Sonuçları
- **Teknik Kararlar:**
  - Sıfır ek npm bağımlılığı ile Node.js yerleşik `fetch` ve `AbortController` (`TELEGRAM_TIMEOUT_MS`, varsayılan 4000 ms) kullanıldı.
  - QR tarama (`GET /p/:qrToken`) ve konum paylaşımı (`POST /p/:qrToken/location`) bildirimleri `setImmediate` ile tamamen asenkron tetiklenir; Telegram kesintisi veya gecikmesi HTTP yanıtlarını bloklamaz.
  - Hesap eşleştirme 128-bit tek kullanımlık `telegram_link_token` (`/start <kod>`) ile yapılır; hem üretim webhook (`POST /api/telegram/webhook`, opsiyonel `X-Telegram-Bot-Api-Secret-Token` zaman-sabitli doğrulaması) hem yerel ortamlar için isteğe bağlı kontrol (`POST /api/profile/telegram/sync`) desteklenir.
  - Tüm kullanıcı girdileri Telegram HTML için kaçışlanır (`escapeTelegramHtml`) ve log/hata çıktıları `redactTelegramToken` ile temizlenir.
- **Test Sonuçları:** `npm test` ile 8 test paketinde **37/37 test** (FAZ 9 `tests/telegram.test.js` + FAZ 2–8 regresyon) hatasız geçmiştir.
