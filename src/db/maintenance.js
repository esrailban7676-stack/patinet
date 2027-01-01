import { pathToFileURL } from 'node:url';
import { loadConfig } from '../config/env.js';
import { backupDatabase, pruneOldBackups } from './backup.js';
import { openDatabase } from './connection.js';
import { runMigrations } from './migrate.js';
import { sessionsRepo } from './repositories.js';

function parsePositiveDays(value, name) {
  const num = Number(value);
  if (!Number.isInteger(num) || num <= 0) {
    throw new Error(`Geçersiz saklama süresi: ${name} pozitif bir tam sayı olmalıdır.`);
  }
  return num;
}

/**
 * Veri saklama politikasına göre eski konum verilerini anonimleştirir ve süresi dolmuş tarama kayıtlarını siler.
 * @param {import('node:sqlite').DatabaseSync} db
 * @param {{ locationRetentionDays?: number, scanLogRetentionDays?: number }} [options]
 * @returns {{ anonymizedLocations: number, deletedScanLogs: number }}
 */
export function cleanupRetentionData(
  db,
  { locationRetentionDays = 30, scanLogRetentionDays = 90 } = {}
) {
  const locDays = parsePositiveDays(locationRetentionDays, 'locationRetentionDays');
  const logDays = parsePositiveDays(scanLogRetentionDays, 'scanLogRetentionDays');

  const locModifier = `-${locDays} days`;
  const logModifier = `-${logDays} days`;

  db.exec('BEGIN;');
  try {
    const deleteStmt = db.prepare(`
      DELETE FROM scan_logs
      WHERE scanned_at < datetime('now', ?)
    `);
    const deleteResult = deleteStmt.run(logModifier);

    const anonymizeStmt = db.prepare(`
      UPDATE scan_logs
      SET location_shared = 0,
          latitude = NULL,
          longitude = NULL,
          accuracy_meters = NULL
      WHERE scanned_at < datetime('now', ?)
        AND (
          location_shared = 1
          OR latitude IS NOT NULL
          OR longitude IS NOT NULL
          OR accuracy_meters IS NOT NULL
        )
    `);
    const anonymizeResult = anonymizeStmt.run(locModifier);

    db.exec('COMMIT;');

    return {
      anonymizedLocations: anonymizeResult.changes,
      deletedScanLogs: deleteResult.changes
    };
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
}

/**
 * Süresi dolmuş oturumları, konum kayıtlarını ve eski tarama günlüklerini tek adımda temizler.
 */
export function runMaintenanceCycle(
  db,
  { locationRetentionDays = 30, scanLogRetentionDays = 90 } = {}
) {
  const expiredSessions = sessionsRepo.deleteExpired(db);
  const retention = cleanupRetentionData(db, {
    locationRetentionDays,
    scanLogRetentionDays
  });
  return {
    expiredSessions,
    anonymizedLocations: retention.anonymizedLocations,
    deletedScanLogs: retention.deletedScanLogs
  };
}

/**
 * Sunucu çalışırken periyodik veri saklama temizliğini ve otomatik SQLite yedeklemesini yürütür.
 */
export function startBackgroundMaintenance(
  db,
  config,
  {
    cleanupIntervalMs = 6 * 60 * 60 * 1000,
    logger = console
  } = {}
) {
  try {
    runMaintenanceCycle(db, {
      locationRetentionDays: config.locationRetentionDays,
      scanLogRetentionDays: config.scanLogRetentionDays
    });
  } catch (err) {
    logger.error?.('[PatiNet] Başlangıç bakım hatası:', err.message);
  }

  const timers = [];

  if (cleanupIntervalMs > 0) {
    const cleanupTimer = setInterval(() => {
      try {
        runMaintenanceCycle(db, {
          locationRetentionDays: config.locationRetentionDays,
          scanLogRetentionDays: config.scanLogRetentionDays
        });
      } catch (err) {
        logger.error?.('[PatiNet] Periyodik veri temizleme hatası:', err.message);
      }
    }, cleanupIntervalMs);
    cleanupTimer.unref();
    timers.push(cleanupTimer);
  }

  const backupIntervalHours = Number(config.backupIntervalHours || 0);
  if (backupIntervalHours > 0 && config.dbPath && config.dbPath !== ':memory:') {
    const backupIntervalMs = backupIntervalHours * 60 * 60 * 1000;
    const backupTimer = setInterval(async () => {
      try {
        await backupDatabase(db, config.backupDir || './backups');
        pruneOldBackups(config.backupDir || './backups', config.backupRetentionCount || 7);
      } catch (err) {
        logger.error?.('[PatiNet] Otomatik SQLite yedekleme hatası:', err.message);
      }
    }, backupIntervalMs);
    backupTimer.unref();
    timers.push(backupTimer);
  }

  return {
    stop() {
      for (const t of timers) {
        clearInterval(t);
      }
      timers.length = 0;
    }
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const config = loadConfig();
  const db = openDatabase(config.dbPath);
  try {
    runMigrations(db);
    const summary = runMaintenanceCycle(db, {
      locationRetentionDays: config.locationRetentionDays,
      scanLogRetentionDays: config.scanLogRetentionDays
    });
    console.log(
      `[PatiNet] Bakım tamamlandı: silinen oturum=${summary.expiredSessions}, anonimleşen konum=${summary.anonymizedLocations}, silinen tarama=${summary.deletedScanLogs}`
    );
  } finally {
    db.close();
  }
}
