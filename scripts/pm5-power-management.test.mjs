import assert from 'node:assert/strict'
import test from 'node:test'
import { idleMinutesToSeconds, parsePm5AutoOffStatus } from '../src/services/pm5PowerManagement.ts'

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
