/**
 * Bellek içi pencere tabanlı hız sınırlayıcı (rate limiter).
 */
export function createRateLimiter({
  windowMs = 15 * 60 * 1000,
  maxAttempts = 10,
  message = 'Çok fazla deneme yaptınız. Lütfen biraz bekleyip tekrar deneyin.'
} = {}) {
  const buckets = new Map();

  function cleanup(now) {
    for (const [key, entry] of buckets.entries()) {
      if (now >= entry.resetAt) {
        buckets.delete(key);
      }
    }
  }

  function check(key) {
    const now = Date.now();
    if (buckets.size > 1000) {
      cleanup(now);
    }

    let entry = buckets.get(key);
    if (!entry || now >= entry.resetAt) {
      entry = { count: 0, resetAt: now + windowMs };
      buckets.set(key, entry);
    }

    entry.count += 1;
    const allowed = entry.count <= maxAttempts;
    const remaining = Math.max(0, maxAttempts - entry.count);
    const retryAfterSeconds = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));

    return {
      allowed,
      remaining,
      retryAfterSeconds,
      message
    };
  }

  function reset(key) {
    if (key === undefined) {
      buckets.clear();
    } else {
      buckets.delete(key);
    }
  }

  return { check, reset };
}

export function getClientIp(req, trustProxy = false) {
  if (trustProxy) {
    const forwarded = req.headers?.['x-forwarded-for'];
    if (typeof forwarded === 'string' && forwarded.trim() !== '') {
      const firstIp = forwarded.split(',')[0].trim();
      if (firstIp && firstIp.length <= 64) {
        return firstIp;
      }
    }
  }
  return req.socket?.remoteAddress || 'unknown';
}
