export type CheckStatus = 'good' | 'issue' | 'unknown' | 'not-applicable'
export type CheckSeverity = 'critical' | 'high' | 'medium' | 'low'
export interface InstallationCheckDefinition { id: string; category: string; title: string; question: string; impact: string; defaultSeverity: CheckSeverity }
export interface InstallationCheckRecord { id: string; status: CheckStatus; note: string; evidence: string; updatedAt: string }
export interface InstallationAssessment { schemaVersion: 1; siteName: string; readerModel: string; controllerModel: string; assessor: string; checks: InstallationCheckRecord[]; updatedAt: string }
export interface InstallationFinding { id: string; category: string; title: string; severity: CheckSeverity; status: CheckStatus; impact: string; recommendation: string; evidence: string; note: string }
export interface InstallationReport { generatedAt: string; siteName: string; readerModel: string; controllerModel: string; assessor: string; overall: 'satisfactory' | 'needs-improvement' | 'unsatisfactory' | 'insufficient-evidence'; coveragePercent: number | null; counts: Record<CheckStatus, number>; findings: InstallationFinding[]; limitations: string[]; disclaimer: string }
import { backupStorageSnapshot } from './storageMigration'
import { redactSensitiveOutput } from './commandCenter/redaction'

export const INSTALLATION_STORAGE_KEY = 'pm3-studio.installation-assessment.v1'
export const INSTALLATION_CHECKS: InstallationCheckDefinition[] = [
 {id:'reader-auth',category:'Karta a autentizace',title:'Ověření pravosti karty',question:'Je doloženo, že se používá kryptografická autentizace, ne pouze UID?',impact:'Samotné statické číslo karty může být možné napodobit.',defaultSeverity:'high'},
 {id:'credential-profile',category:'Karta a autentizace',title:'Všechny profily karet',question:'Jsou prověřeny všechny aktivní typy a profily karet včetně starších režimů?',impact:'Jeden slabší povolený profil může snížit zabezpečení celého systému.',defaultSeverity:'high'},
 {id:'key-management',category:'Správa klíčů',title:'Správa a diverzifikace klíčů',question:'Jsou klíče jedinečné/diverzifikované, bezpečně uložené a existuje řízená rotace?',impact:'Sdílené nebo výchozí klíče zvyšují dopad jejich kompromitace.',defaultSeverity:'critical'},
 {id:'key-revocation',category:'Správa klíčů',title:'Změna a revokace klíčů',question:'Je definován postup při ztrátě karty, odchodu dodavatele nebo podezření na únik klíče?',impact:'Bez revokace a obnovy může kompromitace přetrvávat.',defaultSeverity:'high'},
 {id:'reader-link',category:'Komunikace čtečka–řídicí jednotka',title:'Typ rozhraní',question:'Je známé rozhraní a jeho režim (OSDP, Wiegand nebo proprietární)?',impact:'Neznámé nebo starší rozhraní omezuje ověřitelnost ochrany komunikace.',defaultSeverity:'medium'},
 {id:'osdp-sc',category:'Komunikace čtečka–řídicí jednotka',title:'OSDP Secure Channel',question:'Pokud je použito OSDP, je Secure Channel skutečně zapnutý a ověřený na obou stranách?',impact:'OSDP bez Secure Channel neposkytuje stejnou ochranu jako zabezpečený kanál.',defaultSeverity:'high'},
 {id:'wiegand',category:'Komunikace čtečka–řídicí jednotka',title:'Rizika Wiegand',question:'Pokud je použit Wiegand, jsou zdokumentována omezení a zavedena kompenzační opatření?',impact:'Wiegand je typicky nešifrované rozhraní bez vzájemné autentizace.',defaultSeverity:'high'},
 {id:'controller-admin',category:'Řídicí jednotka',title:'Administrátorský přístup',question:'Jsou změněna výchozí hesla, omezené účty a přístup správců řízený?',impact:'Slabá správa řídicí jednotky může obejít zabezpečení čtečky.',defaultSeverity:'critical'},
 {id:'controller-network',category:'Řídicí jednotka',title:'Síť a aktualizace',question:'Je řídicí jednotka oddělena od nedůvěryhodných sítí a má podporovaný firmware?',impact:'Síťová dostupnost a zastaralý firmware zvyšují riziko kompromitace.',defaultSeverity:'high'},
 {id:'logging',category:'Provoz a audit',title:'Auditní logy a čas',question:'Zaznamenává systém povolení, zamítnutí, změny konfigurace a synchronizuje čas?',impact:'Bez logů se incidenty obtížně odhalují a vyšetřují.',defaultSeverity:'medium'},
 {id:'revocation',category:'Provoz a audit',title:'Odebrání oprávnění',question:'Propíše se odebrání karty/uživatele do všech dveří v očekávaném čase?',impact:'Zpožděná nebo nefunkční revokace ponechává bývalá oprávnění aktivní.',defaultSeverity:'high'},
 {id:'tamper',category:'Fyzická bezpečnost',title:'Ochrana proti otevření a manipulaci',question:'Je aktivní tamper kontakt, zabezpečený kryt a dohled nad jeho alarmem?',impact:'Nezjištěná manipulace může umožnit zásah do zařízení nebo kabeláže.',defaultSeverity:'high'},
 {id:'cabling',category:'Fyzická bezpečnost',title:'Kabeláž a umístění',question:'Jsou kabely, spoje a řídicí jednotka mimo snadný dosah a mechanicky chráněné?',impact:'Přístupná kabeláž a jednotka mohou být fyzickým slabým místem.',defaultSeverity:'high'},
 {id:'environment',category:'Fyzická odolnost',title:'IP / IK / teplota',question:'Odpovídá doložené IP/IK a teplotní rozsah skutečnému prostředí?',impact:'Nevhodná odolnost vede k poruchám, manipulaci nebo výpadkům.',defaultSeverity:'medium'},
 {id:'power',category:'Provozní odolnost',title:'Napájení a výpadek',question:'Je vyřešena záloha napájení a bezpečné chování při výpadku podle požadavků objektu?',impact:'Výpadek může způsobit nedostupnost nebo nežádoucí stav dveří.',defaultSeverity:'high'},
 {id:'backup',category:'Provozní odolnost',title:'Zálohy a obnova',question:'Existuje ověřená záloha konfigurace a postup obnovy řídicí jednotky?',impact:'Porucha může znamenat dlouhý výpadek nebo ztrátu konfigurace.',defaultSeverity:'medium'},
 {id:'lifecycle',category:'Životní cyklus',title:'Podpora výrobce a náhradní díly',question:'Je zařízení podporované, aktualizovatelné a dostupné pro servis?',impact:'Nepodporované zařízení se obtížně udržuje a opravuje.',defaultSeverity:'medium'},
]
const recommendations: Record<string,string> = {
 'reader-auth':'Ověřit režim na konfiguraci a zákaznickém testu; při UID-only naplánovat migraci na správně nakonfigurované kryptografické karty.',
 'credential-profile':'Inventarizovat všechny aktivní profily a odstranit nepotřebné slabší režimy.',
 'key-management':'Zavést diverzifikované klíče, bezpečné úložiště, omezený přístup a řízenou rotaci.',
 'key-revocation':'Popsat a otestovat proces výměny/rotace a reakce na kompromitaci.',
 'reader-link':'Zdokumentovat přesný typ rozhraní, verzi a konfiguraci na obou koncích.',
 'osdp-sc':'Zapnout a ověřit OSDP Secure Channel na čtečce i řídicí jednotce; bezpečně spravovat SCBK.',
 'wiegand':'Vyhodnotit migraci na OSDP Secure Channel; do té doby chránit kabeláž a omezit fyzický přístup.',
 'controller-admin':'Změnit výchozí přístupy, oddělit role, omezit správu a evidovat administrátorské zásahy.',
 'controller-network':'Oddělit systém do řízené sítě, omezit služby a instalovat podporovaný firmware.',
 'logging':'Zapnout audit, synchronizovat čas a pravidelně kontrolovat neobvyklé události.',
 'revocation':'Definovat maximální dobu revokace a provádět kontrolní testy.',
 'tamper':'Aktivovat tamper vstupy a ověřit, že alarm dorazí do obsluhovaného systému.',
 'cabling':'Přemístit nebo zakrýt kabeláž, chránit spoje a uzamknout řídicí jednotku.',
 'environment':'Vybrat zařízení s výrobcem doloženým IP/IK a teplotním rozsahem pro dané místo.',
 'power':'Navrhnout zálohované napájení a ověřit fail-safe/fail-secure chování podle požární a provozní dokumentace.',
 'backup':'Zavést pravidelné šifrované zálohy a prakticky ověřit obnovu.',
 'lifecycle':'Naplánovat upgrade zařízení s ukončenou podporou a ověřit dostupnost náhradních dílů.',
}
const severityWeight: Record<CheckSeverity,number> = {critical:10,high:6,medium:3,low:1}
function defaultRecord(def: InstallationCheckDefinition): InstallationCheckRecord { return {id:def.id,status:'unknown',note:'',evidence:'',updatedAt:new Date(0).toISOString()} }
export function createInstallationAssessment(now = new Date()): InstallationAssessment {
 return {schemaVersion:1,siteName:'',readerModel:'',controllerModel:'',assessor:'',checks:INSTALLATION_CHECKS.map(defaultRecord),updatedAt:now.toISOString()}
}
export function validateInstallationAssessment(value: Partial<InstallationAssessment>): string[] {
 const errors:string[]=[]
 if(!value||typeof value!=='object'||Array.isArray(value)) return ['Struktura posouzení instalace je neplatná.']
 if(value.schemaVersion!==1) errors.push('Nepodporovaná verze posouzení instalace.')
 if(!Array.isArray(value.checks)) return [...errors,'Chybí seznam kontrolních bodů.']
 if(value.checks.length!==INSTALLATION_CHECKS.length) errors.push('Seznam kontrolních bodů neodpovídá aktuální verzi.')
 const allowed=new Set(INSTALLATION_CHECKS.map(x=>x.id))
 const seen=new Set<string>()
 for(const item of value.checks){
  if(!item||typeof item.id!=='string'||!allowed.has(item.id)||seen.has(item.id)){errors.push('Neplatný nebo duplicitní kontrolní bod.');continue}
  seen.add(item.id)
  if(!['good','issue','unknown','not-applicable'].includes(item.status)) errors.push('Neplatný stav kontrolního bodu.')
  if(typeof item.note!=='string'||item.note.length>600||typeof item.evidence!=='string'||item.evidence.length>240) errors.push('Poznámka nebo důkaz je neplatný nebo příliš dlouhý.')
  if(typeof item.updatedAt!=='string'||!Number.isFinite(Date.parse(item.updatedAt))) errors.push('Neplatné datum kontrolního bodu.')
 }
 for(const [label,field] of [['Objekt',value.siteName],['Čtečka',value.readerModel],['Řídicí jednotka',value.controllerModel],['Technik',value.assessor]] as const) if(typeof field!=='string'||field.length>120) errors.push(label+' je neplatné nebo může mít nejvýše 120 znaků.')
 if(typeof value.updatedAt!=='string'||!Number.isFinite(Date.parse(value.updatedAt))) errors.push('Neplatné datum posouzení.')
 return errors
}
function redactInstallationAssessment(value:InstallationAssessment):InstallationAssessment{
 return {...value,siteName:redactSensitiveOutput(value.siteName),readerModel:redactSensitiveOutput(value.readerModel),controllerModel:redactSensitiveOutput(value.controllerModel),assessor:redactSensitiveOutput(value.assessor),checks:value.checks.map((item)=>({...item,note:redactSensitiveOutput(item.note),evidence:redactSensitiveOutput(item.evidence)}))}
}
export function saveInstallationAssessment(value:InstallationAssessment,storage:Pick<Storage,'setItem'>=localStorage):InstallationAssessment{
 const errors=validateInstallationAssessment(value);if(errors.length)throw new Error(errors.join(' '))
 const sanitized=redactInstallationAssessment({...value,updatedAt:new Date().toISOString()})
 storage.setItem(INSTALLATION_STORAGE_KEY,JSON.stringify(sanitized))
 return sanitized
}
export function loadInstallationAssessment(storage:Pick<Storage,'getItem'|'setItem'>=localStorage):InstallationAssessment{
 const raw=storage.getItem(INSTALLATION_STORAGE_KEY)
 if(raw===null)return createInstallationAssessment()
 let parsed:unknown
 try{parsed=JSON.parse(raw)}catch(error){
  const backup=backupStorageSnapshot(storage,INSTALLATION_STORAGE_KEY,raw)
  throw new Error('Evidence posouzení instalace je poškozená. Obnovitelná záloha byla vytvořena jako '+backup+'. '+(error instanceof Error?error.message:String(error)))
 }
 const errors=validateInstallationAssessment(parsed as Partial<InstallationAssessment>)
 if(errors.length){
  const backup=backupStorageSnapshot(storage,INSTALLATION_STORAGE_KEY,raw)
  throw new Error(errors.join(' ')+' Původní data zůstala zachována; záloha: '+backup+'.')
 }
 const sanitized=redactInstallationAssessment(parsed as InstallationAssessment)
 const serialized=JSON.stringify(sanitized)
 if(serialized!==raw){
  backupStorageSnapshot(storage,INSTALLATION_STORAGE_KEY,raw)
  storage.setItem(INSTALLATION_STORAGE_KEY,serialized)
 }
 return sanitized
}
export function buildInstallationReport(value:InstallationAssessment,now=new Date()):InstallationReport{
 const defs=new Map(INSTALLATION_CHECKS.map(x=>[x.id,x]))
 const openCriticalUnknown=value.checks.filter(x=>x.status==='unknown'&&defs.get(x.id)?.defaultSeverity==='critical')
 const findingRecords=[...value.checks.filter(x=>x.status==='issue'),...openCriticalUnknown]
 const findings:InstallationFinding[]=findingRecords.map(x=>{
  const d=defs.get(x.id)!;return {id:x.id,category:d.category,title:d.title,severity:d.defaultSeverity,status:x.status,impact:d.impact,recommendation:recommendations[x.id],evidence:x.evidence,note:x.note}
 }).sort((a,b)=>severityWeight[b.severity]-severityWeight[a.severity])
 const counts={good:0,issue:0,unknown:0,'not-applicable':0}
 for(const x of value.checks) counts[x.status]++
 const applicable=counts.good+counts.issue+counts.unknown
 const coveragePercent=applicable?Math.round(((counts.good+counts.issue)/applicable)*100):null
 const criticalIds = new Set(INSTALLATION_CHECKS.filter((item) => item.defaultSeverity === 'critical').map((item) => item.id))
 const criticalUnverified = value.checks.some((item) => criticalIds.has(item.id) && (item.status === 'unknown' || ((item.status === 'good' || item.status === 'not-applicable') && !item.evidence.trim())))
 const anyPositiveWithoutEvidence = value.checks.some((item) => (item.status === 'good' || item.status === 'not-applicable') && !item.evidence.trim())
 const overall:InstallationReport['overall']=counts.issue>=3||findings.some(x=>x.severity==='critical'&&x.status==='issue')?'unsatisfactory':criticalUnverified||anyPositiveWithoutEvidence||counts.unknown>0?'insufficient-evidence':counts.issue>0?'needs-improvement':'satisfactory'
 const limitations=['Kritické body bez konkrétního důkazu nebo označené jako neznámé/bráno jako mimo rozsah nemohou vést k výsledku Vyhovující.','Každý kladný nebo nepoužitelný kontrolní bod vyžaduje textový důkaz či zdůvodnění.','Hodnocení vychází pouze z ručně zadaných podkladů; aplikace sama neověřila konfiguraci ani fyzický stav.','Nejde o certifikaci, penetrační test ani záruku bezpečnosti.','Neznámý stav není považován za vyhovující.','Fail-safe/fail-secure a výpadky se musí testovat jen podle schváleného bezpečného postupu.']
 return {generatedAt:now.toISOString(),siteName:value.siteName,readerModel:value.readerModel,controllerModel:value.controllerModel,assessor:value.assessor,overall,coveragePercent,counts,findings,limitations,disclaimer:'Doporučení náhrady je požadavková specifikace, nikoli automatické potvrzení kompatibility konkrétního výrobku.'}
}
