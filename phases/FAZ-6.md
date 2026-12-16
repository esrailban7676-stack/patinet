# FAZ 6 – QR Kod Üretimi ve Tarama Sistemi

## 1. Fazın Amacı
Her hayvan için tahmin edilmesi zor, benzersiz bir QR kod üretmek; QR kodun indirilmesini, yazdırılmasını ve okutulduğunda herkese açık hayvan profilinin hızlıca açılmasını sağlamak.

## 2. Kapsam
- Kriptografik rastgele `qr_token` üretimi
- QR kod görseli (PNG/SVG) üretimi, indirme ve yazdırma görünümü
- Herkese açık profil sayfası (`GET /p/:qrToken`)
- Tarama kayıtlarının (`scan_logs`) tutulması
- Geçersiz veya devre dışı bırakılmış QR kodların yönetimi

## 3. Teknik Gereksinimler
- `qrcode` npm paketi (veya eşdeğeri; sürüm `TECH_STACK.md` üzerinden doğrulanır)
- `crypto.randomBytes` tabanlı tahmin edilemez token
- Herkese açık profilin mobil ağda çok hızlı açılması

## 4. Yapılacak İşler
- Hayvan oluşturulduğunda otomatik benzersiz `qr_token` üretmek
- QR indirme (PNG/SVG) ve yazdırma kartı uç noktasını hazırlamak
- Herkese açık hayvan profili şablonunu oluşturmak
- Tarama olaylarını `scan_logs` tablosuna kaydetmek
- QR yenileme / devre dışı bırakma akışını eklemek

## 5. TODO Listesi
- [ ] `qrcode` paketini kur ve `TECH_STACK.md` dosyasını güncelle
- [ ] Kriptografik `qr_token` üretici ve yenileme (revoke/regenerate) servisini yaz
- [ ] QR kod PNG/SVG indirme ve yazdırma sayfasını oluştur
- [ ] Herkese açık hayvan profil sayfasını (`GET /p/:qrToken`) oluştur
- [ ] Geçersiz veya pasif QR tokenları için kullanıcı dostu bilgi sayfası hazırla
- [ ] Tarama olaylarını (`scan_logs`) kaydet ve sahibin panelinde son taramaları göster
- [ ] QR erişim izolasyonu ve tarama kaydı testlerini yaz

## 6. Tamamlanma Kriterleri
- Her hayvanın kendine özgü, tahmin edilemez bir QR bağlantısı olmalıdır.
- Bir QR kod üzerinden başka bir hayvanın bilgisine kesinlikle erişilememelidir.
- Devre dışı bırakılmış QR okutulduğunda profil açılmamalıdır.

## 7. Test Senaryoları
- **Senaryo 1:** Geçerli QR URL'si açıldığında hayvan profili görüntülenir ve `scan_logs` kaydı oluşur.
- **Senaryo 2:** Rastgele veya devre dışı bırakılmış `qr_token` ile istek atıldığında HTTP 404 ve güvenli mesaj döner.

## 8. Olası Problemler
- **Önbellekleme (Cache) Sorunu:** Hayvan bilgileri güncellendiğinde QR sayfasının eski veriyi göstermesi → Herkese açık profilde uygun `Cache-Control: no-store` veya kısa doğrulama başlığı kullanılır.

## 9. Güvenlik Kontrolleri
- Herkese açık profil yanıtında sahibinin e-postası, şifresi veya gizli ayarlarının sızmadığı doğrulanır.
- Sıralı `pet_id` ile herkese açık erişim olmadığı kontrol edilir.

## 10. Faz Çıktısı
Çalışan QR üretim, indirme, yazdırma, tarama kaydı ve herkese açık profil sistemi.
