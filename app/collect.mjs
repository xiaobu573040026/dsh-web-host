// 状态采集层：只读、纯逻辑优先，方便单测。
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { connect } from 'node:net';
import { execFile } from 'node:child_process';
import { homedir } from 'node:os';

export const DEFAULT_HOST_PORT = 3081;
export const DESKTOP_PORT = 56266;
export const LOGIN_URL_RE = /dsh web:\s*(http:\/\/\S+)/;
export const TOKEN_URL_RE = /^https?:\/\/[^\s/]+\/?(?:\?|.*[?&])token=([A-Za-z0-9_-]{16,})/;

/** 端口是否有人在监听（TCP connect 探活，不依赖 netstat）。 */
export function probePort(port, host = '127.0.0.1', timeout = 400) {
  return new Promise((resolveResult) => {
    if (!Number.isInteger(port) || port <= 0 || port > 65535) return resolveResult(false);
    const socket = connect({ host, port });
    let done = false;
    const finish = (value) => {
      if (done) return;
      done = true;
      socket.destroy();
      resolveResult(value);
    };
    socket.setTimeout(timeout);
    socket.once('connect', () => finish(true));
    socket.once('timeout', () => finish(false));
    socket.once('error', () => finish(false));
  });
}

/** 从 dsh 启动日志的一行里取出登录链接。 */
export function parseLoginUrl(line) {
  const m = LOGIN_URL_RE.exec(String(line || ''));
  return m ? m[1].replace(/[),.]+$/, '') : null;
}

/** 判断一个字符串是否是带 token 的登录链接。 */
export function isTokenUrl(url) {
  return typeof url === 'string' && TOKEN_URL_RE.test(url.trim());
}

/** 读取 url.txt（容忍不存在 / 空白 / 末尾换行）。 */
export function readUrlFile(file) {
  try {
    const text = readFileSync(file, 'utf8').trim();
    return isTokenUrl(text) ? text : null;
  } catch {
    return null;
  }
}

/** 同上，另外带回文件修改时间：url.txt 里的 token 重启即失效，面板必须能说出它有多旧。 */
export function readUrlFileMeta(file) {
  try {
    const text = readFileSync(file, 'utf8').trim();
    if (!isTokenUrl(text)) return null;
    return { url: text, mtimeMs: statSync(file).mtimeMs };
  } catch {
    return null;
  }
}

/** 从 node_modules/@deepseek-ai/dsh/package.json 读版本。 */
export function readDshVersion(vendorDir) {
  const pkg = join(vendorDir, 'node_modules', '@deepseek-ai', 'dsh', 'package.json');
  try {
    const data = JSON.parse(readFileSync(pkg, 'utf8'));
    return typeof data.version === 'string' ? data.version : null;
  } catch {
    return null;
  }
}

/** launcher 副本是否已打过「放行 desktop profile」的补丁。 */
export function isLauncherPatched(vendorDir) {
  const libDir = join(vendorDir, 'node_modules', '@deepseek-ai', 'dsh', 'lib');
  if (!existsSync(libDir)) return false;
  for (const name of readdirSync(libDir)) {
    if (!name.startsWith('bin') || !name.endsWith('.js')) continue;
    try {
      if (readFileSync(join(libDir, name), 'utf8').includes('DSH_ALLOW_RESERVED_PROFILE')) return true;
    } catch {
      /* 读不动就跳过 */
    }
  }
  return false;
}

/** 运行时是否就绪（vendor 装好 + 补丁已打 + 版本可读）。 */
export function checkVendor(vendorDir) {
  const version = readDshVersion(vendorDir);
  const patched = isLauncherPatched(vendorDir);
  return { dir: vendorDir, installed: Boolean(version), version, patched, ready: Boolean(version) && patched };
}

/** 读取 profile 里装的 bundles（纯 JSON 解析，不启动任何东西）。 */
export function readBundles(profilePackageJson) {
  try {
    const data = JSON.parse(readFileSync(profilePackageJson, 'utf8'));
    const bundles = Array.isArray(data?.dsh?.profile?.bundles) ? data.dsh.profile.bundles : [];
    const deps = data?.dependencies && typeof data.dependencies === 'object' ? data.dependencies : {};
    return {
      count: bundles.length,
      names: bundles.map((item) => (typeof item === 'string' ? item : item?.id || item?.name || '?')).filter(Boolean),
      dependencyCount: Object.keys(deps).length,
    };
  } catch {
    return { count: 0, names: [], dependencyCount: 0 };
  }
}

