import test from 'node:test'
import assert from 'node:assert/strict'
import { NativeSessionOwnership } from '../src/services/nativeSessionOwnership.ts'

function deferred() { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no }); return { promise, resolve, reject } }
function harness() {
  const gate = new NativeSessionOwnership(), events = []
  let failures = 0
  const disconnect = async (wait) => { events.push('disconnect:' + wait); if (failures) { failures -= 1; throw new Error('native disconnect failed') } }
  return { gate, events, disconnect, fail: () => { failures += 1 } }
}

test('stale generation cannot claim the native client', async () => {
  const { gate, events, disconnect } = harness(); gate.invalidate(2)
  await assert.rejects(gate.connect(1, async () => { events.push('old connect'); return { open: true } }, disconnect, s => s.open), /superseded/)
  assert.deepEqual(events, []); assert.equal(gate.ownerGeneration, null)
})

test('failed disconnect retains owner and blocks a new transport connect until retry succeeds', async () => {
  const { gate, events, disconnect, fail } = harness()
  await gate.connect(1, async () => ({ open: true }), disconnect, s => s.open); fail()
  await assert.rejects(gate.connect(2, async () => { events.push('new connect'); return { open: true } }, disconnect, s => s.open), /native disconnect failed/)
  assert.equal(gate.ownerGeneration, 1); assert.equal(events.includes('new connect'), false)
  await gate.connect(3, async () => { events.push('retry connect'); return { open: true } }, disconnect, s => s.open)
  assert.equal(gate.ownerGeneration, 3); assert.ok(events.indexOf('disconnect:false') < events.indexOf('retry connect'))
})

test('late native connect settles and is disconnected before a newer connect starts', async () => {
  const { gate, events, disconnect } = harness(), pending = deferred()
  const first = gate.connect(1, () => { events.push('first connect'); return pending.promise }, disconnect, s => s.open)
  await Promise.resolve(); gate.invalidate(2)
  const second = gate.connect(2, async () => { events.push('second connect'); return { open: true } }, disconnect, s => s.open)
  pending.resolve({ open: true }); await assert.rejects(first, /superseded/); await second
  assert.ok(events.indexOf('disconnect:false') < events.indexOf('second connect')); assert.equal(gate.ownerGeneration, 2)
})

test('caller timeout does not release ownership; late native success is cleaned before reconnect', async () => {
  const { gate, events, disconnect } = harness(), pending = deferred()
  const nativeConnect = gate.connect(1, () => { events.push('late native connect'); return pending.promise }, disconnect, s => s.open)
  await Promise.resolve()
  const callerWait = Promise.race([
    nativeConnect,
    new Promise((_, reject) => setTimeout(() => reject(new Error('caller timeout')), 5)),
  ])
  await assert.rejects(callerWait, /caller timeout/)
  assert.equal(gate.ownerGeneration, 1)
  gate.invalidate(2)
  const next = gate.connect(2, async () => { events.push('next transport connect'); return { open: true } }, disconnect, s => s.open)
  pending.resolve({ open: true })
  await assert.rejects(nativeConnect, /superseded/)
  await next
  assert.ok(events.indexOf('disconnect:false') < events.indexOf('next transport connect'))
  assert.equal(gate.ownerGeneration, 2)
})

test('delayed loss callback cannot disconnect a newer owner', async () => {
  const { gate, events, disconnect } = harness()
  await gate.connect(1, async () => ({ open: true }), disconnect, s => s.open)
  await gate.connect(2, async () => ({ open: true }), disconnect, s => s.open)
  const count = events.length; assert.equal(await gate.releaseIfOwned(1, disconnect), false)
  assert.equal(events.length, count); assert.equal(gate.ownerGeneration, 2)
})

test('startup adoption and repeated connect/disconnect cycles leave no stale owner', async () => {
  const { gate, disconnect } = harness(); assert.equal(gate.adopt(0), true)
  assert.equal(await gate.releaseIfOwned(0, disconnect, true), true)
  for (let gen = 1; gen <= 5; gen++) {
    await gate.connect(gen, async () => ({ open: true }), disconnect, s => s.open)
    assert.equal(gate.ownerGeneration, gen)
    assert.equal(await gate.releaseIfOwned(gen, disconnect), true)
    assert.equal(gate.ownerGeneration, null)
  }
})

test('failed release does not clear native owner', async () => {
  const { gate, disconnect, fail } = harness()
  await gate.connect(7, async () => ({ open: true }), disconnect, s => s.open); fail()
  await assert.rejects(gate.releaseIfOwned(7, disconnect), /native disconnect failed/)
  assert.equal(gate.ownerGeneration, 7)
})
