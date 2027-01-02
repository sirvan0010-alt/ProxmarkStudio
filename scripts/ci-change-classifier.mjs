#!/usr/bin/env node
import { appendFileSync } from 'node:fs'

const keys = ['full_ci', 'ui', 'rfid', 'ble', 'transport', 'macros', 'native', 'android_build', 'windows_build', 'linux_build', 'docs_only']

const rules = [
  ['rfid', (p) => p.startsWith('tests/golden/') || /^(src\/services\/(protocol|iso14443|iso14443a|iso14443b|isoDep|em410x|traceProtocol|proxmarkTrace|runManifest|syntheticResearch|rfid|antennaConfig)|scripts\/(protocol-primitives|protocol-profile|rfid-|run-manifest|proxmark-trace|trace-protocol|json-schema-subset|operator-parity|upstream-parity)|docs\/(RFID_|PM5_BWM_TRACE|UPSTREAM_PARITY))/.test(p)],
  ['ble', (p) => /(^|\/)(ble|bluetooth)(\/|[-_.A-Z])/.test(p) || /(^|\/)(Ble|BLE|Bluetooth)[^/]*\.(ts|tsx|js|mjs|rs|kt|java)$/.test(p) || /^src\/services\/.*(ble|bluetooth)/i.test(p)],
  ['transport', (p) => /^(src\/services\/(pm3|nativePullStream|commandQueue|connection|transport|deviceTransport)|src\/stores\/connection|scripts\/(transport-phase6|patch-proxmark-plugin)|tests\/.*(transport|stream))/.test(p)],
  ['macros', (p) => /^(src\/services\/commandCenter\/|src\/services\/(macro|terminal|workOrder)|src\/stores\/(macro|quickActions)|src\/views\/(Macros|CommandCenter|QuickActions|WorkOrders)|scripts\/(command-center|macro-|terminal-))/.test(p)],
  ['native', (p) => /^(src-tauri\/src\/|plugins\/|native\/|client\/|common\/|Makefile$|CMakeLists\.txt$)/.test(p)],
  ['ui', (p) => /^src\/(components|views|i18n|router|App\.)/.test(p) || /^(index\.html|public\/|assets\/)/.test(p)],
]

const fullPatterns = [
  /^\.github\//,
  /^scripts\/ci-change-classifier(?:\.test)?\.mjs$/,
  /^scripts\/patch-proxmark-plugin(?:\.test)?\.mjs$/,
  /^(package\.json|pnpm-lock\.yaml|pnpm-workspace\.yaml|Cargo\.toml|Cargo\.lock|rust-toolchain(?:\.toml)?|\.cargo\/)/,
  /^src-tauri\/(src\/|Cargo\.toml|Cargo\.lock|build\.rs|tauri\.conf\.json|capabilities\/|permissions\/)/,
  /^plugins\//,
  /^vite\.config\./,
  /^tsconfig(?:\.[^/]+)?\.json$/,
]

const platforms = {
  android: (p) => /^src-tauri\/gen\/android\//.test(p) || /^android\//.test(p),
  windows: (p) => /^src-tauri\/windows\//.test(p) || /^windows\//.test(p),
  linux: (p) => /^src-tauri\/linux\//.test(p) || /^linux\//.test(p),
}

export function classifyChangedPaths(paths, complete = true, forceFull = false) {
  const result = Object.fromEntries(keys.map((key) => [key, false]))
  if (forceFull || !complete || !Array.isArray(paths) || paths.length === 0 || paths.some((p) => typeof p !== 'string' || !p.trim())) {
    result.full_ci = true
    for (const key of keys) if (key !== 'docs_only') result[key] = true
    return result
  }

  let docsOnly = true
  for (const raw of paths) {
    const p = raw.replaceAll('\\', '/').replace(/^\.\//, '')
    if (!p || p.startsWith('/') || p.split('/').includes('..')) {
      result.full_ci = true
      continue
    }
    if (fullPatterns.some((pattern) => pattern.test(p))) {
      result.full_ci = true
      continue
    }

    let recognized = false
    for (const [key, matches] of rules) {
      if (matches(p)) {
        result[key] = true
        recognized = true
      }
    }
    for (const [platform, matches] of Object.entries(platforms)) {
      if (matches(p)) {
        result[platform + '_build'] = true
        recognized = true
      }
    }
    if (p.startsWith('docs/')) recognized = true
    else docsOnly = false
    if (!recognized) result.full_ci = true
  }

  if (result.full_ci) {
    for (const key of keys) if (key !== 'docs_only') result[key] = true
    result.docs_only = false
  } else {
    result.docs_only = docsOnly
  }
  return result
}

function writeOutputs(result) {
  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(process.env.GITHUB_OUTPUT, keys.map((key) => key + '=' + result[key]).join('\n') + '\n')
  }
}

if (process.argv[1] && process.argv[1].endsWith('/ci-change-classifier.mjs')) {
  try {
    const index = process.argv.indexOf('--paths')
    if (index < 0 || typeof process.argv[index + 1] !== 'string' || process.argv[index + 1].length === 0) {
      throw new Error('Changed paths missing; Full CI required.')
    }
    const result = classifyChangedPaths(process.argv[index + 1].split('\n').filter(Boolean), true, process.argv.includes('--force-full'))
    writeOutputs(result)
    process.stdout.write(JSON.stringify(result) + '\n')
  } catch (error) {
    const result = classifyChangedPaths([], false)
    writeOutputs(result)
    process.stderr.write(String(error.message) + '\n')
    process.stdout.write(JSON.stringify(result) + '\n')
  }
}
