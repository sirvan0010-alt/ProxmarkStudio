# Porovnání s originální ProxmarkStudio a plán rozšíření

Revize auditu: 21. 12. 2026  
Originál: [RfidResearchGroup/ProxmarkStudio](https://github.com/RfidResearchGroup/ProxmarkStudio)  
Pracovní větev: `feature/wireless-workbench`  
Audit head: `3d862aaa0eaa857ddac82c5a8b1138bd21831697`  
Srovnávací základ originálu: `690dae2adc2742665436486a52092771b6698605`

## 1. Výsledek úplného stromového porovnání

Porovnání bylo provedeno proti skutečnému upstream repozitáři, nikoli proti odvozenému seznamu funkcí.

| Metrika | Originál | Naše větev |
|---|---:|---:|
| Soubory ve stromu | 299 | 391 |
| Soubory společné s originálem | 299 | 299 |
| Původní soubory chybějící v naší větvi | 0 | 0 |
| Nové soubory přidané do naší větve | — | 92 |
| Commity nad upstream základnou | — | 892 |

**Zásadní výsledek:** žádný z 299 souborů originální aplikace v naší větvi nechybí. Původní aplikace nebyla nahrazena novou aplikací ani nebyly odstraněny její hlavní obrazovky. Naše větev přidává 92 souborů a upravuje vybrané společné soubory.

Základní originální obrazovky `HomeView.vue`, `FilesView.vue`, `FlashView.vue`, `TerminalView.vue` a původní soubory backendu zůstávají zachovány. Terminál zůstává nativní cestou k Proxmark klientovi.

## 2. Změny společných souborů

Porovnání Git tree na audit headu `3d862aaa0eaa857ddac82c5a8b1138bd21831697` proti upstream `main` SHA `690dae2adc2742665436486a52092771b6698605` potvrzuje: 299/299 původních souborů přítomno, 0 chybějících, 92 nových souborů, 22 upravených původních souborů, 892 commitů napřed a 0 commitů pozadu.

### Připojení a transport

- `src/services/ble.ts`: serializovaná BLE zápisová fronta, detekce chyb transportu, jednotné oznámení odpojení a idempotentní ukončení.
- `src/services/pm3.ts`: serializace příkazů a čekání na dokončení fronty při odpojení.
- `src/stores/connection.ts`: dohled nad bezdrátovou relací, generace relací, automatické obnovení spojení a respektování stavu aplikace v popředí.
- `src/stores/connection.ts` (4.2): Studio-only `NativeSessionOwnership` gate serializes the single native PM3 session across BLE/TCP/USB/SPP, retains unresolved ownership after failed disconnect, blocks new connects until confirmed cleanup, and cleans late native connect success after caller timeout. This does not alter upstream or native plugin transport code and does not add USB reconnect logic.
- Existing USB/SPP entry points pass through the shared native-session ownership gate only; their presence polling, reconnect behavior and transport lifecycle are not refactored. Stale BLE callers do not enqueue a second coordinator disconnect that could cancel a newer attempt.
- BLE coordinator cleanup is also bound to the exact native owner generation; it cannot release a newer transport's session if an old callback arrives late.
- BLE/TCP loss handlers re-check their cleanup generation after asynchronous native/bridge cleanup and schedule reconnect only if no newer attempt has taken ownership.
- The BLE coordinator captures the originating BLE attempt generation before asynchronous bridge open; a stale callback cannot adopt a newer transport generation. Failed manual disconnect remains visible as an error/unknown link state and never emits a success notification.
- `plugins/tauri-plugin-transport/android/src/main/kotlin/app/tauri/transport/TransportPlugin.kt` a nový foreground service: udržení Android transportu na pozadí.
- `src/App.vue`: propojení Android lifecycle s transportem.
- `src-tauri/src/http_server.rs` a `src-tauri/src/http_files.html`: bearer token a ochranné HTTP hlavičky pro lokální správu souborů. Původní možnost explicitního LAN bindu byla v naší větvi zbytečně omezena; omezení bylo odstraněno. Výchozí bind zůstává loopback, LAN adresu lze zadat explicitně.

### Úplný seznam upravených souborů originálu

Následující společné soubory jsou změněné oproti upstreamu; všechny ostatní původní soubory zůstávají obsahově shodné se srovnávací základnou:

- `.github/workflows/build.yml`
- `package.json`
- `plugins/tauri-plugin-transport/android/src/main/AndroidManifest.xml`
- `plugins/tauri-plugin-transport/android/src/main/kotlin/app/tauri/transport/TransportPlugin.kt`
- `scripts/version.mjs`
- `src-tauri/Cargo.lock`
- `src-tauri/Cargo.toml`
- `src-tauri/gen/android/app/src/main/java/com/rfidresearchgroup/proxmarkstudio/MainActivity.kt`
- `src-tauri/src/http_files.html`
- `src-tauri/src/http_server.rs`
- `src-tauri/tauri.conf.json`
- `src/App.vue`
- `src/components/Sidebar.vue`
- `src/components/TabBar.vue`
- `src/i18n/en.ts`
- `src/i18n/zh.ts`
- `src/router.ts`
- `src/services/ble.ts`
- `src/services/pm3.ts`
- `src/stores/connection.ts`
- `src/stores/settings.ts`
- `src/views/SettingsView.vue`

### Rozhraní, lokalizace a navigace

- `src/components/Sidebar.vue`, `src/components/TabBar.vue`, `src/router.ts`: přidané nové pracovní obrazovky a navigace.
- `src/stores/settings.ts`, `src/i18n/cs.ts`, `src/i18n/en.ts`, `src/i18n/zh.ts`: česká lokalizace a její zapojení.
- `src/App.vue`: lifecycle hooky pro Android.

### Build a Android

- `package.json`: verze aplikace a testovací skripty.
- `.github/workflows/build.yml`, nový `.github/workflows/rfid-primitives.yml`: rozšířené CI.
- `src-tauri/Cargo.toml`, `src-tauri/Cargo.lock`, `src-tauri/tauri.conf.json`, Android manifest a `MainActivity.kt`: integrace transportních a mobilních změn.

## 3. Zjištěné aplikační překážky a provedené opravy

Tyto body byly nalezeny přímo v našem zdrojovém kódu. Nešlo o omezení originální aplikace.

| Oblast | Původní problém naší větve | Úprava |
|---|---|---|
| Příkazový katalog | Rizikový textový blacklist pro automatizaci | Katalog je informační metadata; neblokuje příkaz |
| Kompatibilita katalogu | Zobrazovaly se jen příkazy přesně odpovídající připnutému commitu | Zobrazují se všechny položky; kompatibilita je pouze orientační |
| Rychlá tlačítka | Přidání bylo povoleno pouze pro read-only příkazy | Lze uložit libovolný katalogový příkaz i vlastní příkaz |
| Makra | Klasifikace katalogu mohla zablokovat operátorský příkaz | Makro předává příkaz nativnímu klientovi |
| Centrální vykonávací obálka | Mohla vyžadovat aplikační potvrzení | Obálka příkaz předává bez lokálního rozhodovacího filtru |
| Research adapter | Allowlist deseti diagnostických příkazů | Předává příkazy nativnímu klientovi |
| Výstup makra | Malé limity a redakce identifikátorů/hex dat | Zachování úplného nativního výstupu v běhu a lokální historii |
| Capture krok makra | Ukládal pouze hrubý protokol a výsledek | Ukládá úplný výstup a původní příkaz |
| Evidence zakázek | Redakce UID, klíčů a hex dat v textových polích | Ukládá technické podklady beze změny |
| Evidence autentizace a instalace | Automatická redakce důkazů a malý limit počtu záznamů | Zachování podkladů, rozšířená kapacita |
| Identity Lab | Simulace byla jedinou cestou z obrazovky | Přidáno přímé zadávání příkazů nativnímu klientovi; simulátor zůstává jasně oddělen |
| Reader Analyzer | Pouze simulace a redigované ručně vložené odpovědi | Přidáno přímé zadávání příkazů a zachování úplné odpovědi |
| Wireless Ledger | Evidence bez UID a zachycených dat | Přidána pole pro UID/CSN/PUPI/IDm a raw capture/dump |
| AI planner | Katalogový allowlist a blokace RFID hodnot v cíli | Katalog je doporučující; planner dostává operátorem zvolená pozorování i úplné hodnoty |
| AI planner – vzdálený režim | Surové pozorování se neposílalo a některé cíle se odmítaly | Posílá se celý zvolený kontext; před odesláním vzdálenému poskytovateli je výslovné potvrzení |
| HTTP souborový server | Explicitní LAN bind byl zakázán bez HTTPS proxy | Obnovena možnost explicitního LAN bindu; výchozí bind je stále loopback |

### Zásada pro další vývoj

Příkazová podpora, syntaxe, firmware kompatibilita a výsledek operace se přenechávají nativnímu Proxmark klientovi. Katalog, profil, simulátor ani AI planner nesmějí fungovat jako druhý příkazový parser nebo jako skrytý zákazový seznam.

Technické limity, které zůstávají, mají pouze charakter ochrany proti poškození dat, přetečení paměti nebo neplatné struktuře. Nesmějí omezovat běžné schopnosti nativního klienta.

## 4. Rozšíření nad originál – nové moduly

### Příkazy, automatizace a AI
- Command Center a katalog příkazů Iceman.
- Vlastní rychlá tlačítka.
- Makro editor s větvením, proměnnými, dotazy operátorovi, capture krokem, historií a streamováním.
- Lokální i OpenAI-kompatibilní AI planner.
- Command queue a serializace BLE zápisů.

### RFID Research Engine
- Syntetický engine se šesti původními strategiemi.
- Offline analýza reálných vzorků: pozicové četnosti bajtů a bitů, prefixy/sufixy, konstantní a proměnné pozice, Hammingovy vzdálenosti a sekvenční vzory.
- CRC, BCC, LRC, parita a bitové operace.
- EM410x frame validator.
- Verziovaný registr ISO/IEC 14443-A/B, ISO/IEC 15693 a FeliCa.
- P0 manifest, golden fixtures a evidence původu dat.

### Pracovní a diagnostické moduly
- Identity Lab.
- Reader Analyzer.
- Wireless Workbench.
- Evidence čteček, karet, testů a výsledků.
- Work Orders, zákazníci, lokality, dveře, čtečky a evidence.
- Authentication Assessment.
- Installation Assessment.
- Security Assessment.
- Historie maker.

### Nové soubory přidané oproti originálu

```text
.github/workflows/rfid-primitives.yml
AI_WORKING_RULES.md
docs/ACCESS_CONTROL_SECURITY_ASSESSMENT_PLAN.md
docs/ANDROID_LIFECYCLE.md
docs/ANDROID_SIGNING_FORK.md
docs/CLOUD_AI_PROVIDERS.md
docs/COMMAND_CENTER_ARCHITECTURE.md
docs/CUSTOM_QUICK_ACTIONS.md
docs/ENGINE_ARCHITECTURE.md
docs/HARDWARE_SMOKE_TEST.md
docs/LOCAL_AI_SERVER.md
docs/OPERATOR_CONTROL_AND_APPLICATION_RESTRICTIONS_PLAN.md
docs/READER_ANALYZER_PLAN.md
docs/RFID_AI_INDEPENDENT_REVIEW.md
docs/RFID_LEARNING_GUIDE.md
docs/RFID_RESEARCH_ENGINE_INVENTORY_AND_REPAIR_PLAN.md
docs/RFID_RESEARCH_ENGINE_PHASE_5_PLAN.md
docs/RFID_RESEARCH_ENGINE_PORT.md
docs/SECURITY_HARDENING.md
docs/WIRELESS_WORKBENCH_PLAN.md
docs/WIRELESS_WORKBENCH_RECOVERY.md
docs/UPSTREAM_PARITY_AND_EXPANSION_PLAN.md
plugins/tauri-plugin-transport/android/src/main/kotlin/app/tauri/transport/ConnectionForegroundService.kt
schemas/run-manifest-p0.schema.json
scripts/command-center.test.mjs
scripts/operator-parity-contract.test.mjs
scripts/protocol-primitives.test.mjs
scripts/protocol-profile-registry.test.mjs
scripts/rfid-golden-fixtures.test.mjs
scripts/run-manifest-p0.test.mjs
src/data/command-catalog-iceman-86a854f.json
src/i18n/cs.ts
src/services/androidConnectionForeground.ts
src/services/appLifecycle.ts
src/services/authenticationAssessment.ts
src/services/commandCenter/catalog.ts
src/services/commandCenter/commandExecution.ts
src/services/commandCenter/macroEngine.ts
src/services/commandCenter/macroHistoryValidation.ts
src/services/commandCenter/macroValidation.ts
src/services/commandCenter/openAiCompatibleProvider.ts
src/services/commandCenter/planner.ts
src/services/commandCenter/redaction.ts
src/services/commandCenter/types.ts
src/services/commandQueue.ts
src/services/credentialProfileAnalysis.ts
src/services/em410xFrameValidator.ts
src/services/identityLab.ts
src/services/installationAssessment.ts
src/services/protocolPrimitives.ts
src/services/protocolProfileRegistry.ts
src/services/readerAnalyzer.ts
src/services/researchDeviceAdapter.ts
src/services/researchDeviceAdapterCore.ts
src/services/runManifestP0.ts
src/services/serializedBleWriteQueue.ts
src/services/storageMigration.ts
src/services/syntheticResearchEngine.ts
src/services/wirelessRecovery.ts
src/services/wirelessTestLedger.ts
src/services/workOrders.ts
src/stores/aiProvider.ts
src/stores/commandCatalog.ts
src/stores/macroHistory.ts
src/stores/macros.ts
src/stores/plannerObservation.ts
src/stores/quickActions.ts
src/views/CommandCatalogView.vue
src/views/CommandCenterView.vue
src/views/IdentityLabView.vue
src/views/InstallationAssessmentView.vue
src/views/MacroHistoryView.vue
src/views/MacrosView.vue
src/views/QuickActionsView.vue
src/views/ReaderAnalyzerView.vue
src/views/SecurityAssessmentView.vue
src/views/WirelessWorkbenchView.vue
src/views/WorkOrdersView.vue
tests/golden/fixtures/01_dedup_cross_strategy_overlap.json
tests/golden/fixtures/02_bloom_false_positive_guard.json
tests/golden/fixtures/03_repro_seed_and_versions.json
tests/golden/fixtures/04_unknown_profile_unverified.json
tests/golden/fixtures/05_checksum_xor_lrc_edge_cases.json
tests/golden/fixtures/06_manifest_import_tamper_and_redact.json
tests/golden/fixtures/README.md
```

## 5. Co ještě není hotové – skutečné funkční mezery

Tyto body nejsou důvodem k omezení příkazů. Jsou to chybějící funkce, které je potřeba doplnit:

1. **Plnohodnotný capture pipeline:** přímý příkazový vstup již existuje, ale obecný strukturovaný RF capture/import workflow není dokončen.
2. **Reader Analyzer live mode:** přímé příkazy fungují přes nativního klienta; automatické rozpoznání a strukturované vyhodnocení živých RF záznamů je další práce.
3. **Identity Lab:** přímý příkazový panel je doplněn; uložené sekvence jsou stále simulované a musí dostat variantu nad reálnými příkazy a skutečnými výsledky.
4. **Research Engine nad reálnými daty:** offline profilová analýza existuje; je třeba sjednotit capture import, dekódování, profily, CRC/BCC/LRC a evidenci do jednoho zdrojově nezávislého enginu.
5. **Katalog příkazů:** katalog je informativní a není branou. Je potřeba průběžně synchronizovat jeho popisy a příklady s aktuální verzí Iceman klienta a doplnit import živé nápovědy.
6. **AI planner:** má přístup k celému katalogu a vybranému pozorování; další rozvoj je lepší interpretace nativního výstupu, návrhy workflow a práce s neznámými příkazy.
7. **PM5/BWM ověření:** automatické CI nestačí. Zůstává fyzický test USB, BLE/BWM, SPP/TCP, přerušení a obnovení spojení, příkazů a zachycených dat.

## 6. Další pořadí práce

1. Dokončit regresní testy změn parity a spustit kompletní Build workflow.
2. Projít všechny nové služby a obrazovky ještě jednou proti zásadě nativní parity.
3. Dokončit P0/P1/P2/P3 RFID Research Engine podle `RFID_RESEARCH_ENGINE_PHASE_5_PLAN.md`.
4. Navázat P4: živé RF rámce, capture metadata, import a Proxmark5/BWM.
5. Navázat P5: benchmarky, optimalizace a integrace do aplikace.
6. Ověřit celý provoz na skutečném Proxmark5 + BWM.

## 7. Ověřovací pravidlo

Každá další změna se hodnotí proti originálnímu upstreamu a proti nativnímu klientovi. Rozlišujeme:
- zdrojový kód změněn,
- CI test prošel,
- multiplatformní build prošel,
- fyzický Proxmark5/BWM test prošel.

Úspěch jedné vrstvy se nesmí vydávat za ověření dalších vrstev.


## 8. Pojistka proti regresím způsobeným AI

Povinný kontrakt je v `docs/AI_CHANGE_GUARDRAILS.md`. CI nyní spouští `test:operator-parity`, který ověřuje zachování původních vstupních souborů, průchod neznámých příkazů přes katalog, ignorování legacy policy callbacků a přesné předání příkazu i úplného výstupu nativního klienta. Každá změna příkazových, transportních, evidenčních nebo exportních cest musí tento test zachovat. Samotný textový pokyn AI není pojistka; rozhodující je behaviorální test v CI.


## 9. Aktuální audit skrytých limitů a uchování dat

V poslední revizi byly odstraněny malé pevné stropy knihovny maker, historie maker, vlastních tlačítek, Work Orders a evidence Wireless Ledger. Makro historie již neodřezává starší běhy a makro engine nekrátí nativní výstup na 10 MB. Odeslání historie do AI planneru již neomezuje kontext na posledních 12 000 znaků. Export P0 manifestu nyní zachovává kompletní data ve výchozím stavu; redakce je samostatná výslovná volba. Reader Analyzer exportuje úplný výstup a jeho označení UI odpovídá obsahu.

Zůstávají pouze zdokumentované technické hranice: bezpečná celočíselná/strukturní validace, limity hloubky a počtu kroků makra, limity parseru manifestu a simulátorové rozpočty. Nejde o command allowlist ani o omezení nativního klienta. Při dosažení skutečného resource limitu musí aplikace zobrazit chybu a zachovat již uložené důkazy; nesmí potichu přepsat historii nebo zahodit starší data.


## 10. Pinned upstream regression baseline

`docs/UPSTREAM_PARITY_BASELINE.json` freezes all 299 files from upstream commit `690dae2adc2742665436486a52092771b6698605`, including Git blob hashes and the reviewed current hash/reason for each intentional fork modification. `pnpm test:upstream-parity` fails if an original file disappears or its content changes without a baseline update. The test also checks that the key Research Engine and workbench modules remain present. `.github/CODEOWNERS` assigns this baseline and the capability guardrails to `@sirvan0010-alt`; GitHub branch protection must require Code Owner approval for this to be an enforced human gate.


### Doplňky od poslední revize

- `.github/CODEOWNERS` — vlastník repozitáře pro kontrolu kritických změn.
- `docs/AI_CHANGE_GUARDRAILS.md` — povinná pravidla pro AI a lidské přispěvatele.
- `docs/UPSTREAM_PARITY_BASELINE.json` a `scripts/upstream-parity-baseline.test.mjs` — SHA baseline všech 299 původních souborů.
- `scripts/operator-parity-contract.test.mjs` — regresní test příkazového pass-through, zachování dat a nepřítomnosti skrytých limitů.
- `src/services/proxmarkTraceEvidence.ts`, `scripts/proxmark-trace-evidence.test.mjs` a `src/views/TraceAnalysisView.vue` — P4 import/export nativních trace souborů.
