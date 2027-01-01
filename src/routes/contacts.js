import { emergencyContactsRepo, petsRepo } from '../db/index.js';
import { requireAuth, requireCsrf, requirePetOwner } from '../middleware/auth.js';
import {
  ContactValidationError,
  MAX_CONTACTS_PER_PET,
  serializeOwnerContact,
  validateContactInput,
  validateContactPatchInput,
  validatePhoneVisibilityInput
} from '../services/contacts.js';
import { readRequestBody, sendJson } from '../utils/http.js';

function resolveOwnedContact(res, db, user, pet, rawContactId) {
  const contactId = Number(rawContactId);
  if (!Number.isInteger(contactId) || contactId <= 0) {
    sendJson(res, 404, { error: 'İletişim kişisi bulunamadı.' });
    return null;
  }

  const existing = emergencyContactsRepo.findById(db, contactId);
  if (!existing) {
    sendJson(res, 404, { error: 'İletişim kişisi bulunamadı.' });
    return null;
  }

  if (pet) {
    if (existing.pet_id !== pet.id) {
      const actualPet = petsRepo.findById(db, existing.pet_id);
      if (actualPet && actualPet.user_id !== user.id) {
        sendJson(res, 403, { error: 'Bu iletişim kaydına erişim yetkiniz bulunmamaktadır.' });
        return null;
      }
      sendJson(res, 404, { error: 'İletişim kişisi bu hayvan profiline ait değil.' });
      return null;
    }
    return { contact: existing, pet };
  }

  const ownedPet = requirePetOwner(res, db, user, existing.pet_id);
  if (!ownedPet) {
    return null;
  }
  return { contact: existing, pet: ownedPet };
}

/**
 * Acil durum kişileri, veteriner bilgileri ve hayvan bazlı telefon gizlilik tercihlerini işler.
 */
