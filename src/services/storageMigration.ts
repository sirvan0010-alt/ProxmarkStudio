/** Preserve an exact local recovery snapshot before a caller overwrites a legacy or invalid record.
 * Recovery snapshots are local-only and must not be exported or sent to remote services.
 * Redaction belongs at display/export boundaries; modifying this copy would make recovery lossy.
 */
export function backupStorageSnapshot(storage:Pick<Storage,'setItem'>,key:string,raw:string):string{
 const suffix=globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`
 const backupKey=`${key}.backup.${suffix}`
 try{
  storage.setItem(backupKey,raw)
 }catch{
  throw new Error('Zálohu poškozených dat se nepodařilo uložit (pravděpodobně nedostatek místa). Původní záznam nebyl změněn; uvolni místo a zkus obnovu znovu.')
 }
 return backupKey
}
