import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import { buildPublicContactOptions } from './contacts.js';
import { formatTurkishDateTime } from './pets.js';
import { resolveUploadFile } from './upload.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FONTS_DIR = path.resolve(__dirname, '..', 'assets', 'fonts');
const REGULAR_FONT_PATH = path.join(FONTS_DIR, 'NotoSans-Regular.ttf');
const BOLD_FONT_PATH = path.join(FONTS_DIR, 'NotoSans-Bold.ttf');

// A4 Boyutları (210mm x 297mm = 595.28pt x 841.89pt)
export const A4_WIDTH_PT = 595.28;
export const A4_HEIGHT_PT = 841.89;

let cachedFontsPromise = null;

function loadPosterFonts() {
  if (!cachedFontsPromise) {
    cachedFontsPromise = Promise.all([
      fs.readFile(REGULAR_FONT_PATH),
      fs.readFile(BOLD_FONT_PATH)
    ])
      .then(([regular, bold]) => ({ regular, bold }))
      .catch((err) => {
        cachedFontsPromise = null;
        throw err;
      });
  }
  return cachedFontsPromise;
}

function isPdfKitCompatibleRaster(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 8) {
    return false;
  }
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return true;
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return true;
  }
  return false;
}

/**
 * Hayvanın photo_path değerini yalnızca config.uploadDir içindeki güvenli yükleme
 * kurallarına göre doğrular ve PDFKit uyumlu görsel tamponunu döndürür.
 * Geçersiz yol, sembolik bağlantı, bulunamayan dosya veya desteklenmeyen formatta
 * hata fırlatmak yerine null döndürerek sunucu içi rastgele dosya okumayı ve çökmeyi önler.
 */
export async function resolveSafePetPhotoBuffer(photoPath, config) {
  if (typeof photoPath !== 'string' || !photoPath.startsWith('/uploads/')) {
    return null;
  }

  const rawFilename = photoPath.slice('/uploads/'.length);
  if (
    !rawFilename ||
    rawFilename.includes('/') ||
    rawFilename.includes('\\') ||
    rawFilename.includes('..') ||
    rawFilename.includes('\0')
  ) {
    return null;
  }

  const resolved = resolveUploadFile(rawFilename, config);
  if (!resolved) {
    return null;
  }

  const maxBytes = Math.max(1, Number(config?.maxUploadSizeMb) || 5) * 1024 * 1024;

  try {
    const stat = await fs.lstat(resolved.filePath);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size <= 0 || stat.size > maxBytes) {
      return null;
    }

    const buffer = await fs.readFile(resolved.filePath);
    if (!isPdfKitCompatibleRaster(buffer)) {
      return null;
    }
    return buffer;
  } catch {
    return null;
  }
}

const TURKISH_ASCII_MAP = new Map([
  ['ç', 'c'],
  ['Ç', 'c'],
  ['ğ', 'g'],
  ['Ğ', 'g'],
  ['ı', 'i'],
  ['İ', 'i'],
  ['ö', 'o'],
  ['Ö', 'o'],
  ['ş', 's'],
  ['Ş', 's'],
  ['ü', 'u'],
  ['Ü', 'u']
]);

/**
 * Content-Disposition başlığı için güvenli ASCII ve RFC 5987 UTF-8 dosya adı üretir.
 */
export function buildPosterContentDisposition(pet) {
  const rawName = typeof pet?.name === 'string' ? pet.name.trim() : 'hayvan';
  const asciiSlug = rawName
    .split('')
    .map((ch) => TURKISH_ASCII_MAP.get(ch) ?? ch)
    .join('')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);

  const idPart = Number.isInteger(Number(pet?.id)) && Number(pet.id) > 0 ? `-${Number(pet.id)}` : '';
  const asciiFilename = `patinet-kayip-afisi-${asciiSlug || 'hayvan'}${idPart}.pdf`;

  const cleanUtf8Base = rawName.replace(/[\r\n"\\/:*?<>|\x00-\x1f]+/g, ' ').trim().slice(0, 50) || 'hayvan';
  const utf8Filename = `patinet-kayip-afisi-${cleanUtf8Base}${idPart}.pdf`;

  return `attachment; filename="${asciiFilename}"; filename*=UTF-8''${encodeURIComponent(utf8Filename)}`;
}

function sanitizePdfText(value, fallback = '') {
  if (value === undefined || value === null) {
    return fallback;
  }
  const cleaned = String(value)
    .replace(/\r\n/g, '\n')
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '')
    .trim();
  return cleaned || fallback;
}

