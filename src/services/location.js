import { formatTurkishDateTime } from './pets.js';

export class LocationValidationError extends Error {
  constructor(message, statusCode = 400) {
    super(message);
    this.name = 'LocationValidationError';
    this.statusCode = statusCode;
  }
}

const MAX_ACCURACY_METERS = 50_000;
const MAX_FINDER_NOTE_LENGTH = 300;

function parseStrictFiniteNumber(value, fieldLabel) {
  if (value === undefined || value === null || value === '' || typeof value === 'boolean') {
    throw new LocationValidationError(`${fieldLabel} zorunludur ve geçerli bir sayı olmalıdır.`);
  }
  const num = Number(value);
  if (!Number.isFinite(num)) {
    throw new LocationValidationError(`${fieldLabel} geçerli bir sayısal değer olmalıdır.`);
  }
  return num;
}

function roundTo(value, decimals) {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

/**
 * QR tarama konum gönderimi girdilerini sıkı şekilde doğrular.
 */
export function validateLocationInput(raw = {}) {
  const lat = parseStrictFiniteNumber(raw.latitude ?? raw.lat, 'Enlem (latitude)');
  if (lat < -90 || lat > 90) {
    throw new LocationValidationError('Geçersiz enlem değeri. Enlem -90 ile 90 arasında olmalıdır.');
  }

  const lon = parseStrictFiniteNumber(raw.longitude ?? raw.lon ?? raw.lng, 'Boylam (longitude)');
  if (lon < -180 || lon > 180) {
    throw new LocationValidationError('Geçersiz boylam değeri. Boylam -180 ile 180 arasında olmalıdır.');
  }

  const rawAccuracy = raw.accuracyMeters ?? raw.accuracy_meters ?? raw.accuracy;
  let accuracyMeters = null;
  if (rawAccuracy !== undefined && rawAccuracy !== null && rawAccuracy !== '') {
    if (typeof rawAccuracy === 'boolean') {
      throw new LocationValidationError('Konum doğruluk değeri (accuracyMeters) geçerli bir sayı olmalıdır.');
    }
    const parsedAcc = Number(rawAccuracy);
    if (!Number.isFinite(parsedAcc) || parsedAcc < 0 || parsedAcc > MAX_ACCURACY_METERS) {
      throw new LocationValidationError(
        `Geçersiz konum doğruluk değeri. 0 ile ${MAX_ACCURACY_METERS} metre arasında olmalıdır.`
      );
    }
    accuracyMeters = roundTo(parsedAcc, 1);
  }

  const rawNote = raw.finderNote ?? raw.finder_note;
  let finderNote = null;
  if (rawNote !== undefined && rawNote !== null) {
    const trimmed = String(rawNote).trim();
    if (trimmed.length > MAX_FINDER_NOTE_LENGTH) {
      throw new LocationValidationError(
        `Bulan kişi notu en fazla ${MAX_FINDER_NOTE_LENGTH} karakter olabilir.`
      );
    }
    finderNote = trimmed || null;
  }

  const rawScanLogId = raw.scanLogId ?? raw.scan_log_id;
  let scanLogId = null;
  if (rawScanLogId !== undefined && rawScanLogId !== null && rawScanLogId !== '') {
    const parsedId = Number(rawScanLogId);
    if (!Number.isInteger(parsedId) || parsedId <= 0) {
      throw new LocationValidationError('Geçersiz tarama kaydı kimliği.');
    }
    scanLogId = parsedId;
  }

  return {
    latitude: roundTo(lat, 6),
    longitude: roundTo(lon, 6),
    accuracyMeters,
    finderNote,
    scanLogId
  };
}

/**
 * Konum doğruluk değerini kullanıcıya anlaşılır Türkçe etikete dönüştürür.
 */
export function classifyLocationAccuracy(accuracyMeters) {
  if (accuracyMeters === null || accuracyMeters === undefined || !Number.isFinite(Number(accuracyMeters))) {
    return {
      level: 'unknown',
      label: 'Doğruluk bilgisi yok (yaklaşık konum)'
    };
  }
  const rounded = Math.round(Number(accuracyMeters));
  if (rounded <= 50) {
    return {
      level: 'high',
      label: `Yüksek doğruluk (±${rounded} m)`
    };
  }
  if (rounded <= 250) {
    return {
      level: 'medium',
      label: `Orta doğruluk (±${rounded} m)`
    };
  }
  return {
    level: 'low',
    label: `Düşük doğruluk – yaklaşık bölge (±${rounded} m)`
  };
}

/**
 * Sahip haritası ve API yanıtları için konum kaydını güvenli biçimde şekillendirir.
 * Doğrulanmamış bulan kişi bildirimi olduğu açıkça işaretlenir.
 */
export function formatOwnerLocationRecord(row, petFallback = null) {
  const accuracy = classifyLocationAccuracy(row.accuracy_meters);
  const petId = row.pet_id;
  const petName = row.pet_name ?? petFallback?.name ?? null;
  const petSpecies = row.pet_species ?? petFallback?.species ?? null;
  const petBreed = row.pet_breed ?? petFallback?.breed ?? null;
  const petStatus = row.pet_status ?? petFallback?.status ?? 'safe';
  const petLostSince = row.pet_lost_since ?? petFallback?.lost_since ?? null;
  const petLostNote = row.pet_lost_note ?? petFallback?.lost_note ?? null;

  return {
    id: row.id,
    petId,
    petName,
    petSpecies,
    petBreed,
    petStatus,
    petLostSince,
    petLostSinceFormatted: petLostSince ? formatTurkishDateTime(petLostSince) : '',
    petLostNote,
    petDetailUrl: `/pets/${petId}`,
    scannedAt: row.scanned_at,
    scannedAtFormatted: formatTurkishDateTime(row.scanned_at),
    latitude: row.latitude,
    longitude: row.longitude,
    accuracyMeters: row.accuracy_meters,
    accuracyLevel: accuracy.level,
    accuracyLabel: accuracy.label,
    finderNote: row.finder_note || null,
    verificationStatus: 'unverified_finder_report',
    sourceNotice:
      'Bulan kişinin tarayıcı izniyle paylaştığı anlık ve doğrulanmamış tarama konumudur; canlı GPS takibi değildir.'
  };
}
