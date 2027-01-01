import fs from 'node:fs/promises';
import { emergencyContactsRepo, petsRepo, scanLogsRepo, usersRepo } from '../db/index.js';
import { requireAuth, requireCsrf, requirePetOwner } from '../middleware/auth.js';
import { serializeOwnerContact } from '../services/contacts.js';
import { PetValidationError, validatePetInput, validatePetStatusInput } from '../services/pets.js';
import { buildPosterContentDisposition, generateLostPetPosterPdfBuffer } from '../services/poster.js';
import { buildPublicQrUrl, ensureQrForPet } from '../services/qr.js';
import {
  UploadError,
  deletePetPhoto,
  parseMultipartRequest,
  resolveUploadFile,
  savePetPhoto
} from '../services/upload.js';
import { readRequestBody, sendHtml, sendJson } from '../utils/http.js';
import {
  renderDashboardPage,
  renderPetDetailPage,
  renderPetErrorPage,
  renderPetFormPage
} from '../views/petPages.js';

function isMultipart(req) {
  const ct = (req.headers['content-type'] || '').toLowerCase();
  return ct.startsWith('multipart/form-data');
}

function formDataToFields(formData) {
  const fields = {};
  for (const [key, value] of formData.entries()) {
    if (typeof value === 'string') {
      fields[key] = value;
    }
  }
  return fields;
}

async function readPetPayload(req, config) {
  if (isMultipart(req)) {
    const formData = await parseMultipartRequest(req, config.maxUploadSizeMb);
    const fields = formDataToFields(formData);
    const photoEntry = formData.get('photo');
    const hasPhoto =
      photoEntry &&
      typeof photoEntry !== 'string' &&
      (photoEntry.size > 0 || (photoEntry.name && photoEntry.name.trim() !== ''));
    return {
      fields,
      photoFile: hasPhoto ? photoEntry : null
    };
  }
  const fields = await readRequestBody(req);
  return { fields, photoFile: null };
}

function handlePetError(res, err) {
  if (err instanceof UploadError || err instanceof PetValidationError) {
    sendJson(res, err.statusCode, { error: err.message });
    return true;
  }
  return false;
}

/**
 * Hayvan profili CRUD, fotoğraf yükleme ve yönetim paneli rotalarını işler.
 */
