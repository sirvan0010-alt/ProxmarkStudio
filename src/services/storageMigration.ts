import { redactSensitiveOutput } from './commandCenter/redaction'

/** Preserve an invalid/legacy local record before a caller writes a new schema. */
export function backupStorageSnapshot(storage:Pick<Storage,'setItem'>,key:string,raw:string):string{
 const backupKey=`${key}.backup.${Date.now()}`
 try{storage.setItem(backupKey,redactSensitiveOutput(raw))}catch{/* storage may be full; never overwrite the source key here */}
 return backupKey
}
