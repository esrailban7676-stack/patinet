# PatiNet – Veritabanı Şeması (DATABASE_SCHEMA)

Veritabanı motoru olarak **SQLite** kullanılır. Tüm sorgular parametreli (prepared statements) çalıştırılır ve yabancı anahtar kısıtları (`PRAGMA foreign_keys = ON;`) aktif tutulur.

---

## 1. Tablolar ve İlişkiler

### `users` (Kullanıcılar)
- `id` (INTEGER, PK, AUTOINCREMENT)
- `email` (TEXT, UNIQUE, NOT NULL)
- `password_hash` (TEXT, NOT NULL)
- `full_name` (TEXT, NOT NULL)
- `phone` (TEXT)
- `telegram_chat_id` (TEXT, NULL) — Telegram bildirim bağlantısı için
- `telegram_link_token` (TEXT, NULL) — Tek kullanımlık eşleştirme kodu
- `created_at` (DATETIME, DEFAULT CURRENT_TIMESTAMP)
- `updated_at` (DATETIME)

### `pets` (Hayvan Profilleri)
- `id` (INTEGER, PK, AUTOINCREMENT)
- `user_id` (INTEGER, FK -> `users.id` ON DELETE CASCADE, NOT NULL)
- `name` (TEXT, NOT NULL)
- `species` (TEXT, NOT NULL) — Örn: Kedi, Köpek
- `breed` (TEXT)
- `age_text` (TEXT)
- `description` (TEXT)
- `photo_path` (TEXT)
- `status` (TEXT, NOT NULL, DEFAULT `'safe'`) — `'safe'` | `'lost'`
- `lost_since` (DATETIME, NULL)
- `lost_note` (TEXT, NULL) — Kayıp moduna özel ek açıklama
- `show_owner_phone` (INTEGER, DEFAULT 1) — Gizlilik tercihi (0/1)
- `created_at` (DATETIME, DEFAULT CURRENT_TIMESTAMP)
- `updated_at` (DATETIME)

### `qr_codes` (QR Kimlikleri)
- `id` (INTEGER, PK, AUTOINCREMENT)
- `pet_id` (INTEGER, FK -> `pets.id` ON DELETE CASCADE, UNIQUE, NOT NULL)
- `qr_token` (TEXT, UNIQUE, NOT NULL) — Tahmin edilemez kriptografik token
- `is_active` (INTEGER, NOT NULL, DEFAULT 1)
- `created_at` (DATETIME, DEFAULT CURRENT_TIMESTAMP)
- `revoked_at` (DATETIME, NULL)

### `emergency_contacts` (Acil Durum ve Veteriner Kişileri)
- `id` (INTEGER, PK, AUTOINCREMENT)
- `pet_id` (INTEGER, FK -> `pets.id` ON DELETE CASCADE, NOT NULL)
- `contact_type` (TEXT, NOT NULL) — `'emergency'` | `'vet'`
- `name` (TEXT, NOT NULL)
- `phone` (TEXT, NOT NULL)
- `clinic_or_note` (TEXT)
- `is_public_on_qr` (INTEGER, NOT NULL, DEFAULT 1) — QR profilinde gösterim izni
- `created_at` (DATETIME, DEFAULT CURRENT_TIMESTAMP)

### `scan_logs` (QR Tarama ve Konum Kayıtları)
- `id` (INTEGER, PK, AUTOINCREMENT)
- `pet_id` (INTEGER, FK -> `pets.id` ON DELETE CASCADE, NOT NULL)
- `qr_code_id` (INTEGER, FK -> `qr_codes.id` ON DELETE CASCADE, NOT NULL)
- `scanned_at` (DATETIME, DEFAULT CURRENT_TIMESTAMP)
- `location_shared` (INTEGER, NOT NULL, DEFAULT 0)
- `latitude` (REAL, NULL)
- `longitude` (REAL, NULL)
- `accuracy_meters` (REAL, NULL)
- `finder_note` (TEXT, NULL) — Bulan kişinin isteğe bağlı kısa mesajı

### `sessions` (Oturumlar)
- `id` (TEXT, PK) — Kriptografik oturum kimliği (çerezde HMAC-SHA256 imzalı taşınır)
- `user_id` (INTEGER, FK -> `users.id` ON DELETE CASCADE, NOT NULL)
- `csrf_token` (TEXT, NOT NULL) — Oturuma bağlı CSRF doğrulama anahtarı
- `expires_at` (DATETIME, NOT NULL)
- `created_at` (DATETIME, DEFAULT CURRENT_TIMESTAMP)

---

## 2. İndeksler (Performans)

- `idx_pets_user_id` -> `pets(user_id)`
- `idx_qr_codes_token` -> `qr_codes(qr_token)`
- `idx_emergency_contacts_pet_id` -> `emergency_contacts(pet_id)`
- `idx_scan_logs_pet_scanned` -> `scan_logs(pet_id, scanned_at DESC)`
- `idx_scan_logs_scanned_at` -> `scan_logs(scanned_at)`
- `idx_sessions_user_id` -> `sessions(user_id)`
- `idx_sessions_expires_at` -> `sessions(expires_at)`
- `idx_users_telegram_link_token` -> `users(telegram_link_token)`

---

## 3. Veri Saklama ve Temizleme Politikası

- `scan_logs` içindeki koordinat alanları (`latitude`, `longitude`, `accuracy_meters`) `LOCATION_RETENTION_DAYS` (varsayılan 30 gün) dolduğunda anonimleştirilir veya silinir.
- Genel tarama kayıtları `SCAN_LOG_RETENTION_DAYS` (varsayılan 90 gün) sonunda temizlenir.
- Kullanıcı veya hayvan silindiğinde `ON DELETE CASCADE` ile ilişkili tüm kayıtlar temizlenir.