export async function handlePetRoutes(req, res, url, { db, config }) {
  const { pathname } = url;
  const method = req.method;

  // Güvenli fotoğraf sunumu
  if (method === 'GET' && pathname.startsWith('/uploads/')) {
    const rawFilename = pathname.slice('/uploads/'.length);
    if (!rawFilename || rawFilename.includes('/') || rawFilename.includes('\\')) {
      sendJson(res, 404, { error: 'Dosya bulunamadı.' });
      return true;
    }
    const resolved = resolveUploadFile(rawFilename, config);
    if (!resolved) {
      sendJson(res, 404, { error: 'Dosya bulunamadı.' });
      return true;
    }
    try {
      const data = await fs.readFile(resolved.filePath);
      res.writeHead(200, {
        'Content-Type': resolved.contentType,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'private, max-age=3600'
      });
      res.end(data);
    } catch (err) {
      if (err && err.code === 'ENOENT') {
        sendJson(res, 404, { error: 'Dosya bulunamadı.' });
        return true;
      }
      throw err;
    }
    return true;
  }

  // Yönetim Paneli (HTML)
  if (method === 'GET' && (pathname === '/dashboard' || pathname === '/pets')) {
    const auth = requireAuth(req, res, db, config, { redirectOnHtml: true });
    if (!auth) return true;
    const pets = petsRepo.listByUserId(db, auth.user.id);
    sendHtml(
      res,
      200,
      renderDashboardPage({
        user: auth.user,
        csrfToken: auth.session.csrf_token,
        pets
      })
    );
    return true;
  }

  // Yeni Hayvan Ekleme Sayfası (HTML)
  if (method === 'GET' && pathname === '/pets/new') {
    const auth = requireAuth(req, res, db, config, { redirectOnHtml: true });
    if (!auth) return true;
    sendHtml(
      res,
      200,
      renderPetFormPage({
        user: auth.user,
        csrfToken: auth.session.csrf_token,
        maxUploadSizeMb: config.maxUploadSizeMb
      })
    );
    return true;
  }

  // Hayvan Düzenleme Sayfası (HTML)
  const editPageMatch = pathname.match(/^\/pets\/([^/]+)\/edit$/);
  if (method === 'GET' && editPageMatch) {
    const auth = requireAuth(req, res, db, config, { redirectOnHtml: true });
    if (!auth) return true;
    const petId = Number(editPageMatch[1]);
    const pet = Number.isInteger(petId) && petId > 0 ? petsRepo.findById(db, petId) : null;
    if (!pet) {
      sendHtml(
        res,
        404,
        renderPetErrorPage({
          user: auth.user,
          csrfToken: auth.session.csrf_token,
          title: 'Hayvan Bulunamadı',
          message: 'Aradığınız hayvan profili bulunamadı.'
        })
      );
      return true;
    }
    if (pet.user_id !== auth.user.id) {
      sendHtml(
        res,
        403,
        renderPetErrorPage({
          user: auth.user,
          csrfToken: auth.session.csrf_token,
          title: 'Erişim Yetkiniz Yok',
          message: 'Bu hayvan profilini düzenleme yetkiniz bulunmamaktadır.'
        })
      );
      return true;
    }
    sendHtml(
      res,
      200,
      renderPetFormPage({
        user: auth.user,
        csrfToken: auth.session.csrf_token,
        pet,
        maxUploadSizeMb: config.maxUploadSizeMb
      })
    );
    return true;
  }

  // A4 Kayıp Hayvan Afişi (PDF) İndirme: GET /pets/:id/poster.pdf (ve /api/pets/:id/poster.pdf)
  const posterMatch = pathname.match(/^\/(?:api\/)?pets\/([^/]+)\/poster\.pdf$/);
  if (method === 'GET' && posterMatch) {
    const auth = requireAuth(req, res, db, config);
    if (!auth) return true;

    const pet = requirePetOwner(res, db, auth.user, posterMatch[1]);
    if (!pet) return true;

    const qrCode = ensureQrForPet(db, pet.id);
    const publicUrl = buildPublicQrUrl(config.baseUrl, qrCode.qr_token);
    const owner = usersRepo.findById(db, pet.user_id) || auth.user;
    const publicContacts = emergencyContactsRepo.listPublicByPetId(db, pet.id);

    const pdfBuffer = await generateLostPetPosterPdfBuffer({
      pet,
      owner,
      contacts: publicContacts,
      publicUrl,
      config
    });

    let disposition = buildPosterContentDisposition(pet);
    if (url.searchParams.get('inline') === '1') {
      disposition = disposition.replace(/^attachment;/, 'inline;');
    }

    res.writeHead(200, {
      'Content-Type': 'application/pdf',
      'Content-Length': String(pdfBuffer.length),
      'Content-Disposition': disposition,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff'
    });
    res.end(pdfBuffer);
    return true;
  }

  // Hayvan Detay Sayfası (HTML)
  const detailPageMatch = pathname.match(/^\/pets\/([^/]+)$/);
  if (method === 'GET' && detailPageMatch) {
    const auth = requireAuth(req, res, db, config, { redirectOnHtml: true });
    if (!auth) return true;
    const petId = Number(detailPageMatch[1]);
    const pet = Number.isInteger(petId) && petId > 0 ? petsRepo.findById(db, petId) : null;
    if (!pet) {
      sendHtml(
        res,
        404,
        renderPetErrorPage({
          user: auth.user,
          csrfToken: auth.session.csrf_token,
          title: 'Hayvan Bulunamadı',
          message: 'Aradığınız hayvan profili bulunamadı.'
        })
      );
      return true;
    }
    if (pet.user_id !== auth.user.id) {
      sendHtml(
        res,
        403,
        renderPetErrorPage({
          user: auth.user,
          csrfToken: auth.session.csrf_token,
          title: 'Erişim Yetkiniz Yok',
          message: 'Bu hayvan profiline erişim yetkiniz bulunmamaktadır.'
        })
      );
      return true;
    }
    const qrCode = ensureQrForPet(db, pet.id);
    const publicUrl = buildPublicQrUrl(config.baseUrl, qrCode.qr_token);
    const recentScans = scanLogsRepo.listByPetId(db, pet.id, 10);
    const locatedScans = scanLogsRepo.listLocatedByPetId(db, pet.id, 30);
    const contacts = emergencyContactsRepo.listByPetId(db, pet.id);
    res.setHeader('Cache-Control', 'no-store');
    sendHtml(
      res,
      200,
      renderPetDetailPage({
        user: auth.user,
        csrfToken: auth.session.csrf_token,
        pet,
        qrCode,
        publicUrl,
        recentScans,
        locatedScans,
        contacts
      })
    );
    return true;
  }

  // API: Hayvan Listeleme & Ekleme
  if (pathname === '/api/pets') {
    const auth = requireAuth(req, res, db, config);
    if (!auth) return true;

    if (method === 'GET') {
      const pets = petsRepo.listByUserId(db, auth.user.id);
      sendJson(res, 200, { pets });
      return true;
    }

    if (method === 'POST') {
      let fields;
      let photoFile;
      try {
        ({ fields, photoFile } = await readPetPayload(req, config));
      } catch (err) {
        if (handlePetError(res, err)) return true;
        throw err;
      }

      if (!requireCsrf(req, res, auth.session, fields._csrf)) return true;

      let validated;
      let savedPhotoPath = null;
      try {
        validated = validatePetInput(fields);
        if (photoFile) {
          savedPhotoPath = await savePetPhoto(photoFile, config);
        }
        const pet = petsRepo.create(db, {
          userId: auth.user.id,
          name: validated.name,
          species: validated.species,
          breed: validated.breed,
          ageText: validated.ageText,
          description: validated.description,
          photoPath: savedPhotoPath,
          showOwnerPhone: validated.showOwnerPhone
        });
        const qrCode = ensureQrForPet(db, pet.id);
        sendJson(res, 201, { pet, qrCode });
      } catch (err) {
        if (savedPhotoPath) {
          await deletePetPhoto(savedPhotoPath, config).catch(() => {});
        }
        if (handlePetError(res, err)) return true;
        throw err;
      }
      return true;
    }
  }

  // API: Hayvan Durumu Güncelleme (Güvende ↔ Kayıp) - POST /pets/:id/status ve /api/pets/:id/status
  const statusMatch = pathname.match(/^\/(?:api\/)?pets\/([^/]+)\/status$/);
  if (method === 'POST' && statusMatch) {
    const auth = requireAuth(req, res, db, config);
    if (!auth) return true;

    const body = await readRequestBody(req);
    if (!requireCsrf(req, res, auth.session, body._csrf)) return true;

    const pet = requirePetOwner(res, db, auth.user, statusMatch[1]);
    if (!pet) return true;

    try {
      const validated = validatePetStatusInput(body);
      const updated = petsRepo.updateStatus(db, pet.id, validated);
      sendJson(res, 200, {
        pet: updated,
        message:
          updated.status === 'lost'
            ? `${updated.name} Kayıp moduna alındı. QR profili acil durum görünümüne geçti.`
            : `${updated.name} Güvende olarak işaretlendi. Kayıp ilanı kapatıldı.`
      });
    } catch (err) {
      if (handlePetError(res, err)) return true;
      throw err;
    }
    return true;
  }

  // API: Hayvan Detay, Güncelleme ve Silme (+ /pets/:id mutasyon uyumluluğu)
  const apiPetMatch = pathname.match(/^\/(?:api\/)?pets\/([^/]+)$/);
  if (apiPetMatch) {
    const rawPetId = apiPetMatch[1];
    const auth = requireAuth(req, res, db, config);
    if (!auth) return true;

    if (method === 'GET' && pathname.startsWith('/api/pets/')) {
      const pet = requirePetOwner(res, db, auth.user, rawPetId);
      if (!pet) return true;
      const qrCode = ensureQrForPet(db, pet.id);
      const recentScans = scanLogsRepo.listByPetId(db, pet.id, 10);
      const contacts = emergencyContactsRepo.listByPetId(db, pet.id).map(serializeOwnerContact);
      sendJson(res, 200, { pet, qrCode, recentScans, contacts });
      return true;
    }

    if (method === 'PUT' || method === 'PATCH') {
      let fields;
      let photoFile;
      try {
        ({ fields, photoFile } = await readPetPayload(req, config));
      } catch (err) {
        if (handlePetError(res, err)) return true;
        throw err;
      }

      if (!requireCsrf(req, res, auth.session, fields._csrf)) return true;
      const pet = requirePetOwner(res, db, auth.user, rawPetId);
      if (!pet) return true;

      let newPhotoPath = null;
      try {
        const validated = validatePetInput(fields);
        let nextPhotoPath = pet.photo_path;
        const removePhoto = fields.removePhoto === '1' || fields.removePhoto === 'true';

        if (photoFile) {
          newPhotoPath = await savePetPhoto(photoFile, config);
          nextPhotoPath = newPhotoPath;
        } else if (removePhoto) {
          nextPhotoPath = null;
        }

        const updated = petsRepo.updateById(db, pet.id, {
          name: validated.name,
          species: validated.species,
          breed: validated.breed,
          ageText: validated.ageText,
          description: validated.description,
          photoPath: nextPhotoPath,
          showOwnerPhone: validated.showOwnerPhone
        });

        if ((photoFile || removePhoto) && pet.photo_path && pet.photo_path !== nextPhotoPath) {
          await deletePetPhoto(pet.photo_path, config).catch(() => {});
        }

        sendJson(res, 200, { pet: updated });
      } catch (err) {
        if (newPhotoPath) {
          await deletePetPhoto(newPhotoPath, config).catch(() => {});
        }
        if (handlePetError(res, err)) return true;
        throw err;
      }
      return true;
    }

    if (method === 'DELETE') {
      const body = await readRequestBody(req);
      if (!requireCsrf(req, res, auth.session, body._csrf)) return true;
      const pet = requirePetOwner(res, db, auth.user, rawPetId);
      if (!pet) return true;

      petsRepo.deleteById(db, pet.id);
      if (pet.photo_path) {
        await deletePetPhoto(pet.photo_path, config).catch(() => {});
      }
      sendJson(res, 200, { ok: true });
      return true;
    }
  }

  return false;
}
