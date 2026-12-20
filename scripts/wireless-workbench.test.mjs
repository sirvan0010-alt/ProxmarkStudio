import test from 'node:test'
import assert from 'node:assert/strict'
import { runCommandExclusive, waitForCommandIdle, isCommandQueueBusy } from '../src/services/commandQueue.ts'
import {
  emptyWirelessLedger, addReader, addTestCredential, reserveNextCustomerBatch,
  completeCredentialAttempt, pendingCredentialAttempts, validateWirelessLedger,
} from '../src/services/wirelessTestLedger.ts'

test('command queue serializes operations and drains after a rejected task', async () => {
  const order = []
  const first = runCommandExclusive(async () => { order.push('first-start'); await new Promise(r => setTimeout(r, 10)); order.push('first-end') })
  const failed = runCommandExclusive(async () => { order.push('second'); throw new Error('expected') })
  const third = runCommandExclusive(async () => { order.push('third') })
  await Promise.all([first, failed.catch(() => undefined), third])
  assert.deepEqual(order, ['first-start', 'first-end', 'second', 'third'])
  assert.equal(isCommandQueueBusy(), false)
  assert.equal(await waitForCommandIdle(10), true)
})

test('customer-issued batch reserves unique, reader-scoped cards and excludes synthetic identities', () => {
  const ledger = emptyWirelessLedger()
  const reader = addReader(ledger, 'Vstup A')
  const customerCards = Array.from({length: 12}, (_, i) => addTestCredential(ledger, {label: `TEST-${i+1}`, technology: 'ISO14443-A', source: 'customer-issued'}))
  addTestCredential(ledger, {label: 'SIM-ONLY', technology: 'ISO14443-A', source: 'simulator-only'})
  const first = reserveNextCustomerBatch(ledger, reader.id, 10)
  assert.equal(first.length, 10)
  assert.equal(new Set(first.map(item => item.credentialId)).size, 10)
  const second = reserveNextCustomerBatch(ledger, reader.id, 10)
  assert.equal(second.length, 2)
  assert.ok(second.every(item => !first.some(prev => prev.credentialId === item.credentialId)))
  assert.equal(validateWirelessLedger(ledger), true)
  assert.equal(customerCards.length, 12)
})

test('planned customer tests remain resumable and completed identities are not re-queued for same reader', () => {
  const ledger = emptyWirelessLedger()
  const reader = addReader(ledger, 'Čtečka B')
  const card = addTestCredential(ledger, {label: 'Zákaznická karta 01', technology: 'LF 125 kHz', source: 'customer-issued'})
  const [planned] = reserveNextCustomerBatch(ledger, reader.id)
  assert.equal(pendingCredentialAttempts(ledger, reader.id).length, 1)
  completeCredentialAttempt(ledger, planned.id, 'denied')
  assert.equal(reserveNextCustomerBatch(ledger, reader.id).length, 0)
  assert.equal(ledger.attempts[0].credentialId, card.id)
})
