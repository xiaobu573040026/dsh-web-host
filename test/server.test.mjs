import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import http from 'node:http';
import { createServer } from '../app/server.mjs';

/** fetch 不允许改 Host 头，用原生 http 才能测伪造 Host。 */
function rawGet(base, path, headers = {}) {
  const url = new URL(path, base);
  return new Promise((resolvePromise, rejectPromise) => {
    const req = http.request({ hostname: url.hostname, port: url.port, path: url.pathname, method: 'GET', headers }, (res) => {
      let body = '';
      res.on('data', (chunk) => {
        body += chunk;
      });
      res.on('end', () => resolvePromise({ status: res.statusCode, body }));
    });
    req.on('error', rejectPromise);
    req.end();
  });
}

async function withServer(fn) {
  const projectRoot = mkdtempSync(join(tmpdir(), 'dsh-console-'));
  const { server } = createServer({ projectRoot, port: 0, hostPort: 39999 });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    await fn(base);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    rmSync(projectRoot, { recursive: true, force: true });
  }
}

test('GET /api/health 返回 ok', async () => {
  await withServer(async (base) => {
    const res = await fetch(`${base}/api/health`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.ok, true);
    assert.ok(typeof body.at === 'number');
  });
});

test('GET /api/status 给出 host / runtime / profile 结构', async () => {
  await withServer(async (base) => {
    const res = await fetch(`${base}/api/status`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.host.port, 39999);
    assert.equal(body.host.running, false);
    assert.equal(typeof body.runtime.node, 'string');
    assert.equal(body.runtime.ready, false);
    assert.equal(body.profile.kind, 'desktop');
    assert.ok(body.sessions && typeof body.sessions.count === 'number');
    assert.ok(body.autostart && typeof body.autostart.enabled === 'boolean');
  });
});

test('GET / 返回控制台页面', async () => {
  await withServer(async (base) => {
    const res = await fetch(`${base}/`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type') || '', /text\/html/);
    const html = await res.text();
    assert.match(html, /DeepSeekRuntime/);
    assert.match(html, /控制台/);
  });
});

test('未知路由 404，错误方法 405', async () => {
  await withServer(async (base) => {
    const missing = await fetch(`${base}/nope`);
    assert.equal(missing.status, 404);
    const wrong = await fetch(`${base}/api/status`, { method: 'DELETE' });
    assert.equal(wrong.status, 405);
  });
});

test('非本机 Host 头被拒绝', async () => {
  await withServer(async (base) => {
    const res = await rawGet(base, '/api/status', { host: 'evil.example.com' });
    assert.equal(res.status, 403);
    const ok = await rawGet(base, '/api/status', { host: 'localhost' });
    assert.equal(ok.status, 200);
  });
});

test('vendor 缺失时启动返回 400 VENDOR_MISSING', async () => {
  await withServer(async (base) => {
    const res = await fetch(`${base}/api/host/start`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ port: 39999 }),
    });
    assert.equal(res.status, 400);
    const body = await res.json();
    assert.equal(body.error, 'VENDOR_MISSING');
  });
});

test('坏 JSON 返回 400', async () => {
  await withServer(async (base) => {
    const res = await fetch(`${base}/api/host/start`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{not json',
    });
    assert.equal(res.status, 400);
  });
});

test('SSE 流带 text/event-stream 与首帧', async () => {
  await withServer(async (base) => {
    const controller = new AbortController();
    const res = await fetch(`${base}/api/stream`, { signal: controller.signal });
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type') || '', /text\/event-stream/);
    const reader = res.body.getReader();
    const { value } = await reader.read();
    const text = Buffer.from(value).toString('utf8');
    assert.match(text, /connected/);
    controller.abort();
  });
});

test('自启状态在「还没查」时显示「检查中…」，不许说成「未开启」', () => {
  const src = readFileSync(new URL('../app/ui/app.js', import.meta.url), 'utf8');
  assert.match(src, /检查中/, 'supported 为 null 时必须单独有一态，否则「未知」会被显示成「未开启」');
  assert.equal(
    /autostart\.supported === false \? '不支持' : autostart\.enabled \? '已开启' : '未开启'/.test(src),
    false,
    '旧的单层三元会把 null 折叠成「未开启」，不许写回来',
  );
});
