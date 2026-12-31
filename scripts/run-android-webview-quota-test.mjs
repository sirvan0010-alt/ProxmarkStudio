import { spawn, spawnSync } from 'node:child_process'
import { setTimeout as delay } from 'node:timers/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const androidDirectory = path.join(repositoryRoot, 'src-tauri', 'gen', 'android')
const origin = 'https://macro-archive-quota.test'
const quotaBytes = 2 * 1024 * 1024
const forwardedPort = 9222

function adb(args, timeout = 5000) {
  return spawnSync('adb', args, { encoding: 'utf8', timeout, maxBuffer: 4 * 1024 * 1024 })
}

function readWebViewSockets() {
  const result = adb(['shell', 'cat', '/proc/net/unix'])
  if (result.status !== 0) return []
  return [...new Set([...result.stdout.matchAll(/(?:@|\/)(webview_devtools_remote_\d+)/g)]
    .map(match => match[1]))]
}

async function waitForTarget(childState) {
  // Allow the Gradle build/install phase plus the full instrumented WebView lifetime.
  const deadline = Date.now() + 900000
  const seenSockets = new Set()
  let lastTargets = []
  let lastForwardError = ''
  let lastPageProbes = []
  while (Date.now() < deadline && !childState.exited) {
    const socketNames = readWebViewSockets()
    for (const socketName of socketNames) {
      if (!seenSockets.has(socketName)) {
        seenSockets.add(socketName)
        console.log('[quota-test] Discovered WebView DevTools socket: ' + socketName)
      }
      adb(['forward', '--remove', 'tcp:' + forwardedPort])
      const forward = adb(['forward', 'tcp:' + forwardedPort, 'localabstract:' + socketName])
      if (forward.status !== 0) {
        lastForwardError = (forward.stderr || forward.stdout || 'adb forward failed').trim()
        continue
      }
      try {
        // nosemgrep: typescript.react.security.react-insecure-request.react-insecure-request -- ADB forwards this test-only WebView DevTools socket to loopback; no remote HTTP endpoint is contacted.
        const response = await fetch('http://127.0.0.1:' + forwardedPort + '/json/list', {
          signal: AbortSignal.timeout(1500),
        })
        if (!response.ok) {
          lastForwardError = 'DevTools HTTP status ' + response.status
          continue
        }
        const targets = await response.json()
        lastTargets = targets.map(item => ({ type: item.type, url: item.url || '', title: item.title || '' }))
        for (const target of targets.filter(item => item.type === 'page' && item.webSocketDebuggerUrl)) {
          let ws
          try {
            ws = await connectWebSocket(target.webSocketDebuggerUrl)
            const send = createCdpClient(ws)
            const result = await send('Runtime.evaluate', {
              expression: 'JSON.stringify({nativeTest: typeof window.NativeTest, archiveApi: typeof window.MacroRunArchiveTest, href: location.href, origin: location.origin})',
              returnByValue: true,
            })
            const value = result.result?.value
            const probe = typeof value === 'string' ? JSON.parse(value) : null
            lastPageProbes.push({
              url: target.url || '',
              probe,
            })
            if (probe?.nativeTest === 'object' && probe?.archiveApi === 'object') {
              console.log('[quota-test] Matched instrumented WebView by injected bridge: ' + JSON.stringify(probe))
              ws.close()
              return target
            }
          } catch (error) {
            lastPageProbes.push({ url: target.url || '', probeError: String(error) })
          } finally {
            if (ws && ws.readyState === WebSocket.OPEN) ws.close()
          }
        }
      } catch (error) {
        lastForwardError = String(error)
      }
    }
    await delay(350)
  }
  console.warn('[quota-test] Target discovery diagnostics: sockets=' + JSON.stringify([...seenSockets]) +
    '; lastTargets=' + JSON.stringify(lastTargets) +
    '; lastPageProbes=' + JSON.stringify(lastPageProbes.slice(-10)) +
    '; lastForwardError=' + lastForwardError)
  return null
}
function connectWebSocket(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url)
    const finishWithError = error => {
      clearTimeout(timeout)
      try { ws.close() } catch {}
      reject(error)
    }
    const timeout = setTimeout(() => finishWithError(
      new Error('Timed out connecting to WebView DevTools WebSocket')
    ), 5000)
    ws.addEventListener('open', () => {
      clearTimeout(timeout)
      resolve(ws)
    }, { once: true })
    ws.addEventListener('error', () => finishWithError(
      new Error('Could not connect to WebView DevTools WebSocket')
    ), { once: true })
  })
}

function createCdpClient(ws) {
  let nextId = 0
  const pending = new Map()
  ws.addEventListener('message', event => {
    let message
    try { message = JSON.parse(event.data) } catch { return }
    if (!message.id || !pending.has(message.id)) return
    const entry = pending.get(message.id)
    pending.delete(message.id)
    clearTimeout(entry.timeout)
    if (message.error) entry.reject(new Error(message.error.message || JSON.stringify(message.error)))
    else entry.resolve(message.result || {})
  })
  return (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++nextId
    const timeout = setTimeout(() => {
      pending.delete(id)
      reject(new Error('CDP command timed out: ' + method))
    }, 5000)
    pending.set(id, { resolve, reject, timeout })
    ws.send(JSON.stringify({ id, method, params }))
  })
}

