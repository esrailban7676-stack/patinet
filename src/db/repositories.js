const VALID_PET_STATUSES = new Set(['safe', 'lost']);
const VALID_CONTACT_TYPES = new Set(['emergency', 'vet']);

function requireNonEmptyString(value, fieldName) {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error(`Geçersiz alan: ${fieldName} boş olamaz.`);
  }
  return value.trim();
}

function optionalString(value) {
  if (value === undefined || value === null) {
    return null;
  }
  const trimmed = String(value).trim();
  return trimmed === '' ? null : trimmed;
}

function requirePositiveId(value, fieldName) {
  const num = Number(value);
  if (!Number.isInteger(num) || num <= 0) {
    throw new Error(`Geçersiz alan: ${fieldName} pozitif bir tam sayı olmalıdır.`);
  }
  return num;
}

function toFlag(value, defaultValue = 1) {
  if (value === undefined || value === null) {
    return defaultValue;
  }
  return value ? 1 : 0;
}

/**
 * Kullanıcı veritabanı işlemleri (tüm sorgular parametrelidir).
 */
export const usersRepo = {
  create(db, { email, passwordHash, fullName, phone = null }) {
    const cleanEmail = requireNonEmptyString(email, 'email').toLowerCase();
    const cleanHash = requireNonEmptyString(passwordHash, 'passwordHash');
    const cleanName = requireNonEmptyString(fullName, 'fullName');

    const stmt = db.prepare(`
      INSERT INTO users (email, password_hash, full_name, phone)
      VALUES (?, ?, ?, ?)
    `);
    const result = stmt.run(cleanEmail, cleanHash, cleanName, optionalString(phone));
    return this.findById(db, Number(result.lastInsertRowid));
  },

  findById(db, id) {
    const userId = requirePositiveId(id, 'id');
    return db.prepare('SELECT * FROM users WHERE id = ?').get(userId) || null;
  },

  findByEmail(db, email) {
    const cleanEmail = requireNonEmptyString(email, 'email').toLowerCase();
    return db.prepare('SELECT * FROM users WHERE email = ?').get(cleanEmail) || null;
  },

  updateProfile(db, id, { fullName, phone = null }) {
    const userId = requirePositiveId(id, 'id');
    const cleanName = requireNonEmptyString(fullName, 'fullName');
    const stmt = db.prepare(`
      UPDATE users
      SET full_name = ?,
          phone = ?,
          updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `);
    const result = stmt.run(cleanName, optionalString(phone), userId);
    if (result.changes === 0) {
      return null;
    }
    return this.findById(db, userId);
  },

  deleteById(db, id) {
    const userId = requirePositiveId(id, 'id');
    const result = db.prepare('DELETE FROM users WHERE id = ?').run(userId);
    return result.changes > 0;
  },

  setTelegramLinkToken(db, id, linkToken) {
    const userId = requirePositiveId(id, 'id');
    const cleanToken = requireNonEmptyString(linkToken, 'linkToken');
    const result = db
      .prepare(`
        UPDATE users
        SET telegram_link_token = ?,
            updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
      `)
      .run(cleanToken, userId);
    if (result.changes === 0) {
      return null;
    }
    return this.findById(db, userId);
  },

  findByTelegramLinkToken(db, linkToken) {
    if (typeof linkToken !== 'string' || linkToken.trim() === '') {
      return null;
    }
    return db.prepare('SELECT * FROM users WHERE telegram_link_token = ?').get(linkToken.trim()) || null;
  },

  consumeTelegramLinkToken(db, linkToken, chatId) {
    if (typeof linkToken !== 'string' || linkToken.trim() === '') {
      return null;
    }
    const cleanToken = linkToken.trim();
    const cleanChatId = requireNonEmptyString(String(chatId), 'chatId');
    const user = this.findByTelegramLinkToken(db, cleanToken);
    if (!user) {
      return null;
    }

    const result = db
      .prepare(`
        UPDATE users
        SET telegram_chat_id = ?,
            telegram_link_token = NULL,
            updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
          AND telegram_link_token = ?
      `)
      .run(cleanChatId, user.id, cleanToken);

    if (result.changes === 0) {
      return null;
    }
    return this.findById(db, user.id);
  },

  unlinkTelegramChat(db, id) {
    const userId = requirePositiveId(id, 'id');
    const result = db
      .prepare(`
        UPDATE users
        SET telegram_chat_id = NULL,
            telegram_link_token = NULL,
            updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
      `)
      .run(userId);
    if (result.changes === 0) {
      return null;
    }
    return this.findById(db, userId);
  }
};

