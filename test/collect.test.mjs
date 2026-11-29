import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { parseLoginUrl, isTokenUrl, readUrlFile, parseNetstatPid, readBundles, scanSessions, readDshVersion, checkVendor } from '../app/collect.mjs';

test('parseLoginUrl 从启动日志里取出链接', () => {
  const line = 'dsh web: http://127.0.0.1:3081/?token=abcDEF1234567890_xyz';
  assert.equal(parseLoginUrl(line), 'http://127.0.0.1:3081/?token=abcDEF1234567890_xyz');
  assert.equal(parseLoginUrl('  裸日志 没有链接'), null);
  assert.equal(parseLoginUrl(''), null);
});

test('parseLoginUrl 去掉行尾标点', () => {
  assert.equal(parseLoginUrl('dsh web: http://127.0.0.1:3000/?token=aaaaaaaaaaaaaaaaaaaa).'), 'http://127.0.0.1:3000/?token=aaaaaaaaaaaaaaaaaaaa');
});

test('isTokenUrl 只认带 token 的链接', () => {
  assert.equal(isTokenUrl('http://127.0.0.1:3081/?token=abcdefghijklmnopqrst'), true);
  assert.equal(isTokenUrl('http://127.0.0.1:3081/'), false);
  assert.equal(isTokenUrl('http://127.0.0.1:3081/?token=short'), false);
  assert.equal(isTokenUrl(null), false);
});

test('readUrlFile 容忍缺失 / 空文件 / 脏内容', () => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-url-'));
  try {
    assert.equal(readUrlFile(join(dir, 'nope.txt')), null);
    writeFileSync(join(dir, 'empty.txt'), '  \n');
    assert.equal(readUrlFile(join(dir, 'empty.txt')), null);
    writeFileSync(join(dir, 'good.txt'), 'http://127.0.0.1:3081/?token=abcdefghijklmnopqrst\n');
    assert.equal(readUrlFile(join(dir, 'good.txt')), 'http://127.0.0.1:3081/?token=abcdefghijklmnopqrst');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('parseNetstatPid 命中监听行', () => {
  const text = [
    '  TCP    127.0.0.1:3081         0.0.0.0:0              LISTENING       12345',
    '  TCP    127.0.0.1:56266        0.0.0.0:0              LISTENING       999',
    '  TCP    127.0.0.1:30810        0.0.0.0:0              LISTENING       777',
  ].join('\r\n');
  assert.equal(parseNetstatPid(text, 3081), 12345);
  assert.equal(parseNetstatPid(text, 56266), 999);
  assert.equal(parseNetstatPid(text, 4000), null);
});

test('readBundles 解析 profile 的 bundles 与依赖数', () => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-pkg-'));
  try {
    const file = join(dir, 'package.json');
    writeFileSync(
      file,
      JSON.stringify({ dependencies: { a: '1', b: '2' }, dsh: { profile: { bundles: ['@deepseek-ai/dsh-base', '@deepseek-ai/dsh-web-app', 'dsh-free-search'] } } }),
    );
    const result = readBundles(file);
    assert.equal(result.count, 3);
    assert.equal(result.dependencyCount, 2);
    assert.deepEqual(result.names, ['@deepseek-ai/dsh-base', '@deepseek-ai/dsh-web-app', 'dsh-free-search']);
    assert.equal(readBundles(join(dir, 'missing.json')).count, 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('scanSessions 按「工作区/会话」两层统计', () => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-sessions-'));
  try {
    mkdirSync(join(dir, 'ws-a', 'session-1'), { recursive: true });
    mkdirSync(join(dir, 'ws-a', 'session-2'), { recursive: true });
    mkdirSync(join(dir, 'ws-b', 'session-3'), { recursive: true });
    writeFileSync(join(dir, 'ws-a', 'session-1', 'session.v4.jsonl.zstd'), Buffer.alloc(1024));
    writeFileSync(join(dir, 'ws-b', 'session-3', 'note.txt'), Buffer.alloc(512));
    const result = scanSessions(dir, { maxAge: 0 });
    assert.equal(result.count, 3);
    assert.equal(result.workspaces, 2);
    assert.ok(result.bytes >= 1536);
    assert.ok(result.latestModified > 0);
    assert.equal(scanSessions(join(dir, 'missing')).count, 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('readDshVersion / checkVendor 看 vendor 是否就绪', () => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-vendor-'));
  try {
    const lib = join(dir, 'node_modules', '@deepseek-ai', 'dsh', 'lib');
    mkdirSync(lib, { recursive: true });
    writeFileSync(join(dir, 'node_modules', '@deepseek-ai', 'dsh', 'package.json'), JSON.stringify({ version: '0.2.2-rc.5' }));
    writeFileSync(join(lib, 'bin-abc.js'), 'function rejectElectronProfile() {}');
    assert.equal(readDshVersion(dir), '0.2.2-rc.5');
    assert.equal(checkVendor(dir).patched, false);
    assert.equal(checkVendor(dir).ready, false);

    writeFileSync(join(lib, 'bin-abc.js'), 'const x = process.env.DSH_ALLOW_RESERVED_PROFILE;');
    assert.equal(checkVendor(dir).patched, true);
    assert.equal(checkVendor(dir).ready, true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
