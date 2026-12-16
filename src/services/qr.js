import crypto from 'node:crypto';
import QRCode from 'qrcode';
import { qrCodesRepo } from '../db/index.js';

/**
 * Tahmin edilmesi zor, URL dostu kriptografik QR token üretir (192 bit entropi).
 */
export function generateQrToken() {
  return crypto.randomBytes(24).toString('base64url');
}

/**
 * Verilen token için herkese açık profil URL'sini oluşturur.
 */
export function buildPublicQrUrl(baseUrl, qrToken) {
  const normalizedBase = String(baseUrl || '').replace(/\/+$/, '');
  return `${normalizedBase}/p/${encodeURIComponent(qrToken)}`;
}

/**
 * Hayvan için mevcut QR kaydını döndürür; yoksa yeni bir benzersiz QR üretir.
 */
export function ensureQrForPet(db, petId) {
  const existing = qrCodesRepo.findByPetId(db, petId);
  if (existing) {
    return existing;
  }
  return qrCodesRepo.create(db, {
    petId,
    qrToken: generateQrToken(),
    isActive: 1
  });
}

/**
 * Hayvanın QR tokenını yeniler (eski token anında geçersiz olur).
 */
export function regenerateQrForPet(db, petId) {
  const newToken = generateQrToken();
  return qrCodesRepo.regenerateToken(db, petId, newToken);
}

/**
 * Hayvanın QR kodunu etkinleştirir veya devre dışı bırakır.
 */
export function toggleQrActive(db, petId, isActive) {
  ensureQrForPet(db, petId);
  return qrCodesRepo.setActive(db, petId, isActive ? 1 : 0);
}

/**
 * Verilen URL için PNG formatında QR kod tamponu üretir.
 */
export async function generateQrPngBuffer(url) {
  return QRCode.toBuffer(url, {
    type: 'png',
    width: 320,
    margin: 2,
    errorCorrectionLevel: 'M'
  });
}

/**
 * Verilen URL için SVG formatında QR kod metni üretir.
 */
export async function generateQrSvgString(url) {
  return QRCode.toString(url, {
    type: 'svg',
    width: 320,
    margin: 2,
    errorCorrectionLevel: 'M'
  });
}
