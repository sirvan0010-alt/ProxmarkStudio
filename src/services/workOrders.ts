import { backupStorageSnapshot } from './storageMigration'
import { assertLocalStorageBudget, DEFAULT_LOCAL_STORAGE_BUDGET_BYTES } from './storageBudget'
import { isWorkOrderArchiveReference, type WorkOrderArchiveReference } from './workOrderArchiveReference'

export type WorkOrderStatus = 'draft' | 'in-progress' | 'review' | 'completed' | 'archived'
export type EvidenceKind = 'photo-reference' | 'configuration' | 'protocol-observation' | 'test-result' | 'document' | 'note'
export interface CustomerRecord { id:string; name:string; contactName:string; email:string; phone:string; notes:string; createdAt:string; updatedAt:string }
export interface SiteRecord { id:string; customerId:string; name:string; address:string; notes:string }
export interface DoorRecord { id:string; siteId:string; name:string; location:string; expectedBehavior:string }
export interface ReaderRecord { id:string; doorId:string; manufacturer:string; model:string; serialNumber:string; firmware:string; technology:string; controllerId:string; notes:string }
export interface EvidenceRecord { id:string; workOrderId:string; readerId:string; doorId:string; kind:EvidenceKind; title:string; description:string; source:string; location?:string; sourceCommand?:string; rawOutput?:string; archiveRef?:WorkOrderArchiveReference; containsSensitiveRfidData?:boolean; createdAt:string }
export interface WorkOrderRecord { id:string; number:string; customerId:string; siteId:string; status:WorkOrderStatus; title:string; scope:string; createdAt:string; updatedAt:string }
export interface WorkOrderWorkspace { schemaVersion:1; customers:CustomerRecord[]; sites:SiteRecord[]; doors:DoorRecord[]; readers:ReaderRecord[]; workOrders:WorkOrderRecord[]; evidence:EvidenceRecord[]; updatedAt:string }
export const WORK_ORDERS_STORAGE_KEY = 'pm3-studio.work-orders.v1'
/** Storage size is bounded without record deletion or lossy truncation. */
export const WORK_ORDER_MAX_STORAGE_BYTES = DEFAULT_LOCAL_STORAGE_BUDGET_BYTES
export const WORK_ORDER_LIMITS = { customers:Number.MAX_SAFE_INTEGER, sites:Number.MAX_SAFE_INTEGER, doors:Number.MAX_SAFE_INTEGER, readers:Number.MAX_SAFE_INTEGER, workOrders:Number.MAX_SAFE_INTEGER, evidence:Number.MAX_SAFE_INTEGER, text:1_000_000 } as const
const id = (prefix:string) => `${prefix}-${globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2)}`
const stamp = (now:Date) => now.toISOString()
export function createWorkOrderWorkspace(now=new Date()):WorkOrderWorkspace { return {schemaVersion:1,customers:[],sites:[],doors:[],readers:[],workOrders:[],evidence:[],updatedAt:stamp(now)} }
function isRecord(value:unknown):value is Record<string,unknown>{return typeof value==='object'&&value!==null&&!Array.isArray(value)}
export function validateWorkOrderWorkspace(value:unknown):string[]{
 const errors:string[]=[];if(!isRecord(value))return ['Neplatná struktura zakázek.']
 if(value.schemaVersion!==1)errors.push('Nepodporovaná verze evidence zakázek.')
 if(typeof value.updatedAt!=='string')errors.push('Chybí datum aktualizace evidence zakázek.')
 const keys=['customers','sites','doors','readers','workOrders','evidence'] as const
 const limits:Record<typeof keys[number],number>=WORK_ORDER_LIMITS
 for(const key of keys){if(!Array.isArray(value[key])||(value[key] as unknown[]).length>limits[key])errors.push('Neplatný seznam '+key+'.')}
 if(errors.length)return errors
 const ids:Record<typeof keys[number],Set<string>>={customers:new Set(),sites:new Set(),doors:new Set(),readers:new Set(),workOrders:new Set(),evidence:new Set()}
 for(const key of keys){for(const item of value[key] as unknown[]){if(!isRecord(item)||typeof item.id!=='string'||!item.id||ids[key].has(item.id))errors.push('Neplatné nebo duplicitní ID v '+key+'.');else ids[key].add(item.id)}}
 if(errors.length)return errors
 const rows=(key:typeof keys[number])=>(value[key] as Record<string,unknown>[])
 const checkText=(record:Record<string,unknown>,fields:string[],max=WORK_ORDER_LIMITS.text)=>{
  for(const field of fields)if(typeof record[field]!=='string'||(record[field] as string).length>max)errors.push('Neplatné nebo příliš dlouhé textové pole '+field+'.')
 }
 for(const item of rows('customers'))checkText(item,['name','contactName','email','phone','notes','createdAt','updatedAt'])
 for(const item of rows('sites'))checkText(item,['customerId','name','address','notes'])
 for(const item of rows('doors'))checkText(item,['siteId','name','location','expectedBehavior'])
 for(const item of rows('readers'))checkText(item,['doorId','manufacturer','model','serialNumber','firmware','technology','controllerId','notes'])
 for(const item of rows('workOrders')){
  checkText(item,['number','customerId','siteId','title','scope','createdAt','updatedAt'])
  if(!['draft','in-progress','review','completed','archived'].includes(String(item.status)))errors.push('Neplatný stav zakázky.')
 }
 for(const item of rows('evidence')){
  checkText(item,['workOrderId','readerId','doorId','title','description','source','createdAt'])
  for(const field of ['location','sourceCommand','rawOutput'])if(field in item&&item[field]!==undefined&&(typeof item[field]!=='string'||(item[field] as string).length>WORK_ORDER_LIMITS.text))errors.push('Neplatné nebo příliš dlouhé textové pole '+field+'.')
  if('archiveRef' in item&&item.archiveRef!==undefined&&!isWorkOrderArchiveReference(item.archiveRef))errors.push('Neplatný odkaz na archiv běhu maker.')
  if('containsSensitiveRfidData' in item&&item.containsSensitiveRfidData!==undefined&&typeof item.containsSensitiveRfidData!=='boolean')errors.push('Neplatný příznak citlivých RFID údajů.')
  if(!['photo-reference','configuration','protocol-observation','test-result','document','note'].includes(String(item.kind)))errors.push('Neplatný typ důkazu.')
 }
 if(errors.length)return errors
 for(const site of rows('sites'))if(typeof site.customerId!=='string'||!ids.customers.has(site.customerId))errors.push('Lokalita odkazuje na neexistujícího zákazníka.')
 for(const door of rows('doors'))if(typeof door.siteId!=='string'||!ids.sites.has(door.siteId))errors.push('Dveře odkazují na neexistující lokalitu.')
 for(const reader of rows('readers'))if(typeof reader.doorId!=='string'||!ids.doors.has(reader.doorId))errors.push('Čtečka odkazuje na neexistující dveře.')
 for(const order of rows('workOrders')){const site=rows('sites').find((item)=>item.id===order.siteId);if(site&&site.customerId!==order.customerId)errors.push('Zakázka musí patřit lokalitě stejného zákazníka.')}
 for(const order of rows('workOrders'))if(typeof order.customerId!=='string'||!ids.customers.has(order.customerId)||typeof order.siteId!=='string'||!ids.sites.has(order.siteId))errors.push('Zakázka odkazuje na neexistujícího zákazníka nebo lokalitu.')
 for(const item of rows('evidence')){if(typeof item.workOrderId!=='string'||!ids.workOrders.has(item.workOrderId)||(item.readerId&& !ids.readers.has(String(item.readerId)))||(item.doorId&& !ids.doors.has(String(item.doorId))))errors.push('Důkaz odkazuje na neexistující zakázku, čtečku nebo dveře.');if(item.readerId&&item.doorId){const reader=rows('readers').find((entry)=>entry.id===item.readerId);if(reader&&reader.doorId!==item.doorId)errors.push('Důkaz nesmí spojovat čtečku s jinými dveřmi.')}}
 return errors
}
export function migrateWorkOrderWorkspace(input:unknown,now=new Date()):WorkOrderWorkspace{
 const collections=['customers','sites','doors','readers','workOrders','evidence'] as const
 if(isRecord(input)&&(input.schemaVersion===1||!('schemaVersion' in input))){
  const missing=collections.filter((key)=>!Array.isArray(input[key]))
  if(missing.length)throw new Error('Data zakázek jsou neúplná; chybí kolekce '+missing.join(', ')+'. Původní obsah nesmí být nahrazen prázdnou evidencí.')
  const candidate={...createWorkOrderWorkspace(now),...input,schemaVersion:1} as WorkOrderWorkspace
  const errors=validateWorkOrderWorkspace(candidate)
  if(errors.length)throw new Error(errors.join(' '))
  return candidate
 }
 throw new Error('Nepodporovaná verze dat zakázek; původní data musí zůstat zachována v záloze.')
}
/** Local evidence is preserved verbatim; no UID/key/hex filtering is applied. */
export function preserveWorkOrderWorkspace(value:WorkOrderWorkspace):WorkOrderWorkspace {
  return value
}
/** @deprecated Misleading legacy alias; this function preserves data and performs no redaction. */
export const redactWorkOrderWorkspace = preserveWorkOrderWorkspace
export function loadWorkOrderWorkspace(storage:Pick<Storage,'getItem'|'setItem'>=localStorage):WorkOrderWorkspace{
 const raw=storage.getItem(WORK_ORDERS_STORAGE_KEY)
 if(raw===null)return createWorkOrderWorkspace()

 let migrated:WorkOrderWorkspace
 try{
  const parsed=JSON.parse(raw)
  migrated=migrateWorkOrderWorkspace(parsed)
 }catch(error){
  let backupKey:string
  try{
   backupKey=backupStorageSnapshot(storage,WORK_ORDERS_STORAGE_KEY,raw)
  }catch(backupError){
   const reason=error instanceof Error?error.message:String(error)
   const backupReason=backupError instanceof Error?backupError.message:String(backupError)
   throw new Error('Data zakázek se nepodařilo načíst a záloha selhala. Původní záznam nebyl změněn ani přepsán. '+reason+' '+backupReason)
  }
  throw new Error('Data zakázek se nepodařilo načíst. Záloha byla vytvořena jako '+backupKey+'; původní záznam zůstal zachován. '+(error instanceof Error?error.message:String(error)))
 }

 // Keep an exact, local-only recovery copy before any schema migration. Never overwrite first.
 const serialized=JSON.stringify(migrated)
 // Reject oversized migrations before making a backup or attempting a write; the original remains untouched.
 assertLocalStorageBudget(serialized,WORK_ORDERS_STORAGE_KEY,WORK_ORDER_MAX_STORAGE_BYTES)
 if(serialized!==raw){
  try{
   backupStorageSnapshot(storage,WORK_ORDERS_STORAGE_KEY,raw)
  }catch(error){
   throw new Error('Data zakázek jsou čitelná, ale před migrací se nepodařilo vytvořit obnovitelnou zálohu. Původní záznam nebyl změněn. '+(error instanceof Error?error.message:String(error)))
  }
 }
 try{
  storage.setItem(WORK_ORDERS_STORAGE_KEY,serialized)
 }catch(error){
  throw new Error('Data zakázek jsou platná, ale migraci se nepodařilo uložit. Původní záznam zůstal zachován a případná záloha nebyla změněna; uvolni místo a zkus načtení znovu. '+(error instanceof Error?error.message:String(error)))
 }
 return migrated
}
export function saveWorkOrderWorkspace(value:WorkOrderWorkspace,storage:Pick<Storage,'setItem'>=localStorage,now=new Date()):WorkOrderWorkspace{
 const next={...value,updatedAt:stamp(now)}
 const errors=validateWorkOrderWorkspace(next)
 if(errors.length)throw new Error(errors.join(' '))
 const serialized=JSON.stringify(next)
 assertLocalStorageBudget(serialized,WORK_ORDERS_STORAGE_KEY,WORK_ORDER_MAX_STORAGE_BYTES)
 try { storage.setItem(WORK_ORDERS_STORAGE_KEY,serialized) }
 catch(error) { throw new Error('Evidence zakázek se nepodařilo uložit (může být zaplněné místní úložiště). Původní data nebyla úmyslně změněna. '+(error instanceof Error?error.message:String(error))) }
 return next
}
export function createWorkOrder(input:Omit<WorkOrderRecord,'id'|'createdAt'|'updatedAt'>,now=new Date()):WorkOrderRecord{return {...input,id:id('wo'),createdAt:stamp(now),updatedAt:stamp(now)}}
export function createCustomer(input:Omit<CustomerRecord,'id'|'createdAt'|'updatedAt'>,now=new Date()):CustomerRecord{return {...input,id:id('customer'),createdAt:stamp(now),updatedAt:stamp(now)}}

export function createSiteRecord(input:Omit<SiteRecord,'id'>):SiteRecord{return {...input,id:id('site')}}
export function createDoorRecord(input:Omit<DoorRecord,'id'>):DoorRecord{return {...input,id:id('door')}}
export function createReaderRecord(input:Omit<ReaderRecord,'id'>):ReaderRecord{return {...input,id:id('reader')}}
export function createEvidenceRecord(input:Omit<EvidenceRecord,'id'|'createdAt'>,now=new Date()):EvidenceRecord{return {...input,id:id('evidence'),createdAt:stamp(now)}}
