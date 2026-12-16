import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

/**
 * SQLite veritabanı bağlantısı açar; WAL modu, busy_timeout ve yabancı anahtar kısıtlarını etkinleştirir.
 * @param {string} dbPath Veritabanı dosya yolu veya ':memory:'
 * @returns {DatabaseSync}
 */
export function openDatabase(dbPath = './data/patinet.db') {
  if (dbPath !== ':memory:') {
    const dir = path.dirname(path.resolve(dbPath));
    fs.mkdirSync(dir, { recursive: true });
  }

  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');

  if (dbPath !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL;');
    db.exec('PRAGMA synchronous = NORMAL;');
  }

  return db;
}
