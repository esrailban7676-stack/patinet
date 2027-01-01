export const MAX_CONTACTS_PER_PET = 20;
const VALID_CONTACT_TYPES = new Set(['emergency', 'vet']);
const ALLOWED_PHONE_CHARS_REGEX = /^[+\d\s().-]+$/;

export class ContactValidationError extends Error {
  constructor(message, statusCode = 400) {
    super(message);
    this.name = 'ContactValidationError';
    this.statusCode = statusCode;
  }
}

function parseFlag(value, defaultValue = 1) {
  if (value === undefined || value === null) {
    return defaultValue;
  }
  if (typeof value === 'boolean') {
    return value ? 1 : 0;
  }
  const normalized = String(value).trim().toLowerCase();
  if (
    normalized === '' ||
    normalized === '0' ||
    normalized === 'false' ||
    normalized === 'off' ||
    normalized === 'no'
  ) {
    return 0;
  }
  return 1;
}

/**
 * Telefon numarasını temizler, doğrular ve zararlı protokol (ör. javascript:) enjeksiyonunu engeller.
 */
export function normalizePhoneNumber(
  rawPhone,
  { required = true, fieldLabel = 'Telefon numarası' } = {}
) {
  if (rawPhone === undefined || rawPhone === null) {
    if (!required) {
      return null;
    }
    throw new ContactValidationError(`${fieldLabel} zorunludur.`);
  }

  if (typeof rawPhone !== 'string' && typeof rawPhone !== 'number') {
    throw new ContactValidationError(`Geçerli bir ${fieldLabel.toLowerCase()} giriniz.`);
  }

  const collapsed = String(rawPhone).trim().replace(/\s+/g, ' ');
  if (!collapsed) {
    if (!required) {
      return null;
    }
    throw new ContactValidationError(`${fieldLabel} boş bırakılamaz.`);
  }

  if (collapsed.length > 30) {
    throw new ContactValidationError(`${fieldLabel} en fazla 30 karakter olabilir.`);
  }

  // Protokol enjeksiyonu (javascript:, data:, vb.) ve harf/HTML karakterlerini kesin olarak reddet
  if (!ALLOWED_PHONE_CHARS_REGEX.test(collapsed)) {
    throw new ContactValidationError(
      `${fieldLabel} yalnızca rakam, boşluk, parantez, tire ve başta '+' işareti içerebilir.`
    );
  }

  if (collapsed.slice(1).includes('+')) {
    throw new ContactValidationError(`${fieldLabel} içinde '+' işareti yalnızca başta yer alabilir.`);
  }

  const digitsOnly = collapsed.replace(/\D/g, '');
  if (digitsOnly.length < 7 || digitsOnly.length > 15) {
    throw new ContactValidationError(`${fieldLabel} 7 ile 15 rakam arasında olmalıdır.`);
  }

  return collapsed;
}

/**
 * Verilen telefon numarasından yalnızca güvenli tel: bağlantısı üretir.
 * Geçersiz veya şüpheli içerikte null döndürür; asla javascript: veya beklenmeyen URI üretmez.
 */
export function buildSafeTelHref(rawPhone) {
  if (typeof rawPhone !== 'string' && typeof rawPhone !== 'number') {
    return null;
  }
  const trimmed = String(rawPhone).trim();
  if (!trimmed || !ALLOWED_PHONE_CHARS_REGEX.test(trimmed) || trimmed.slice(1).includes('+')) {
    return null;
  }
  const hasLeadingPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 15) {
    return null;
  }
  return `tel:${hasLeadingPlus ? '+' : ''}${digits}`;
}

function cleanOptionalNote(value, fieldLabel = 'Klinik / Not bilgisi', maxLength = 200) {
  if (value === undefined || value === null) {
    return null;
  }
  const trimmed = String(value).trim();
  if (!trimmed) {
    return null;
  }
  if (trimmed.length > maxLength) {
    throw new ContactValidationError(`${fieldLabel} en fazla ${maxLength} karakter olabilir.`);
  }
  return trimmed;
}

/**
 * Acil durum kişisi veya veteriner ekleme/güncelleme verisini doğrular.
 */
export function validateContactInput(raw = {}) {
  const rawType = raw.contactType ?? raw.contact_type;
  const contactType = typeof rawType === 'string' ? rawType.trim().toLowerCase() : '';
  if (!VALID_CONTACT_TYPES.has(contactType)) {
    throw new ContactValidationError(
      "Geçersiz kişi türü. Yalnızca 'emergency' (Acil Durum Kişisi) veya 'vet' (Veteriner) seçilebilir."
    );
  }

  const name = typeof raw.name === 'string' ? raw.name.trim() : '';
  if (name.length < 2 || name.length > 100) {
    throw new ContactValidationError('Kişi veya veteriner adı 2 ile 100 karakter arasında olmalıdır.');
  }

  const phone = normalizePhoneNumber(raw.phone, {
    required: true,
    fieldLabel: 'Telefon numarası'
  });

  const clinicOrNote = cleanOptionalNote(
    raw.clinicOrNote ?? raw.clinic_or_note,
    'Klinik veya not bilgisi',
    200
  );

  const isPublicOnQr = parseFlag(raw.isPublicOnQr ?? raw.is_public_on_qr, 1);

  return {
    contactType,
    name,
    phone,
    clinicOrNote,
    isPublicOnQr
  };
}

