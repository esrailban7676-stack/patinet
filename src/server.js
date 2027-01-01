import http from 'node:http';
import { loadConfig } from './config/env.js';
import { createApp } from './app.js';
import { initializeDatabase, startBackgroundMaintenance } from './db/index.js';

let config;
try {
  config = loadConfig();
} catch (err) {
  console.error(`[PatiNet] Başlatma hatası: ${err.message}`);
  process.exit(1);
}

const db = initializeDatabase(config.dbPath);
const maintenance = startBackgroundMaintenance(db, config);
const server = http.createServer(createApp(config, { db }));

server.listen(config.port, () => {
  console.log(`[PatiNet] Sunucu ${config.baseUrl} (port ${config.port}, ${config.nodeEnv}) üzerinde çalışıyor.`);
});

function shutdown(signal) {
  console.log(`[PatiNet] ${signal} sinyali alındı, sunucu kapatılıyor...`);
  maintenance.stop();
  server.close((err) => {
    try {
      db.close();
    } catch {
      // Kapatma sırasında veritabanı zaten kapalı olabilir
    }
    if (err) {
      console.error('[PatiNet] Kapatma sırasında hata:', err.message);
      process.exit(1);
    }
    process.exit(0);
  });

  setTimeout(() => {
    console.error('[PatiNet] Kapatma zaman aşımı, zorla sonlandırılıyor.');
    process.exit(1);
  }, 5000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
