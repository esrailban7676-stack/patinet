import { emergencyContactsRepo, petsRepo, qrCodesRepo, scanLogsRepo, usersRepo } from '../db/index.js';
import { requireAuth, requireCsrf, requirePetOwner } from '../middleware/auth.js';
import { buildPublicContactOptions, buildPublicQrProfilePayload } from '../services/contacts.js';
import {
  buildPublicQrUrl,
  ensureQrForPet,
  generateQrPngBuffer,
  generateQrSvgString,
  regenerateQrForPet,
  toggleQrActive
} from '../services/qr.js';
import { notifyOwnerOnQrScan } from '../services/telegram.js';
import { readRequestBody, sendHtml, sendJson } from '../utils/http.js';
import { renderPetErrorPage } from '../views/petPages.js';
import { renderInvalidQrPage, renderPublicPetProfilePage, renderQrPrintPage } from '../views/qrPages.js';

function parseActiveFlag(value, fallback = true) {
  if (value === undefined || value === null) {
    return fallback;
  }
  if (typeof value === 'boolean') {
    return value;
  }
  const normalized = String(value).trim().toLowerCase();
  return !(normalized === '' || normalized === '0' || normalized === 'false' || normalized === 'off' || normalized === 'no');
}

function wantsJsonResponse(req, url) {
  if (url.searchParams.get('format') === 'json') {
    return true;
  }
  const accept = (req.headers?.accept || '').toLowerCase();
  return accept.includes('application/json') && !accept.includes('text/html') && !accept.includes('*/*');
}

function decodeQrTokenParam(rawParam) {
  try {
    return decodeURIComponent(rawParam).trim();
  } catch {
    return '';
  }
}

/**
 * Herkese açık QR profili, QR indirme/yazdırma ve QR yönetim rotalarını işler.
 */
