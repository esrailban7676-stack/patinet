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
- [ ] PDF kütüphanesini ve Türkçe destekli açık kaynak fontu seç/kur, `TECH_STACK.md` dosyasını güncelle
- [ ] A4 kayıp hayvan afişi şablon ve yerleşim servisini yaz
- [ ] Hayvan fotoğrafı (yoksa güvenli varsayılan) ve QR kod görselini PDF'e yerleştir
- [ ] Türkçe karakterlerin (`ÇĞİÖŞÜçğıöşü`) doğru basıldığını doğrula
- [ ] `GET /pets/:id/poster.pdf` uç noktasını sahiplik doğrulamasıyla uygula
- [ ] PDF indirme ve yazdırma uyumluluğu testlerini yap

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
