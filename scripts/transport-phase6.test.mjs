import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const source = fs.readFileSync(
  path.join(root, 'plugins/tauri-plugin-transport/android/src/main/kotlin/app/tauri/transport/TransportPlugin.kt'),
  'utf8',
)
const connectionSource = fs.readFileSync(path.join(root, 'src/stores/connection.ts'), 'utf8')
const tcpSource = fs.readFileSync(path.join(root, 'src/utils/tcp.ts'), 'utf8')
const queueSource = fs.readFileSync(path.join(root, 'src/services/commandQueue.ts'), 'utf8')
const pm3Source = fs.readFileSync(path.join(root, 'src/services/pm3.ts'), 'utf8')
const pluginOverlaySource = fs.readFileSync(path.join(root, 'scripts/patch-proxmark-plugin.mjs'), 'utf8')

test('USB writes loop until every byte is transferred or reject', () => {
  const write = source.slice(source.indexOf('fun write(invoke: Invoke)'), source.indexOf('fun startConnectionForeground'))
  assert.match(write, /while \(offset < bytes\.size\)/)
  assert.match(write, /if \(written <= 0\)/)
  assert.match(write, /offset \+= written/)
})

test('USB CDC control transfers validate exact line coding and error status', () => {
  assert.match(source, /lineCodingResult != lineCoding\.size/)
  assert.match(source, /controlLineResult < 0/)
})

