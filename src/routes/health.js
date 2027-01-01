/**
 * Sistem sağlık kontrolü (healthcheck) uç noktası.
 * Hassas yapılandırma veya gizli anahtar bilgisi döndürmez.
 */
export function handleHealthCheck(req, res, config, db = null) {
  let dbHealthy = true;
  if (db) {
    try {
      const row = db.prepare('SELECT 1 AS ok').get();
      dbHealthy = Number(row?.ok) === 1;
    } catch {
      dbHealthy = false;
    }
  }

  const payload = {
    status: dbHealthy ? 'ok' : 'degraded',
    service: 'patinet',
    environment: config.nodeEnv,
    database: db ? (dbHealthy ? 'ok' : 'error') : 'unconfigured',
    uptimeSeconds: Math.floor(process.uptime()),
    timestamp: new Date().toISOString()
  };

  res.writeHead(dbHealthy ? 200 : 503, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(JSON.stringify(payload));
}
