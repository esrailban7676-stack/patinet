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

/**
 * Yedek klasöründe en güncel `keepCount` adet SQLite yedeğini tutar, daha eski yedekleri temizler.
 * @param {string} [backupDir='./backups']
 * @param {number} [keepCount=7]
 * @returns {string[]} Silinen eski yedek dosyalarının yolları
 */
export function pruneOldBackups(backupDir = './backups', keepCount = 7) {
  const maxToKeep = Number(keepCount);
  if (!Number.isInteger(maxToKeep) || maxToKeep <= 0) {
    throw new Error('Geçersiz yedek saklama sayısı: keepCount pozitif bir tam sayı olmalıdır.');
  }

  const resolvedDir = path.resolve(backupDir);
  if (!fs.existsSync(resolvedDir)) {
    return [];
  }

  const backupFiles = fs
    .readdirSync(resolvedDir)
    .filter((name) => /^patinet-backup-.*\.db$/.test(name))
    .sort()
    .reverse();

  const removed = [];
  for (const oldName of backupFiles.slice(maxToKeep)) {
    const fullPath = path.join(resolvedDir, oldName);
    try {
      fs.unlinkSync(fullPath);
      removed.push(fullPath);
    } catch {
      // Silinemeyen dosya yedekleme akışını kırmamalıdır
    }
  }
  return removed;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const config = loadConfig();
  const targetDir = process.argv[2] || config.backupDir || './backups';
  const db = openDatabase(config.dbPath);
  try {
    const backupPath = await backupDatabase(db, targetDir);
    const pruned = pruneOldBackups(targetDir, config.backupRetentionCount || 7);
    console.log(`[PatiNet] Veritabanı yedeği oluşturuldu: ${backupPath}`);
    if (pruned.length > 0) {
      console.log(`[PatiNet] ${pruned.length} eski yedek temizlendi.`);
    }
  } finally {
    db.close();
  }
}
