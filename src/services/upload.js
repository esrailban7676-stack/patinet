import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

const ALLOWED_IMAGE_TYPES = new Map([
  ['image/jpeg', { ext: '.jpg', allowedExts: new Set(['.jpg', '.jpeg']) }],
  ['image/png', { ext: '.png', allowedExts: new Set(['.png']) }],
  ['image/webp', { ext: '.webp', allowedExts: new Set(['.webp']) }]
]);

const EXTENSION_CONTENT_TYPES = new Map([
  ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'],
  ['.png', 'image/png'],
  ['.webp', 'image/webp']
]);

const SAFE_UPLOAD_FILENAME_RE = /^[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp)$/;
const MULTIPART_OVERHEAD_BYTES = 128 * 1024;

export class UploadError extends Error {
  constructor(message, statusCode = 400) {
    super(message);
    this.name = 'UploadError';
    this.statusCode = statusCode;
  }
}

function hasValidMagicBytes(buffer, mimeType) {
  if (mimeType === 'image/jpeg') {
    return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (mimeType === 'image/png') {
    return (
      buffer.length >= 8 &&
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47 &&
      buffer[4] === 0x0d &&
      buffer[5] === 0x0a &&
      buffer[6] === 0x1a &&
      buffer[7] === 0x0a
    );
  }
  if (mimeType === 'image/webp') {
    return (
      buffer.length >= 12 &&
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  return false;
}

/**
 * multipart/form-data isteğini maksimum boyut sınırını aşmadan okur ve FormData olarak döndürür.
 */
export function parseMultipartRequest(req, maxUploadSizeMb = 5) {
  const contentType = req.headers['content-type'] || '';
  if (!contentType.toLowerCase().startsWith('multipart/form-data')) {
    throw new UploadError('Desteklenmeyen içerik türü.', 415);
  }

  const maxRequestBytes = maxUploadSizeMb * 1024 * 1024 + MULTIPART_OVERHEAD_BYTES;

  return new Promise((resolve, reject) => {
    const chunks = [];
    let totalBytes = 0;
    let settled = false;

    req.on('data', (chunk) => {
      if (settled) return;
      totalBytes += chunk.length;
      if (totalBytes > maxRequestBytes) {
        settled = true;
        reject(
          new UploadError(
            `Yüklenen dosya boyutu çok büyük. En fazla ${maxUploadSizeMb} MB yükleyebilirsiniz.`,
            413
          )
        );
        req.resume();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', async () => {
      if (settled) return;
      settled = true;
      try {
        const buffer = Buffer.concat(chunks);
        const formData = await new Response(buffer, {
          headers: { 'content-type': contentType }
        }).formData();
        resolve(formData);
      } catch {
        reject(new UploadError('Form verisi okunamadı. Lütfen tekrar deneyin.', 400));
      }
    });

    req.on('error', (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    });
  });
}

function getSafeUploadRoot(uploadDir) {
  return path.resolve(uploadDir);
}

function resolveInsideUploadRoot(uploadDir, filename) {
  if (typeof filename !== 'string' || !SAFE_UPLOAD_FILENAME_RE.test(filename)) {
    return null;
  }
  const root = getSafeUploadRoot(uploadDir);
  const resolved = path.resolve(root, filename);
  if (!resolved.startsWith(root + path.sep)) {
    return null;
  }
  return resolved;
}

/**
 * Yüklenen hayvan fotoğrafını MIME, uzantı, magic-byte ve boyut kontrolüyle kaydeder.
 */
export async function savePetPhoto(file, config) {
  if (!file || typeof file === 'string' || typeof file.arrayBuffer !== 'function') {
    throw new UploadError('Geçerli bir fotoğraf dosyası seçilmedi.', 400);
  }

  const maxBytes = config.maxUploadSizeMb * 1024 * 1024;
  if (file.size === 0) {
    throw new UploadError('Yüklenen dosya boş olamaz.', 400);
  }
  if (file.size > maxBytes) {
    throw new UploadError(
      `Fotoğraf boyutu en fazla ${config.maxUploadSizeMb} MB olabilir.`,
      413
    );
  }

  const mimeType = (file.type || '').toLowerCase().trim();
  const typeRule = ALLOWED_IMAGE_TYPES.get(mimeType);
  if (!typeRule) {
    throw new UploadError(
      'Yalnızca JPEG, PNG veya WebP formatında fotoğraf yükleyebilirsiniz.',
      400
    );
  }

  const rawName = path.basename(String(file.name || ''));
  const originalExt = path.extname(rawName).toLowerCase();
  if (!originalExt || !typeRule.allowedExts.has(originalExt)) {
    throw new UploadError(
      'Dosya uzantısı ile dosya türü uyuşmuyor. Lütfen geçerli bir JPEG, PNG veya WebP dosyası seçin.',
      400
    );
  }

  const arrayBuffer = await file.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);

  if (buffer.length > maxBytes) {
    throw new UploadError(
      `Fotoğraf boyutu en fazla ${config.maxUploadSizeMb} MB olabilir.`,
      413
    );
  }

  if (!hasValidMagicBytes(buffer, mimeType)) {
    throw new UploadError(
      'Dosya içeriği geçerli bir JPEG, PNG veya WebP görseli değil.',
      400
    );
  }

  const filename = `pet-${crypto.randomUUID()}${typeRule.ext}`;
  const root = getSafeUploadRoot(config.uploadDir);
  await fs.mkdir(root, { recursive: true });

  const targetPath = resolveInsideUploadRoot(config.uploadDir, filename);
  if (!targetPath) {
    throw new UploadError('Güvenli dosya yolu oluşturulamadı.', 400);
  }

  await fs.writeFile(targetPath, buffer);
  return `/uploads/${filename}`;
}

/**
 * Eski hayvan fotoğrafını diskten güvenli şekilde siler.
 */
export async function deletePetPhoto(photoPath, config) {
  if (typeof photoPath !== 'string' || !photoPath.startsWith('/uploads/')) {
    return;
  }
  const filename = photoPath.slice('/uploads/'.length);
  const targetPath = resolveInsideUploadRoot(config.uploadDir, filename);
  if (!targetPath) {
    return;
  }
  try {
    await fs.unlink(targetPath);
  } catch (err) {
    if (err && err.code !== 'ENOENT') {
      throw err;
    }
  }
}

/**
 * Sunulacak fotoğraf dosyasının güvenli yolunu ve MIME türünü döndürür.
 */
export function resolveUploadFile(rawFilename, config) {
  let decoded;
  try {
    decoded = decodeURIComponent(rawFilename);
  } catch {
    return null;
  }
  const filePath = resolveInsideUploadRoot(config.uploadDir, decoded);
  if (!filePath) {
    return null;
  }
  const ext = path.extname(decoded).toLowerCase();
  const contentType = EXTENSION_CONTENT_TYPES.get(ext);
  if (!contentType) {
    return null;
  }
  return { filePath, contentType };
}
