import { redactSensitiveOutput } from './commandCenter/redaction'

/** Preserve an invalid/legacy local record before a caller writes a new schema. */
export function backupStorageSnapshot(storage:Pick<Storage,'setItem'>,key:string,raw:string):string{
 const suffix=globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`
 const backupKey=`${key}.backup.${suffix}`
 try{
  storage.setItem(backupKey,redactSensitiveOutput(raw))
 }catch{
  throw new Error('Zálohu poškozených dat se nepodařilo uložit (pravděpodobně nedostatek místa). Původní záznam nebyl změněn; uvolni místo a zkus obnovu znovu.')
 }
 return backupKey
}
