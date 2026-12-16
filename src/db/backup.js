import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { backup } from 'node:sqlite';
import { loadConfig } from '../config/env.js';
import { openDatabase } from './connection.js';

function formatTimestamp(date = new Date()) {
  return date.toISOString().replace(/[:.]/g, '-');
}

/**
 * Verilen SQLite veritabanı bağlantısının tutarlı bir dosya yedeğini oluşturur.
 * @param {import('node:sqlite').DatabaseSync} db
 * @param {string} [backupDir='./backups']
 * @returns {Promise<string>} Oluşturulan yedek dosyasının yolu
 */
export async function backupDatabase(db, backupDir = './backups') {
  const resolvedDir = path.resolve(backupDir);
  fs.mkdirSync(resolvedDir, { recursive: true });

  const fileName = `patinet-backup-${formatTimestamp()}.db`;
  const destinationPath = path.join(resolvedDir, fileName);

  await backup(db, destinationPath);
  return destinationPath;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const config = loadConfig();
  const db = openDatabase(config.dbPath);
  try {
    const backupPath = await backupDatabase(db, process.argv[2] || './backups');
    console.log(`[PatiNet] Veritabanı yedeği oluşturuldu: ${backupPath}`);
  } finally {
    db.close();
  }
}
