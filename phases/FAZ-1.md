# FAZ 1 – Proje Analizi ve Gereksinimlerin Belirlenmesi

## 1. Fazın Amacı
PatiNet projesinin kapsamını, kullanıcı senaryolarını, teknik sınırlarını, güvenlik ilkelerini ve sistem mimarisini kodlamaya geçmeden önce eksiksiz netleştirmek.

## 2. Kapsam
- Hayvan sahibi, bulan kişi ve veteriner/acil durum kişisi senaryolarının çıkarılması
- Fonksiyonel ve fonksiyonel olmayan gereksinimlerin belirlenmesi
- QR ≠ canlı GPS teknik sınırlamasının dokümantasyon ve UX dili olarak tanımlanması
- Sistem mimarisi, veritabanı şeması ve güvenlik politikası taslaklarının oluşturulması

## 3. Teknik Gereksinimler
- Modüler, token dostu Markdown dokümantasyon yapısı
- Güvenlik > Performans > UX > Ön Yüz Tasarım öncelik sırasının tüm kararlara işlenmesi

## 4. Yapılacak İşler
- Kapsam ve sınırların gözden geçirilip onaylanması
- Kullanıcı akış diyagramlarının (kayıt, QR tarama, kayıp modu, konum paylaşımı) netleştirilmesi
- Teknik risk matrisinin (konum reddi, Telegram API kesintisi, tahmin edilebilir QR vb.) çıkarılması
- `docs/SYSTEM_ARCHITECTURE.md`, `docs/DATABASE_SCHEMA.md` ve `docs/SECURITY.md` belgelerinin gözden geçirilmesi

## 5. TODO Listesi
- [x] Proje kapsamını ve kapsam dışı maddeleri (canlı GPS olmaması vb.) netleştir
- [x] Hayvan sahibi ve bulan kişi için uçtan uca kullanıcı senaryolarını doğrula
- [x] Fonksiyonel ve fonksiyonel olmayan gereksinim listesini onayla
- [x] `docs/SYSTEM_ARCHITECTURE.md` mimari akışlarını gözden geçir
- [x] `docs/DATABASE_SCHEMA.md` tablo ve saklama politikalarını doğrula
- [x] `docs/SECURITY.md` tehdit modelini ve risk azaltma adımlarını onayla

## 6. Tamamlanma Kriterleri
- Tüm gereksinimler ve teknik sınırlar belirsizlik kalmayacak şekilde belgelenmiş olmalıdır.
- Mimari, veritabanı ve güvenlik belgeleri birbiriyle tutarlı olmalıdır.

## 7. Test Senaryoları
- **Senaryo 1:** Dokümanlarda "canlı GPS" izlenimi veren herhangi bir ifade bulunmadığı doğrulanır.
- **Senaryo 2:** Her temel özelliğin veritabanı şemasında ve mimari akışta karşılığı olduğu kontrol edilir.

## 8. Olası Problemler
- **Kapsam Kayması (Scope Creep):** Gereksiz sosyal ağ veya gerçek zamanlı sohbet özellikleri ekleme eğilimi → Yalnızca çekirdek kayıp/bulma akışına sadık kalınır.

## 9. Güvenlik Kontrolleri
- Sahibin özel adres/konum alanının şemada hiç yer almadığı doğrulanır.
- Veri saklama sürelerinin (`LOCATION_RETENTION_DAYS`, `SCAN_LOG_RETENTION_DAYS`) tanımlandığı kontrol edilir.

## 10. Faz Çıktısı
Onaylanmış analiz, gereksinim, mimari, veritabanı ve güvenlik dokümantasyonu (`docs/` ve `ROADMAP.md`).
