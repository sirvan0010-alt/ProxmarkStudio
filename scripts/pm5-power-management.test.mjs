import assert from 'node:assert/strict'
import test from 'node:test'
import { idleMinutesToSeconds, parsePm5AutoOffStatus, parsePm5PowerSaveStatus, readPm5PowerStatusSequence } from '../src/services/pm5PowerParser.ts'
import { restorePm5FirmwareDefaultsSequence } from '../src/services/pm5PowerDefaults.ts'
import { updatePm5IdleTimeoutSequence } from '../src/services/pm5PowerParser.ts'

const complete = [
  '[=] --- BWM auto power-off ----------------',
  '[+] Auto power-off...... on',
  '[=] Idle timeout........ 300 s on battery, idle now 12 s',
  '[=] Unplug power-off.... on, armed',
  '[=] Stored on module.... yes',
].join('\n')

test('parses complete upstream BWM auto-off status, including persisted state', () => {
  assert.deepEqual(parsePm5AutoOffStatus(complete), {
    support: 'complete',
    enabled: true,
    idleSeconds: 300,
    unplugEnabled: true,
    persisted: true,
    raw: complete,
  })
})

test('parses disabled idle timeout and disabled unplug independently', () => {
  const output = complete
    .replace('Idle timeout........ 300 s on battery, idle now 12 s', 'Idle timeout........ off')
    .replace('Unplug power-off.... on, armed', 'Unplug power-off.... off')
    .replace('Stored on module.... yes', 'Stored on module.... no')
  const parsed = parsePm5AutoOffStatus(output)
  assert.equal(parsed.support, 'complete')
  assert.equal(parsed.enabled, true)
  assert.equal(parsed.idleSeconds, 0)
  assert.equal(parsed.unplugEnabled, false)
  assert.equal(parsed.persisted, false)
})

test('identifies legacy partial status without inventing missing fields', () => {
  const parsed = parsePm5AutoOffStatus([
    '[=] --- BWM auto power-off ----------------',
    '[+] Auto power-off...... on',
  ].join('\n'))
  assert.equal(parsed.support, 'partial')
  assert.equal(parsed.enabled, true)
  assert.equal(parsed.idleSeconds, null)
  assert.equal(parsed.unplugEnabled, null)
  assert.equal(parsed.persisted, null)
})

test('distinguishes unsupported command from unrecognised output', () => {
  assert.equal(parsePm5AutoOffStatus('[!] unknown command: pm5 bwm idle').support, 'unsupported')
  assert.equal(parsePm5AutoOffStatus('some unrelated output').support, 'unknown')
})

test('parses ANSI-coloured upstream output', () => {
  const parsed = parsePm5AutoOffStatus(complete.replace('on, armed', '\u001b[32mon, armed\u001b[0m'))
  assert.equal(parsed.support, 'complete')
  assert.equal(parsed.unplugEnabled, true)
})

test('converts only whole minute values within firmware limits', () => {
  assert.equal(idleMinutesToSeconds(1), 60)
  assert.equal(idleMinutesToSeconds(300), 18_000)
  assert.equal(idleMinutesToSeconds(10_080), 604_800)
  for (const value of [0, -1, 1.5, 10_081, Number.NaN]) {
    assert.throws(() => idleMinutesToSeconds(value), RangeError)
  }
})


const defaults = {
  support: 'complete',
  enabled: true,
  idleSeconds: 0,
  unplugEnabled: true,
  persisted: true,
  raw: 'firmware status',
}
const status = (overrides = {}) => ({ ...defaults, ...overrides })

test('restores firmware defaults with both writes in order and verifies persisted state', async () => {
  const calls = []
  const result = await restorePm5FirmwareDefaultsSequence({
    readStatus: async () => status(),
    execute: async (command) => { calls.push(command) },
  })
  assert.deepEqual(calls, ['pm5 bwm unplug --on', 'pm5 bwm idle --off'])
  assert.equal(result.status, 'applied')
  assert.equal(result.after.persisted, true)
})

test('blocks before writes when preflight status is incomplete', async () => {
  const calls = []
  const result = await restorePm5FirmwareDefaultsSequence({
    readStatus: async () => status({ support: 'partial', unplugEnabled: null }),
    execute: async (command) => { calls.push(command) },
  })
  assert.equal(result.status, 'blocked')
  assert.deepEqual(calls, [])
})

test('attempts idle-off after unplug error and trusts final read-back', async () => {
  const calls = []
  let reads = 0
  const result = await restorePm5FirmwareDefaultsSequence({
    readStatus: async () => (++reads === 1 ? status({ unplugEnabled: false }) : status()),
    execute: async (command) => {
      calls.push(command)
      if (command === 'pm5 bwm unplug --on') throw new Error('timeout after send')
    },
  })
  assert.deepEqual(calls, ['pm5 bwm unplug --on', 'pm5 bwm idle --off'])
  assert.equal(result.status, 'applied')
  assert.match(result.errors[0], /timeout after send/)
})

test('reports partial state when idle-off fails and read-back confirms only unplug', async () => {
  let reads = 0
  const result = await restorePm5FirmwareDefaultsSequence({
    readStatus: async () => (++reads === 1
      ? status({ idleSeconds: 120, unplugEnabled: false })
      : status({ idleSeconds: 120 })),
    execute: async (command) => {
      if (command === 'pm5 bwm idle --off') throw new Error('rejected')
    },
  })
  assert.equal(result.status, 'partial')
  assert.equal(result.after.unplugEnabled, true)
  assert.equal(result.after.idleSeconds, 120)
})

