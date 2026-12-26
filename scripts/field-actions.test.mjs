import assert from 'node:assert/strict'
import test from 'node:test'
import { FIELD_QUICK_ACTIONS } from '../src/services/fieldQuickActions.ts'

test('PM5 field presets contain unique one-line native commands', () => {
  const commands = FIELD_QUICK_ACTIONS.map((action) => action.command)
  assert.equal(new Set(commands).size, commands.length)
  assert.ok(FIELD_QUICK_ACTIONS.every((action) => action.actionType === 'command' && action.command.trim() && !/[\r\n]/.test(action.command)))
  for (const command of [
    'hw tune', 'lf tune --rgb', 'hf 14a reader -@',
    'lf em 410x watch', 'lf hid watch', 'lf io watch', 'lf awid watch',
    'pm5 bwm idle', 'pm5 bwm unplug', 'pm5 bwm powersave', 'pm5 bwm wifi status',
  ]) assert.ok(commands.includes(command), `Missing native field preset: ${command}`)
})

test('continuous RF readers and RGB tuning require explicit operator confirmation', () => {
  const continuous = FIELD_QUICK_ACTIONS.filter((action) =>
    action.command === 'lf tune --rgb' ||
    action.command === 'hf 14a reader -@' ||
    action.command.endsWith(' watch'),
  )
  assert.equal(continuous.length, 6)
  assert.ok(continuous.every((action) => action.confirm))
})

test('BWM status presets are read-only and do not supply write options', () => {
  const bwm = FIELD_QUICK_ACTIONS.filter((action) => action.command.startsWith('pm5 bwm '))
  assert.equal(bwm.length, 4)
  assert.ok(bwm.every((action) => !/\s--(?:on|off|set|timeout|ssid|pwd)\b/.test(action.command)))
})
