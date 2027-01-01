# FAZ 11 – Kayıp Hayvan Afişi ve PDF Sistemi

## 1. Fazın Amacı
Hayvan kaybolduğunda kullanıcının tek tıkla hayvan fotoğrafı, temel bilgileri, iletişim seçenekleri ve QR kodunu içeren, Türkçe karakter destekli ve yazdırmaya hazır **A4 Kayıp Hayvan Afişi (PDF)** indirebilmesini sağlamak.

## 2. Kapsam
- A4 boyutunda (210mm x 297mm) düzenli ve okunaklı afiş şablonu
- Hayvan fotoğrafı, adı, türü/ırkı/yaşı, kayıp açıklaması, iletişim bilgileri ve QR kodunun yerleştirilmesi
- Türkçe karakterlerin (`ç, ğ, ı, İ, ö, ş, ü`) sorunsuz render edilmesi
- PDF oluşturma ve dosya olarak indirme (`application/pdf`)

## 3. Teknik Gereksinimler
- PDF kütüphanesi (ör. `pdfkit`; sürüm kurulumda `TECH_STACK.md` üzerinden doğrulanır)
- UTF-8 / Türkçe destekli gömülü TrueType font (ör. Roboto veya Noto Sans)
- Yalnızca hayvan sahibinin kendi hayvanı için PDF üretebilmesi

## 4. Yapılacak İşler
- Türkçe karakter destekli font dosyasını projeye dahil etmek
- A4 PDF afiş üretici servisini (başlık, fotoğraf, bilgi kutuları, QR görseli, iletişim alt bilgisi) yazmak
- `GET /pets/:id/poster.pdf` uç noktasını sahiplik kontrolüyle sunmak
- Yönetim paneline "Kayıp Afişi İndir (PDF)" butonunu eklemek

## 5. TODO Listesi
- [x] PDF kütüphanesini ve Türkçe destekli açık kaynak fontu seç/kur, `TECH_STACK.md` dosyasını güncelle
- [x] A4 kayıp hayvan afişi şablon ve yerleşim servisini yaz
- [x] Hayvan fotoğrafı (yoksa güvenli varsayılan) ve QR kod görselini PDF'e yerleştir
- [x] Türkçe karakterlerin (`ÇĞİÖŞÜçğıöşü`) doğru basıldığını doğrula
- [x] `GET /pets/:id/poster.pdf` uç noktasını sahiplik doğrulamasıyla uygula
- [x] PDF indirme ve yazdırma uyumluluğu testlerini yap

## 6. Tamamlanma Kriterleri
- İndirilen PDF dosyası geçerli A4 formatında açılmalı ve yazdırmaya uygun olmalıdır.
- Tüm Türkçe karakterler bozulmadan okunmalıdır.
- PDF üzerindeki QR kod okutulduğunda doğrudan hayvanın profil sayfasını açmalıdır.

## 7. Test Senaryoları
- **Senaryo 1:** Türkçe karakterli hayvan adı ("Şımarık Çiğdem") ve açıklamasıyla PDF üretilir, başlık `application/pdf` ve boyut > 0 olarak döner.
- **Senaryo 2:** Fotoğrafı olmayan bir hayvan için PDF üretimi çökmeden tamamlanır.

## 8. Olası Problemler
- **Türkçe Karakter Bozulması:** Varsayılan PDF fontları (Helvetica) Türkçe glifleri desteklemez → Özel `.ttf` fontu gömülerek çözülür.

## 9. Güvenlik Kontrolleri
- PDF uç noktasında `requireAuth` ve `requirePetOwner` kontrolü zorunludur.
- PDF oluşturulurken dosya yolu (`photo_path`) doğrulaması yapılarak sunucu içi rastgele dosya okuma engellenir.

## 10. Faz Çıktısı
Türkçe karakter destekli, yazdırmaya hazır A4 Kayıp Hayvan Afişi PDF sistemi.

## 11. Uygulama Notları ve Test Sonuçları
- **Teknik Kararlar:**
  - `pdfkit` (`^0.22.0`) ve SIL Open Font License (OFL) lisanslı statik `Noto Sans` (`NotoSans-Regular.ttf`, `NotoSans-Bold.ttf`) TrueType fontları projeye dahil edilerek `Ç, Ğ, İ, Ö, Ş, Ü, ç, ğ, ı, ö, ş, ü` karakterlerinin tamamının gömülü gliflerle sorunsuz render edilmesi sağlandı ve `TECH_STACK.md` güncellendi.
  - `src/services/poster.js` içerisinde tek sayfa A4 (`595.28 x 841.89 pt` / `210mm x 297mm`) kayıp hayvan afişi şablonu oluşturuldu; fotoğraf olmadığında veya okunamadığında vektörel pati yer tutucusuyla çökmeden üretim yapıldı, iletişim kutularında `buildPublicContactOptions` ile sahibin gizlilik tercihleri (`show_owner_phone`, `is_public_on_qr`) korundu ve doğrudan `/p/:qrToken` adresine yönlendiren yüksek çözünürlüklü QR kod yerleştirildi.
  - `GET /pets/:id/poster.pdf` (ve `/api/pets/:id/poster.pdf`) uç noktası `requireAuth` ve `requirePetOwner` kontrolleriyle bağlandı; `resolveSafePetPhotoBuffer` ile `photo_path` yalnızca `config.uploadDir` içindeki doğrulanmış görsellere sınırlandırılarak sunucu içi rastgele dosya okuma (path traversal / symlink) engellendi. Yönetim paneli ve hayvan detay ekranlarına tek tıkla "Kayıp Afişi İndir (PDF)" butonları eklendi.
- **Test Sonuçları:** `npm test` ile 10 test paketinde **44/44 test** (FAZ 11 `tests/poster.test.js` + FAZ 2–10 regresyon) hatasız geçmiştir.
