import test from 'node:test'
import assert from 'node:assert/strict'
import { withNativeCommandActivity } from '../src/services/nativeCommandInterrupt.ts'

test('queued macro command cancelled before native start never becomes active', async () => {
  const controller = new AbortController()
  let releaseQueue
  const queueGate = new Promise((resolve) => { releaseQueue = resolve })
  let active = false
  let started = false
  const pending = withNativeCommandActivity(async (onStarted) => {
    await queueGate
    if (controller.signal.aborted) throw new Error('cancelled before native start')
    started = true
    onStarted()
    return 'unexpected'
  }, (value) => { active = value })
  controller.abort()
  releaseQueue()
  await assert.rejects(pending, /cancelled before native start/)
  assert.equal(started, false)
  assert.equal(active, false)
})

test('native macro command is marked active only after start and cleared after completion', async () => {
  const states = []
  const result = await withNativeCommandActivity(async (onStarted) => {
    assert.deepEqual(states, [])
    onStarted()
    assert.deepEqual(states, [true])
    return 42
  }, (value) => { states.push(value) })
  assert.equal(result, 42)
  assert.deepEqual(states, [true, false])
})

test('native macro command activity is cleared when execution fails', async () => {
  const states = []
  await assert.rejects(withNativeCommandActivity(async (onStarted) => {
    onStarted()
    throw new Error('native execution failed')
  }, (value) => { states.push(value) }), /native execution failed/)
  assert.deepEqual(states, [true, false])
})
