import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawnSync } from 'node:child_process';
import { loadConfig } from '../src/config/env.js';
import { createApp } from '../src/app.js';

function startTestServer(config) {
  return new Promise((resolve, reject) => {
    const server = http.createServer(createApp(config));
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      resolve({
        server,
        baseUrl: `http://127.0.0.1:${address.port}`
      });
    });
  });
}

function closeTestServer(server) {
  return new Promise((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()));
  });
}

describe('PatiNet FAZ 2 - Altyapı ve Sağlık Kontrolü', () => {
  it('GET /health 200 OK, beklenen JSON ve güvenlik başlıklarını döner', async () => {
    const config = loadConfig({
      NODE_ENV: 'test',
      PORT: '0',
      BASE_URL: 'http://localhost:3000',
      SESSION_SECRET: 'test-session-secret-123456'
    });

    const { server, baseUrl } = await startTestServer(config);
    try {
      const res = await fetch(`${baseUrl}/health`);
      assert.equal(res.status, 200);
      assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
      assert.equal(res.headers.get('x-frame-options'), 'DENY');
      assert.ok(res.headers.get('content-security-policy'));

      const body = await res.json();
      assert.equal(body.status, 'ok');
      assert.equal(body.service, 'patinet');
      assert.equal(body.environment, 'test');
      assert.equal(typeof body.uptimeSeconds, 'number');
      assert.ok(body.timestamp);
      assert.equal(body.sessionSecret, undefined);
      assert.equal(body.telegramBotToken, undefined);
    } finally {
      await closeTestServer(server);
    }
  });

  it('Bilinmeyen uç noktalar için 404 JSON ve güvenlik başlıkları döner', async () => {
    const config = loadConfig({
      NODE_ENV: 'test',
      PORT: '0',
      SESSION_SECRET: 'test-session-secret-123456'
    });

    const { server, baseUrl } = await startTestServer(config);
    try {
      const res = await fetch(`${baseUrl}/olmayan-yol`);
      assert.equal(res.status, 404);
      assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
      const body = await res.json();
      assert.ok(body.error);
    } finally {
      await closeTestServer(server);
    }
  });

  it('Üretim modunda hata yanıtlarında stack trace veya detay sızdırılmaz', async () => {
    const config = loadConfig({
      NODE_ENV: 'production',
      PORT: '0',
      SESSION_SECRET: 'super-secure-production-secret-key'
    });

    const handler = createApp(config);
    const mockReq = { method: 'GET', url: 'http://[invalid', headers: {} };
    let statusCode = 0;
    let bodyText = '';
    const headers = {};
    const mockRes = {
      headersSent: false,
      writableEnded: false,
      setHeader(k, v) {
        headers[k.toLowerCase()] = v;
      },
      writeHead(code) {
        statusCode = code;
        this.headersSent = true;
      },
      end(chunk) {
        bodyText = chunk || '';
        this.writableEnded = true;
      }
    };

    await handler(mockReq, mockRes);
    assert.equal(statusCode, 500);
    const parsed = JSON.parse(bodyText);
    assert.ok(parsed.error);
    assert.equal(parsed.detail, undefined);
    assert.equal(parsed.stack, undefined);
  });

  it('Eksik veya geçersiz ortam değişkenlerinde doğrulama hata fırlatır', () => {
    assert.throws(() => loadConfig({ NODE_ENV: 'development', PORT: '3000' }), /SESSION_SECRET/);
    assert.throws(
      () => loadConfig({ NODE_ENV: 'development', PORT: 'abc', SESSION_SECRET: 'secret' }),
      /PORT/
    );
    assert.throws(
      () => loadConfig({ NODE_ENV: 'invalid', PORT: '3000', SESSION_SECRET: 'secret' }),
      /NODE_ENV/
    );
    assert.throws(
      () => loadConfig({ NODE_ENV: 'development', BASE_URL: 'ftp://example.com', SESSION_SECRET: 'secret' }),
      /BASE_URL/
    );
    assert.throws(
      () =>
        loadConfig({
          NODE_ENV: 'production',
          SESSION_SECRET: 'change_this_to_a_long_random_secret'
        }),
      /SESSION_SECRET/
    );
  });

  it('Eksik ortam değişkeni ile başlatılan sunucu güvenli hata mesajıyla durur', () => {
    const result = spawnSync(process.execPath, ['src/server.js'], {
      env: { NODE_ENV: 'development', PORT: '0' },
      encoding: 'utf8'
    });

    assert.equal(result.status, 1);
    assert.match(result.stderr, /SESSION_SECRET/);
  });
});
