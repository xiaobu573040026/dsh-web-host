// 本地控制台：零依赖 HTTP 服务，给浏览器提供状态面板与启停操作。
import http from 'node:http';
import { readFileSync } from 'node:fs';
import { execFile } from 'node:child_process';
import { join, dirname } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { collectStatus, defaultPaths, DEFAULT_HOST_PORT, findPidByPort } from './collect.mjs';
import { HostManager, setAutostart, getAutostart } from './actions.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const UI_DIR = join(HERE, 'ui');
const MAX_BODY = 32 * 1024;

function readArgs(argv) {
  const out = { port: 3777, hostPort: DEFAULT_HOST_PORT, root: null, open: true };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--port') out.port = Number(argv[++i]);
    else if (arg === '--host-port') out.hostPort = Number(argv[++i]);
    else if (arg === '--root') out.root = argv[++i];
    else if (arg === '--no-open') out.open = false;
    else if (arg === '--help' || arg === '-h') out.help = true;
  }
  return out;
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
};

function json(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(body),
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolveBody, rejectBody) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY) {
        rejectBody(Object.assign(new Error('请求体过大'), { code: 'TOO_LARGE' }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) return resolveBody({});
      try {
        resolveBody(JSON.parse(raw));
      } catch {
        rejectBody(Object.assign(new Error('请求体不是合法 JSON'), { code: 'BAD_JSON' }));
      }
    });
    req.on('error', rejectBody);
  });
}

/** 只接受本机访问，防 DNS rebinding / 跨站调用。 */
function isTrustedRequest(req) {
  const host = String(req.headers.host || '');
  const hostname = host.replace(/:\d+$/, '').toLowerCase();
  if (!['127.0.0.1', 'localhost', '[::1]', '::1'].includes(hostname)) return false;
  const origin = req.headers.origin;
  if (origin) {
    try {
      const parsed = new URL(origin);
      if (!['127.0.0.1', 'localhost', '[::1]', '::1'].includes(parsed.hostname.toLowerCase())) return false;
    } catch {
      return false;
    }
  }
  return true;
}

function serveStatic(res, name) {
  const file = join(UI_DIR, name);
  try {
    const body = readFileSync(file);
    res.writeHead(200, {
      'content-type': MIME[name.slice(name.lastIndexOf('.'))] || 'application/octet-stream',
      'cache-control': 'no-cache',
      'content-length': body.length,
    });
    res.end(body);
    return true;
  } catch {
    return false;
  }
}

