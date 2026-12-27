import assert from 'node:assert/strict'
import test from 'node:test'
import {
  PM3_ESOFT,
  classifyRfidSearchResult,
  containsIso14443A,
  containsIso14443ABasicInfo,
  createReaderSimulationCommand,
  countSyntheticReaderApduExchanges,
  formatSyntheticUid,
  requestReaderSimulationStop,
} from '../src/services/rfidScenarios.ts'

test('HF search treats the pinned Iceman no-supported-tag result as a normal miss', () => {
  assert.equal(classifyRfidSearchResult('hf', {
    status: PM3_ESOFT,
    output: '[!] No known/supported 13.56 MHz tags found',
  }), 'not-found')
})

test('LF search treats both upstream no-tag summaries as normal misses', () => {
  assert.equal(classifyRfidSearchResult('lf', {
    status: PM3_ESOFT,
    output: '[!] No known 125/134 kHz tags found!',
  }), 'not-found')
  assert.equal(classifyRfidSearchResult('lf', {
    status: PM3_ESOFT,
    output: '[!] No known LF tags found!',
  }), 'not-found')
})

test('unexpected soft errors and transport failures are not mislabeled as no-tag results', () => {
  assert.equal(classifyRfidSearchResult('hf', { status: PM3_ESOFT, output: 'device disconnected' }), 'error')
  assert.equal(classifyRfidSearchResult('lf', { status: -1, output: 'USB transport error' }), 'error')
})

test('successful search result is classified as a found tag', () => {
  assert.equal(classifyRfidSearchResult('hf', { status: 0, output: 'Valid ISO 14443-A tag found' }), 'found')
})

test('ISO14443-A detection accepts upstream search output', () => {
  assert.equal(containsIso14443A('[+] Valid ISO 14443-A tag found'), true)
  assert.equal(containsIso14443A('No known/supported 13.56 MHz tags found'), false)
})

test('synthetic UID formatting is exactly four bytes and uppercase hexadecimal', () => {
  assert.equal(formatSyntheticUid(Uint8Array.of(0x01, 0x0a, 0xff, 0x00)), '010AFF00')
  assert.throws(() => formatSyntheticUid(Uint8Array.of(1, 2, 3)), /4 bajty/)
})

test('reader simulation command accepts only an 8-character synthetic UID', () => {
  assert.equal(createReaderSimulationCommand('010AFF00'), 'script run hf_14a_simapdu -t 4 -u 010AFF00')
  assert.equal(createReaderSimulationCommand('010AFF00', 'apdu'), 'script run hf_14a_simapdu -t 4 -u 010AFF00')
  assert.equal(createReaderSimulationCommand('010AFF00', 'basic'), 'hf 14a sim -t 4 --uid 010AFF00')
  assert.throws(() => createReaderSimulationCommand('010AFF00', 'invalid'), /Neznámý režim/)
  assert.throws(() => createReaderSimulationCommand('A1B2C3D4; hf mf autopwn'), /8 hexadecimálních/)
  assert.throws(() => createReaderSimulationCommand('A1B2'), /8 hexadecimálních/)
})

test('synthetic UID generation produces exactly eight uppercase hexadecimal characters', async () => {
  const { createSyntheticUid } = await import('../src/services/rfidScenarios.ts')
  assert.match(createSyntheticUid(), /^[0-9A-F]{8}$/)
})

test('RFID scenarios reserve the command queue for their entire multi-command operation', async () => {
  const fs = await import('node:fs')
  const path = await import('node:path')
  const { fileURLToPath } = await import('node:url')
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
  const queueSource = fs.readFileSync(path.join(root, 'src/services/commandQueue.ts'), 'utf8')
  const viewSource = fs.readFileSync(path.join(root, 'src/views/MacrosView.vue'), 'utf8')
  assert.ok(queueSource.includes('runCommandSequenceExclusive'))
  assert.ok(queueSource.includes('activeLeases.add(lease)'))
  assert.ok(queueSource.includes('activeLeases.has(lease)'))
  assert.ok(viewSource.includes('runCommandSequenceExclusive'))
  assert.ok(viewSource.includes("runScenarioCommand('hf 14a info'"))
  assert.ok(viewSource.includes('countSyntheticReaderApduExchanges'))
  assert.ok(viewSource.includes('readerSimulationMode'))
  assert.ok(viewSource.includes('checkResources()'))
  assert.ok(viewSource.includes('!resources.installed || !resources.valid'))
  assert.ok(viewSource.includes('value="basic">Základní emulace'))
  assert.ok(viewSource.includes('value="apdu">Rozšířená APDU emulace'))
})