/** 递归统计目录体积与最新修改时间（深度受控，避免扫全盘）。 */
function dirStats(dir, depth = 3) {
  let bytes = 0;
  let latest = 0;
  const stack = [{ dir, depth }];
  while (stack.length) {
    const current = stack.pop();
    let entries;
    try {
      entries = readdirSync(current.dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      const full = join(current.dir, entry.name);
      if (entry.isDirectory()) {
        if (current.depth > 0) stack.push({ dir: full, depth: current.depth - 1 });
        continue;
      }
      try {
        const st = statSync(full);
        bytes += st.size;
        if (st.mtimeMs > latest) latest = st.mtimeMs;
      } catch {
        /* ignore */
      }
    }
  }
  return { bytes, latest };
}

const sessionsCache = new Map();

/**
 * 统计会话：真实结构是 sessions/<工作区 slug>/<session-id>/...，
 * 所以会话数在第二层。结果缓存 5 秒，避免 2 秒一次的推送反复扫盘。
 */
export function scanSessions(sessionsDir, { maxAge = 5000 } = {}) {
  const cached = sessionsCache.get(sessionsDir);
  if (cached && Date.now() - cached.at < maxAge) return cached.value;
  let value = { count: 0, workspaces: 0, latestModified: null, bytes: 0 };
  try {
    const workspaces = readdirSync(sessionsDir, { withFileTypes: true }).filter((entry) => entry.isDirectory());
    let count = 0;
    let latest = 0;
    let bytes = 0;
    for (const ws of workspaces) {
      const wsDir = join(sessionsDir, ws.name);
      let sessions = [];
      try {
        sessions = readdirSync(wsDir, { withFileTypes: true }).filter((entry) => entry.isDirectory());
      } catch {
        continue;
      }
      for (const session of sessions) {
        count += 1;
        const stats = dirStats(join(wsDir, session.name), 2);
        bytes += stats.bytes;
        if (stats.latest > latest) latest = stats.latest;
      }
    }
    value = { count, workspaces: workspaces.length, latestModified: latest || null, bytes };
  } catch {
    /* 目录不存在等 */
  }
  sessionsCache.set(sessionsDir, { at: Date.now(), value });
  return value;
}

/** 解析 netstat -ano 输出，找到监听某端口的 pid。 */
export function parseNetstatPid(text, port) {
  const needle = `:${port}`;
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || !line.includes('LISTENING')) continue;
    const cols = line.split(/\s+/);
    if (cols.length < 5) continue;
    const local = cols[1] || '';
    if (!local.endsWith(needle)) continue;
    const pid = Number(cols[cols.length - 1]);
    if (Number.isInteger(pid) && pid > 0) return pid;
  }
  return null;
}

/** 查监听端口的 pid（Windows netstat，失败返回 null）。 */
export function findPidByPort(port) {
  return new Promise((resolvePid) => {
    execFile('netstat', ['-ano', '-p', 'TCP'], { timeout: 4000, windowsHide: true }, (err, stdout) => {
      if (err) return resolvePid(null);
      resolvePid(parseNetstatPid(stdout, port));
    });
  });
}

/** 进程内存（KB→MB），查不到返回 null。 */
export function readProcessMemoryMb(pid) {
  return new Promise((resolveMb) => {
    if (!pid) return resolveMb(null);
    execFile(
      'powershell.exe',
      ['-NoProfile', '-Command', `(Get-Process -Id ${Number(pid)} -ErrorAction SilentlyContinue).WorkingSet64`],
      { timeout: 5000, windowsHide: true },
      (err, stdout) => {
        if (err) return resolveMb(null);
        const bytes = Number(String(stdout).trim());
        resolveMb(Number.isFinite(bytes) && bytes > 0 ? Math.round(bytes / 1048576) : null);
      },
    );
  });
}

export function defaultPaths(projectRoot = process.cwd()) {
  const root = resolve(projectRoot);
  const home = process.env.DSH_HOME || join(homedir(), '.dsh');
  return {
    projectRoot: root,
    vendorDir: join(root, 'vendor'),
    overlay: join(root, 'start', 'headless.overlay.yml'),
    urlFile: join(root, 'url.txt'),
    logFile: join(root, '.state', 'host.log'),
    stateDir: join(root, '.state'),
    dshHome: home,
    sessionsDir: join(home, 'sessions'),
    desktopProfile: join(home, 'profiles', 'desktop', 'package.json'),
  };
}

/** 汇总一份完整状态快照（并发探测端口）。 */
export async function collectStatus(ctx) {
  const paths = ctx.paths || defaultPaths(ctx.projectRoot);
  const hostPort = ctx.port ?? DEFAULT_HOST_PORT;
  const [hostUp, desktopUp] = await Promise.all([probePort(hostPort), probePort(DESKTOP_PORT)]);
  const pid = hostUp ? await findPidByPort(hostPort) : null;
  const memMb = pid ? await readProcessMemoryMb(pid) : null;
  const vendor = checkVendor(paths.vendorDir);
  const bundles = readBundles(paths.desktopProfile);
  const sessions = scanSessions(paths.sessionsDir);
  const urlMeta = readUrlFileMeta(paths.urlFile);
  const url = urlMeta?.url ?? null;
  const managed = ctx.manager && ctx.manager.isRunning() ? ctx.manager.info() : null;

  return {
    at: Date.now(),
    host: {
      port: hostPort,
      running: hostUp,
      pid,
      memoryMb: memMb,
      url,
      urlAt: urlMeta?.mtimeMs ?? null,
      managedPid: managed?.pid ?? null,
      startedAt: managed?.startedAt ?? null,
      uptimeMs: managed?.startedAt ? Date.now() - managed.startedAt : null,
      exit: ctx.manager && !ctx.manager.isRunning() ? ctx.manager.lastExit() : null,
    },
    desktop: { port: DESKTOP_PORT, running: desktopUp },
    runtime: { node: process.version, dsh: vendor.version, patched: vendor.patched, ready: vendor.ready },
    profile: { kind: 'desktop', bundles: bundles.count, dependencies: bundles.dependencyCount, names: bundles.names },
    sessions,
    paths: {
      projectRoot: paths.projectRoot,
      workspaceRoot: ctx.workspaceRoot || null,
      urlFile: paths.urlFile,
      logFile: paths.logFile,
    },
  };
}
