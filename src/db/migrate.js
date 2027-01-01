import { pathToFileURL } from 'node:url';
import { loadConfig } from '../config/env.js';
import { openDatabase } from './connection.js';

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  full_name TEXT NOT NULL,
  phone TEXT,
  telegram_chat_id TEXT,
  telegram_link_token TEXT,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME
);

CREATE TABLE IF NOT EXISTS pets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  species TEXT NOT NULL,
  breed TEXT,
  age_text TEXT,
  description TEXT,
  photo_path TEXT,
  status TEXT NOT NULL DEFAULT 'safe' CHECK (status IN ('safe', 'lost')),
  lost_since DATETIME,
  lost_note TEXT,
  show_owner_phone INTEGER NOT NULL DEFAULT 1 CHECK (show_owner_phone IN (0, 1)),
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS qr_codes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  pet_id INTEGER NOT NULL UNIQUE,
  qr_token TEXT NOT NULL UNIQUE,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  revoked_at DATETIME,
  FOREIGN KEY (pet_id) REFERENCES pets(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS emergency_contacts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  pet_id INTEGER NOT NULL,
  contact_type TEXT NOT NULL CHECK (contact_type IN ('emergency', 'vet')),
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  clinic_or_note TEXT,
  is_public_on_qr INTEGER NOT NULL DEFAULT 1 CHECK (is_public_on_qr IN (0, 1)),
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (pet_id) REFERENCES pets(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS scan_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  pet_id INTEGER NOT NULL,
  qr_code_id INTEGER NOT NULL,
  scanned_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  location_shared INTEGER NOT NULL DEFAULT 0 CHECK (location_shared IN (0, 1)),
  latitude REAL,
  longitude REAL,
  accuracy_meters REAL,
  finder_note TEXT,
  FOREIGN KEY (pet_id) REFERENCES pets(id) ON DELETE CASCADE,
  FOREIGN KEY (qr_code_id) REFERENCES qr_codes(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_pets_user_id ON pets(user_id);
CREATE INDEX IF NOT EXISTS idx_qr_codes_token ON qr_codes(qr_token);
CREATE INDEX IF NOT EXISTS idx_emergency_contacts_pet_id ON emergency_contacts(pet_id);
CREATE INDEX IF NOT EXISTS idx_scan_logs_pet_scanned ON scan_logs(pet_id, scanned_at DESC);
CREATE INDEX IF NOT EXISTS idx_scan_logs_scanned_at ON scan_logs(scanned_at);
CREATE INDEX IF NOT EXISTS idx_users_telegram_link_token ON users(telegram_link_token);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL,
  csrf_token TEXT NOT NULL,
  expires_at DATETIME NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at);
`;

/**
 * Veritabanı şemasını ve indeksleri idempotent olarak oluşturur.
 * @param {import('node:sqlite').DatabaseSync} db
 */
export function runMigrations(db) {
  db.exec('BEGIN;');
  try {
    db.exec(SCHEMA_SQL);
    db.exec('COMMIT;');
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
}

/**
 * Veritabanını açar, şemayı uygular ve bağlantıyı döndürür.
 * @param {string} [dbPath]
 */
export function initializeDatabase(dbPath) {
  const db = openDatabase(dbPath);
  runMigrations(db);
  return db;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const config = loadConfig();
  const db = initializeDatabase(config.dbPath);
  db.close();
  console.log(`[PatiNet] Veritabanı şeması başarıyla uygulandı: ${config.dbPath}`);
}