test('reports runtime defaults separately when firmware says they are not persisted', async () => {
  const result = await restorePm5FirmwareDefaultsSequence({
    readStatus: async () => status({ persisted: false }),
    execute: async () => {},
  })
  assert.equal(result.status, 'applied-not-persisted')
})

test('reports unverified when read-back fails after writes', async () => {
  let reads = 0
  const result = await restorePm5FirmwareDefaultsSequence({
    readStatus: async () => {
      if (++reads === 2) throw new Error('device disconnected')
      return status({ idleSeconds: 300 })
    },
    execute: async () => {},
  })
  assert.equal(result.status, 'unverified')
  assert.equal(result.after, null)
})

test('blocks when preflight read fails and sends no writes', async () => {
  const calls = []
  const result = await restorePm5FirmwareDefaultsSequence({
    readStatus: async () => { throw new Error('status unavailable') },
    execute: async (command) => { calls.push(command) },
  })
  assert.equal(result.status, 'blocked')
  assert.deepEqual(calls, [])
})

test('reports verification failure when read-back matches none of the target fields', async () => {
  let reads = 0
  const result = await restorePm5FirmwareDefaultsSequence({
    readStatus: async () => (++reads === 1
      ? status({ idleSeconds: 300, unplugEnabled: false })
      : status({ enabled: false, idleSeconds: 300, unplugEnabled: false })),
    execute: async () => {},
  })
  assert.equal(result.status, 'verification-failed')
})


test('parses the upstream BWM Power Save status line', () => {
  assert.equal(parsePm5PowerSaveStatus('[+] Power save.......... on'), 'on')
  assert.equal(parsePm5PowerSaveStatus('[+] Power save.......... off'), 'off')
  assert.equal(parsePm5PowerSaveStatus(String.fromCharCode(27) + '[32m[+] Power save.......... on' + String.fromCharCode(27) + '[0m'), 'on')
})

test('distinguishes unsupported Power Save from unknown and failed commands', () => {
  assert.equal(parsePm5PowerSaveStatus('[!] unknown command: pm5 bwm powersave', 1), 'unsupported')
  assert.equal(parsePm5PowerSaveStatus('[!] firmware built without BWM link support', 1), 'unsupported')
  assert.equal(parsePm5PowerSaveStatus('[!] command timeout', 1), 'unknown')
  assert.equal(parsePm5PowerSaveStatus('unrelated output'), 'unknown')
  assert.equal(parsePm5PowerSaveStatus('[+] Power save.......... on', 1), 'unknown')
})

test('preserves auto-off result when optional Power Save read fails', async () => {
  const calls = []
  const result = await readPm5PowerStatusSequence(
    async () => { calls.push('auto-off'); return status({ idleSeconds: 300 }) },
    async () => { calls.push('power-save'); throw new Error('BWM timeout') },
  )
  assert.deepEqual(calls, ['auto-off', 'power-save'])
  assert.equal(result.autoOff.idleSeconds, 300)
  assert.equal(result.powerSave, 'unknown')
})

test('does not continue when required auto-off read fails', async () => {
  let powerSaveCalled = false
  await assert.rejects(() => readPm5PowerStatusSequence(
    async () => { throw new Error('PM5 disconnected') },
    async () => { powerSaveCalled = true; return 'on' },
  ), /PM5 disconnected/)
  assert.equal(powerSaveCalled, false)
})


test('attempts USB-unplug preservation and read-back after timeout acknowledgement fails', async () => {
  const calls = []
  let reads = 0
  const result = await updatePm5IdleTimeoutSequence(
    status({ idleSeconds: 300, unplugEnabled: true }), 900,
    async () => { reads += 1; return status({ idleSeconds: 900, unplugEnabled: true }) },
    async (command) => { calls.push(command); if (command === 'pm5 bwm idle -t 900') throw new Error('timeout after send') },
  )
  assert.deepEqual(calls, ['pm5 bwm idle -t 900', 'pm5 bwm unplug --on'])
  assert.equal(reads, 1)
  assert.equal(result.status, 'applied')
  assert.equal(result.after?.idleSeconds, 900)
  assert.match(result.writeErrors?.[0] ?? '', /timeout after send/)
  assert.match(result.message, /read-back confirms/i)
})

test('reads back after USB-unplug restoration fails and reports the observed partial state', async () => {
  let reads = 0
  const result = await updatePm5IdleTimeoutSequence(
    status({ idleSeconds: 300, unplugEnabled: true }), 900,
    async () => { reads += 1; return status({ idleSeconds: 900, unplugEnabled: false }) },
    async (command) => { if (command === 'pm5 bwm unplug --on') throw new Error('unplug command rejected') },
  )
  assert.equal(reads, 1)
  assert.equal(result.status, 'verification-failed')
  assert.equal(result.after?.idleSeconds, 900)
  assert.equal(result.after?.unplugEnabled, false)
  assert.match(result.writeErrors?.[0] ?? '', /unplug command rejected/)
})

test('reports unverified when timeout read-back fails after both writes', async () => {
  const calls = []
  const result = await updatePm5IdleTimeoutSequence(
    status({ idleSeconds: 300 }), 900,
    async () => { throw new Error('device disconnected') },
    async (command) => { calls.push(command) },
  )
  assert.deepEqual(calls, ['pm5 bwm idle -t 900', 'pm5 bwm unplug --on'])
  assert.equal(result.status, 'verification-failed')
  assert.equal(result.after, null)
  assert.match(result.writeErrors?.join(' ') ?? '', /Read-back failed: device disconnected/)
})
