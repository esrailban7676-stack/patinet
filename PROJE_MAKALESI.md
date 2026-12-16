# PatiNet – Proje Makalesi (Kavramsal ve Akademik Tanıtım)

## 1. Özet
PatiNet, evcil hayvanların kaybolması durumunda sahipleriyle hızlı, düşük maliyetli ve ek donanım gerektirmeyen bir şekilde iletişim kurulmasını amaçlayan web tabanlı bir QR kod bulma ve takip sistemidir. Hayvanın tasmasında yer alan benzersiz ve tahmin edilmesi zor QR kod, bulan kişi tarafından akıllı telefon kamerasıyla okutulduğunda ek bir mobil uygulama kurulumuna gerek kalmadan doğrudan tarayıcıda hayvanın profil sayfasını açar. Sistem, bulan kişinin açık rızasıyla tarama anındaki konumu alabilir, sahibine Telegram üzerinden anlık bildirim gönderebilir ve kayıp durumunda yazdırılabilir A4 kayıp afişi üretebilir.

---

## 2. Problem Tanımı
Evcil hayvanların kaybolması durumunda mevcut çözümler önemli pratik ve ekonomik engeller barındırmaktadır:
- **Fiziksel Künyeler:** Üzerine kazınan telefon numarası veya adres zamanla silinebilir; numara değiştiğinde künyenin yenilenmesi gerekir ve çoklu acil durum bilgisi sığmaz.
- **GPS Takip Cihazları:** Satın alma ve abonelik maliyetleri yüksektir; düzenli şarj gerektirir ve ağırlıkları nedeniyle özellikle kediler ve küçük ırk köpekler için uygun değildir.
- **İletişim ve İlan Süreci:** Hayvan bulunduğunda sahibine ulaşmak zaman alır; kaybolma anında fotoğraf, bilgi ve QR içeren düzenli bir kayıp afişi hazırlamak stres altında zahmetlidir.

---

## 3. Çözüm Yaklaşımı
PatiNet, pasif bir QR kimliği ile dinamik bir web altyapısını birleştirir:
- **Sıfır Kurulum:** Bulan kişi yalnızca standart telefon kamerası ve mobil tarayıcı kullanır.
- **Dinamik Profil ve Mod Yönetimi:** Sahip, tek tuşla hayvanı **Güvende** veya **Kayıp** moduna alabilir; iletişim bilgilerini künyeyi değiştirmeden güncelleyebilir.
- **İsteğe Bağlı Konum Paylaşımı:** Tarayıcı Geolocation API aracılığıyla bulan kişinin açık onayı alınarak konum koordinatları sahibine iletilir ve harita üzerinde gösterilir.
- **Çok Kanallı Bildirim ve Acil Durum Ağı:** Telegram Bot API üzerinden sahibine bildirim gönderilir; veteriner ve acil durum kişileri gizlilik kuralları çerçevesinde sunulur.
- **Otomatik A4 Kayıp Afişi:** Kayıp durumunda hayvanın fotoğrafı, bilgileri, iletişim seçenekleri ve QR kodunu içeren Türkçe karakter destekli A4 PDF afiş üretilir.

---

## 4. Önemli Teknik Sınırlama ve Şeffaflık
PatiNet **gerçek zamanlı bir GPS takip sistemi değildir**. QR kod pasif bir veri taşıyıcısıdır ve kendi başına konum üretemez. Konum bilgisi yalnızca QR kodun okutulduğu anda, bulan kişinin tarayıcı üzerinden konum izni vermesi durumunda elde edilen anlık tarama konumudur. Sistem tüm arayüz ve bilgilendirme metinlerinde bu ayrımı kullanıcıya açıkça sunar.

---

## 5. Hedef Kitle
- **Evcil Hayvan Sahipleri:** Kedi, köpek vb. evcil hayvanları için hafif, şarj gerektirmeyen ve güncel tutulabilen bir güvenlik çözümü arayan bireyler.
- **Hayvan Bulan Vatandaşlar:** Kayıp bir hayvanla karşılaştığında uygulama indirmeden hızlıca sahibine ulaşmak isteyen kişiler.
- **Veteriner Klinikleri ve Barınaklar:** Sahiplendirilen hayvanlar için standart dijital kimlik ve acil durum iletişim altyapısı sunmak isteyen kurumlar.

---

## 6. Mimari ve Güvenlik Yaklaşımı
Sistem hafiflik, hız ve gizlilik odaklı tasarlanmıştır. Sunucu tarafında Node.js ve SQLite kullanılması, düşük kaynak tüketimi ve kolay taşınabilirlik sağlar. Güvenlik en yüksek öncelik olarak ele alınır: tahmin edilemez QR tanımlayıcıları, sunucu tarafında saklanan bot anahtarları, sahiplik bazlı yetkilendirme, sahibinin özel konumunun kesin gizliliği ve tarama/konum verileri için sınırlı saklama politikaları uygulanır.
