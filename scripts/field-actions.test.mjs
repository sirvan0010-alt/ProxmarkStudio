import assert from 'node:assert/strict'
import test from 'node:test'
import { FIELD_QUICK_ACTIONS, validateQuickActions } from '../src/stores/quickActions.ts'

test('PM5 field presets are valid unique one-line native commands', () => {
  const actions = validateQuickActions(FIELD_QUICK_ACTIONS.map((action, index) => ({ ...action, id: `field-${index}` })))
  assert.equal(actions.length, FIELD_QUICK_ACTIONS.length)
  assert.equal(new Set(actions.map((action) => action.command)).size, actions.length)
  for (const command of [
    'hw tune', 'lf tune --rgb', 'hf 14a reader -@',
    'lf em 410x watch', 'lf hid watch', 'lf io watch', 'lf awid watch',
    'pm5 bwm idle', 'pm5 bwm unplug', 'pm5 bwm powersave', 'pm5 bwm wifi status',
  ]) assert.ok(actions.some((action) => action.command === command), `Missing native field preset: ${command}`)
})

test('continuous field-reader and tuning presets require operator confirmation', () => {
  const continuous = FIELD_QUICK_ACTIONS.filter((action) =>
    action.command === 'lf tune --rgb' ||
    action.command === 'hf 14a reader -@' ||
    action.command.endsWith(' watch'),
  )
  assert.ok(continuous.length >= 6)
  assert.ok(continuous.every((action) => action.confirm))
})
