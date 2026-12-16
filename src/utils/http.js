const MAX_BODY_BYTES = 64 * 1024;

export class HttpBodyError extends Error {
  constructor(message, statusCode = 400) {
    super(message);
    this.name = 'HttpBodyError';
    this.statusCode = statusCode;
  }
}

export function escapeHtml(value) {
  if (value === null || value === undefined) {
    return '';
  }
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function sendJson(res, statusCode, data, extraHeaders = {}) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    ...extraHeaders
  });
  res.end(JSON.stringify(data));
}

export function sendHtml(res, statusCode, html, extraHeaders = {}) {
  res.writeHead(statusCode, {
    'Content-Type': 'text/html; charset=utf-8',
    ...extraHeaders
  });
  res.end(html);
}

/**
 * JSON veya URL-encoded istek gövdesini güvenli boyut sınırıyla okur.
 */
export function readRequestBody(req, maxBytes = MAX_BODY_BYTES) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let totalBytes = 0;
    let settled = false;

    req.on('data', (chunk) => {
      if (settled) return;
      totalBytes += chunk.length;
      if (totalBytes > maxBytes) {
        settled = true;
        reject(new HttpBodyError('İstek gövdesi izin verilen boyutu aşıyor.', 413));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (settled) return;
      settled = true;
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw.trim()) {
        resolve({});
        return;
      }

      const contentType = (req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
      if (contentType === 'application/json') {
        try {
          const parsed = JSON.parse(raw);
          if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
            reject(new HttpBodyError('Geçersiz JSON gövdesi.', 400));
            return;
          }
          resolve(parsed);
        } catch {
          reject(new HttpBodyError('Geçersiz JSON formatı.', 400));
        }
        return;
      }

      if (contentType === 'application/x-www-form-urlencoded') {
        const params = new URLSearchParams(raw);
        const obj = {};
        for (const [k, v] of params.entries()) {
          obj[k] = v;
        }
        resolve(obj);
        return;
      }

      reject(new HttpBodyError('Desteklenmeyen içerik türü.', 415));
    });

    req.on('error', (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    });
  });
}