/**
 * Hayvan profili veritabanı işlemleri.
 */
export const petsRepo = {
  create(
    db,
    {
      userId,
      name,
      species,
      breed = null,
      ageText = null,
      description = null,
      photoPath = null,
      status = 'safe',
      showOwnerPhone = 1
    }
  ) {
    const cleanUserId = requirePositiveId(userId, 'userId');
    const cleanName = requireNonEmptyString(name, 'name');
    const cleanSpecies = requireNonEmptyString(species, 'species');
    if (!VALID_PET_STATUSES.has(status)) {
      throw new Error("Geçersiz alan: status yalnızca 'safe' veya 'lost' olabilir.");
    }

    const stmt = db.prepare(`
      INSERT INTO pets (
        user_id, name, species, breed, age_text, description, photo_path, status, show_owner_phone
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const result = stmt.run(
      cleanUserId,
      cleanName,
      cleanSpecies,
      optionalString(breed),
      optionalString(ageText),
      optionalString(description),
      optionalString(photoPath),
      status,
      toFlag(showOwnerPhone, 1)
    );
    return this.findById(db, Number(result.lastInsertRowid));
  },

  findById(db, id) {
    const petId = requirePositiveId(id, 'id');
    return db.prepare('SELECT * FROM pets WHERE id = ?').get(petId) || null;
  },

  listByUserId(db, userId) {
    const cleanUserId = requirePositiveId(userId, 'userId');
    return db.prepare('SELECT * FROM pets WHERE user_id = ? ORDER BY created_at DESC, id DESC').all(cleanUserId);
  },

  updateStatus(db, id, { status, lostNote = null }) {
    const petId = requirePositiveId(id, 'id');
    if (!VALID_PET_STATUSES.has(status)) {
      throw new Error("Geçersiz alan: status yalnızca 'safe' veya 'lost' olabilir.");
    }

    const stmt = db.prepare(`
      UPDATE pets
      SET status = ?,
          lost_since = CASE WHEN ? = 'lost' THEN COALESCE(lost_since, CURRENT_TIMESTAMP) ELSE NULL END,
          lost_note = CASE WHEN ? = 'lost' THEN ? ELSE NULL END,
          updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `);
    const result = stmt.run(status, status, status, optionalString(lostNote), petId);
    if (result.changes === 0) {
      return null;
    }
    return this.findById(db, petId);
  },

  updateById(db, id, { name, species, breed = null, ageText = null, description = null, photoPath, showOwnerPhone }) {
    const petId = requirePositiveId(id, 'id');
    const cleanName = requireNonEmptyString(name, 'name');
    const cleanSpecies = requireNonEmptyString(species, 'species');

    const stmt = db.prepare(`
      UPDATE pets
      SET name = ?,
          species = ?,
          breed = ?,
          age_text = ?,
          description = ?,
          photo_path = ?,
          show_owner_phone = ?,
          updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `);
    const result = stmt.run(
      cleanName,
      cleanSpecies,
      optionalString(breed),
      optionalString(ageText),
      optionalString(description),
      optionalString(photoPath),
      toFlag(showOwnerPhone, 1),
      petId
    );
    if (result.changes === 0) {
      return null;
    }
    return this.findById(db, petId);
  },

  updatePhoneVisibility(db, id, showOwnerPhone) {
    const petId = requirePositiveId(id, 'id');
    const result = db
      .prepare(`
        UPDATE pets
        SET show_owner_phone = ?,
            updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
      `)
      .run(toFlag(showOwnerPhone, 1), petId);
    if (result.changes === 0) {
      return null;
    }
    return this.findById(db, petId);
  },

  deleteById(db, id) {
    const petId = requirePositiveId(id, 'id');
    const result = db.prepare('DELETE FROM pets WHERE id = ?').run(petId);
    return result.changes > 0;
  }
};

/**
 * QR kod veritabanı işlemleri.
 */
export const qrCodesRepo = {
  create(db, { petId, qrToken, isActive = 1 }) {
    const cleanPetId = requirePositiveId(petId, 'petId');
    const cleanToken = requireNonEmptyString(qrToken, 'qrToken');

    const stmt = db.prepare(`
      INSERT INTO qr_codes (pet_id, qr_token, is_active)
      VALUES (?, ?, ?)
    `);
    const result = stmt.run(cleanPetId, cleanToken, toFlag(isActive, 1));
    return this.findById(db, Number(result.lastInsertRowid));
  },

  findById(db, id) {
    const qrId = requirePositiveId(id, 'id');
    return db.prepare('SELECT * FROM qr_codes WHERE id = ?').get(qrId) || null;
  },

  findByToken(db, qrToken) {
    const cleanToken = requireNonEmptyString(qrToken, 'qrToken');
    return db.prepare('SELECT * FROM qr_codes WHERE qr_token = ?').get(cleanToken) || null;
  },

  findByPetId(db, petId) {
    const cleanPetId = requirePositiveId(petId, 'petId');
    return db.prepare('SELECT * FROM qr_codes WHERE pet_id = ?').get(cleanPetId) || null;
  },

  regenerateToken(db, petId, newToken) {
    const cleanPetId = requirePositiveId(petId, 'petId');
    const cleanToken = requireNonEmptyString(newToken, 'qrToken');
    const existing = this.findByPetId(db, cleanPetId);
    if (!existing) {
      return this.create(db, { petId: cleanPetId, qrToken: cleanToken, isActive: 1 });
    }
    db.prepare(`
      UPDATE qr_codes
      SET qr_token = ?,
          is_active = 1,
          revoked_at = NULL
      WHERE pet_id = ?
    `).run(cleanToken, cleanPetId);
    return this.findByPetId(db, cleanPetId);
  },

  setActive(db, petId, isActive) {
    const cleanPetId = requirePositiveId(petId, 'petId');
    const activeFlag = toFlag(isActive, 1);
    const result = db.prepare(`
      UPDATE qr_codes
      SET is_active = ?,
          revoked_at = CASE WHEN ? = 0 THEN CURRENT_TIMESTAMP ELSE NULL END
      WHERE pet_id = ?
    `).run(activeFlag, activeFlag, cleanPetId);
    if (result.changes === 0) {
      return null;
    }
    return this.findByPetId(db, cleanPetId);
  }
};

/**
 * Acil durum ve veteriner kişisi veritabanı işlemleri.
 */
export const emergencyContactsRepo = {
  create(db, { petId, contactType, name, phone, clinicOrNote = null, isPublicOnQr = 1 }) {
    const cleanPetId = requirePositiveId(petId, 'petId');
    if (!VALID_CONTACT_TYPES.has(contactType)) {
      throw new Error("Geçersiz alan: contactType yalnızca 'emergency' veya 'vet' olabilir.");
    }
    const cleanName = requireNonEmptyString(name, 'name');
    const cleanPhone = requireNonEmptyString(phone, 'phone');

    const stmt = db.prepare(`
      INSERT INTO emergency_contacts (pet_id, contact_type, name, phone, clinic_or_note, is_public_on_qr)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    const result = stmt.run(
      cleanPetId,
      contactType,
      cleanName,
      cleanPhone,
      optionalString(clinicOrNote),
      toFlag(isPublicOnQr, 1)
    );
    return this.findById(db, Number(result.lastInsertRowid));
  },

  findById(db, id) {
    const contactId = requirePositiveId(id, 'id');
    return db.prepare('SELECT * FROM emergency_contacts WHERE id = ?').get(contactId) || null;
  },

  findByIdAndPetId(db, id, petId) {
    const contactId = requirePositiveId(id, 'id');
    const cleanPetId = requirePositiveId(petId, 'petId');
    return (
      db
        .prepare('SELECT * FROM emergency_contacts WHERE id = ? AND pet_id = ?')
        .get(contactId, cleanPetId) || null
    );
  },

  listByPetId(db, petId) {
    const cleanPetId = requirePositiveId(petId, 'petId');
    return db
      .prepare('SELECT * FROM emergency_contacts WHERE pet_id = ? ORDER BY id ASC')
      .all(cleanPetId);
  },

  listPublicByPetId(db, petId) {
    const cleanPetId = requirePositiveId(petId, 'petId');
    return db
      .prepare(`
        SELECT *
        FROM emergency_contacts
        WHERE pet_id = ?
          AND is_public_on_qr = 1
        ORDER BY CASE WHEN contact_type = 'emergency' THEN 0 ELSE 1 END, id ASC
      `)
      .all(cleanPetId);
  },

  countByPetId(db, petId) {
    const cleanPetId = requirePositiveId(petId, 'petId');
    const row = db
      .prepare('SELECT COUNT(*) AS count FROM emergency_contacts WHERE pet_id = ?')
      .get(cleanPetId);
    return Number(row?.count || 0);
  },

  updateById(db, id, petId, { contactType, name, phone, clinicOrNote = null, isPublicOnQr = 1 }) {
    const contactId = requirePositiveId(id, 'id');
    const cleanPetId = requirePositiveId(petId, 'petId');
    if (!VALID_CONTACT_TYPES.has(contactType)) {
      throw new Error("Geçersiz alan: contactType yalnızca 'emergency' veya 'vet' olabilir.");
    }
    const cleanName = requireNonEmptyString(name, 'name');
    const cleanPhone = requireNonEmptyString(phone, 'phone');

    const result = db
      .prepare(`
        UPDATE emergency_contacts
        SET contact_type = ?,
            name = ?,
            phone = ?,
            clinic_or_note = ?,
            is_public_on_qr = ?
        WHERE id = ?
          AND pet_id = ?
      `)
      .run(
        contactType,
        cleanName,
        cleanPhone,
        optionalString(clinicOrNote),
        toFlag(isPublicOnQr, 1),
        contactId,
        cleanPetId
      );

    if (result.changes === 0) {
      return null;
    }
    return this.findByIdAndPetId(db, contactId, cleanPetId);
  },

  deleteById(db, id, petId) {
    const contactId = requirePositiveId(id, 'id');
    const cleanPetId = requirePositiveId(petId, 'petId');
    const result = db
      .prepare('DELETE FROM emergency_contacts WHERE id = ? AND pet_id = ?')
      .run(contactId, cleanPetId);
    return result.changes > 0;
  }
};

/**
 * QR tarama ve konum kayıtları veritabanı işlemleri.
 */
export const scanLogsRepo = {
  create(
    db,
    {
      petId,
      qrCodeId,
      locationShared = 0,
      latitude = null,
      longitude = null,
      accuracyMeters = null,
      finderNote = null
    }
  ) {
    const cleanPetId = requirePositiveId(petId, 'petId');
    const cleanQrId = requirePositiveId(qrCodeId, 'qrCodeId');
    const sharedFlag = toFlag(locationShared, 0);

    const stmt = db.prepare(`
      INSERT INTO scan_logs (
        pet_id, qr_code_id, location_shared, latitude, longitude, accuracy_meters, finder_note
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    const result = stmt.run(
      cleanPetId,
      cleanQrId,
      sharedFlag,
      sharedFlag ? latitude : null,
      sharedFlag ? longitude : null,
      sharedFlag ? accuracyMeters : null,
      optionalString(finderNote)
    );
    return this.findById(db, Number(result.lastInsertRowid));
  },

  findById(db, id) {
    const logId = requirePositiveId(id, 'id');
    return db.prepare('SELECT * FROM scan_logs WHERE id = ?').get(logId) || null;
  },

  listByPetId(db, petId, limit = null) {
    const cleanPetId = requirePositiveId(petId, 'petId');
    if (limit !== null && limit !== undefined) {
      const cleanLimit = requirePositiveId(limit, 'limit');
      return db
        .prepare('SELECT * FROM scan_logs WHERE pet_id = ? ORDER BY scanned_at DESC, id DESC LIMIT ?')
        .all(cleanPetId, cleanLimit);
    }
    return db
      .prepare('SELECT * FROM scan_logs WHERE pet_id = ? ORDER BY scanned_at DESC, id DESC')
      .all(cleanPetId);
  },

  attachLocation(
    db,
    {
      scanLogId = null,
      petId,
      qrCodeId,
      latitude,
      longitude,
      accuracyMeters = null,
      finderNote = null
    }
  ) {
    const cleanPetId = requirePositiveId(petId, 'petId');
    const cleanQrId = requirePositiveId(qrCodeId, 'qrCodeId');
    const cleanNote = optionalString(finderNote);

    if (scanLogId !== null && scanLogId !== undefined) {
      const cleanLogId = requirePositiveId(scanLogId, 'scanLogId');
      const updateResult = db
        .prepare(`
          UPDATE scan_logs
          SET location_shared = 1,
              latitude = ?,
              longitude = ?,
              accuracy_meters = ?,
              finder_note = COALESCE(?, finder_note)
          WHERE id = ?
            AND pet_id = ?
            AND qr_code_id = ?
            AND location_shared = 0
        `)
        .run(latitude, longitude, accuracyMeters, cleanNote, cleanLogId, cleanPetId, cleanQrId);

      if (updateResult.changes > 0) {
        return this.findById(db, cleanLogId);
      }
    }

    return this.create(db, {
      petId: cleanPetId,
      qrCodeId: cleanQrId,
      locationShared: 1,
      latitude,
      longitude,
      accuracyMeters,
      finderNote: cleanNote
    });
  },

  listLocatedByPetId(db, petId, limit = 50) {
    const cleanPetId = requirePositiveId(petId, 'petId');
    const cleanLimit = requirePositiveId(limit, 'limit');
    return db
      .prepare(`
        SELECT id, pet_id, qr_code_id, scanned_at, location_shared,
               latitude, longitude, accuracy_meters, finder_note
        FROM scan_logs
        WHERE pet_id = ?
          AND location_shared = 1
          AND latitude IS NOT NULL
          AND longitude IS NOT NULL
        ORDER BY scanned_at DESC, id DESC
        LIMIT ?
      `)
      .all(cleanPetId, cleanLimit);
  },

  listLocatedByUserId(db, userId, { onlyLost = false, limit = 100 } = {}) {
    const cleanUserId = requirePositiveId(userId, 'userId');
    const cleanLimit = requirePositiveId(limit, 'limit');
    const statusClause = onlyLost ? "AND p.status = 'lost'" : '';
    return db
      .prepare(`
        SELECT
          s.id,
          s.pet_id,
          s.qr_code_id,
          s.scanned_at,
          s.location_shared,
          s.latitude,
          s.longitude,
          s.accuracy_meters,
          s.finder_note,
          p.name AS pet_name,
          p.species AS pet_species,
          p.breed AS pet_breed,
          p.status AS pet_status,
          p.lost_since AS pet_lost_since,
          p.lost_note AS pet_lost_note
        FROM scan_logs s
        INNER JOIN pets p ON p.id = s.pet_id
        WHERE p.user_id = ?
          AND s.location_shared = 1
          AND s.latitude IS NOT NULL
          AND s.longitude IS NOT NULL
          ${statusClause}
        ORDER BY s.scanned_at DESC, s.id DESC
        LIMIT ?
      `)
      .all(cleanUserId, cleanLimit);
  }
};

/**
 * Oturum veritabanı işlemleri.
 */
export const sessionsRepo = {
  create(db, { id, userId, csrfToken, expiresAt }) {
    const cleanId = requireNonEmptyString(id, 'id');
    const cleanUserId = requirePositiveId(userId, 'userId');
    const cleanCsrf = requireNonEmptyString(csrfToken, 'csrfToken');
    const cleanExpiresAt = requireNonEmptyString(expiresAt, 'expiresAt');

    db.prepare(`
      INSERT INTO sessions (id, user_id, csrf_token, expires_at)
      VALUES (?, ?, ?, ?)
    `).run(cleanId, cleanUserId, cleanCsrf, cleanExpiresAt);

    return this.findValidById(db, cleanId);
  },

  findValidById(db, id) {
    if (typeof id !== 'string' || id.trim() === '') {
      return null;
    }
    return (
      db
        .prepare("SELECT * FROM sessions WHERE id = ? AND expires_at > datetime('now')")
        .get(id.trim()) || null
    );
  },

  deleteById(db, id) {
    if (typeof id !== 'string' || id.trim() === '') {
      return false;
    }
    const result = db.prepare('DELETE FROM sessions WHERE id = ?').run(id.trim());
    return result.changes > 0;
  },

  deleteByUserId(db, userId) {
    const cleanUserId = requirePositiveId(userId, 'userId');
    const result = db.prepare('DELETE FROM sessions WHERE user_id = ?').run(cleanUserId);
    return result.changes;
  },

  deleteExpired(db) {
    const result = db.prepare("DELETE FROM sessions WHERE expires_at <= datetime('now')").run();
    return result.changes;
  }
};
