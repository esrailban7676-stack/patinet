# FAZ 7 – Güvende ve Kayıp Modu

## 1. Fazın Amacı
Hayvan sahiplerinin tek tuşla hayvanlarını **Güvende** veya **Kayıp** moduna alabilmesini ve bu durumun herkese açık QR profilinde tereddütsüz, net bir şekilde yansıtılmasını sağlamak.

## 2. Kapsam
- Tek tuşla mod değiştirme (`safe` ↔ `lost`)
- Kayıp moduna özel açıklama/not (`lost_note`) ve tarih (`lost_since`) yönetimi
- Herkese açık profilde Güvende ve Kayıp durumlarının görsel olarak belirginleştirilmesi
- Kayıp modu kapatıldığında profilin normal durumuna dönmesi

## 3. Teknik Gereksinimler
- Yetkilendirme kontrollü durum güncelleme uç noktası (`POST /pets/:id/status`)
- Yüksek kontrastlı, erişilebilir durum rozetleri ve uyarı bannerları

## 4. Yapılacak İşler
- Durum değiştirme API'sini ve sahiplik kontrolünü yazmak
- Yönetim panelinde tek tuşla mod değiştirme butonunu ve kayıp notu alanını eklemek
- Herkese açık QR profilinde **Kayıp** modu için dikkat çekici acil durum görünümü, **Güvende** modu için ise hayvanın kayıp olmadığını açıkça belirten sakin görünüm tasarlamak

## 5. TODO Listesi
- [ ] `POST /pets/:id/status` uç noktasını sahiplik doğrulamasıyla uygula
- [ ] Kayıp moduna geçişte `lost_since` ve `lost_note` alanlarını kaydet, Güvende modunda temizle
- [ ] Yönetim panelinde tek tuşla Güvende/Kayıp değiştirme arayüzünü yap
- [ ] Herkese açık QR profilinde Kayıp modu uyarı bannerını ve Güvende modu bilgilendirmesini tasarla
- [ ] Yetkisiz durum değişikliği ve durum geçişi testlerini yaz

## 6. Tamamlanma Kriterleri
- Yetkili sahip tek tıkla durumu değiştirebilmeli ve değişiklik QR profiline anında yansımalıdır.
- Güvende ve Kayıp modları renk, ikon ve metin olarak açıkça ayırt edilmelidir.

## 7. Test Senaryoları
- **Senaryo 1:** Hayvan Kayıp moduna alınır; QR profili açıldığında "KAYIP" uyarısı ve `lost_note` görünür.
- **Senaryo 2:** Başka bir kullanıcı `POST /pets/:id/status` isteği attığında HTTP 403/404 alır.

## 8. Olası Problemler
- **Yanlışlıkla Kayıp Moduna Basma:** Tek tuş kolaylığı korunurken, panelde net durum göstergesi ve kolayca geri alma imkanı sunulur.

## 9. Güvenlik Kontrolleri
- Yalnızca oturum açmış hayvan sahibinin durum değiştirebildiği doğrulanır.
- `lost_note` alanı XSS'e karşı kaçış karakterleriyle (escaped) render edilir.

## 10. Faz Çıktısı
Tek tuşla yönetilen Güvende/Kayıp modu ve duruma duyarlı herkese açık QR profili.
