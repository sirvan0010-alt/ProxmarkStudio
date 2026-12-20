<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { Download, Printer, ShieldCheck } from 'lucide-vue-next'
import { INSTALLATION_CHECKS, buildInstallationReport, createInstallationAssessment, loadInstallationAssessment, saveInstallationAssessment, type InstallationAssessment, type CheckStatus } from '@/services/installationAssessment'
const form=reactive<InstallationAssessment>(createInstallationAssessment())
const message=ref('')
const error=ref('')
const loadBlocked=ref(false)
const ready=ref(false)
const report=computed(()=>buildInstallationReport(form))
const groups=computed(()=>[...new Set(INSTALLATION_CHECKS.map(x=>x.category))].map(category=>({category,items:INSTALLATION_CHECKS.filter(x=>x.category===category)})))
const statusLabel:Record<CheckStatus,string>={good:'Vyhovuje',issue:'Nedostatek',unknown:'Neověřeno','not-applicable':'Netýká se'}
const overallLabel=computed(()=>({satisfactory:'Vyhovující', 'needs-improvement':'Vyžaduje zlepšení',unsatisfactory:'Nevyhovující','insufficient-evidence':'Nedostatek důkazů'}[report.value.overall]))
onMounted(()=>{
 try{Object.assign(form,loadInstallationAssessment())}
 catch(e){loadBlocked.value=true;error.value=e instanceof Error?e.message:String(e)}
 finally{ready.value=true}
})
watch(form,()=>{
 if(!ready.value||loadBlocked.value)return
 try{saveInstallationAssessment(form);message.value='Uloženo lokálně';error.value=''}
 catch(e){error.value=e instanceof Error?e.message:String(e)}
},{deep:true})
function exportReport(){const blob=new Blob([JSON.stringify(report.value,null,2)],{type:'application/json'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='proxmark-installation-security-report.json';a.click();URL.revokeObjectURL(url)}
function printReport(){window.print()}
</script>
<template>
 <div class="page installation-assessment">
  <header class="page-head"><div><h1 class="page-title"><ShieldCheck :size="22"/> Celkové zabezpečení instalace</h1><p class="page-subtitle">Kontrolní seznam čtečky, řídicí jednotky, komunikace, klíčů, fyzické ochrany a provozní odolnosti.</p></div><span class="badge badge--warning">Ruční evidence</span></header>
  <div v-if="loadBlocked" class="notice notice--error" role="alert">Evidence posouzení instalace nebyla bezpečně načtena. Úpravy a ukládání jsou zablokovány, aby se nepřepsala původní data. {{ error }}</div>
  <div class="notice notice--warning"><strong>Metodika:</strong> stav „Neověřeno“ není bezpečnostní potvrzení. Vyplňuj pouze to, co je doloženo konfigurací, dokumentací, kontrolou nebo schváleným testem. Aplikace zatím neprovádí automatické síťové ani RF testy.</div>
  <section class="panel"><header class="panel-head"><strong class="panel-title">Identifikace zakázky</strong></header><div class="panel-body installation-grid">
   <label class="field"><span class="field-label">Objekt / zákazník</span><input v-model="form.siteName" :disabled="loadBlocked" class="input" maxlength="120" placeholder="Název objektu"></label>
   <label class="field"><span class="field-label">Model čtečky</span><input v-model="form.readerModel" class="input" maxlength="120" placeholder="Výrobce a model"></label>
   <label class="field"><span class="field-label">Řídicí jednotka / ACS</span><input v-model="form.controllerModel" class="input" maxlength="120" placeholder="Výrobce a model"></label>
   <label class="field"><span class="field-label">Technik</span><input v-model="form.assessor" class="input" maxlength="120" placeholder="Jméno technika"></label>
  </div></section>
  <section class="panel"><header class="panel-head"><strong class="panel-title">Průběžné hodnocení</strong><span class="badge" :class="report.overall==='unsatisfactory'?'badge--danger':report.overall==='satisfactory'?'badge--success':'badge--warning'">{{overallLabel}}</span></header>
   <div class="panel-body"><div class="installation-stats"><div><strong>{{report.counts.good}}</strong><span>Vyhovuje</span></div><div><strong>{{report.counts.issue}}</strong><span>Nedostatky</span></div><div><strong>{{report.counts.unknown}}</strong><span>Neověřeno</span></div><div><strong>{{report.counts['not-applicable']}}</strong><span>Netýká se</span></div></div><p class="muted">Výsledek není certifikace. Každý neověřený bod zůstává otevřeným rizikem.</p></div>
  </section>
  <section v-for="group in groups" :key="group.category" class="panel"><header class="panel-head"><strong class="panel-title">{{group.category}}</strong></header><div class="panel-body installation-checks">
   <article v-for="check in group.items" :key="check.id" class="installation-check"><div class="installation-check__head"><div><strong>{{check.title}}</strong><p>{{check.question}}</p></div><select v-model="form.checks.find(x=>x.id===check.id)!.status" class="input installation-status"><option value="good">Vyhovuje</option><option value="issue">Nedostatek</option><option value="unknown">Neověřeno</option><option value="not-applicable">Netýká se</option></select></div><p class="muted installation-impact">Dopad: {{check.impact}}</p><div class="installation-grid"><label class="field"><span class="field-label">Důkaz / zdroj (bez tajných údajů)</span><input v-model="form.checks.find(x=>x.id===check.id)!.evidence" class="input" maxlength="240" placeholder="Např. export konfigurace, štítek, dokumentace"></label><label class="field"><span class="field-label">Poznámka / zjištění</span><input v-model="form.checks.find(x=>x.id===check.id)!.note" class="input" maxlength="600" placeholder="Co bylo skutečně ověřeno"></label></div></article>
  </div></section>
  <section class="panel"><header class="panel-head"><strong class="panel-title">Zákaznický souhrn a priority</strong><div class="installation-actions no-print"><button class="btn btn--outline" :disabled="loadBlocked" @click="exportReport"><Download :size="14"/> JSON</button><button class="btn btn--outline" @click="printReport"><Printer :size="14"/> Tisk / PDF</button></div></header><div class="panel-body"><p><strong>Celkový stav: {{overallLabel}}</strong></p><p v-if="!report.findings.length">Nejsou zaznamenány konkrétní nedostatky; neověřené body ale zůstávají otevřenými riziky.</p><ol v-else class="installation-findings"><li v-for="finding in report.findings" :key="finding.id"><strong>{{finding.title}} — {{finding.severity==='critical'?'Kritická':finding.severity==='high'?'Vysoká':finding.severity==='medium'?'Střední':'Nízká'}} priorita · {{statusLabel[finding.status]}}</strong><p>{{finding.impact}}</p><p><strong>Doporučení:</strong> {{finding.recommendation}}</p><p v-if="finding.evidence||finding.note" class="muted">Evidence: {{finding.evidence}} {{finding.note}}</p></li></ol><h3>Požadavky na případnou náhradu</h3><ul><li>Kryptografické ověřování podporovaných karet a bezpečná správa/diverzifikace klíčů.</li><li>OSDP Secure Channel s ověřenou podporou na čtečce i řídicí jednotce.</li><li>Tamper, vhodné IP/IK a teplotní parametry pro místo montáže.</li><li>Podporovaný firmware, auditní logy, revokace, zálohování a servisní životní cyklus.</li></ul><h3>Omezení posouzení</h3><ul><li v-for="item in report.limitations" :key="item">{{item}}</li></ul><p class="muted">{{message}} <span v-if="error">Chyba uložení: {{error}}</span></p></div></section>
 </div>
</template>
<style scoped>
.installation-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
.installation-stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}
.installation-stats>div{display:flex;flex-direction:column;gap:3px;padding:12px;border:1px solid var(--border);border-radius:var(--radius-md);background:var(--panel)}
.installation-stats strong{font-size:22px;color:var(--text)}
.installation-stats span,.muted{font-size:12px;color:var(--muted)}
.installation-checks{display:flex;flex-direction:column;gap:16px}
.installation-check{padding-bottom:14px;border-bottom:1px solid var(--border)}
.installation-check:last-child{padding-bottom:0;border-bottom:0}
.installation-check__head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px}
.installation-check__head p{margin:5px 0;font-size:13px;color:var(--text-soft)}
.installation-status{width:150px;flex:none}
.installation-impact{margin:4px 0 10px}
.installation-actions{display:flex;gap:8px}
.installation-findings{display:flex;flex-direction:column;gap:12px;padding-left:22px}
.installation-findings p{margin:5px 0}
@media(max-width:700px){.installation-grid{grid-template-columns:1fr}.installation-check__head{flex-direction:column}.installation-status{width:100%}.installation-stats{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media print{.no-print,.page-head,.notice{display:none!important}.installation-assessment{color:#111;background:#fff}.panel{break-inside:avoid;border:1px solid #bbb}.installation-check{break-inside:avoid}}
</style>
