/**
 * Sistem sağlık kontrolü (healthcheck) uç noktası.
 * Hassas yapılandırma veya gizli anahtar bilgisi döndürmez.
 */
export function handleHealthCheck(req, res, config) {
  const payload = {
    status: 'ok',
    service: 'patinet',
    environment: config.nodeEnv,
    uptimeSeconds: Math.floor(process.uptime()),
    timestamp: new Date().toISOString()
  };

  res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(payload));
}
