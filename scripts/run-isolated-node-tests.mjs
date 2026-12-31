import { spawnSync } from 'node:child_process'

const files = process.argv.slice(2)
if (files.length === 0) throw new Error('Provide at least one Node test file.')

const timeoutMs = 5 * 60 * 1000
for (const file of files) {
  console.log('\n[isolated-test] Starting ' + file + ' (timeout: 5 minutes)')
  const result = spawnSync(process.execPath, ['--experimental-strip-types', '--test', file], {
    stdio: 'inherit',
    timeout: timeoutMs,
    killSignal: 'SIGKILL',
    windowsHide: true,
  })

  if (result.error) {
    if (result.error.code === 'ETIMEDOUT') {
      console.error('[isolated-test] TIMEOUT: ' + file + ' did not exit within 5 minutes.')
    } else {
      console.error('[isolated-test] FAILED to run ' + file + ': ' + result.error.message)
    }
    process.exitCode = 1
    break
  }
  if (result.signal || result.status !== 0) {
    console.error('[isolated-test] FAILED: ' + file + ' (status=' + result.status + ', signal=' + (result.signal || 'none') + ').')
    process.exitCode = result.status || 1
    break
  }
  console.log('[isolated-test] PASSED: ' + file)
}
