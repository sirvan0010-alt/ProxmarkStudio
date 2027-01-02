/**
 * Backward-compatible bridge between persisted customer test credentials and
 * the RFID identity domain model. RunManifest P0 1.0.0 remains immutable:
 * identity evidence is exported as a versioned, hash-bound companion bundle.
 */
import { createRfidIdentity, validateRfidIdentityRecord, type RfidIdentityInput, type RfidIdentityRecord } from './rfidIdentityModel.ts'
import type { WirelessTestLedger } from './wirelessTestLedger'
import {
  canonicalizeManifestJson, computeRunManifestSha256, validateRunManifestP0, validateImportedRunManifestP0,
  type RunManifestP0,
} from './runManifestP0.ts'

export interface RfidIdentityEvidenceBundleV1 {
  schemaVersion: '1.0.0'
  manifestRunId: string
  manifestSha256: string
  identityRecords: RfidIdentityRecord[]
  credentialBindings: Array<{ credentialId: string; identityIds: string[] }>
  integrity: { sha256: string }
}
export interface RunManifestEvidenceExportV1 {
  schemaVersion: '1.0.0'
  manifest: RunManifestP0
  identityEvidence: RfidIdentityEvidenceBundleV1
}
export interface IdentityEvidenceImportResult {
  accepted: boolean
  canExecuteHardwareActions: false
  trustLevel: 'unverified'
  issues: string[]
  identityRecords?: RfidIdentityRecord[]
  credentialBindings?: Array<{ credentialId: string; identityIds: string[] }>
}
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isLedgerShape(value: unknown): value is WirelessTestLedger {
  if (!isRecord(value) || value.schemaVersion !== 1 ||
      !Array.isArray(value.readers) || !Array.isArray(value.credentials) || !Array.isArray(value.attempts)) return false
  const credentialIds = new Set<string>()
  const identityIds = new Set<string>()
  for (const credential of value.credentials) {
    if (!isRecord(credential) || typeof credential.id !== 'string' || !credential.id.trim() ||
        credentialIds.has(credential.id) ||
        (credential.rfidIdentities !== undefined && !Array.isArray(credential.rfidIdentities))) return false
    credentialIds.add(credential.id)
    for (const identity of (credential.rfidIdentities ?? []) as unknown[]) {
      if (!validateRfidIdentityRecord(identity) || identityIds.has(identity.id)) return false
      identityIds.add(identity.id)
    }
  }
  return true
}