async function publishFallback(send, reason) {
  const value = { mode: 'injected-failpoint', reason: String(reason).slice(0, 500) }
  try {
    await send('Runtime.evaluate', {
      expression: 'window.__quotaOverrideReady = ' + JSON.stringify(value) + '; true',
      returnByValue: true,
    })
  } catch {}
  console.warn('[quota-test] CDP unavailable; instrumentation will use an explicitly labelled archive failpoint: ' + value.reason)
}

async function probeQuotaOverride(childState) {
  let ws
  try {
    const target = await waitForTarget(childState)
    if (!target) {
      console.warn('[quota-test] WebView DevTools target not found; instrumentation will use its bounded injected-failpoint fallback.')
      return null
    }
    ws = await connectWebSocket(target.webSocketDebuggerUrl)
    const send = createCdpClient(ws)
    const before = await send('Storage.getUsageAndQuota', { origin })
    await send('Storage.overrideQuotaForOrigin', { origin, quotaSize: quotaBytes })
    const after = await send('Storage.getUsageAndQuota', { origin })
    if (after.overrideActive !== true || !Number.isFinite(after.quota) ||
        Math.abs(after.quota - quotaBytes) > 1024) {
      throw new Error('Storage quota override did not verify: ' + JSON.stringify(after))
    }
    const value = {
      mode: 'cdp',
      overrideActive: true,
      quota: after.quota,
      usageBefore: before.usage,
      usageAfter: after.usage,
    }
    await send('Runtime.evaluate', {
      expression: 'window.__quotaOverrideReady = ' + JSON.stringify(value) + '; true',
      returnByValue: true,
    })
    console.log('[quota-test] Verified real WebView CDP quota override; keeping DevTools session open for the entire IndexedDB test: ' + JSON.stringify(value))
    // Chromium owns the quota override through this DevTools session. Closing
    // the WebSocket invokes StorageHandler::Disable and withdraws the override.
    // The caller closes this session only after Gradle instrumentation exits.
    return ws
  } catch (error) {
    if (ws && ws.readyState === WebSocket.OPEN) {
      const send = createCdpClient(ws)
      await publishFallback(send, error.message || error)
      ws.close()
    } else {
      console.warn('[quota-test] CDP probe failed; bounded instrumentation fallback will be used: ' + String(error))
    }
    return null
  }
}


let applicationId = ''
let lifecycleActivity = ''
const lifecycleResultPath = 'files/macro-archive-process-death.json'

function discoverTargetPackage() {
  const logs = adb(['logcat', '-d', '-s', 'MacroArchiveQuotaTest:I'], 15000)
  if (logs.status !== 0) {
    throw new Error('Could not read Android instrumentation package diagnostic: ' + (logs.stderr || logs.stdout))
  }
  const matches = [...logs.stdout.matchAll(/TARGET_APPLICATION_ID=([A-Za-z0-9._]+)/g)]
  applicationId = matches.length ? matches[matches.length - 1][1] : ''
  if (!applicationId) {
    throw new Error('Instrumentation did not report targetContext.packageName; logcat=' + JSON.stringify(logs.stdout.slice(-3000)))
  }
  lifecycleActivity = applicationId + '/com.rfidresearchgroup.proxmarkstudio.MacroArchiveLifecycleTestActivity'
  // Gradle's connectedAndroidTest task uninstalls its target APK during cleanup.
  // Reinstall the already-built universal debug APK before launching the process-death Activity.
  const debugApk = path.join(androidDirectory, 'app', 'build', 'outputs', 'apk', 'universal', 'debug', 'app-universal-debug.apk')
  runAdbChecked(
    ['install', '-r', debugApk],
    'Could not reinstall the universal debug target APK after instrumentation cleanup',
    120000,
  )
  const installedPath = adb(['shell', 'pm', 'path', applicationId])
  if (installedPath.status !== 0 || !installedPath.stdout.includes('package:')) {
    throw new Error('Target application package is still not installed after APK reinstall: ' +
      (installedPath.stderr || installedPath.stdout))
  }
  const details = adb(['shell', 'dumpsys', 'package', applicationId], 10000)
  if (details.status !== 0 || !details.stdout.includes('MacroArchiveLifecycleTestActivity')) {
    throw new Error('Debug lifecycle Activity is not registered in target package ' + applicationId +
      '; package dump tail=' + JSON.stringify((details.stdout || details.stderr || '').slice(-3000)))
  }
  console.log('[lifecycle-test] Target application ID obtained from instrumentation targetContext: ' + applicationId)
  console.log('[lifecycle-test] Verified debug lifecycle Activity registration: ' + lifecycleActivity)
}
function runAdbChecked(args, label, timeout = 10000) {
  const result = adb(args, timeout)
  if (result.error || result.status !== 0) {
    throw new Error(label + ': ' + (result.stderr || result.stdout || String(result.error || 'ADB command failed')))
  }
  return result
}