test('USB reader rechecks its generation after the blocking read before emitting data', () => {
  const start = source.indexOf('val reader = Thread {')
  const end = source.indexOf('\n    private fun isLikelySpp', start)
  assert.notEqual(start, -1, 'USB reader thread must exist')
  assert.notEqual(end, -1, 'USB reader method boundary must exist')
  const reader = source.slice(start, end)
  assert.match(reader, /bulkTransfer\([\s\S]*?synchronized\(sessionLock\)[\s\S]*?if \(isCurrentSession\(generation\)\)[\s\S]*?emitData/)
  assert.match(reader, /synchronized\(sessionLock\)[\s\S]*?if \(isCurrentSession\(generation\)\) emitDisconnect\(\)/)
})

test('SPP reader rechecks its generation after the blocking read before emitting data', () => {
  const start = source.indexOf('val reader = Thread {', source.indexOf('fun openSpp'))
  const end = source.indexOf('val activated = synchronized(sessionLock)', start)
  const reader = source.slice(start, end)
  assert.match(reader, /inputStream\.read\(buffer\)[\s\S]*?synchronized\(sessionLock\)[\s\S]*?if \(isCurrentSession\(generation\)\)[\s\S]*?emitData/)
  assert.match(reader, /synchronized\(sessionLock\)[\s\S]*?if \(isCurrentSession\(generation\)\) emitDisconnect\(\)/)
})

test('USB permission requests remain single-flight across USB and SPP opens', () => {
  assert.match(source, /permissionInProgress = true/)
  assert.match(source, /pendingInvoke != null \|\| permissionInProgress/)
  assert.match(source, /A USB permission request is pending; wait for it to finish before opening SPP/)
})

test('closing the transport explicitly rejects a pending USB permission invoke', () => {
  const start = source.indexOf('private fun closeAll()')
  const end = source.indexOf('private fun closeAllLocked()', start)
  const close = source.slice(start, end)
  assert.match(close, /pendingInvoke = null/)
  assert.match(close, /pending\?\.reject\(/)
})


test('manual disconnect drains the frontend queue; transport-loss bypass still requires native serialization', () => {
  const disconnect = pm3Source.slice(
    pm3Source.indexOf('export async function disconnect'),
    pm3Source.indexOf('async function executeUnlocked'),
  )
  assert.match(disconnect, /if \(options\.waitForIdle === false\) return closeSession\(\)/)
  assert.match(disconnect, /runAfterCommandQueueIdle\(closeSession/)
  assert.match(pluginOverlaySource, /Native disconnect is not serialized with command execution/)
  assert.match(pluginOverlaySource, /Streaming execution is not serialized with native disconnect/)

  const queueDisconnect = queueSource.slice(queueSource.indexOf('export async function runAfterCommandQueueIdle'))
  assert.match(queueDisconnect, /acceptingCommands = false/)
  assert.match(queueDisconnect, /await waitForCommandIdle\(timeoutMs\)/)
  assert.match(queueDisconnect, /if \(!idle\) throw/)
  assert.match(queueDisconnect, /finally \{[\s\S]*acceptingCommands = true/)
  assert.match(queueSource, /pending === 0 && activeAutomations === 0/)
})

test('USB and SPP loss closes Android transport before generation-gated native cleanup', () => {
  const start = connectionSource.indexOf('async function handleDeviceLost(')
  const end = connectionSource.indexOf('const isConnected = computed', start)
  assert.notEqual(start, -1)
  assert.notEqual(end, -1)
  const handler = connectionSource.slice(start, end)
  assert.ok(handler.indexOf('nativeTransport.close()') < handler.indexOf('nativeSession.releaseIfOwned(lostGeneration, disconnectNative, false)'))
  assert.match(handler, /withTimeout\(nativeSession\.releaseIfOwned\(lostGeneration, disconnectNative, false\), 3000/)
})

test('Android transport-loss callbacks and cleanup are bound to their connection generation', () => {
  const lossStart = connectionSource.indexOf('async function handleDeviceLost(')
  const lossEnd = connectionSource.indexOf('const isConnected = computed', lossStart)
  const lossHandler = connectionSource.slice(lossStart, lossEnd)
  assert.match(lossHandler, /expectedGeneration = connectionGeneration/)
  assert.match(lossHandler, /if \(expectedGeneration !== connectionGeneration\) return/)

  for (const [name, next] of [
    ['connectUsb', 'connectSpp'],
    ['connectSpp', 'connectTcp'],
  ]) {
    const start = connectionSource.indexOf(`async function ${name}(`)
    const end = connectionSource.indexOf(`async function ${next}(`, start)
    const handler = connectionSource.slice(start, end)
    assert.match(handler, /let openedAndroidTransport: AndroidTransport \| null = null/)
    assert.match(handler, /handleDeviceLost\(attempt\)/)
    assert.match(handler, /if \(androidTransport === openedAndroidTransport\) androidTransport = null/)
    assert.doesNotMatch(handler, /if \(isConnected\.value\) await disconnect\(\)/)
  }
})

test('USB/SPP presence polling cannot apply a stale enumeration to a newer session', () => {
  const start = connectionSource.indexOf('async function checkDevicePresence()')
  const end = connectionSource.indexOf('function startDeviceWatch()', start)
  const handler = connectionSource.slice(start, end)
  assert.match(handler, /const checkGeneration = connectionGeneration/)
  assert.match(handler, /const checkTransport = transport\.value/)
  assert.ok(handler.indexOf('await listSerialPorts()') < handler.indexOf('if (checkGeneration !== connectionGeneration || checkTransport !== transport.value) return'))
  assert.match(handler, /handleDeviceLost\(checkGeneration\)/)
})

test('failed automatic reconnect retries only while its own attempt still owns the generation', () => {
  const start = connectionSource.indexOf('function scheduleAutoReconnect(')
  const end = connectionSource.indexOf('async function checkDevicePresence()', start)
  const handler = connectionSource.slice(start, end)
  assert.match(handler, /const reconnectGeneration = generation \+ 1/)
  assert.match(handler, /if \(connectionGeneration === reconnectGeneration\)\s*\{\s*scheduleAutoReconnect\(lostTransport, reconnectGeneration\)/)
})

test('BLE and TCP loss handlers do not schedule stale reconnects after a newer attempt', () => {
  for (const [name, next] of [
    ['handleBleDisconnect', 'handleTcpDisconnect'],
    ['handleTcpDisconnect', 'disconnect'],
  ]) {
    const start = connectionSource.indexOf(`async function ${name}(`)
    const end = connectionSource.indexOf(`async function ${next}(`, start)
    const handler = connectionSource.slice(start, end)
    assert.match(handler, /const cleanupGeneration = \+\+connectionGeneration/)
    assert.match(handler, /if \(connectionGeneration !== cleanupGeneration\) return/)
    assert.ok(handler.lastIndexOf('connectionGeneration !== cleanupGeneration') < handler.indexOf('scheduleAutoReconnect'))
  }
  const lossStart = connectionSource.indexOf('async function handleDeviceLost(')
  const lossEnd = connectionSource.indexOf('const isConnected = computed', lossStart)
  assert.match(connectionSource.slice(lossStart, lossEnd), /if \(lostGeneration === connectionGeneration\)/)
})

test('BLE coordinator releases only the native owner generation it adopted', () => {
  const start = connectionSource.indexOf('const bleSessions = new BleSessionCoordinator')
  const end = connectionSource.indexOf('const isConnected = computed', start)
  const coordinator = connectionSource.slice(start, end)
  assert.match(connectionSource, /let bleNativeOwnerGeneration: number \| null = null/)
  assert.match(coordinator, /const ownerGeneration = connectionGeneration/)
  assert.match(coordinator, /nativeSession\.releaseIfOwned\(ownerGeneration, disconnectNative, waitForIdle\)/)
  assert.doesNotMatch(coordinator, /nativeSession\.releaseCurrent/)
})

test('superseded BLE store attempts do not enqueue a second coordinator disconnect', () => {
  const start = connectionSource.indexOf('async function connectBle(')
  const end = connectionSource.indexOf('async function handleBleDisconnect', start)
  const handler = connectionSource.slice(start, end)
  assert.match(handler, /if \(attempt !== connectionGeneration \|\| intentionalDisconnect\)/)
  assert.doesNotMatch(handler, /await bleSessions\.disconnect\(false\)/)
})

test('timed-out non-BLE connect reserves a future gate generation without releasing the native queue', () => {
  const start = connectionSource.indexOf('async function openSession(')
  const end = connectionSource.indexOf('async function connectUsb(', start)
  const handler = connectionSource.slice(start, end)
  assert.match(handler, /nativeSession\.invalidate\(expectedGeneration \+ 1\)/)
  assert.doesNotMatch(handler, /connectionGeneration \+= 1/)
})

test('BLE loss waits for serialized native close before bridge cleanup and auto-reconnect', () => {
  const start = connectionSource.indexOf('async function handleBleDisconnect')
  const end = connectionSource.indexOf('async function handleTcpDisconnect', start)
  const handler = connectionSource.slice(start, end)
  const closeClient = handler.indexOf('bleSessions.disconnect(false)')
  const reconnect = handler.indexOf('scheduleAutoReconnect')
  assert.ok(closeClient >= 0 && closeClient < reconnect)
  const coordinator = fs.readFileSync(path.join(root, 'src/services/bleSessionCoordinator.ts'), 'utf8')
  assert.match(coordinator, /await this\.options\.disconnectClient\(waitForIdle\)/)
  assert.match(coordinator, /await active\.close\(\)/)
})

test('TCP loss waits for serialized native close before scheduling reconnect', () => {
  const start = connectionSource.indexOf('async function handleTcpDisconnect')
  const end = connectionSource.indexOf('async function disconnect(', start)
  const handler = connectionSource.slice(start, end)
  const closeClient = handler.indexOf('nativeSession.releaseIfOwned(expectedGeneration, disconnectNative, false)')
  const reconnect = handler.indexOf('scheduleAutoReconnect')
  assert.ok(closeClient >= 0 && closeClient < reconnect)
})

test('intentional disconnect uses the queue-draining path rather than bypassing it', () => {
  const start = connectionSource.indexOf('async function disconnect(')
  const end = connectionSource.indexOf('async function reconnect(', start)
  const handler = connectionSource.slice(start, end)
  assert.match(handler, /await bleSessions\.disconnect\(true\)/)
  assert.match(handler, /releaseIfOwned\(disconnectedOwnerGeneration, disconnectNative, true\)/)
  assert.doesNotMatch(handler, /pm3\.disconnect\(/)
  assert.doesNotMatch(handler, /waitForIdle: false/)
})


test('startup never infers BLE ownership from an existing loopback TCP endpoint', () => {
  const start = connectionSource.indexOf('async function init()')
  const end = connectionSource.indexOf('function handleAppVisibility', start)
  assert.notEqual(start, -1)
  assert.notEqual(end, -1)
  const init = connectionSource.slice(start, end)
  assert.match(init, /info\.port\.startsWith\('tcp:'\) \? 'tcp' : 'usb'/)
  assert.doesNotMatch(init, /loopback\s*\?\s*'ble'/)
  assert.match(init, /endpoint && !isLoopbackTcpEndpoint\(info\.port\)/)
  assert.match(init, /else\s*\{\s*lastTcp\.value = null\s*\}/)
  assert.match(connectionSource, /isLoopbackTcpEndpoint,/)
  assert.match(tcpSource, /host === 'localhost' \|\| host === '::1' \|\| host\.startsWith\('127\.'\)/)
})

test('session refresh ignores a delayed status response from an older connection generation', () => {
  const start = connectionSource.indexOf('async function refreshSession()')
  const end = connectionSource.indexOf('async function refreshPorts()', start)
  assert.notEqual(start, -1)
  assert.notEqual(end, -1)
  const refresh = connectionSource.slice(start, end)
  assert.match(refresh, /const generation = connectionGeneration/)
  assert.match(refresh, /const info = await pm3\.status\(\)[\s\S]*?generation !== connectionGeneration\) return null/)
  assert.match(refresh, /handleBleDisconnect\(generation\)/)
  assert.match(refresh, /handleTcpDisconnect\(generation\)/)
})

test('device identification results cannot overwrite a newer connection generation', () => {
  const start = connectionSource.indexOf('async function probeDevice()')
  const end = connectionSource.indexOf('async function refreshBattery(', start)
  assert.notEqual(start, -1)
  assert.notEqual(end, -1)
  const probe = connectionSource.slice(start, end)
  assert.match(probe, /const generation = connectionGeneration/)
  assert.match(probe, /generation !== connectionGeneration\) return/)
  assert.match(probe, /if \(generation === connectionGeneration\) probing\.value = false/)
})
