# PatiNet – Geliştirme Yol Haritası

Bu belge, PatiNet projesinin 12 fazlı geliştirme planının genel özetini ve tamamlanma durumunu içerir. Her fazın ayrıntılı görevleri, teknik gereksinimleri, test senaryoları ve TODO listesi `phases/` klasöründeki ilgili dosyada yer alır.

## İlerleme Kuralları
- Bir fazdaki tüm TODO maddeleri geliştirilip **test edilmeden** tamamlanmış sayılmaz.
- Bir faz tamamlanmadan sonraki faza geçilmez.
- Her faz bitiminde dokümantasyon güncellenir ve Git commit oluşturulur.

---

## Faz Özeti

| Faz | Başlık | Ana Hedef | Durum | Detay |
| :--- | :--- | :--- | :---: | :--- |
| **FAZ 1** | Proje Analizi ve Gereksinimler | Kapsam, kullanıcı senaryoları, riskler ve mimari tasarımın netleştirilmesi | [x] | [FAZ-1.md](phases/FAZ-1.md) |
| **FAZ 2** | Proje Altyapısı ve Geliştirme Ortamı | Node.js projesi, klasör yapısı, Git/GitHub ve `.env` altyapısının kurulması | [x] | [FAZ-2.md](phases/FAZ-2.md) |
| **FAZ 3** | Veritabanı ve Backend Mimarisi | SQLite tabloları, veri ilişkileri, doğrulama ve yedekleme mekanizması | [x] | [FAZ-3.md](phases/FAZ-3.md) |
| **FAZ 4** | Kullanıcı Yönetimi ve Yetkilendirme | Kayıt, giriş/çıkış, oturum, şifre güvenliği ve sahiplik yetkilendirmesi | [x] | [FAZ-4.md](phases/FAZ-4.md) |
| **FAZ 5** | Hayvan Profili ve Yönetim Paneli | Çoklu hayvan profili, fotoğraf yükleme ve detay yönetimi | [x] | [FAZ-5.md](phases/FAZ-5.md) |
| **FAZ 6** | QR Kod Üretimi ve Tarama Sistemi | Tahmin edilemez benzersiz QR üretimi, indirme, yazdırma ve tarama kaydı | [ ] | [FAZ-6.md](phases/FAZ-6.md) |
| **FAZ 7** | Güvende ve Kayıp Modu | Tek tuşla durum değişimi ve herkese açık kayıp ilanı görünümü | [ ] | [FAZ-7.md](phases/FAZ-7.md) |
| **FAZ 8** | Konum Tabanlı Bulma ve Harita | İsteğe bağlı Geolocation izni, Leaflet/OSM harita ve konum gizliliği | [ ] | [FAZ-8.md](phases/FAZ-8.md) |
| **FAZ 9** | Telegram Bot ve Bildirim | Tarama ve konum bildirimlerinin asenkron ve güvenli iletimi | [ ] | [FAZ-9.md](phases/FAZ-9.md) |
| **FAZ 10** | Acil Durum Kişileri ve İletişim | Veteriner ve acil durum kişileri, gizlilik kontrollü iletişim seçenekleri | [ ] | [FAZ-10.md](phases/FAZ-10.md) |
| **FAZ 11** | Kayıp Hayvan Afişi ve PDF | Türkçe karakter destekli, yazdırılabilir A4 kayıp hayvan afişi | [ ] | [FAZ-11.md](phases/FAZ-11.md) |
| **FAZ 12** | Test, Optimizasyon ve Yayına Alma | Uçtan uca testler, güvenlik/performans denetimi ve üretim dağıtımı | [ ] | [FAZ-12.md](phases/FAZ-12.md) |