function readLifecycleResult() {
  const result = adb(['shell', 'run-as', applicationId, 'cat', lifecycleResultPath])
  if (result.status !== 0) return null
  try { return JSON.parse(result.stdout) } catch { return null }
}

function readAppPid() {
  const result = adb(['shell', 'pidof', applicationId])
  if (result.error || result.status === null) {
    throw new Error('Could not query target application PID: ' + String(result.error || result.stderr))
  }
  return result.stdout.trim()
}

async function waitForLifecycleResult(mode) {
  const deadline = Date.now() + 90000
  while (Date.now() < deadline) {
    const result = readLifecycleResult()
    if (result && result.mode === mode) return result
    await delay(250)
  }
  throw new Error('Timed out waiting for Android process-death lifecycle phase: ' + mode)
}

function startLifecycleActivity(mode) {
  const result = runAdbChecked([
    'shell', 'am', 'start', '-W', '-n', lifecycleActivity,
    '--es', 'mode', mode,
  ], 'Could not launch process-death test Activity', 30000)
  if (/Error: Activity class does not exist|Exception occurred/i.test(result.stdout + result.stderr)) {
    throw new Error('Could not launch process-death test Activity: ' + (result.stderr || result.stdout))
  }
}

async function waitForAppProcessExit() {
  const deadline = Date.now() + 15000
  while (Date.now() < deadline) {
    if (!readAppPid()) return
    await delay(250)
  }
  throw new Error('Target Android application process remained alive after am force-stop')
}

async function runProcessDeathRecoveryTest() {
  discoverTargetPackage()
  console.log('[lifecycle-test] Starting process-death recovery test in the target application process.')
  runAdbChecked(['shell', 'am', 'force-stop', applicationId], 'Could not stop target app')
  runAdbChecked(['shell', 'run-as', applicationId, 'rm', '-f', lifecycleResultPath], 'Could not clear lifecycle result file')
  startLifecycleActivity('seed')
  const seeded = await waitForLifecycleResult('seed')
  if (!seeded.ok) throw new Error('Process-death seed phase failed: ' + JSON.stringify(seeded))
  const seedPid = readAppPid()
  if (!seedPid) throw new Error('Seed Activity completed without a live target application process')
  console.log('[lifecycle-test] Seed phase persisted an incomplete error archive in app PID ' + seedPid + ': ' + JSON.stringify(seeded))

  runAdbChecked(['shell', 'am', 'force-stop', applicationId], 'Could not terminate target app after seed phase')
  await waitForAppProcessExit()
  console.log('[lifecycle-test] Confirmed target application process was terminated.')

  runAdbChecked(['shell', 'run-as', applicationId, 'rm', '-f', lifecycleResultPath], 'Could not clear seed result file')
  startLifecycleActivity('verify')
  const recovered = await waitForLifecycleResult('verify')
  if (!recovered.ok) throw new Error('Process-death recovery phase failed: ' + JSON.stringify(recovered))
  const recoveredPid = readAppPid()
  if (!recoveredPid) throw new Error('Recovery Activity completed without a live target application process')
  console.log('[lifecycle-test] Recovered archive after a fresh application process PID ' + recoveredPid + ': ' + JSON.stringify(recovered))

  runAdbChecked(['shell', 'am', 'force-stop', applicationId], 'Could not stop target app after recovery phase')
  await waitForAppProcessExit()
  runAdbChecked(['shell', 'run-as', applicationId, 'rm', '-f', lifecycleResultPath], 'Could not clear recovery result file')
}

const gradle = spawn('./gradlew', [
  ':app:connectedUniversalDebugAndroidTest',
  '-x', 'rustBuildUniversalDebug',
  '--no-daemon',
], { cwd: androidDirectory, stdio: 'inherit' })

const childState = { exited: false }
const childDone = new Promise(resolve => {
  gradle.once('close', (code, signal) => {
    childState.exited = true
    resolve({ code, signal })
  })
  gradle.once('error', error => {
    childState.exited = true
    resolve({ code: 1, signal: null, error })
  })
})

const probeDone = probeQuotaOverride(childState)
const result = await childDone
const quotaSession = await probeDone
if (quotaSession && quotaSession.readyState === WebSocket.OPEN) {
  quotaSession.close()
  console.log('[quota-test] Closed CDP session after Android instrumentation completed.')
}
adb(['forward', '--remove', 'tcp:' + forwardedPort])
if (result.error) {
  console.error(result.error)
  process.exitCode = 1
} else if (result.signal) {
  console.error('Android instrumentation Gradle process terminated by signal ' + result.signal)
  process.exitCode = 1
} else {
  process.exitCode = result.code ?? 1
  if (process.exitCode === 0) {
    try {
      await runProcessDeathRecoveryTest()
    } catch (error) {
      console.error('[lifecycle-test] ' + String(error))
      const stop = adb(['shell', 'am', 'force-stop', applicationId])
      if (stop.status === 0) await waitForAppProcessExit().catch(() => {})
      adb(['shell', 'run-as', applicationId, 'rm', '-f', lifecycleResultPath])
      process.exitCode = 1
    }
  }
}
