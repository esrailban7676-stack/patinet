# FAZ 8 – Konum Tabanlı Bulma ve Harita Sistemi

## 1. Fazın Amacı
QR kodu okutan kişinin **isteğe bağlı tarayıcı izniyle** tarama anındaki konumunu almak, Leaflet ve OpenStreetMap kullanarak harita üzerinde göstermek ve konum izni verilmediğinde sorunsuz alternatif iletişim akışı sunmak.

> **Kritik İlke:** Sistemin canlı GPS takibi yapmadığı, konumun yalnızca QR taraması sırasında bulan kişinin izniyle paylaşılan anlık konum olduğu kullanıcıya açıkça belirtilir.

## 2. Kapsam
- Tarayıcı Geolocation API entegrasyonu
- Konum izni öncesi açıklayıcı bilgilendirme metni
- Konum koordinatlarının (`latitude`, `longitude`, `accuracy_meters`) sunucuya güvenli aktarımı
- İzin reddedildiğinde alternatif iletişim akışı
- Leaflet + OpenStreetMap ile sahibinin panelinde konumun harita üzerinde gösterilmesi

## 3. Teknik Gereksinimler
- Leaflet + OpenStreetMap (ücretsiz açık harita verisi)
- HTTPS gereksinimi (Geolocation API üretimde HTTPS üzerinde çalışır)
- Koordinat doğrulama (`-90 <= lat <= 90`, `-180 <= lon <= 180`)

## 4. Yapılacak İşler
- QR profil sayfasında konum paylaşım onay kartını (canlı GPS olmadığı açıklamasıyla) tasarlamak
- `POST /p/:qrToken/location` uç noktasını doğrulama ve hız sınırıyla yazmak
- Konum izni reddedildiğinde kullanıcıyı doğrudan iletişim/acil kişi seçeneklerine yönlendirmek
- Sahip panelinde son tarama konumlarını Leaflet/OSM haritasında göstermek

## 5. TODO Listesi
- [ ] QR profilinde konum izni neden istendiğini ve canlı GPS olmadığını açıklayan bilgilendirme bileşenini yap
- [ ] İstemci tarafında Geolocation API çağrısını (`getCurrentPosition`) ve reddedilme/hata yönetimini yaz
- [ ] `POST /p/:qrToken/location` uç noktasını koordinat doğrulaması ve rate limit ile uygula
- [ ] Konum izni verilmediğinde alternatif iletişim ekranını göster
- [ ] Sahip paneline Leaflet + OpenStreetMap entegrasyonunu ekle ve tarama konumunu işaretle
- [ ] Konum gizliliği (sahibin konumunun asla herkese açık olmaması) ve koordinat doğrulama testlerini yaz

## 6. Tamamlanma Kriterleri
- Bulan kişi izin verirse konum kaydedilmeli ve sahibin panelindeki haritada görünmelidir.
- İzin reddedilirse sayfa hata vermeden iletişim seçeneklerini sunmaya devam etmelidir.
- Sahibin özel konumu hiçbir yerde herkese açık yayınlanmamalıdır.

## 7. Test Senaryoları
- **Senaryo 1:** Geçerli koordinat gönderildiğinde `scan_logs` güncellenir ve sahip panelinde harita pini görünür.
- **Senaryo 2:** Geçersiz koordinat (`lat: 999`) gönderildiğinde sunucu HTTP 400 döner.
- **Senaryo 3:** Tarayıcı konum izni reddedildiğinde alternatif iletişim butonları aktif kalır.

## 8. Olası Problemler
- **Tarayıcı Konum Hatası / Zaman Aşımı:** `timeout` ve `enableHighAccuracy` dengeli ayarlanır; hata durumunda alternatif iletişim akışı bozulmaz.
- **HTTP vs HTTPS:** Yerel geliştirmede `localhost` Geolocation'a izin verir; canlıda HTTPS zorunludur.

## 9. Güvenlik Kontrolleri
- Konum izni olmadan tarayıcıdan gizli konum çekilmediği doğrulanır.
- Güvende modunda ve herkese açık profilde sahibin özel konum bilgisinin bulunmadığı kontrol edilir.
- Konum gönderim uç noktasında spam/flood engellemek için rate limit uygulanır.

## 10. Faz Çıktısı
Gizlilik odaklı, isteğe bağlı konum paylaşımı ve Leaflet/OpenStreetMap harita görüntüleme sistemi.
