const $ = (id) => document.getElementById(id);
const state = { status: null, logs: 0 };

const fmtDuration = (ms) => {
  if (!ms || ms < 0) return '-';
  const s = Math.floor(ms / 1000);
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (d) return `${d}天 ${h}小时`;
  if (h) return `${h}小时 ${m}分`;
  if (m) return `${m}分 ${sec}秒`;
  return `${sec}秒`;
};

const fmtBytes = (bytes) => {
  if (!bytes) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let value = bytes;
  let i = 0;
  while (value >= 1024 && i < units.length - 1) {
    value /= 1024;
    i += 1;
  }
  return `${value.toFixed(value >= 10 || i === 0 ? 0 : 1)} ${units[i]}`;
};

const fmtTime = (ts) => {
  if (!ts) return '-';
  const date = new Date(ts);
  const now = Date.now();
  const diff = now - ts;
  if (diff < 60_000) return '刚刚';
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} 分钟前`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)} 小时前`;
  return date.toLocaleDateString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
};

function setBadge(el, on, text) {
  el.classList.toggle('on', Boolean(on));
  el.classList.toggle('off', !on);
  el.lastChild.textContent = text;
}

function render(status) {
  state.status = status;
  const host = status.host || {};
  const runtime = status.runtime || {};
  const profile = status.profile || {};
  const sessions = status.sessions || {};

  setBadge($('badge-host'), host.running, host.running ? '宿主运行中' : '宿主已停止');
  setBadge($('badge-desktop'), status.desktop?.running, status.desktop?.running ? '桌面版在线' : '桌面版未开');

  const starting = Boolean(host.managedPid) && !host.running;
  const pill = $('host-pill');
  pill.textContent = host.running ? `运行中 · ${host.port}` : starting ? '启动中…' : '已停止';
  pill.className = `pill ${host.running ? 'ok' : starting ? '' : 'off'}`;

  // 进程停了，token 也就失效了：绝不把上次的链接当成可用链接展示。
  const url = host.running ? host.url || '' : '';
  const staleUrl = !host.running && Boolean(host.url);
  const input = $('login-url');
  input.value = url;
  input.placeholder = starting
    ? '正在启动，稍等几秒…'
    : staleUrl
      ? '上次的登录链接已随进程失效，重新启动会生成新的'
      : '启动后这里会出现带 token 的登录链接';
  // url.txt 里的 token 每次重启都会换，链接放久了就是死链 —— 说出来，别让人对着 401 猜。
  const urlAgeMs = host.urlAt ? Date.now() - host.urlAt : null;
  const urlOld = Boolean(url) && urlAgeMs !== null && urlAgeMs > 2 * 3600_000;
  $('login-hint').textContent = urlOld
    ? `这条链接写于 ${fmtTime(host.urlAt)}，可能已失效：打不开就点「重启」，会写一条新的`
    : '';
  $('btn-open').disabled = !url;
  $('btn-copy').disabled = !url;
  $('k-uptime').textContent = host.uptimeMs
    ? fmtDuration(host.uptimeMs)
    : starting
      ? '启动中'
      : host.running
        ? '未知（不是本控制台启动的）'
        : '-';
  $('btn-start').disabled = host.running;
  $('btn-stop').disabled = !host.running && !host.managedPid;
  $('btn-restart').disabled = false;

  $('k-port').textContent = host.port ?? '-';
  $('k-pid').textContent = host.pid ?? '-';
  $('k-mem').textContent = host.memoryMb ? `${host.memoryMb} MB` : '-';

  $('k-dsh').textContent = runtime.dsh || '未安装';
  $('k-node').textContent = runtime.node || '-';
  $('k-patch').textContent = runtime.patched ? '已打补丁' : '未打补丁';

  $('k-bundles').textContent = profile.bundles ?? '-';
  $('k-deps').textContent = profile.dependencies ?? '-';
  const chips = $('chips');
  const names = Array.isArray(profile.names) ? profile.names : [];
  const signature = names.join('|');
  if (chips.dataset.sig !== signature) {
    chips.dataset.sig = signature;
    chips.replaceChildren(
      ...names.map((name) => {
        const span = document.createElement('span');
        span.className = 'chip';
        span.textContent = name;
        return span;
      }),
    );
  }

  $('k-sessions').textContent = sessions.count ?? '-';
  $('k-sessions-size').textContent = fmtBytes(sessions.bytes);
  $('k-sessions-latest').textContent = fmtTime(sessions.latestModified);

  const autostart = status.autostart || {};
  // supported 为 null 时后端还在后台查（PowerShell 冷启动 2–5 秒），此时既不是「支持」
  // 也不是「不支持」，更不是「未开启」—— 把「还没查」说成「未开启」就是撒谎。
  const autoText =
    autostart.supported === null || autostart.supported === undefined
      ? '检查中…'
      : autostart.supported === false
        ? '不支持'
        : autostart.enabled
          ? '已开启'
          : '未开启';
  $('k-autostart').textContent = autoText;
  $('k-root').textContent = status.paths?.workspaceRoot || '-';

  if (host.exit && !host.running) {
    $('host-hint').textContent = `上次退出：code=${host.exit.code ?? '-'} signal=${host.exit.signal ?? '-'}。看下面的日志找原因。`;
  } else if (status.desktop?.running) {
    $('host-hint').textContent = '桌面版正在运行：会话文件共用，但运行中的任务不跨进程同步，建议只留一个在跑任务的实例。';
  } else {
    $('host-hint').textContent = '任务只属于当前进程，想随时看进度就让这一份常驻。';
  }

  $('stamp').textContent = `最后更新 ${new Date(status.at || Date.now()).toLocaleTimeString('zh-CN')}`;
}

