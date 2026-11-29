// 进程管理层：启动 / 停止 headless 宿主，抓日志与登录链接。
import { EventEmitter } from 'node:events';
import { spawn, execFile } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync, appendFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { parseLoginUrl, defaultPaths } from './collect.mjs';

const MAX_LINES = 1500;

export class HostManager extends EventEmitter {
  constructor(options = {}) {
    super();
    this.projectRoot = options.projectRoot || process.cwd();
    this.paths = options.paths || defaultPaths(this.projectRoot);
    this.lines = [];
    this.child = null;
    this.exitInfo = null;
    this.startedAt = null;
    this.port = null;
    this.workspaceRoot = null;
  }

  isRunning() {
    return Boolean(this.child && this.child.exitCode === null && !this.child.killed);
  }

  info() {
    return {
      pid: this.child?.pid ?? null,
      startedAt: this.startedAt,
      port: this.port,
      workspaceRoot: this.workspaceRoot,
      running: this.isRunning(),
    };
  }

  lastExit() {
    return this.exitInfo;
  }

  tail(limit = 200) {
    return this.lines.slice(-limit);
  }

  #push(line, stream) {
    const entry = { at: Date.now(), stream, line };
    this.lines.push(entry);
    if (this.lines.length > MAX_LINES) this.lines.splice(0, this.lines.length - MAX_LINES);
    this.emit('log', entry);
    try {
      mkdirSync(dirname(this.paths.logFile), { recursive: true });
      appendFileSync(this.paths.logFile, `${new Date(entry.at).toISOString()} ${line}\n`, 'utf8');
    } catch {
      /* 日志落盘失败不影响运行 */
    }
    const url = parseLoginUrl(line);
    if (url) this.#saveUrl(url);
    return url;
  }

  #saveUrl(url) {
    this.url = url;
    try {
      writeFileSync(this.paths.urlFile, `${url}\n`, 'utf8');
    } catch {
      /* ignore */
    }
    this.emit('url', url);
  }

  /** 启动宿主；已在跑则抛错（由上层转成 409）。 */
  start({ port = 3081, workspaceRoot = null, noOverlay = false } = {}) {
    if (this.isRunning()) {
      const err = new Error('宿主已经在运行');
      err.code = 'ALREADY_RUNNING';
      throw err;
    }
    const bin = join(this.paths.vendorDir, 'node_modules', '@deepseek-ai', 'dsh', 'lib', 'bin.js');
    if (!existsSync(bin)) {
      const err = new Error('还没准备运行环境，请先执行 scripts/bootstrap.ps1');
      err.code = 'VENDOR_MISSING';
      throw err;
    }
    const cwd = workspaceRoot && existsSync(workspaceRoot) ? workspaceRoot : join(process.env.USERPROFILE || process.env.HOME || '.', 'Desktop');
    const args = [bin, '--profile', 'desktop'];
    if (!noOverlay && existsSync(this.paths.overlay)) args.push('--patch', this.paths.overlay);
    args.push('--port', String(port), '--no-open');

    this.lines.length = 0;
    this.exitInfo = null;
    this.port = port;
    this.workspaceRoot = cwd;
    this.startedAt = Date.now();
    this.#push(`$ node ${args.join(' ')}`, 'meta');
    this.#push(`$ cwd ${cwd}`, 'meta');

    const child = spawn(process.execPath, args, {
      cwd,
      windowsHide: true,
      env: { ...process.env, DSH_ALLOW_RESERVED_PROFILE: '1' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    this.child = child;

    const onData = (stream) => (chunk) => {
      for (const line of String(chunk).split(/\r?\n/)) {
        if (line.trim()) this.#push(line, stream);
      }
    };
    child.stdout.on('data', onData('out'));
    child.stderr.on('data', onData('err'));
    child.on('error', (error) => this.#push(`[spawn error] ${error.message}`, 'err'));
    child.on('exit', (code, signal) => {
      this.exitInfo = { code, signal, at: Date.now() };
      this.#push(`[exit] code=${code} signal=${signal ?? '-'}`, 'meta');
      this.child = null;
      this.startedAt = null;
      this.emit('exit', this.exitInfo);
    });

    return this.info();
  }

  /** 停止宿主（Windows 下连同子进程树）。 */
  stop({ timeoutMs = 6000 } = {}) {
    const child = this.child;
    if (!child) return Promise.resolve({ stopped: false, reason: 'not-running' });
    const pid = child.pid;
    return new Promise((resolveStop) => {
      let settled = false;
      const done = (payload) => {
        if (settled) return;
        settled = true;
        resolveStop(payload);
      };
      child.once('exit', () => done({ stopped: true, pid }));
      try {
        execFile('taskkill', ['/PID', String(pid), '/T', '/F'], { windowsHide: true }, () => {});
      } catch {
        /* ignore */
      }
      setTimeout(() => {
        if (!settled) {
          try {
            child.kill('SIGKILL');
          } catch {
            /* ignore */
          }
          done({ stopped: true, pid, forced: true });
        }
      }, timeoutMs);
    });
  }
}

/** 开机自启开关（调用项目自带脚本）。 */
export function setAutostart(projectRoot, enable) {
  const script = join(projectRoot, 'scripts', 'install-autostart.ps1');
  if (!existsSync(script)) return Promise.resolve({ ok: false, reason: 'script-missing' });
  const args = ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script];
  if (!enable) args.push('-Uninstall');
  return new Promise((resolveRun) => {
    execFile('powershell.exe', args, { timeout: 30000, windowsHide: true }, (err, stdout, stderr) => {
      resolveRun({ ok: !err, output: `${stdout || ''}${stderr || ''}`.trim().slice(-800) });
    });
  });
}

/** 开机自启当前是否已注册。 */
export function getAutostart(projectRoot) {
  return new Promise((resolveRun) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-Command', "(Get-ScheduledTask -TaskName 'DSH-Web-Host' -ErrorAction SilentlyContinue).State"],
      { timeout: 15000, windowsHide: true },
      (err, stdout) => {
        if (err) return resolveRun({ supported: false, enabled: false });
        const state = String(stdout).trim();
        resolveRun({ supported: true, enabled: Boolean(state) && state !== 'Disabled', state: state || null });
      },
    );
  });
}
