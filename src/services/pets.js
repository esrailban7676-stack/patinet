export class PetValidationError extends Error {
  constructor(message, statusCode = 400) {
    super(message);
    this.name = 'PetValidationError';
    this.statusCode = statusCode;
  }
}

function cleanOptionalText(value, fieldLabel, maxLength) {
  if (value === undefined || value === null) {
    return null;
  }
  const trimmed = String(value).trim();
  if (!trimmed) {
    return null;
  }
  if (trimmed.length > maxLength) {
    throw new PetValidationError(`${fieldLabel} en fazla ${maxLength} karakter olabilir.`);
  }
  return trimmed;
}

function parseFlag(value, defaultValue = 1) {
  if (value === undefined || value === null) {
    return defaultValue;
  }
  if (typeof value === 'boolean') {
    return value ? 1 : 0;
  }
  const normalized = String(value).trim().toLowerCase();
  if (normalized === '' || normalized === '0' || normalized === 'false' || normalized === 'off' || normalized === 'no') {
    return 0;
  }
  return 1;
}

/**
 * Hayvan ekleme/güncelleme form verilerini doğrular ve temizler.
 */
export function validatePetInput(raw = {}) {
  const name = typeof raw.name === 'string' ? raw.name.trim() : '';
  if (name.length < 1 || name.length > 80) {
    throw new PetValidationError('Hayvan adı 1 ile 80 karakter arasında olmalıdır.');
  }

  const species = typeof raw.species === 'string' ? raw.species.trim() : '';
  if (species.length < 1 || species.length > 50) {
    throw new PetValidationError('Hayvan türü (ör. Kedi, Köpek) 1 ile 50 karakter arasında olmalıdır.');
  }

  const breed = cleanOptionalText(raw.breed, 'Irk / Cins', 80);
  const ageText = cleanOptionalText(raw.ageText ?? raw.age_text, 'Yaş bilgisi', 50);
  const description = cleanOptionalText(raw.description, 'Açıklama / Ayırt edici özellikler', 1000);
  const showOwnerPhone = parseFlag(raw.showOwnerPhone ?? raw.show_owner_phone, 1);

  return {
    name,
    species,
    breed,
    ageText,
    description,
    showOwnerPhone
  };
}

const VALID_STATUSES = new Set(['safe', 'lost']);

/**
 * Hayvan durumu (safe/lost) ve kayıp notu güncelleme girdisini doğrular.
 */
export function validatePetStatusInput(raw = {}) {
  const status = typeof raw.status === 'string' ? raw.status.trim().toLowerCase() : '';
  if (!VALID_STATUSES.has(status)) {
    throw new PetValidationError("Geçersiz durum değeri. Yalnızca 'safe' (Güvende) veya 'lost' (Kayıp) seçilebilir.");
  }

  if (status === 'safe') {
    return {
      status: 'safe',
      lostNote: null
    };
  }

  const lostNote = cleanOptionalText(raw.lostNote ?? raw.lost_note, 'Kayıp notu', 500);
  return {
    status: 'lost',
    lostNote
  };
}

/**
 * SQLite UTC zaman damgasını (YYYY-MM-DD HH:MM:SS) okunaklı Türkçe tarih/saat metnine çevirir.
 */
export function formatTurkishDateTime(sqliteTimestamp) {
  if (!sqliteTimestamp || typeof sqliteTimestamp !== 'string') {
    return '';
  }
  const normalized = sqliteTimestamp.includes('T')
    ? sqliteTimestamp
    : `${sqliteTimestamp.replace(' ', 'T')}Z`;
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) {
    return sqliteTimestamp;
  }
  try {
    return new Intl.DateTimeFormat('tr-TR', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    }).format(date);
  } catch {
    return sqliteTimestamp;
  }
}