function appendLog(entry) {
  const logs = $('logs');
  const atBottom = logs.scrollTop + logs.clientHeight >= logs.scrollHeight - 24;
  const line = document.createElement('div');
  if (entry.stream === 'err') line.className = 'l-err';
  else if (entry.stream === 'meta') line.className = 'l-meta';
  const time = new Date(entry.at || Date.now()).toLocaleTimeString('zh-CN', { hour12: false });
  const stamp = document.createElement('span');
  stamp.className = 't';
  stamp.textContent = time;
  line.append(stamp, document.createTextNode(entry.line ?? ''));
  logs.append(line);
  state.logs += 1;
  while (logs.childElementCount > 800) logs.removeChild(logs.firstElementChild);
  $('log-count').textContent = `${state.logs} 行`;
  if (atBottom) logs.scrollTop = logs.scrollHeight;
}

async function post(path, body) {
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body || {}),
  });
  let data = {};
  try {
    data = await res.json();
  } catch {
    /* ignore */
  }
  if (!res.ok) throw Object.assign(new Error(data.message || data.error || `HTTP ${res.status}`), { data });
  return data;
}

async function act(path, body, label) {
  try {
    await post(path, body);
    if (label) appendLog({ at: Date.now(), stream: 'meta', line: `[控制台] ${label}` });
  } catch (error) {
    appendLog({ at: Date.now(), stream: 'err', line: `[控制台] ${label || ''}失败：${error.message}` });
  }
  await refresh();
}

async function refresh() {
  try {
    const res = await fetch('/api/status', { cache: 'no-store' });
    if (res.ok) render(await res.json());
  } catch {
    /* 服务已断 */
  }
}

function connect() {
  const stream = new EventSource('/api/stream');
  stream.addEventListener('status', (event) => {
    try {
      render(JSON.parse(event.data));
    } catch {
      /* ignore */
    }
  });
  stream.addEventListener('log', (event) => {
    try {
      appendLog(JSON.parse(event.data));
    } catch {
      /* ignore */
    }
  });
  stream.addEventListener('exit', () => refresh());
  stream.onerror = () => {
    appendLog({ at: Date.now(), stream: 'err', line: '[控制台] 与本地服务的连接断开，正在重连…' });
  };
}

const copyText = async (text) => {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const input = $('login-url');
    input.select();
    return document.execCommand('copy');
  }
};

$('btn-start').addEventListener('click', () => act('/api/host/start', {}, '已发出启动请求'));
$('btn-stop').addEventListener('click', () => {
  const host = state.status?.host || {};
  if (host.running && !host.managedPid && host.pid) {
    if (!window.confirm(`这份宿主不是本控制台启动的（pid ${host.pid}）。确定要结束它吗？`)) return;
    act('/api/host/stop', { pid: host.pid }, '已请求结束外部宿主');
    return;
  }
  act('/api/host/stop', {}, '已发出停止请求');
});
$('btn-restart').addEventListener('click', () => {
  const host = state.status?.host || {};
  if (host.running && !host.managedPid) {
    appendLog({ at: Date.now(), stream: 'err', line: '[控制台] 这份宿主不是本控制台启动的，先停止再启动才能由面板接管。' });
    return;
  }
  act('/api/host/restart', {}, '已发出重启请求');
});
$('btn-open').addEventListener('click', () => {
  const url = $('login-url').value;
  if (url) window.open(url, '_blank', 'noopener');
});
$('btn-copy').addEventListener('click', async () => {
  const url = $('login-url').value;
  if (!url) return;
  const ok = await copyText(url);
  appendLog({ at: Date.now(), stream: 'meta', line: ok ? '[控制台] 登录链接已复制' : '[控制台] 复制失败，请手动选中复制' });
});
$('btn-autostart-on').addEventListener('click', () => act('/api/autostart', { enabled: true }, '已开启开机自启'));
$('btn-autostart-off').addEventListener('click', () => act('/api/autostart', { enabled: false }, '已关闭开机自启'));

const tick = () => {
  $('badge-clock').lastChild.textContent = new Date().toLocaleTimeString('zh-CN', { hour12: false });
};
tick();
setInterval(tick, 1000);

refresh();
connect();
setInterval(() => {
  if (document.hidden) refresh();
}, 30000);