export function createServer(options = {}) {
  const projectRoot = options.projectRoot || join(HERE, '..');
  const paths = defaultPaths(projectRoot);
  const manager = options.manager || new HostManager({ projectRoot, paths });
  const consolePort = options.port ?? 3777;
  const hostPort = options.hostPort ?? DEFAULT_HOST_PORT;
  // 工作区默认桌面：宿主用 process.cwd() 当 workspaceRoot，控制台不传就会显示「-」
  const workspaceRoot = options.workspaceRoot ?? join(homedir(), 'Desktop');
  const clients = new Set();

  // 开机自启状态要查计划任务（PowerShell 冷启动约 2-5 秒）。这里返回缓存，
  // 过期就后台刷新，绝不让它拖慢 /api/status 与 SSE 推送。
  const autostartState = { at: 0, value: { supported: null, enabled: false }, inflight: null };
  const kickAutostart = () => {
    if (autostartState.inflight) return;
    if (Date.now() - autostartState.at < 20000) return;
    autostartState.inflight = getAutostart(projectRoot)
      .then((value) => {
        autostartState.value = value;
        autostartState.at = Date.now();
      })
      .catch(() => {})
      .finally(() => {
        autostartState.inflight = null;
      });
  };

  const snapshot = async () => {
    kickAutostart();
    const status = await collectStatus({
      paths,
      port: hostPort,
      manager,
      workspaceRoot: manager.info().workspaceRoot || workspaceRoot,
    });
    return { ...status, autostart: autostartState.value };
  };

  const broadcast = (event, data) => {
    const frame = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const res of clients) {
      try {
        res.write(frame);
      } catch {
        clients.delete(res);
      }
    }
  };

  manager.on('log', (entry) => broadcast('log', entry));
  manager.on('exit', (info) => broadcast('exit', info));

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url || '/', `http://${req.headers.host || '127.0.0.1'}`);
    const route = url.pathname;

    if (!isTrustedRequest(req)) return json(res, 403, { error: 'forbidden' });

    if (req.method === 'GET') {
      if (route === '/' || route === '/index.html') {
        if (serveStatic(res, 'index.html')) return;
        return json(res, 500, { error: 'ui-missing' });
      }
      if (route === '/style.css' || route === '/app.js' || route === '/favicon.svg') {
        if (serveStatic(res, route.slice(1))) return;
        return json(res, 404, { error: 'not-found' });
      }
      if (route === '/api/status') {
        try {
          return json(res, 200, await snapshot());
        } catch (error) {
          return json(res, 500, { error: 'status-failed', message: error.message });
        }
      }
      if (route === '/api/health') return json(res, 200, { ok: true, at: Date.now() });
      if (route === '/api/stream') {
        res.writeHead(200, {
          'content-type': 'text/event-stream; charset=utf-8',
          'cache-control': 'no-store',
          connection: 'keep-alive',
          'x-accel-buffering': 'no',
        });
        res.write(': connected\n\n');
        clients.add(res);
        const push = async () => {
          try {
            res.write(`event: status\ndata: ${JSON.stringify(await snapshot())}\n\n`);
          } catch {
            /* 连接已断 */
          }
        };
        push();
        const timer = setInterval(push, 2000);
        const heartbeat = setInterval(() => {
          try {
            res.write(': ping\n\n');
          } catch {
            /* ignore */
          }
        }, 15000);
        req.on('close', () => {
          clearInterval(timer);
          clearInterval(heartbeat);
          clients.delete(res);
        });
        return undefined;
      }
      return json(res, 404, { error: 'not-found' });
    }

    if (req.method === 'POST') {
      let body = {};
      try {
        body = await readJsonBody(req);
      } catch (error) {
        return json(res, 400, { error: error.code || 'bad-request', message: error.message });
      }
      if (route === '/api/host/start') {
        try {
          const info = manager.start({
            port: Number(body.port) || hostPort,
            workspaceRoot: body.root || workspaceRoot,
            noOverlay: Boolean(body.noOverlay),
          });
          return json(res, 202, { ok: true, ...info });
        } catch (error) {
          const status = error.code === 'ALREADY_RUNNING' ? 409 : 400;
          return json(res, status, { error: error.code || 'start-failed', message: error.message });
        }
      }
      if (route === '/api/host/stop') {
        if (manager.isRunning()) {
          const result = await manager.stop();
          return json(res, 200, { ok: true, ...result });
        }
        // 不是这个控制台启动的宿主：只有 pid 与端口实际监听者一致才允许结束，避免误杀。
        const livePid = await findPidByPort(hostPort);
        if (!livePid) return json(res, 200, { ok: true, stopped: false, reason: 'not-running' });
        const wanted = Number(body.pid) || null;
        if (!wanted || wanted !== livePid) {
          return json(res, 400, {
            error: 'PID_MISMATCH',
            message: `端口 ${hostPort} 上监听的进程是 ${livePid}，与请求的 pid 不一致`,
            pid: livePid,
          });
        }
        await new Promise((resolveKill) => {
          execFile('taskkill', ['/PID', String(livePid), '/T', '/F'], { windowsHide: true }, () => resolveKill());
        });
        return json(res, 200, { ok: true, stopped: true, pid: livePid, external: true });
      }
      if (route === '/api/host/restart') {
        await manager.stop();
        await new Promise((r) => setTimeout(r, 600));
        try {
          const info = manager.start({
            port: Number(body.port) || hostPort,
            workspaceRoot: body.root || workspaceRoot,
            noOverlay: Boolean(body.noOverlay),
          });
          return json(res, 202, { ok: true, ...info });
        } catch (error) {
          return json(res, 400, { error: error.code || 'restart-failed', message: error.message });
        }
      }
      if (route === '/api/autostart') {
        const enabled = Boolean(body.enabled);
        const result = await setAutostart(projectRoot, enabled);
        autostartState.at = 0;
        return json(res, result.ok ? 200 : 500, result);
      }
      return json(res, 404, { error: 'not-found' });
    }

    return json(res, 405, { error: 'method-not-allowed' });
  });

  server.on('close', () => {
    for (const res of clients) {
      try {
        res.end();
      } catch {
        /* ignore */
      }
    }
    clients.clear();
  });

  return { server, manager, paths, consolePort, hostPort };
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const args = readArgs(process.argv.slice(2));
  if (args.help) {
    console.log('用法: node app/server.mjs [--port 3777] [--host-port 3081] [--root <工作区>] [--no-open]');
    process.exit(0);
  }
  const { server, consolePort } = createServer({ port: args.port, hostPort: args.hostPort, workspaceRoot: args.root });
  server.listen(consolePort, '127.0.0.1', () => {
    const url = `http://127.0.0.1:${consolePort}/`;
    console.log('');
    console.log('  DeepSeekRuntime · 控制台');
    console.log(`  ${url}`);
    console.log('  按 Ctrl+C 停止（不会动已经在跑的宿主进程）');
    console.log('');
    if (args.open) {
      import('node:child_process')
        .then(({ execFile }) => execFile('cmd', ['/c', 'start', '', url], { windowsHide: true }, () => {}))
        .catch(() => {});
    }
  });
  const shutdown = () => {
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 1500).unref();
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

export { readArgs };
