import test from 'node:test'
import assert from 'node:assert/strict'
import { BleSessionCoordinator } from '../src/services/bleSessionCoordinator.ts'
import './native-session-ownership.test.mjs'

function deferred() {
  let resolve
  let reject
  const promise = new Promise((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}

function harness(overrides = {}) {
  const events = []
  let bridgeId = 0
  const coordinator = new BleSessionCoordinator({
    openBridge: async (device) => {
      events.push('open:' + device)
      const bridge = {
        id: ++bridgeId,
        close: async () => { events.push('close:' + bridge.id) },
      }
      return overrides.openBridge ? overrides.openBridge(device, bridge, events) : bridge
    },
    connectClient: async (bridge) => {
      events.push('connect:' + bridge.id)
      return overrides.connectClient ? overrides.connectClient(bridge, events) : { open: true, id: bridge.id }
    },
    disconnectClient: async () => {
      events.push('disconnect')
      if (overrides.disconnectClient) return overrides.disconnectClient(events)
    },
    isOpen: (session) => session.open,
    timeoutMs: overrides.timeoutMs ?? 1000,
  })
  return { coordinator, events }
}

test('concurrent BLE attempts serialize and close a stale bridge before the next open', async () => {
  const opening = deferred()
  const { coordinator, events } = harness({
    openBridge: async (_device, bridge) => bridge.id === 1 ? opening.promise : bridge,
  })
  const first = coordinator.connect('first', {})
  await Promise.resolve()
  const second = coordinator.connect('second', {})
  opening.resolve({ id: 1, close: async () => { events.push('close:1') } })
  await assert.rejects(first, /superseded/)
  const result = await second
  assert.equal(result.session.id, 2)
  assert.ok(events.indexOf('close:1') < events.indexOf('open:second'))
  assert.deepEqual(events.filter((event) => event.startsWith('connect:')), ['connect:2'])
})

test('disconnect during bridge open closes the late bridge without native connect', async () => {
  const opening = deferred()
  const { coordinator, events } = harness({
    openBridge: async (_device, bridge) => opening.promise.then(() => bridge),
  })
  const connecting = coordinator.connect('device', {})
  await Promise.resolve()
  const disconnecting = coordinator.disconnect()
  opening.resolve()
  await assert.rejects(connecting, /superseded/)
  await disconnecting
  assert.ok(events.includes('close:1'))
  assert.equal(events.some((event) => event.startsWith('connect:')), false)
  assert.equal(events.includes('disconnect'), false)
})

test('native timeout retains ownership until late success is disconnected', async () => {
  const native = deferred()
  const { coordinator, events } = harness({
    timeoutMs: 5,
    connectClient: () => native.promise,
  })
  const connecting = coordinator.connect('device', {})
  await new Promise((resolve) => setTimeout(resolve, 15))
  let settled = false
  void connecting.catch(() => { settled = true })
  await Promise.resolve()
  assert.equal(settled, false)
  native.resolve({ open: true, id: 1 })
  await assert.rejects(connecting, /Timed out/)
  assert.ok(events.indexOf('disconnect') < events.indexOf('close:1'))
})

test('superseded native success is cleaned before a newer native session starts', async () => {
  const native = deferred()
  let calls = 0
  const { coordinator, events } = harness({
    connectClient: async (bridge) => {
      calls += 1
      if (calls === 1) return native.promise
      events.push('connect-new:' + bridge.id)
      return { open: true, id: bridge.id }
    },
  })
  const first = coordinator.connect('first', {})
  await Promise.resolve()
  await Promise.resolve()
  const second = coordinator.connect('second', {})
  native.resolve({ open: true, id: 1 })
  await assert.rejects(first, /superseded/)
  const result = await second
  assert.equal(result.session.id, 2)
  assert.ok(events.indexOf('disconnect') < events.indexOf('connect-new:2'))
  assert.ok(events.indexOf('close:1') < events.indexOf('connect-new:2'))
})

test('intentional disconnect drains native session before closing its bridge', async () => {
  const { coordinator, events } = harness()
  await coordinator.connect('device', {})
  await coordinator.disconnect(true)
  assert.ok(events.indexOf('disconnect') < events.indexOf('close:1'))
})


test('failed bridge close retains ownership and retries before a new session', async () => {
  let closeAttempts = 0
  const { coordinator, events } = harness({
    openBridge: async (_device, bridge) => ({
      ...bridge,
      close: async () => {
        closeAttempts += 1
        events.push('close-attempt:' + closeAttempts)
        if (closeAttempts === 1) throw new Error('bridge close failed')
      },
    }),
  })
  await coordinator.connect('first', {})
  await assert.rejects(coordinator.disconnect(), /bridge close failed/)
  const next = await coordinator.connect('second', {})
  assert.equal(next.session.id, 2)
  assert.equal(closeAttempts, 2)
  assert.ok(events.indexOf('close-attempt:2') < events.indexOf('open:second'))
  assert.equal(events.filter((event) => event === 'disconnect').length, 1)
})

test('failed native disconnect retains ownership and retries before bridge close', async () => {
  let disconnectAttempts = 0
  const { coordinator, events } = harness({
    disconnectClient: async () => {
      disconnectAttempts += 1
      if (disconnectAttempts === 1) throw new Error('native disconnect failed')
    },
  })
  await coordinator.connect('first', {})
  await assert.rejects(coordinator.disconnect(), /native disconnect failed/)
  const next = await coordinator.connect('second', {})
  assert.equal(next.session.id, 2)
  assert.equal(disconnectAttempts, 2)
  assert.ok(events.indexOf('disconnect') < events.indexOf('close:1'))
  assert.ok(events.indexOf('close:1') < events.indexOf('open:second'))
})
