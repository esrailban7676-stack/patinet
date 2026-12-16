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
