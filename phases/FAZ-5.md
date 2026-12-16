# FAZ 5 – Hayvan Profili ve Yönetim Paneli

## 1. Fazın Amacı
Kullanıcıların birden fazla evcil hayvan profili oluşturabilmesini, fotoğraf yükleyebilmesini, bilgilerini güncelleyebilmesini ve yönetim panelinden tüm hayvanlarını takip edebilmesini sağlamak.

## 2. Kapsam
- Hayvan ekleme, düzenleme, silme (CRUD)
- Güvenli hayvan fotoğrafı yükleme ve sunumu
- Çoklu hayvan listesi ve detay sayfası
- Profil durumunun (Güvende / Kayıp) panelde net gösterimi

## 3. Teknik Gereksinimler
- Dosya yüklemede MIME türü, uzantı ve boyut (`MAX_UPLOAD_SIZE_MB`) doğrulaması
- Yüklenen dosyalar için rastgele dosya adı üretimi (path traversal engelleme)
- Mobil öncelikli, yaşlı kullanıcıların da kolayca kullanabileceği sade form tasarımı

## 4. Yapılacak İşler
- Hayvan CRUD API ve sayfa yönlendiricilerini yazmak
- Fotoğraf yükleme ve eski fotoğrafı temizleme mantığını eklemek
- Yönetim paneli (Dashboard) hayvan kartları listesini ve detay sayfasını tasarlamak
- Hayvan ekleme/düzenleme formlarında istemci ve sunucu tarafı doğrulama yapmak

## 5. TODO Listesi
- [x] Hayvan oluşturma, listeleme, detay ve güncelleme uç noktalarını yaz
- [x] Hayvan silme işlemini onay mekanizmasıyla ekle
- [x] Güvenli fotoğraf yükleme modülünü yaz (boyut, MIME ve rastgele ad kontrolü)
- [x] Yönetim paneli (çoklu hayvan listesi ve durum rozetleri) arayüzünü oluştur
- [x] Hayvan ekleme ve düzenleme formlarını oluştur
- [x] XSS ve geçersiz dosya yükleme testlerini yaz

## 6. Tamamlanma Kriterleri
- Bir kullanıcı birden fazla hayvan ekleyebilmeli, listeleyebilmeli ve güncelleyebilmelidir.
- İzin verilmeyen dosya türleri (`.exe`, `.html`, `.svg` vb.) ve boyut aşımı reddedilmelidir.

## 7. Test Senaryoları
- **Senaryo 1:** Geçerli JPEG/PNG fotoğrafı ile hayvan oluşturulur ve panelde görüntülenir.
- **Senaryo 2:** `.html` veya 10 MB'lık dosya yükleme denemesi sunucu tarafından reddedilir.

## 8. Olası Problemler
- **Büyük Mobil Fotoğraflar:** Telefon kameralarından çıkan yüksek boyutlu fotoğraflar → `MAX_UPLOAD_SIZE_MB` sınırı ve kullanıcıya anlaşılır boyut uyarısı ile yönetilir.

## 9. Güvenlik Kontrolleri
- Yüklenen dosya adında `../` (path traversal) engellendiği doğrulanır.
- Hayvan adı ve açıklama alanlarında `<script>` gibi XSS girdilerinin zararsız metin olarak gösterildiği test edilir.

## 10. Faz Çıktısı
Çoklu hayvan yönetimi, güvenli fotoğraf yükleme ve mobil uyumlu yönetim paneli.