/**
 * Kısmi güncelleme (PATCH) için mevcut kayıtla gelen alanları birleştirip doğrular.
 */
export function validateContactPatchInput(existingContact, raw = {}) {
  const merged = {
    contactType: raw.contactType ?? raw.contact_type ?? existingContact.contact_type,
    name: raw.name !== undefined ? raw.name : existingContact.name,
    phone: raw.phone !== undefined ? raw.phone : existingContact.phone,
    clinicOrNote:
      raw.clinicOrNote !== undefined || raw.clinic_or_note !== undefined
        ? (raw.clinicOrNote ?? raw.clinic_or_note)
        : existingContact.clinic_or_note,
    isPublicOnQr:
      raw.isPublicOnQr !== undefined || raw.is_public_on_qr !== undefined
        ? (raw.isPublicOnQr ?? raw.is_public_on_qr)
        : existingContact.is_public_on_qr
  };
  return validateContactInput(merged);
}

/**
 * Hayvan telefon görünürlüğü (show_owner_phone) girdisini doğrular.
 */
export function validatePhoneVisibilityInput(raw = {}) {
  const rawFlag = raw.showOwnerPhone ?? raw.show_owner_phone;
  if (rawFlag === undefined || rawFlag === null) {
    throw new ContactValidationError('Telefon görünürlük tercihi (showOwnerPhone) belirtilmelidir.');
  }
  return parseFlag(rawFlag, 1);
}

/**
 * Sahip paneli API yanıtı için kişi kaydını biçimlendirir.
 */
export function serializeOwnerContact(contact) {
  if (!contact) return null;
  return {
    id: contact.id,
    petId: contact.pet_id,
    contactType: contact.contact_type,
    name: contact.name,
    phone: contact.phone,
    telHref: buildSafeTelHref(contact.phone),
    clinicOrNote: contact.clinic_or_note || null,
    isPublicOnQr: Boolean(contact.is_public_on_qr),
    createdAt: contact.created_at
  };
}

/**
 * Herkese açık QR profili (HTML ve JSON) için yalnızca gizlilik izni açık ve güvenli iletişim kanallarını üretir.
 */
export function buildPublicContactOptions({ pet, owner = null, contacts = [] }) {
  const rawOwnerPhone = pet && Number(pet.show_owner_phone) === 1 && owner ? owner.phone : null;
  const ownerTelHref = rawOwnerPhone ? buildSafeTelHref(rawOwnerPhone) : null;
  const ownerPhone = ownerTelHref ? String(rawOwnerPhone).trim() : null;

  const emergencyContacts = [];
  const vetContacts = [];

  for (const c of contacts) {
    if (!c || Number(c.is_public_on_qr) !== 1) {
      continue;
    }
    const telHref = buildSafeTelHref(c.phone);
    if (!telHref) {
      continue;
    }
    const publicEntry = {
      contactType: c.contact_type,
      name: c.name,
      phone: String(c.phone).trim(),
      telHref,
      clinicOrNote: c.clinic_or_note || null
    };
    if (c.contact_type === 'vet') {
      vetContacts.push(publicEntry);
    } else if (c.contact_type === 'emergency') {
      emergencyContacts.push(publicEntry);
    }
  }

  return {
    ownerPhone,
    ownerTelHref,
    emergencyContacts,
    vetContacts,
    hasAnyPublicContact: Boolean(ownerPhone) || emergencyContacts.length > 0 || vetContacts.length > 0
  };
}

/**
 * Herkese açık QR JSON yanıtını hassas alanlardan arındırarak üretir.
 */
export function buildPublicQrProfilePayload({ pet, owner = null, contacts = [] }) {
  const isLost = pet.status === 'lost';
  const contactOptions = buildPublicContactOptions({ pet, owner, contacts });

  return {
    pet: {
      name: pet.name,
      species: pet.species,
      breed: pet.breed || null,
      ageText: pet.age_text || null,
      description: pet.description || null,
      photoPath: pet.photo_path || null,
      status: pet.status,
      lostSince: isLost ? pet.lost_since || null : null,
      lostNote: isLost ? pet.lost_note || null : null
    },
    contacts: {
      ownerPhone: contactOptions.ownerPhone,
      ownerTelHref: contactOptions.ownerTelHref,
      emergencyContacts: contactOptions.emergencyContacts,
      vetContacts: contactOptions.vetContacts
    }
  };
}