function drawPhotoPlaceholder(doc, x, y, width, height) {
  const centerX = x + width / 2;
  const centerY = y + height / 2 - 14;

  doc.save();
  doc.roundedRect(x + 12, y + 12, width - 24, height - 24, 10).fillAndStroke('#F3F4F6', '#D1D5DB');

  // Vektörel pati ikonu (yazdırma dostu yüksek kontrast)
  doc.fillColor('#0F766E');
  doc.ellipse(centerX, centerY + 12, 22, 17).fill();
  doc.circle(centerX - 22, centerY - 10, 8).fill();
  doc.circle(centerX - 8, centerY - 20, 8.5).fill();
  doc.circle(centerX + 8, centerY - 20, 8.5).fill();
  doc.circle(centerX + 22, centerY - 10, 8).fill();

  doc
    .font('NotoBold')
    .fontSize(11)
    .fillColor('#374151')
    .text('Fotoğraf Eklenmemiş', x + 16, centerY + 44, {
      width: width - 32,
      height: 18,
      align: 'center',
      lineBreak: false
    });

  doc
    .font('NotoRegular')
    .fontSize(9)
    .fillColor('#6B7280')
    .text('Güncel bilgiler için QR kodu okutun', x + 16, centerY + 62, {
      width: width - 32,
      height: 28,
      align: 'center',
      ellipsis: true
    });
  doc.restore();
}

function drawPetPhotoOrFallback(doc, photoBuffer, x, y, width, height) {
  doc.save();
  doc.roundedRect(x, y, width, height, 12).lineWidth(1.5).fillAndStroke('#FFFFFF', '#D1D5DB');
  doc.restore();

  if (!photoBuffer) {
    drawPhotoPlaceholder(doc, x, y, width, height);
    return false;
  }

  try {
    const img = doc.openImage(photoBuffer);
    if (!img || !img.width || !img.height) {
      drawPhotoPlaceholder(doc, x, y, width, height);
      return false;
    }

    const pad = 10;
    const innerX = x + pad;
    const innerY = y + pad;
    const innerW = width - pad * 2;
    const innerH = height - pad * 2;

    doc.save();
    doc.roundedRect(innerX, innerY, innerW, innerH, 8).clip();
    doc.rect(innerX, innerY, innerW, innerH).fill('#F9FAFB');
    doc.image(img, innerX, innerY, {
      fit: [innerW, innerH],
      align: 'center',
      valign: 'center'
    });
    doc.restore();
    return true;
  } catch {
    drawPhotoPlaceholder(doc, x, y, width, height);
    return false;
  }
}

function drawInfoFactRow(doc, { x, y, width, height, label, value }) {
  doc.save();
  doc.roundedRect(x, y, width, height, 8).lineWidth(1).fillAndStroke('#F9FAFB', '#D1D5DB');
  doc
    .font('NotoBold')
    .fontSize(8.5)
    .fillColor('#6B7280')
    .text(label.toLocaleUpperCase('tr-TR'), x + 12, y + 7, {
      width: width - 24,
      height: 12,
      lineBreak: false
    });
  doc
    .font('NotoBold')
    .fontSize(12.5)
    .fillColor('#111827')
    .text(value, x + 12, y + 20, {
      width: width - 24,
      height: height - 24,
      ellipsis: true
    });
  doc.restore();
}

/**
 * Türkçe karakter destekli, yazdırmaya hazır tek sayfa A4 Kayıp Hayvan Afişi (PDF) tamponu üretir.
 */
