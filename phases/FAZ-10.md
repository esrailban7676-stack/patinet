# FAZ 10 – Acil Durum Kişileri ve İletişim Sistemi

## 1. Fazın Amacı
Hayvan sahiplerinin birden fazla acil durum kişisi ve veteriner bilgisi tanımlayabilmesini, ayrıca QR profilinde hangi iletişim seçeneklerinin görüneceğini gizlilik ayarlarıyla yönetebilmesini sağlamak.

## 2. Kapsam
- Birden fazla acil durum kişisi (`emergency`) ekleme, düzenleme, silme
- Veteriner bilgisi (`vet`) ekleme, düzenleme, silme
- Sahibin telefon numarası ve acil kişiler için QR profilinde görünürlük (`show_owner_phone`, `is_public_on_qr`) kontrolleri
- QR profilinde tek dokunuşla arama (`tel:`) ve uygun iletişim seçeneklerinin sunulması

## 3. Teknik Gereksinimler
- `emergency_contacts` tablosu ve sahiplik doğrulaması
- Telefon numaralarının temizlenmesi ve güvenli `tel:` bağlantısı üretimi

## 4. Yapılacak İşler
- Acil durum ve veteriner kişisi CRUD uç noktalarını yazmak
- Yönetim panelinde kişi ekleme/silme ve görünürlük anahtarlarını eklemek
- Herkese açık QR profilinde yalnızca izin verilen iletişim seçeneklerini listelemek

## 5. TODO Listesi
- [ ] Acil durum ve veteriner kişisi ekleme, güncelleme, silme uç noktalarını yaz
- [ ] Hayvan bazlı iletişim görünürlük tercihlerini (`show_owner_phone`, `is_public_on_qr`) uygula
- [ ] Yönetim panelinde acil kişi ve veteriner yönetim arayüzünü oluştur
- [ ] Herkese açık QR profilinde mobil uyumlu arama/iletişim butonlarını ekle
- [ ] Gizli işaretlenen kişilerin API ve HTML çıktısında yer almadığını test et

## 6. Tamamlanma Kriterleri
- Kullanıcı birden fazla acil kişi ve veteriner ekleyip yönetebilmelidir.
- Gizlilik ayarı kapalı olan iletişim bilgileri QR profilinde kesinlikle görünmemelidir.

## 7. Test Senaryoları
- **Senaryo 1:** `is_public_on_qr = 0` olan acil kişi kaydı QR profil HTML'inde ve JSON çıktısında yer almaz.
- **Senaryo 2:** Başka bir kullanıcının acil kişisini silme isteği reddedilir.

## 8. Olası Problemler
- **Güvende Modunda Fazla Bilgi Paylaşımı:** Sahip tercihine göre yalnızca izinli kanallar gösterilerek gereksiz veri maruziyeti önlenir.

## 9. Güvenlik Kontrolleri
- Tüm ekleme/silme işlemlerinde hayvan sahipliği (`requirePetOwner`) kontrol edilir.
- Telefon alanlarında zararlı protokol (`javascript:`) enjeksiyonu engellenir.

## 10. Faz Çıktısı
Gizlilik kontrollü acil durum kişisi, veteriner ve iletişim yönetim sistemi.
