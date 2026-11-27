#!/usr/bin/env node
/**
 * 给官方 CLI 打一个最小开关：允许 --profile desktop。
 *
 * 官方 @deepseek-ai/dsh 的 launcher 里有一句硬编码守卫：
 *   if (profile.toLowerCase() === "desktop") program.error("error: profile \"desktop\" is managed exclusively by the Electron application");
 * 它把 desktop 这个名字判给 Electron，CLI 因此永远不能引导该 profile。
 * 但 desktop profile 本身不依赖 Electron（它的 bundle 里就有 @deepseek-ai/dsh-web-app），
 * 所以只需要让这句守卫在显式设置 DSH_ALLOW_RESERVED_PROFILE=1 时放行——默认行为完全不变。
 *
 * 幂等：已打过补丁会直接跳过；找不到守卫会明确报错而不是假装成功。
 *
 * 用法：node scripts/patch-cli.mjs <path-to-@deepseek-ai/dsh>
 */
import { readdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'

const target = process.argv[2]
if (!target) {
  console.error('usage: node scripts/patch-cli.mjs <path-to-@deepseek-ai/dsh>')
  process.exit(2)
}
const lib = join(target, 'lib')
if (!existsSync(lib)) {
  console.error(`[patch-cli] not a dsh package (missing lib/): ${target}`)
  process.exit(2)
}

// 压缩后的函数体，双引号/单引号两种写法都覆盖
const GUARD = /if \((profile\.toLowerCase\(\) === ["']desktop["'])\) program\.error\(/g

let changed = 0
let already = 0
let missing = 0

for (const file of readdirSync(lib).filter((name) => name.endsWith('.js'))) {
  const path = join(lib, file)
  const src = readFileSync(path, 'utf8')
  if (!src.includes('Electron application')) continue
  if (src.includes('DSH_ALLOW_RESERVED_PROFILE')) {
    console.log(`[patch-cli] already patched: lib/${file}`)
    already += 1
    continue
  }
  if (!GUARD.test(src)) {
    console.log(`[patch-cli] guard not found (different build?): lib/${file}`)
    missing += 1
    continue
  }
  GUARD.lastIndex = 0
  const out = src.replace(GUARD, (_m, cond) => `if (${cond} && process.env.DSH_ALLOW_RESERVED_PROFILE !== "1") program.error(`)
  writeFileSync(path, out)
  console.log(`[patch-cli] patched: lib/${file}`)
  changed += 1
}

if (changed === 0 && already === 0) {
  console.error('[patch-cli] FAILED: no launcher guard was patched. This build may differ from 0.2.2-rc.5.')
  process.exit(1)
}
console.log(`[patch-cli] done. patched=${changed} already=${already} skipped=${missing}`)