export async function generateLostPetPosterPdfBuffer({
  pet,
  owner = null,
  contacts = [],
  publicUrl,
  config
}) {
  if (!pet || typeof pet !== 'object') {
    throw new Error('Geçerli hayvan bilgisi gereklidir.');
  }
  if (!publicUrl || typeof publicUrl !== 'string') {
    throw new Error('Geçerli QR profil bağlantısı gereklidir.');
  }

  const [fonts, photoBuffer, qrPngBuffer] = await Promise.all([
    loadPosterFonts(),
    resolveSafePetPhotoBuffer(pet.photo_path, config),
    QRCode.toBuffer(publicUrl, {
      type: 'png',
      width: 480,
      margin: 1,
      errorCorrectionLevel: 'M'
    })
  ]);

  const petName = sanitizePdfText(pet.name, 'İsimsiz Hayvan');
  const species = sanitizePdfText(pet.species, 'Belirtilmedi');
  const breed = sanitizePdfText(pet.breed, 'Belirtilmedi');
  const ageText = sanitizePdfText(pet.age_text ?? pet.ageText, 'Belirtilmedi');
  const description = sanitizePdfText(pet.description, '');
  const lostNote = sanitizePdfText(pet.lost_note ?? pet.lostNote, '');
  const isLost = pet.status === 'lost';
  const lostSinceFormatted =
    isLost && pet.lost_since ? formatTurkishDateTime(pet.lost_since) : '';

  const contactOptions = buildPublicContactOptions({ pet, owner, contacts });

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margin: 0,
      compress: true,
      info: {
        Title: `Kayıp Hayvan Afişi - ${petName}`,
        Author: 'PatiNet',
        Subject: `${petName} (${species}) Kayıp Hayvan Afişi`,
        Creator: 'PatiNet Akıllı Evcil Hayvan Kimlik Sistemi'
      }
    });

    const chunks = [];
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('error', reject);
    doc.on('end', () => resolve(Buffer.concat(chunks)));

    doc.registerFont('NotoRegular', fonts.regular);
    doc.registerFont('NotoBold', fonts.bold);

    const marginX = 32;
    const contentWidth = A4_WIDTH_PT - marginX * 2; // 531.28pt

    // Dış çerçeve (yazıcı güvenli alanı içinde net kesim/hiza çizgisi)
    doc
      .save()
      .roundedRect(20, 20, A4_WIDTH_PT - 40, A4_HEIGHT_PT - 40, 14)
      .lineWidth(1.5)
      .strokeColor('#E5E7EB')
      .stroke()
      .restore();

    // 1. ÜST ACİL UYARI BAŞLIĞI (y: 32..118)
    const headerY = 32;
    const headerH = 86;
    doc
      .save()
      .roundedRect(marginX, headerY, contentWidth, headerH, 12)
      .lineWidth(2)
      .fillAndStroke('#B91C1C', '#7F1D1D')
      .restore();

    doc
      .font('NotoBold')
      .fontSize(34)
      .fillColor('#FFFFFF')
      .text('KAYIP HAYVAN', marginX + 16, headerY + 11, {
        width: contentWidth - 32,
        height: 44,
        align: 'center',
        lineBreak: false
      });

    doc
      .font('NotoBold')
      .fontSize(10.5)
      .fillColor('#FEE2E2')
      .text(
        'GÖRENLERİN VEYA BULANLARIN AŞAĞIDAKİ KANALLARDAN İLETİŞİME GEÇMESİ RİCA OLUNUR',
        marginX + 16,
        headerY + 58,
        {
          width: contentWidth - 32,
          height: 18,
          align: 'center',
          lineBreak: false
        }
      );

    // 2. ORTA ÜST BÖLÜM: FOTOĞRAF + TEMEL KİMLİK KUTULARI (y: 132..378)
    const heroY = 132;
    const heroH = 244;
    const photoW = 234;
    const rightX = marginX + photoW + 14;
    const rightW = contentWidth - photoW - 14;

    drawPetPhotoOrFallback(doc, photoBuffer, marginX, heroY, photoW, heroH);

    // Hayvan Adı Kartı
    const nameFontSize = petName.length > 26 ? 18 : petName.length > 18 ? 21 : 25;
    doc
      .save()
      .roundedRect(rightX, heroY, rightW, 74, 10)
      .lineWidth(1.5)
      .fillAndStroke('#FEF2F2', '#FECACA')
      .restore();

    doc
      .font('NotoBold')
      .fontSize(nameFontSize)
      .fillColor('#991B1B')
      .text(petName, rightX + 14, heroY + 10, {
        width: rightW - 28,
        height: 36,
        ellipsis: true
      });

    const statusSubline = lostSinceFormatted
      ? `Kayıp Bildirimi: ${lostSinceFormatted}`
      : isLost
        ? 'Durum: KAYIP İLANI AKTİF'
        : 'PatiNet Kayıtlı Evcil Hayvan Kimliği';

    doc
      .font('NotoBold')
      .fontSize(9.5)
      .fillColor('#7F1D1D')
      .text(statusSubline, rightX + 14, heroY + 50, {
        width: rightW - 28,
        height: 16,
        ellipsis: true,
        lineBreak: false
      });

    // Tür, Irk ve Yaş Bilgi Kutuları
    drawInfoFactRow(doc, {
      x: rightX,
      y: heroY + 84,
      width: rightW,
      height: 48,
      label: 'Türü',
      value: species
    });

    drawInfoFactRow(doc, {
      x: rightX,
      y: heroY + 138,
      width: rightW,
      height: 48,
      label: 'Irk / Cins',
      value: breed
    });

    drawInfoFactRow(doc, {
      x: rightX,
      y: heroY + 192,
      width: rightW,
      height: 52,
      label: 'Yaş Bilgisi',
      value: ageText
    });

    // 3. KAYIP AÇIKLAMASI VE AYIRT EDİCİ ÖZELLİKLER KUTUSU (y: 390..558)
    const descY = 390;
    const descH = 168;
    const hasHighlightNote = Boolean(lostNote);

    doc
      .save()
      .roundedRect(marginX, descY, contentWidth, descH, 12)
      .lineWidth(1.5)
      .fillAndStroke(hasHighlightNote ? '#FFFBEB' : '#F9FAFB', hasHighlightNote ? '#F59E0B' : '#D1D5DB')
      .restore();

    doc
      .font('NotoBold')
      .fontSize(11.5)
      .fillColor(hasHighlightNote ? '#92400E' : '#0F766E')
      .text('KAYIP AÇIKLAMASI VE AYIRT EDİCİ ÖZELLİKLER', marginX + 16, descY + 12, {
        width: contentWidth - 32,
        height: 18,
        lineBreak: false
      });

    const narrativeParts = [];
    if (lostNote) {
      narrativeParts.push(`Kayıp Notu: ${lostNote}`);
    }
    if (description) {
      narrativeParts.push(`Özellikler ve Açıklama: ${description}`);
    }
    if (narrativeParts.length === 0) {
      narrativeParts.push(
        'Ek fiziksel açıklama girilmemiştir. Lütfen hayvanı görür veya bulursanız ürkütmeden güvenli bir alanda tutarak aşağıdaki iletişim kanallarından ya da QR kodu okutarak sahibine ulaşın.'
      );
    }

    doc
      .font('NotoRegular')
      .fontSize(11)
      .fillColor('#1F2937')
      .text(narrativeParts.join('\n\n'), marginX + 16, descY + 34, {
        width: contentWidth - 32,
        height: descH - 46,
        lineGap: 3,
        ellipsis: true
      });

    // 4. ALT BÖLÜM: İLETİŞİM SEÇENEKLERİ (SOL) + QR KOD KARTI (SAĞ) (y: 572..778)
    const bottomY = 572;
    const bottomH = 206;
    const qrBoxW = 192;
    const contactBoxW = contentWidth - qrBoxW - 14; // 325.28pt
    const qrBoxX = marginX + contactBoxW + 14;

    // İletişim Kutusu
    doc
      .save()
      .roundedRect(marginX, bottomY, contactBoxW, bottomH, 12)
      .lineWidth(1.5)
      .fillAndStroke('#FFFFFF', '#1F2937')
      .restore();

    doc
      .save()
      .roundedRect(marginX, bottomY, contactBoxW, 34, 12)
      .fill('#1F2937')
      .rect(marginX, bottomY + 20, contactBoxW, 14)
      .fill('#1F2937')
      .restore();

    doc
      .font('NotoBold')
      .fontSize(12)
      .fillColor('#FFFFFF')
      .text('İLETİŞİM SEÇENEKLERİ', marginX + 14, bottomY + 9, {
        width: contactBoxW - 28,
        height: 18,
        lineBreak: false
      });

    let cursorY = bottomY + 44;
    const maxContactY = bottomY + bottomH - 36;

    if (contactOptions.ownerPhone) {
      doc
        .font('NotoBold')
        .fontSize(9.5)
        .fillColor('#6B7280')
        .text('HAYVAN SAHİBİ TELEFONU', marginX + 14, cursorY, {
          width: contactBoxW - 28,
          height: 14,
          lineBreak: false
        });
      doc
        .font('NotoBold')
        .fontSize(16)
        .fillColor('#B91C1C')
        .text(contactOptions.ownerPhone, marginX + 14, cursorY + 13, {
          width: contactBoxW - 28,
          height: 24,
          ellipsis: true,
          lineBreak: false
        });
      cursorY += 42;
    }

    const extraContacts = [
      ...contactOptions.emergencyContacts.map((c) => ({
        prefix: 'Acil Kişi',
        name: c.name,
        phone: c.phone,
        note: c.clinicOrNote
      })),
      ...contactOptions.vetContacts.map((c) => ({
        prefix: 'Veteriner',
        name: c.name,
        phone: c.phone,
        note: c.clinicOrNote
      }))
    ];

    for (const item of extraContacts.slice(0, 3)) {
      if (cursorY + 28 > maxContactY) {
        break;
      }
      const titleLine = `${item.prefix}: ${sanitizePdfText(item.name)}${
        item.note ? ` (${sanitizePdfText(item.note)})` : ''
      }`;
      doc
        .font('NotoBold')
        .fontSize(9.5)
        .fillColor('#111827')
        .text(titleLine, marginX + 14, cursorY, {
          width: contactBoxW - 28,
          height: 14,
          ellipsis: true,
          lineBreak: false
        });
      doc
        .font('NotoRegular')
        .fontSize(11)
        .fillColor('#0F766E')
        .text(`Tel: ${sanitizePdfText(item.phone)}`, marginX + 14, cursorY + 13, {
          width: contactBoxW - 28,
          height: 15,
          ellipsis: true,
          lineBreak: false
        });
      cursorY += 32;
    }

    if (!contactOptions.hasAnyPublicContact) {
      doc
        .font('NotoBold')
        .fontSize(10.5)
        .fillColor('#111827')
        .text(
          'Hızlı ve güvenli iletişim için sağdaki QR kodu telefon kameranızla okutun.',
          marginX + 14,
          cursorY + 4,
          {
            width: contactBoxW - 28,
            height: 36
          }
        );
      doc
        .font('NotoRegular')
        .fontSize(9.5)
        .fillColor('#4B5563')
        .text(
          'QR profil ekranından hayvan sahibine anlık bildirim ve tek seferlik konum iletebilirsiniz.',
          marginX + 14,
          cursorY + 44,
          {
            width: contactBoxW - 28,
            height: 44
          }
        );
    }

    doc
      .font('NotoRegular')
      .fontSize(8.5)
      .fillColor('#4B5563')
      .text(
        'Bulduğunuz konumu harita üzerinden iletmek için sağdaki QR kodu okutabilirsiniz.',
        marginX + 14,
        bottomY + bottomH - 26,
        {
          width: contactBoxW - 28,
          height: 20,
          ellipsis: true
        }
      );

    // Sağ QR Kod Kutusu
    doc
      .save()
      .roundedRect(qrBoxX, bottomY, qrBoxW, bottomH, 12)
      .lineWidth(1.5)
      .fillAndStroke('#F0FDFA', '#0F766E')
      .restore();

    doc
      .font('NotoBold')
      .fontSize(10.5)
      .fillColor('#0F766E')
      .text('KAMERAYLA OKUTUN', qrBoxX + 10, bottomY + 10, {
        width: qrBoxW - 20,
        height: 16,
        align: 'center',
        lineBreak: false
      });

    const qrImageSize = 132;
    const qrImageX = qrBoxX + (qrBoxW - qrImageSize) / 2;
    const qrImageY = bottomY + 29;

    doc
      .save()
      .roundedRect(qrImageX - 5, qrImageY - 5, qrImageSize + 10, qrImageSize + 10, 8)
      .fillAndStroke('#FFFFFF', '#99F6E4')
      .restore();

    doc.image(qrPngBuffer, qrImageX, qrImageY, {
      width: qrImageSize,
      height: qrImageSize
    });
    doc.link(qrImageX, qrImageY, qrImageSize, qrImageSize, publicUrl);

    doc
      .font('NotoRegular')
      .fontSize(7.5)
      .fillColor('#115E59')
      .text(publicUrl, qrBoxX + 10, bottomY + 169, {
        width: qrBoxW - 20,
        height: 30,
        align: 'center',
        ellipsis: true,
        link: publicUrl
      });

    // 5. ALT BİLGİ (y: 790..812)
    doc
      .font('NotoRegular')
      .fontSize(8.5)
      .fillColor('#6B7280')
      .text(
        'PatiNet Akıllı Evcil Hayvan Kimlik Sistemi • QR kodu okutarak güncel durumu görebilir ve anlık konum paylaşabilirsiniz.',
        marginX,
        792,
        {
          width: contentWidth,
          height: 16,
          align: 'center',
          lineBreak: false
        }
      );

    doc.end();
  });
}
