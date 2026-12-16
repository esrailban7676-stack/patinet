# FAZ 3 – Veritabanı ve Backend Mimarisi

## 1. Fazın Amacı
SQLite veritabanı katmanını, tabloları, ilişkileri, indeksleri, giriş doğrulama yapısını ve veritabanı yedekleme/temizleme mekanizmasını kurmak.

## 2. Kapsam
- SQLite bağlantısı ve `PRAGMA foreign_keys = ON` yapılandırması
- `users`, `pets`, `qr_codes`, `emergency_contacts`, `scan_logs` tablolarının oluşturulması
- Performans indekslerinin eklenmesi
- Migration / başlangıç şeması betiği
- Yedekleme ve veri saklama süresi (retention) temizlik yardımcıları

## 3. Teknik Gereksinimler
- SQLite (`node:sqlite` veya `better-sqlite3` — FAZ 2/3 değerlendirmesine göre)
- Tüm sorguların parametreli (prepared statement) yazılması
- `docs/DATABASE_SCHEMA.md` ile birebir uyum

## 4. Yapılacak İşler
- Veritabanı bağlantı modülü ve şema oluşturma (migration) mekanizmasını yazmak
- Veri erişim katmanını (repository/model fonksiyonları) oluşturmak
- Eski konum ve tarama kayıtlarını temizleyen bakım fonksiyonunu yazmak
- SQLite dosya yedekleme betiğini hazırlamak

## 5. TODO Listesi
- [x] SQLite sürücüsünü seç/kur ve `TECH_STACK.md` sürüm bilgisini güncelle
- [x] Veritabanı bağlantı modülünü yaz (`foreign_keys = ON`, WAL modu)
- [x] `users`, `pets`, `qr_codes`, `emergency_contacts`, `scan_logs` tablolarını ve indeksleri oluştur
- [x] Şema başlatma (init/migrate) betiğini idempotent olacak şekilde yaz
- [x] `LOCATION_RETENTION_DAYS` ve `SCAN_LOG_RETENTION_DAYS` için temizleme fonksiyonu yaz
- [x] Veritabanı yedekleme betiğini oluştur ve test et
- [x] CRUD ve yabancı anahtar kısıtları için birim testleri yaz

## 6. Tamamlanma Kriterleri
- Uygulama sıfırdan başlatıldığında tüm tablolar ve indeksler otomatik oluşmalıdır.
- İlişkili bir kullanıcı veya hayvan silindiğinde `CASCADE` ile alt kayıtlar temizlenmelidir.
- Tüm veritabanı birim testleri geçmelidir.

## 7. Test Senaryoları
- **Senaryo 1:** Geçersiz `user_id` ile `pets` kaydı eklenmeye çalışıldığında yabancı anahtar hatası alınır.
- **Senaryo 2:** Saklama süresi dolmuş sahte `scan_logs` kayıtları temizleme fonksiyonu çalıştırıldığında silinir/anonimleşir.

## 8. Olası Problemler
- **Eşzamanlı Yazma Kilitlenmesi (SQLITE_BUSY):** WAL modu (`PRAGMA journal_mode = WAL;`) ve `busy_timeout` ile önlenir.

## 9. Güvenlik Kontrolleri
- Hiçbir sorguda string birleştirme (`+` veya template literal içinde kullanıcı girdisi) kullanılmadığı denetlenir.
- Veritabanı dosyasının (`data/`) `.gitignore` içinde olduğu doğrulanır.

## 10. Faz Çıktısı
Çalışır ve test edilmiş SQLite veri katmanı, migration betiği ve yedekleme mekanizması.
