import { spawnSync } from 'node:child_process'
import { mkdtemp, readFile, rm, mkdir, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const outputFile = process.argv[2]
if (!outputFile) throw new Error('Usage: node scripts/build-macro-archive-webview-test-bundle.mjs <output-file>')

const temporaryDirectory = await mkdtemp(path.join(os.tmpdir(), 'pm3-webview-archive-'))
try {
  const pnpmCommand = process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm'
  const result = spawnSync(pnpmCommand, [
    'exec', 'tsc',
    'src/services/macroRunArchive.ts',
    '--target', 'ES2022',
    '--module', 'commonjs',
    '--lib', 'ES2022,DOM',
    '--skipLibCheck',
    '--outDir', temporaryDirectory,
  ], { cwd: repositoryRoot, encoding: 'utf8' })
  if (result.status !== 0) {
    throw new Error([result.stdout, result.stderr].filter(Boolean).join('\n') || 'TypeScript compilation failed')
  }
  const compiled = await readFile(path.join(temporaryDirectory, 'macroRunArchive.js'), 'utf8')
  const bundle = [
    '(function (global) {',
    '  const module = { exports: {} };',
    '  const exports = module.exports;',
    '  (function (exports, module) {',
    compiled,
    '  })(exports, module);',
    '  global.MacroRunArchiveTest = module.exports;',
    '})(window);',
  ].join('\n')
  await mkdir(path.dirname(outputFile), { recursive: true })
  await writeFile(outputFile, bundle, 'utf8')
} finally {
  await rm(temporaryDirectory, { recursive: true, force: true })
}