export async function handleContactRoutes(req, res, url, { db, config }) {
  const { pathname } = url;
  const method = req.method;

  // Hayvan bazlı sahip telefonu görünürlük tercihi: PATCH/PUT/POST /api/pets/:petId/privacy veya /pets/:petId/privacy
  const privacyMatch = pathname.match(/^\/(?:api\/)?pets\/([^/]+)\/privacy$/);
  if (privacyMatch && (method === 'PATCH' || method === 'PUT' || method === 'POST')) {
    const auth = requireAuth(req, res, db, config);
    if (!auth) return true;

    const body = await readRequestBody(req);
    if (!requireCsrf(req, res, auth.session, body._csrf)) return true;

    const pet = requirePetOwner(res, db, auth.user, privacyMatch[1]);
    if (!pet) return true;

    try {
      const showOwnerPhone = validatePhoneVisibilityInput(body);
      const updatedPet = petsRepo.updatePhoneVisibility(db, pet.id, showOwnerPhone);
      sendJson(res, 200, {
        pet: updatedPet,
        showOwnerPhone: Boolean(updatedPet.show_owner_phone),
        message: updatedPet.show_owner_phone
          ? 'Telefon numaranız QR profilinde görünür olarak ayarlandı.'
          : 'Telefon numaranız QR profilinde gizlendi.'
      });
    } catch (err) {
      if (err instanceof ContactValidationError) {
        sendJson(res, err.statusCode, { error: err.message });
        return true;
      }
      throw err;
    }
    return true;
  }

  // Hayvana ait kişi listeleme ve ekleme: GET/POST /api/pets/:petId/contacts (ve POST /pets/:petId/contacts)
  const collectionMatch = pathname.match(/^\/(?:api\/)?pets\/([^/]+)\/contacts$/);
  if (collectionMatch) {
    const rawPetId = collectionMatch[1];

    if (method === 'GET' && pathname.startsWith('/api/')) {
      const auth = requireAuth(req, res, db, config);
      if (!auth) return true;

      const pet = requirePetOwner(res, db, auth.user, rawPetId);
      if (!pet) return true;

      const contacts = emergencyContactsRepo.listByPetId(db, pet.id).map(serializeOwnerContact);
      sendJson(res, 200, {
        contacts,
        showOwnerPhone: Boolean(pet.show_owner_phone),
        ownerPhone: auth.user.phone || null
      });
      return true;
    }

    if (method === 'POST') {
      const auth = requireAuth(req, res, db, config);
      if (!auth) return true;

      const body = await readRequestBody(req);
      if (!requireCsrf(req, res, auth.session, body._csrf)) return true;

      const pet = requirePetOwner(res, db, auth.user, rawPetId);
      if (!pet) return true;

      const existingCount = emergencyContactsRepo.countByPetId(db, pet.id);
      if (existingCount >= MAX_CONTACTS_PER_PET) {
        sendJson(res, 400, {
          error: `Bir hayvan profili için en fazla ${MAX_CONTACTS_PER_PET} iletişim kişisi eklenebilir.`
        });
        return true;
      }

      try {
        const validated = validateContactInput(body);
        const created = emergencyContactsRepo.create(db, {
          petId: pet.id,
          contactType: validated.contactType,
          name: validated.name,
          phone: validated.phone,
          clinicOrNote: validated.clinicOrNote,
          isPublicOnQr: validated.isPublicOnQr
        });
        sendJson(res, 201, {
          contact: serializeOwnerContact(created),
          message:
            created.contact_type === 'vet'
              ? 'Veteriner bilgisi kaydedildi.'
              : 'Acil durum kişisi kaydedildi.'
        });
      } catch (err) {
        if (err instanceof ContactValidationError) {
          sendJson(res, err.statusCode, { error: err.message });
          return true;
        }
        throw err;
      }
      return true;
    }
  }

  // Tekil kişi güncelleme ve silme:
  // PUT/PATCH/DELETE /api/pets/:petId/contacts/:contactId, /pets/:petId/contacts/:contactId veya /api/contacts/:contactId
  const nestedItemMatch = pathname.match(/^\/(?:api\/)?pets\/([^/]+)\/contacts\/([^/]+)$/);
  const directItemMatch = !nestedItemMatch ? pathname.match(/^\/api\/contacts\/([^/]+)$/) : null;

  if ((nestedItemMatch || directItemMatch) && (method === 'PUT' || method === 'PATCH' || method === 'DELETE')) {
    const auth = requireAuth(req, res, db, config);
    if (!auth) return true;

    const body = await readRequestBody(req);
    if (!requireCsrf(req, res, auth.session, body._csrf)) return true;

    let pet = null;
    let rawContactId = null;

    if (nestedItemMatch) {
      pet = requirePetOwner(res, db, auth.user, nestedItemMatch[1]);
      if (!pet) return true;
      rawContactId = nestedItemMatch[2];
    } else {
      rawContactId = directItemMatch[1];
    }

    const resolved = resolveOwnedContact(res, db, auth.user, pet, rawContactId);
    if (!resolved) return true;

    if (method === 'DELETE') {
      emergencyContactsRepo.deleteById(db, resolved.contact.id, resolved.pet.id);
      sendJson(res, 200, {
        ok: true,
        message: 'İletişim kişisi silindi.'
      });
      return true;
    }

    try {
      const validated =
        method === 'PATCH'
          ? validateContactPatchInput(resolved.contact, body)
          : validateContactInput(body);

      const updated = emergencyContactsRepo.updateById(db, resolved.contact.id, resolved.pet.id, {
        contactType: validated.contactType,
        name: validated.name,
        phone: validated.phone,
        clinicOrNote: validated.clinicOrNote,
        isPublicOnQr: validated.isPublicOnQr
      });

      sendJson(res, 200, {
        contact: serializeOwnerContact(updated),
        message: 'İletişim kişisi güncellendi.'
      });
    } catch (err) {
      if (err instanceof ContactValidationError) {
        sendJson(res, err.statusCode, { error: err.message });
        return true;
      }
      throw err;
    }
    return true;
  }

  return false;
}