test('ISO14443-A follow-up requires UID, ATQA and SAK rather than trusting exit status alone', () => {
  assert.equal(containsIso14443ABasicInfo('UID: 04 11 22 33 ATQA: 00 04 SAK: 08'), true)
  assert.equal(containsIso14443ABasicInfo('UID: 04 11 22 33 ATQA: 00 04'), false)
  assert.equal(containsIso14443ABasicInfo('No tag selected'), false)
  assert.equal(containsIso14443ABasicInfo('\x1b[32mUID: 04 11 22 33 ATQA: 00 04 SAK: 08\x1b[0m'), true)
})


test('APDU parser counts only explicit request/response lines from the pinned simulator script', () => {
  assert.equal(countSyntheticReaderApduExchanges([
    'Press <Enter> or the pm3 button to stop',
    '>> 00A4040000   << 9000',
    '>> 80CA9F7F00   << 6D00',
    'Simulation ended, status 0',
  ].join('\n')), 2)
  assert.equal(countSyntheticReaderApduExchanges('Simulation ended, status 0'), 0)
})

test('RFID scenario UI uses functional names rather than chat-only A/B labels', async () => {
  const fs = await import('node:fs')
  const path = await import('node:path')
  const { fileURLToPath } = await import('node:url')
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
  const viewSource = fs.readFileSync(path.join(root, 'src/views/MacrosView.vue'), 'utf8')
  assert.ok(viewSource.includes('>Identifikovat HF/LF čip (read-only)</button>'))
  assert.ok(viewSource.includes('skutečné ukončení závisí na reakci nativního klienta'))
  assert.ok(viewSource.includes('15sekundová lhůta'))
  assert.ok(viewSource.includes('nejde o zaručený čas ukončení'))
  assert.ok(viewSource.includes('Po uplynutí 15 sekund byl odeslán požadavek na zastavení'))
  assert.ok(!viewSource.includes('15sekundový limit'))
  assert.ok(!viewSource.includes('Časový limit vypršel'))
  assert.ok(viewSource.includes('>Otestovat čtečku syntetickým HF tagem</button>'))
  assert.ok(!viewSource.includes('A – Prověřit možnost kopie'))
  assert.ok(!viewSource.includes('B – Otestovat čtečku'))
})


test('reader stop request is marked synchronously before native stdin delivery resolves', async () => {
  let requested = false
  let releaseSend
  const stop = requestReaderSimulationStop(
    () => new Promise((resolve) => { releaseSend = resolve }),
    () => { requested = true },
  )
  assert.equal(requested, true, 'stop intent must be visible before awaiting sendInput')
  releaseSend()
  await stop
})


test('RFID A/B workflows use the shared native stream and preserve complete diagnostic captures', async () => {
  const fs = await import('node:fs')
  const path = await import('node:path')
  const { fileURLToPath } = await import('node:url')
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
  const viewSource = fs.readFileSync(path.join(root, 'src/views/MacrosView.vue'), 'utf8')
  assert.match(viewSource, /runScenarioCommand\('hf search'/)
  assert.match(viewSource, /runScenarioCommand\('hf 14a info'/)
  assert.match(viewSource, /runScenarioCommand\('lf search'/)
  assert.match(viewSource, /executeStream\(command,[\s\S]*?lease,[\s\S]*?signal/)
  assert.match(viewSource, /sourceCommand: observation\.sourceCommand/)
  assert.match(viewSource, /rawOutput: observation\.rawOutput/)
  assert.match(viewSource, /location: captureLocation\.value\.trim\(\)/)
  assert.match(viewSource, /containsSensitiveRfidData: true/)
  assert.doesNotMatch(viewSource, /redactSensitiveCommand/)
  assert.doesNotMatch(viewSource, /redactSensitiveRfidEvidence/)
  assert.match(viewSource, /requestReaderSimulationStop/)
  assert.match(viewSource, /sendInput\('\\n'\)/)
  const workOrdersView = fs.readFileSync(path.join(root, 'src/views/WorkOrdersView.vue'), 'utf8')
  assert.match(workOrdersView, /Export protokolu/)
  assert.match(workOrdersView, /Import protokolu/)
  assert.match(workOrdersView, /Smazat polohu/)
})