async function digest(value: unknown): Promise<string> {
  const subtle = globalThis.crypto?.subtle
  if (!subtle) throw new Error('Web Crypto SHA-256 is unavailable in this runtime.')
  const bytes = new TextEncoder().encode(canonicalizeManifestJson(value))
  const hash = new Uint8Array(await subtle.digest('SHA-256', bytes))
  return Array.from(hash, (byte) => byte.toString(16).padStart(2, '0')).join('')
}
export function attachRfidIdentityToCredential(ledger: WirelessTestLedger, credentialId: string, identity: RfidIdentityRecord): void {
  if (!isLedgerShape(ledger)) throw new Error('Wireless evidence ledger is invalid.')
  if (!validateRfidIdentityRecord(identity)) throw new Error('RFID identity record is invalid.')
  const credential = ledger.credentials.find((item) => item.id === credentialId)
  if (!credential) throw new Error('Target test credential was not found.')
  const existingIdentities = collectLedgerRfidIdentities(ledger)
  const allIds = existingIdentities.map((item) => item.id)
  if (allIds.includes(identity.id)) throw new Error('RFID identity ID already exists in the evidence ledger.')
  const snapshot = JSON.parse(JSON.stringify(identity)) as RfidIdentityRecord
  credential.rfidIdentities = [...(credential.rfidIdentities ?? []), snapshot]
  if (!isLedgerShape(ledger)) {
    credential.rfidIdentities.pop()
    if (credential.rfidIdentities.length === 0) delete credential.rfidIdentities
    throw new Error('Adding RFID identity evidence would make the ledger invalid.')
  }
}
/** Create a typed identity from an explicit capture/operator input and attach it to the existing credential. */
export function createAndAttachRfidIdentityToCredential(
  ledger: WirelessTestLedger,
  credentialId: string,
  input: RfidIdentityInput,
): RfidIdentityRecord {
  const identity = createRfidIdentity(input)
  attachRfidIdentityToCredential(ledger, credentialId, identity)
  return identity
}
export function collectLedgerRfidIdentities(ledger: WirelessTestLedger): RfidIdentityRecord[] {
  if (!isLedgerShape(ledger)) throw new Error('Wireless evidence ledger is invalid.')
  const identities = ledger.credentials.flatMap((credential) => credential.rfidIdentities ?? [])
  if (identities.some((identity) => !validateRfidIdentityRecord(identity))) throw new Error('Wireless evidence ledger contains an identity with invalid or inconsistent validation metadata.')
  return identities
}
export async function createRfidIdentityEvidenceBundle(manifest: RunManifestP0, identityRecords: readonly RfidIdentityRecord[], credentialBindings: readonly { credentialId: string; identityIds: readonly string[] }[]): Promise<RfidIdentityEvidenceBundleV1> {
  const manifestIssues = validateRunManifestP0(manifest)
  if (manifestIssues.length) throw new Error('Cannot bind identity evidence to an invalid RunManifest: ' + manifestIssues.map((item) => item.path ?? item.code).join(', '))
  if (!/^[a-f0-9]{64}$/.test(manifest.integrity.manifestSha256)) throw new Error('RunManifest must be sealed before identity evidence is exported.')
  if (await computeRunManifestSha256(manifest) !== manifest.integrity.manifestSha256) throw new Error('RunManifest integrity hash does not match its content.')
  if (!Array.isArray(identityRecords) || identityRecords.length > 100_000 || identityRecords.some((record) => !validateRfidIdentityRecord(record))) {
    throw new Error('Identity evidence bundle contains invalid records or exceeds its limit.')
  }
  const ids = identityRecords.map((record) => record.id)
  if (new Set(ids).size !== ids.length) throw new Error('Identity evidence bundle contains duplicate identity IDs.')
  const draft: RfidIdentityEvidenceBundleV1 = {
    schemaVersion: '1.0.0', manifestRunId: manifest.runId, manifestSha256: manifest.integrity.manifestSha256,
    identityRecords: identityRecords.map((record) => JSON.parse(JSON.stringify(record)) as RfidIdentityRecord),
    credentialBindings: credentialBindings.map((binding) => ({ credentialId: binding.credentialId, identityIds: [...binding.identityIds] })),
    integrity: { sha256: '0'.repeat(64) },
  }
  const { integrity: _integrity, ...payload } = draft
  draft.integrity.sha256 = await digest(payload)
  const checked = await validateImportedIdentityEvidenceBundle(draft, manifest)
  if (!checked.accepted) throw new Error('Generated RFID identity evidence bundle failed self-validation: ' + checked.issues.join('; '))
  return draft
}
export async function exportRunManifestWithIdentityEvidence(manifest: RunManifestP0, ledger: WirelessTestLedger): Promise<RunManifestEvidenceExportV1> {
  if (!isLedgerShape(ledger)) throw new Error('Wireless evidence ledger is invalid.')
  const credentialBindings = ledger.credentials.flatMap((credential) => credential.rfidIdentities?.length
    ? [{ credentialId: credential.id, identityIds: credential.rfidIdentities.map((identity) => identity.id) }]
    : [])
  return {
    schemaVersion: '1.0.0',
    manifest: JSON.parse(JSON.stringify(manifest)) as RunManifestP0,
    identityEvidence: await createRfidIdentityEvidenceBundle(manifest, collectLedgerRfidIdentities(ledger), credentialBindings),
  }
}
export async function validateImportedIdentityEvidenceBundle(value: unknown, manifest: RunManifestP0): Promise<IdentityEvidenceImportResult> {
  const reject = (message: string): IdentityEvidenceImportResult => ({ accepted: false, canExecuteHardwareActions: false, trustLevel: 'unverified', issues: [message] })
  if (validateRunManifestP0(manifest).length || await computeRunManifestSha256(manifest) !== manifest.integrity.manifestSha256) return reject('Bound RunManifest is invalid or its integrity hash does not match.')
  if (!isRecord(value) || Object.keys(value).some((key) => !['schemaVersion', 'manifestRunId', 'manifestSha256', 'identityRecords', 'credentialBindings', 'integrity'].includes(key)) ||
      value.schemaVersion !== '1.0.0' || value.manifestRunId !== manifest.runId ||
      value.manifestSha256 !== manifest.integrity.manifestSha256 || !Array.isArray(value.identityRecords) || !Array.isArray(value.credentialBindings) ||
      value.identityRecords.length > 100_000 || !isRecord(value.integrity) ||
      typeof value.integrity.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(value.integrity.sha256)) {
    return reject('Identity evidence bundle header or manifest binding is invalid.')
  }
  if (value.identityRecords.some((record) => !validateRfidIdentityRecord(record))) return reject('Identity evidence bundle contains an invalid identity record.')
  const ids = (value.identityRecords as RfidIdentityRecord[]).map((record) => record.id)
  if (new Set(ids).size !== ids.length) return reject('Identity evidence bundle contains duplicate identity IDs.')
  const credentialIds = new Set<string>()
  const identityIdSet = new Set(ids)
  const boundIdentityIds = new Set<string>()
  for (const binding of value.credentialBindings) {
    if (!isRecord(binding) || Object.keys(binding).some((key) => !['credentialId', 'identityIds'].includes(key)) ||
        typeof binding.credentialId !== 'string' || !binding.credentialId.trim() || credentialIds.has(binding.credentialId) ||
        !Array.isArray(binding.identityIds) || binding.identityIds.length === 0 ||
        binding.identityIds.some((id) => typeof id !== 'string' || !identityIdSet.has(id)) ||
        new Set(binding.identityIds).size !== binding.identityIds.length) return reject('Identity evidence credential binding is invalid.')
    credentialIds.add(binding.credentialId)
    for (const id of binding.identityIds as string[]) {
      if (boundIdentityIds.has(id)) return reject('An RFID identity is bound to more than one credential.')
      boundIdentityIds.add(id)
    }
  }
  if (boundIdentityIds.size !== ids.length) return reject('Every RFID identity must be bound to exactly one ledger credential.')
  const { integrity: _integrity, ...payload } = value
  if (await digest(payload) !== value.integrity.sha256) return reject('Identity evidence bundle SHA-256 does not match its content.')
  return { accepted: true, canExecuteHardwareActions: false, trustLevel: 'unverified', issues: [], identityRecords: value.identityRecords as RfidIdentityRecord[], credentialBindings: value.credentialBindings as Array<{ credentialId: string; identityIds: string[] }> }
}
export async function validateImportedRunManifestEvidence(value: unknown): Promise<IdentityEvidenceImportResult> {
  if (!isRecord(value) || Object.keys(value).some((key) => !['schemaVersion', 'manifest', 'identityEvidence'].includes(key)) || value.schemaVersion !== '1.0.0' || !isRecord(value.manifest) || !isRecord(value.identityEvidence)) {
    return { accepted: false, canExecuteHardwareActions: false, trustLevel: 'unverified', issues: ['RunManifest evidence export envelope is invalid.'] }
  }
  const manifest = value.manifest as unknown as RunManifestP0
  const importedManifest = await validateImportedRunManifestP0(JSON.stringify(manifest))
  if (!importedManifest.accepted) return { accepted: false, canExecuteHardwareActions: false, trustLevel: 'unverified', issues: importedManifest.issues.map((item) => item.message) }
  return validateImportedIdentityEvidenceBundle(value.identityEvidence, manifest)
}

