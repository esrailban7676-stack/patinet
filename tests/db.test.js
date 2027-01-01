import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  openDatabase,
  runMigrations,
  initializeDatabase,
  cleanupRetentionData,
  backupDatabase,
  usersRepo,
  petsRepo,
  qrCodesRepo,
  emergencyContactsRepo,
  scanLogsRepo
} from '../src/db/index.js';

function createTempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'patinet-db-test-'));
}

describe('PatiNet FAZ 3 - Veritabanı ve Backend Mimarisi', () => {
  it('Şema ve indeksler idempotent olarak oluşturulur, foreign_keys ve WAL aktiftir', () => {
    const tmpDir = createTempDir();
    const dbPath = path.join(tmpDir, 'test.db');

    let db = null;
    try {
      db = initializeDatabase(dbPath);
      runMigrations(db); // İkinci kez çalıştırma idempotent olmalıdır

      const fk = db.prepare('PRAGMA foreign_keys').get();
      assert.equal(fk.foreign_keys, 1);

      const journal = db.prepare('PRAGMA journal_mode').get();
      assert.equal(journal.journal_mode.toLowerCase(), 'wal');

      const tables = db
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")
        .all()
        .map((r) => r.name)
        .sort();
      assert.deepEqual(tables, ['emergency_contacts', 'pets', 'qr_codes', 'scan_logs', 'sessions', 'users']);

      const indexes = db
        .prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND name LIKE 'idx_%'")
        .all()
        .map((r) => r.name)
        .sort();
      assert.deepEqual(indexes, [
        'idx_emergency_contacts_pet_id',
        'idx_pets_user_id',
        'idx_qr_codes_token',
        'idx_scan_logs_pet_scanned',
        'idx_scan_logs_scanned_at',
        'idx_sessions_expires_at',
        'idx_sessions_user_id',
        'idx_users_telegram_link_token'
      ]);
    } finally {
      if (db) {
        db.close();
      }
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('Senaryo 1: Geçersiz user_id ile pets kaydı eklenemez (yabancı anahtar kısıtı)', () => {
    const db = initializeDatabase(':memory:');
    try {
      assert.throws(
        () =>
          petsRepo.create(db, {
            userId: 99999,
            name: 'Pamuk',
            species: 'Kedi'
          }),
        /FOREIGN KEY/
      );
    } finally {
      db.close();
    }
  });

  it('CRUD işlemleri çalışır ve kullanıcı/hayvan silindiğinde CASCADE ile alt kayıtlar temizlenir', () => {
    const db = initializeDatabase(':memory:');
    try {
      const user = usersRepo.create(db, {
        email: 'sahip@example.com',
        passwordHash: 'hashed-password-value',
        fullName: 'Ayşe Yılmaz',
        phone: '05551112233'
      });
      assert.equal(user.email, 'sahip@example.com');

      const pet = petsRepo.create(db, {
        userId: user.id,
        name: 'Tarçın',
        species: 'Köpek',
        breed: 'Golden Retriever'
      });
      assert.equal(pet.status, 'safe');

      const updatedPet = petsRepo.updateStatus(db, pet.id, {
        status: 'lost',
        lostNote: 'Park yakınında kayboldu'
      });
      assert.equal(updatedPet.status, 'lost');
      assert.ok(updatedPet.lost_since);
      assert.equal(updatedPet.lost_note, 'Park yakınında kayboldu');

      const qr = qrCodesRepo.create(db, {
        petId: pet.id,
        qrToken: 'random-crypto-token-abc123'
      });
      assert.equal(qrCodesRepo.findByToken(db, 'random-crypto-token-abc123').id, qr.id);

      const contact = emergencyContactsRepo.create(db, {
        petId: pet.id,
        contactType: 'vet',
        name: 'Dr. Mehmet',
        phone: '05559998877',
        clinicOrNote: 'Pati Veteriner Kliniği'
      });
      assert.equal(emergencyContactsRepo.listByPetId(db, pet.id).length, 1);
      assert.equal(contact.contact_type, 'vet');

      const scan = scanLogsRepo.create(db, {
        petId: pet.id,
        qrCodeId: qr.id,
        locationShared: 1,
        latitude: 41.0082,
        longitude: 28.9784,
        accuracyMeters: 15,
        finderNote: 'Park bankının yanında bekliyor'
      });
      assert.equal(scanLogsRepo.listByPetId(db, pet.id).length, 1);
      assert.equal(scan.location_shared, 1);

      // Kullanıcı silindiğinde CASCADE ile tüm alt kayıtlar temizlenmelidir
      assert.equal(usersRepo.deleteById(db, user.id), true);
      assert.equal(petsRepo.findById(db, pet.id), null);
      assert.equal(qrCodesRepo.findById(db, qr.id), null);
      assert.equal(emergencyContactsRepo.findById(db, contact.id), null);
      assert.equal(scanLogsRepo.findById(db, scan.id), null);
    } finally {
      db.close();
    }
  });

  it('Giriş doğrulaması geçersiz enum ve boş alanları reddeder', () => {
    const db = initializeDatabase(':memory:');
    try {
      const user = usersRepo.create(db, {
        email: 'test@example.com',
        passwordHash: 'hash',
        fullName: 'Test Kullanıcı'
      });

      assert.throws(
        () =>
          petsRepo.create(db, {
            userId: user.id,
            name: '   ',
            species: 'Kedi'
          }),
        /name/
      );

      assert.throws(
        () =>
          petsRepo.create(db, {
            userId: user.id,
            name: 'Maviş',
            species: 'Kuş',
            status: 'unknown'
          }),
        /status/
      );
    } finally {
      db.close();
    }
  });

  it('Senaryo 2: Saklama süresi dolan konumlar anonimleşir, eski tarama kayıtları silinir', () => {
    const db = initializeDatabase(':memory:');
    try {
      const user = usersRepo.create(db, {
        email: 'retention@example.com',
        passwordHash: 'hash',
        fullName: 'Saklama Testi'
      });
      const pet = petsRepo.create(db, {
        userId: user.id,
        name: 'Boncuk',
        species: 'Kedi'
      });
      const qr = qrCodesRepo.create(db, {
        petId: pet.id,
        qrToken: 'retention-token-123'
      });

      // 1) Güncel kayıt (5 gün önce) - dokunulmamalı
      const recent = scanLogsRepo.create(db, {
        petId: pet.id,
        qrCodeId: qr.id,
        locationShared: 1,
        latitude: 41.01,
        longitude: 28.97,
        accuracyMeters: 10
      });
      db.prepare("UPDATE scan_logs SET scanned_at = datetime('now', '-5 days') WHERE id = ?").run(recent.id);

      // 2) Konum saklama süresi dolmuş ama tarama kaydı süresi dolmamış (45 gün önce) - konumu anonimleşmeli
      const midOld = scanLogsRepo.create(db, {
        petId: pet.id,
        qrCodeId: qr.id,
        locationShared: 1,
        latitude: 41.02,
        longitude: 28.98,
        accuracyMeters: 20,
        finderNote: 'Bulundu'
      });
      db.prepare("UPDATE scan_logs SET scanned_at = datetime('now', '-45 days') WHERE id = ?").run(midOld.id);

      // 3) Tarama kaydı saklama süresi dolmuş (120 gün önce) - tamamen silinmeli
      const veryOld = scanLogsRepo.create(db, {
        petId: pet.id,
        qrCodeId: qr.id,
        locationShared: 1,
        latitude: 41.03,
        longitude: 28.99,
        accuracyMeters: 30
      });
      db.prepare("UPDATE scan_logs SET scanned_at = datetime('now', '-120 days') WHERE id = ?").run(veryOld.id);

      const summary = cleanupRetentionData(db, {
        locationRetentionDays: 30,
        scanLogRetentionDays: 90
      });

      assert.equal(summary.anonymizedLocations, 1);
      assert.equal(summary.deletedScanLogs, 1);

      const recentAfter = scanLogsRepo.findById(db, recent.id);
      assert.equal(recentAfter.location_shared, 1);
      assert.equal(recentAfter.latitude, 41.01);

      const midOldAfter = scanLogsRepo.findById(db, midOld.id);
      assert.ok(midOldAfter);
      assert.equal(midOldAfter.location_shared, 0);
      assert.equal(midOldAfter.latitude, null);
      assert.equal(midOldAfter.longitude, null);
      assert.equal(midOldAfter.accuracy_meters, null);
      assert.equal(midOldAfter.finder_note, 'Bulundu');

      assert.equal(scanLogsRepo.findById(db, veryOld.id), null);
    } finally {
      db.close();
    }
  });

  it('Veritabanı yedekleme betiği geçerli ve okunabilir bir SQLite yedeği üretir', async () => {
    const tmpDir = createTempDir();
    const dbPath = path.join(tmpDir, 'source.db');
    const backupDir = path.join(tmpDir, 'backups');

    try {
      const db = initializeDatabase(dbPath);
      usersRepo.create(db, {
        email: 'backup@example.com',
        passwordHash: 'hash',
        fullName: 'Yedek Testi'
      });

      const backupPath = await backupDatabase(db, backupDir);
      db.close();

      assert.ok(fs.existsSync(backupPath));

      const restoredDb = openDatabase(backupPath);
      try {
        const user = usersRepo.findByEmail(restoredDb, 'backup@example.com');
        assert.ok(user);
        assert.equal(user.full_name, 'Yedek Testi');
      } finally {
        restoredDb.close();
      }
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