export async function handleQrRoutes(req, res, url, { db, config, telegramClient = null }) {
  const { pathname } = url;
  const method = req.method;

  // Herkese açık QR profili JSON uç noktası: GET /api/p/:qrToken
  const publicApiMatch = pathname.match(/^\/api\/p\/([^/]+)$/);
  if (method === 'GET' && publicApiMatch) {
    res.setHeader('Cache-Control', 'no-store');
    const qrToken = decodeQrTokenParam(publicApiMatch[1]);
    if (!qrToken) {
      sendJson(res, 404, { error: 'QR kod geçersiz veya devre dışı.' });
      return true;
    }

    const qrCode = qrCodesRepo.findByToken(db, qrToken);
    if (!qrCode || !qrCode.is_active) {
      sendJson(res, 404, { error: 'QR kod geçersiz veya devre dışı.' });
      return true;
    }

    const pet = petsRepo.findById(db, qrCode.pet_id);
    if (!pet) {
      sendJson(res, 404, { error: 'QR kod geçersiz veya devre dışı.' });
      return true;
    }

    const owner = usersRepo.findById(db, pet.user_id);
    const publicContacts = emergencyContactsRepo.listPublicByPetId(db, pet.id);
    sendJson(res, 200, buildPublicQrProfilePayload({ pet, owner, contacts: publicContacts }));
    return true;
  }

  // Herkese açık hayvan profili: GET /p/:qrToken
  const publicMatch = pathname.match(/^\/p\/([^/]+)$/);
  if (method === 'GET' && publicMatch) {
    res.setHeader('Cache-Control', 'no-store');
    const asJson = wantsJsonResponse(req, url);
    const qrToken = decodeQrTokenParam(publicMatch[1]);
    if (!qrToken) {
      if (asJson) {
        sendJson(res, 404, { error: 'QR kod geçersiz veya devre dışı.' });
      } else {
        sendHtml(res, 404, renderInvalidQrPage());
      }
      return true;
    }

    const qrCode = qrCodesRepo.findByToken(db, qrToken);
    if (!qrCode || !qrCode.is_active) {
      if (asJson) {
        sendJson(res, 404, { error: 'QR kod geçersiz veya devre dışı.' });
      } else {
        sendHtml(res, 404, renderInvalidQrPage());
      }
      return true;
    }

    const pet = petsRepo.findById(db, qrCode.pet_id);
    if (!pet) {
      if (asJson) {
        sendJson(res, 404, { error: 'QR kod geçersiz veya devre dışı.' });
      } else {
        sendHtml(res, 404, renderInvalidQrPage());
      }
      return true;
    }

    const owner = usersRepo.findById(db, pet.user_id);
    const publicContacts = emergencyContactsRepo.listPublicByPetId(db, pet.id);

    if (asJson) {
      sendJson(res, 200, buildPublicQrProfilePayload({ pet, owner, contacts: publicContacts }));
      return true;
    }

    const scanLog = scanLogsRepo.create(db, {
      petId: pet.id,
      qrCodeId: qrCode.id
    });

    // Asenkron bildirim: Telegram hatası veya gecikmesi QR profilini kesinlikle bloklamaz
    notifyOwnerOnQrScan({ config, pet, owner, scanLog, telegramClient });

    const contactOptions = buildPublicContactOptions({ pet, owner, contacts: publicContacts });

    sendHtml(
      res,
      200,
      renderPublicPetProfilePage({
        pet,
        ownerPhone: contactOptions.ownerPhone,
        ownerTelHref: contactOptions.ownerTelHref,
        emergencyContacts: contactOptions.emergencyContacts,
        vetContacts: contactOptions.vetContacts,
        qrToken: qrCode.qr_token,
        scanLogId: scanLog.id
      })
    );
    return true;
  }

  // QR PNG / SVG indirme ve görüntüleme
  const qrImageMatch = pathname.match(/^\/(?:api\/)?pets\/([^/]+)\/qr\.(png|svg)$/);
  if (method === 'GET' && qrImageMatch) {
    const auth = requireAuth(req, res, db, config);
    if (!auth) return true;

    const rawPetId = qrImageMatch[1];
    const format = qrImageMatch[2];
    const pet = requirePetOwner(res, db, auth.user, rawPetId);
    if (!pet) return true;

    const qrCode = ensureQrForPet(db, pet.id);
    const publicUrl = buildPublicQrUrl(config.baseUrl, qrCode.qr_token);
    const isDownload = url.searchParams.get('download') === '1';

    if (format === 'png') {
      const pngBuffer = await generateQrPngBuffer(publicUrl);
      const headers = {
        'Content-Type': 'image/png',
        'Cache-Control': 'no-store'
      };
      if (isDownload) {
        headers['Content-Disposition'] = `attachment; filename="patinet-qr-${pet.id}.png"`;
      }
      res.writeHead(200, headers);
      res.end(pngBuffer);
      return true;
    }

    const svgString = await generateQrSvgString(publicUrl);
    const headers = {
      'Content-Type': 'image/svg+xml; charset=utf-8',
      'Cache-Control': 'no-store'
    };
    if (isDownload) {
      headers['Content-Disposition'] = `attachment; filename="patinet-qr-${pet.id}.svg"`;
    }
    res.writeHead(200, headers);
    res.end(svgString);
    return true;
  }

  // QR Yazdırma Kartı Sayfası (HTML)
  const printMatch = pathname.match(/^\/pets\/([^/]+)\/qr\/print$/);
  if (method === 'GET' && printMatch) {
    const auth = requireAuth(req, res, db, config, { redirectOnHtml: true });
    if (!auth) return true;

    const petId = Number(printMatch[1]);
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
          message: 'Bu hayvanın QR yazdırma kartına erişim yetkiniz bulunmamaktadır.'
        })
      );
      return true;
    }

    const qrCode = ensureQrForPet(db, pet.id);
    const publicUrl = buildPublicQrUrl(config.baseUrl, qrCode.qr_token);
    const qrSvg = await generateQrSvgString(publicUrl);

    res.setHeader('Cache-Control', 'no-store');
    sendHtml(
      res,
      200,
      renderQrPrintPage({
        user: auth.user,
        csrfToken: auth.session.csrf_token,
        pet,
        publicUrl,
        qrSvg
      })
    );
    return true;
  }

  // API: QR Token Yenileme (Revoke & Regenerate)
  const regenerateMatch = pathname.match(/^\/api\/pets\/([^/]+)\/qr\/regenerate$/);
  if (method === 'POST' && regenerateMatch) {
    const auth = requireAuth(req, res, db, config);
    if (!auth) return true;

    const body = await readRequestBody(req);
    if (!requireCsrf(req, res, auth.session, body._csrf)) return true;

    const pet = requirePetOwner(res, db, auth.user, regenerateMatch[1]);
    if (!pet) return true;

    const qrCode = regenerateQrForPet(db, pet.id);
    const publicUrl = buildPublicQrUrl(config.baseUrl, qrCode.qr_token);
    sendJson(res, 200, { qrCode, publicUrl });
    return true;
  }

  // API: QR Etkinleştirme / Devre Dışı Bırakma
  const toggleMatch = pathname.match(/^\/api\/pets\/([^/]+)\/qr\/toggle$/);
  if (method === 'POST' && toggleMatch) {
    const auth = requireAuth(req, res, db, config);
    if (!auth) return true;

    const body = await readRequestBody(req);
    if (!requireCsrf(req, res, auth.session, body._csrf)) return true;

    const pet = requirePetOwner(res, db, auth.user, toggleMatch[1]);
    if (!pet) return true;

    const current = ensureQrForPet(db, pet.id);
    const nextActive = parseActiveFlag(body.isActive, !current.is_active);
    const qrCode = toggleQrActive(db, pet.id, nextActive);
    sendJson(res, 200, { qrCode });
    return true;
  }

  return false;
}
