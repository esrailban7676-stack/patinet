import { petsRepo, qrCodesRepo, scanLogsRepo, usersRepo } from '../db/index.js';
import { requireAuth, requirePetOwner } from '../middleware/auth.js';
import { getClientIp } from '../middleware/rateLimit.js';
import {
  LocationValidationError,
  classifyLocationAccuracy,
  formatOwnerLocationRecord,
  validateLocationInput
} from '../services/location.js';
import { notifyOwnerOnLocationShare } from '../services/telegram.js';
import { readRequestBody, sendHtml, sendJson } from '../utils/http.js';
import { renderOwnerMapPage } from '../views/mapPages.js';

/**
 * Konum paylaşımı (POST /p/:qrToken/location) ve korumalı sahip harita rotalarını işler.
 */
export async function handleLocationRoutes(
  req,
  res,
  url,
  { db, config, locationRateLimiter, telegramClient = null }
) {
  const { pathname } = url;
  const method = req.method;

  // Herkese açık, isteğe bağlı QR tarama konumu gönderimi: POST /p/:qrToken/location
  const submitLocationMatch = pathname.match(/^\/p\/([^/]+)\/location$/);
  if (method === 'POST' && submitLocationMatch) {
    res.setHeader('Cache-Control', 'no-store');

    let qrToken = '';
    try {
      qrToken = decodeURIComponent(submitLocationMatch[1]).trim();
    } catch {
      sendJson(res, 404, { error: 'QR kod geçersiz veya devre dışı.' });
      return true;
    }

    if (!qrToken) {
      sendJson(res, 404, { error: 'QR kod geçersiz veya devre dışı.' });
      return true;
    }

    if (locationRateLimiter) {
      const key = `loc:${getClientIp(req, Boolean(config?.trustProxy))}:${qrToken}`;
      const limit = locationRateLimiter.check(key);
      if (!limit.allowed) {
        sendJson(
          res,
          429,
          { error: limit.message },
          { 'Retry-After': String(limit.retryAfterSeconds) }
        );
        return true;
      }
    }

    const qrCode = qrCodesRepo.findByToken(db, qrToken);
    if (!qrCode || !qrCode.is_active) {
      sendJson(res, 404, { error: 'QR kod geçersiz veya devre dışı.' });
      return true;
    }

    const pet = petsRepo.findById(db, qrCode.pet_id);
    if (!pet) {
      sendJson(res, 404, { error: 'Hayvan profili bulunamadı.' });
      return true;
    }

    const body = await readRequestBody(req);
    let validated;
    try {
      validated = validateLocationInput(body);
    } catch (err) {
      if (err instanceof LocationValidationError) {
        sendJson(res, err.statusCode, { error: err.message });
        return true;
      }
      throw err;
    }

    const saved = scanLogsRepo.attachLocation(db, {
      scanLogId: validated.scanLogId,
      petId: pet.id,
      qrCodeId: qrCode.id,
      latitude: validated.latitude,
      longitude: validated.longitude,
      accuracyMeters: validated.accuracyMeters,
      finderNote: validated.finderNote
    });

    // Asenkron konum bildirimi: Telegram gecikmesi veya hatası yanıtı engellemez
    const owner = usersRepo.findById(db, pet.user_id);
    notifyOwnerOnLocationShare({ config, pet, owner, scanLog: saved, telegramClient });

    const accuracy = classifyLocationAccuracy(saved.accuracy_meters);
    sendJson(res, 201, {
      ok: true,
      scanLogId: saved.id,
      scannedAt: saved.scanned_at,
      accuracyLabel: accuracy.label,
      message: 'Anlık konumunuz güvenli şekilde hayvanın sahibine iletildi.'
    });
    return true;
  }

  // Korumalı Sahip Haritası Sayfası (HTML): GET /map
  if (method === 'GET' && pathname === '/map') {
    const auth = requireAuth(req, res, db, config, { redirectOnHtml: true });
    if (!auth) return true;

    const filterParam = (url.searchParams.get('status') || '').trim().toLowerCase();
    const filterStatus = filterParam === 'lost' ? 'lost' : 'all';
    const onlyLost = filterStatus === 'lost';

    const userPets = petsRepo.listByUserId(db, auth.user.id);
    const lostPetCount = userPets.filter((p) => p.status === 'lost').length;
    const rows = scanLogsRepo.listLocatedByUserId(db, auth.user.id, { onlyLost, limit: 100 });
    const locations = rows.map((row) => formatOwnerLocationRecord(row));

    res.setHeader('Cache-Control', 'no-store');
    sendHtml(
      res,
      200,
      renderOwnerMapPage({
        user: auth.user,
        csrfToken: auth.session.csrf_token,
        locations,
        filterStatus,
        lostPetCount,
        totalPetCount: userPets.length
      })
    );
    return true;
  }

  // Korumalı API: Sahibin tüm (veya yalnızca kayıp) hayvanlarının konumları
  if (method === 'GET' && pathname === '/api/map/locations') {
    const auth = requireAuth(req, res, db, config);
    if (!auth) return true;

    const filterParam = (url.searchParams.get('status') || '').trim().toLowerCase();
    const onlyLost = filterParam === 'lost';
    const rows = scanLogsRepo.listLocatedByUserId(db, auth.user.id, { onlyLost, limit: 100 });
    const locations = rows.map((row) => formatOwnerLocationRecord(row));

    sendJson(
      res,
      200,
      {
        filter: onlyLost ? 'lost' : 'all',
        count: locations.length,
        locations
      },
      { 'Cache-Control': 'no-store' }
    );
    return true;
  }

  // Korumalı API: Tek bir hayvanın paylaşılan tarama konumları (sahiplik kontrolü zorunlu)
  const petLocationsMatch = pathname.match(/^\/api\/pets\/([^/]+)\/locations$/);
  if (method === 'GET' && petLocationsMatch) {
    const auth = requireAuth(req, res, db, config);
    if (!auth) return true;

    const pet = requirePetOwner(res, db, auth.user, petLocationsMatch[1]);
    if (!pet) return true;

    const rows = scanLogsRepo.listLocatedByPetId(db, pet.id, 50);
    const locations = rows.map((row) => formatOwnerLocationRecord(row, pet));

    sendJson(
      res,
      200,
      {
        pet: {
          id: pet.id,
          name: pet.name,
          species: pet.species,
          breed: pet.breed,
          status: pet.status,
          lostSince: pet.lost_since,
          lostNote: pet.lost_note
        },
        count: locations.length,
        locations
      },
      { 'Cache-Control': 'no-store' }
    );
    return true;
  }

  return false;
}