/** Validate the complete export and restore its identities into a cloned existing ledger. */
export async function importRunManifestEvidenceIntoLedger(
  ledger: WirelessTestLedger,
  value: unknown,
): Promise<WirelessTestLedger> {
  if (!isLedgerShape(ledger)) throw new Error('Target wireless evidence ledger is invalid.')
  collectLedgerRfidIdentities(ledger)
  const imported = await validateImportedRunManifestEvidence(value)
  if (!imported.accepted || !imported.identityRecords || !imported.credentialBindings) {
    throw new Error('Imported RunManifest identity evidence has not passed validation: ' + imported.issues.join('; '))
  }
  const next = JSON.parse(JSON.stringify(ledger)) as WirelessTestLedger
  const identities = new Map(imported.identityRecords.map((record) => [record.id, record]))
  for (const binding of imported.credentialBindings) {
    const credential = next.credentials.find((item) => item.id === binding.credentialId)
    if (!credential) throw new Error('Imported identity evidence references a credential missing from the target ledger: ' + binding.credentialId)
    for (const identityId of binding.identityIds) {
      const identity = identities.get(identityId)
      if (!identity) throw new Error('Imported identity evidence references a missing identity: ' + identityId)
      attachRfidIdentityToCredential(next, credential.id, identity)
    }
  }
  if (!isLedgerShape(next)) throw new Error('Restored wireless evidence ledger failed validation.')
  return next
}
