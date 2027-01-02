# ProxmarkStudio — hlavní plán projektu

> Autoritativní pracovní plán bodů 0–17; bod 16 je průřezová bezpečnostní a kvalitativní vrstva. Stav implementace, CI a fyzického ověření se eviduje odděleně. Plán respektuje pořadí schválené uživatelem: **bod 3 → kompletně bod 9 → bod 4 → další body podle priority**.

- Repozitář: [sirvan0010-alt/ProxmarkStudio](https://github.com/sirvan0010-alt/ProxmarkStudio)
- Pracovní větev: `feature/wireless-workbench`
- Pull request: [#4](https://github.com/sirvan0010-alt/ProxmarkStudio/pull/4) — ponechat otevřený jako Draft.
- Upstream: [RfidResearchGroup/proxmark3](https://github.com/RfidResearchGroup/proxmark3)
- Nativní plugin: `xianglin1998/tauri-plugin-proxmark3` v0.2.9.
- **Předchozí CI základ k 29. 12. 2026:** větev `feature/wireless-workbench` měla před tímto konsolidovaným dokončením HEAD `de7fe86418115ddd48dabe04277250358f36898b`. Linux x64 a Windows x64 buildy, RFID golden tests, Semgrep, CodeQL a GitHub Actions security kontroly byly úspěšné; Android build ještě probíhal. Command Center testy odhalily jednu zastaralou kontrolu starého push-event modelu a upstream parity kontrola zastaralý blob SHA `pm3.ts`; obě příčiny jsou opraveny v tomto pracovním celku. OSV-Scanner je vyřazen z CI na výslovné přání uživatele; Gitleaks se nepřidává a automatické dependency updates se nespouštějí.

## 1. Závazná pravidla projektu

1. **Nativní Iceman/Proxmark klient zůstává jediným RFID enginem.** Studio je tenká UI/orchestrační vrstva nad existujícím klientem.
2. **Nevytvářet druhý BLE/USB transport, paralelní raw protokol ani duplicitní RFID engine.** Příkazy a telemetrie vedou přes existující nativní klient a jeho frontu.

**Závazné rozdělení odpovědnosti mezi repozitáři:**
- **Originální upstream `RfidResearchGroup/proxmark3`** vlastní firmware, RFID protokoly a příkazy, nativní Proxmark klient, jeho obecné USB/BLE/BWM a další transportní mechanismy, jejich reconnect a opravy chyb v těchto vrstvách. Pokud je příčina závady v této vrstvě, opravuje se upstream; ProxmarkStudio nesmí udržovat paralelní implementaci ani lokální workaround, který chybu dlouhodobě maskuje.
- **Repozitář nativního pluginu `xianglin1998/tauri-plugin-proxmark3`** vlastní chyby a obecné funkce specifické pro jeho Tauri/Android integrační vrstvu. Takové opravy patří do pluginu, ne jako kopie jeho nativního kódu do Studia.
- **ProxmarkStudio** vlastní aplikační UI, stav a orchestrace, uživatelské workflow, správu relací na úrovni aplikace, lokální bridge používaný Studiem, terminál, makra, evidenci, Research Engine a aplikační diagnostiku. Studio může bezpečně adaptovat a koordinovat upstream API, ale nesmí znovu implementovat firmware, RFID engine ani obecný nativní transport.
- **Pravidlo při nejasné příčině:** nejprve určit vrstvu, ve které závada skutečně vzniká, a doložit ji testem nebo reprodukcí. Opravit ji v repozitáři, který tuto vrstvu vlastní; ve Studiu provést pouze nezbytnou integrační změnu. Pokud je nutná změna ve více vrstvách, změny musí být oddělené a navázané na konkrétní upstream/plugin verzi.
3. Podporované platformy jsou **Android, Windows a Linux**. **iOS/macOS jsou vyřazeny** z produktových i povinných CI cílů.
4. **Žádná automatická redakce technických dat v zakázkovém protokolu:** úplné UID, klíče A/B, další technické identifikátory, zdrojový příkaz a kompletní nativní výstup se zachovávají. Export nesmí tyto údaje bez výslovného rozhodnutí uživatele maskovat.
5. Volitelná poloha je samostatné metadata, zadávané výslovně uživatelem, ručně upravitelné a smazatelné bez ztráty technických dat. Žádné skryté automatické ukládání polohy.
6. Žádné automatické opakování příkazů nebo maker po výpadku spojení. RF a stav měnící operace se spouštějí vědomě.
7. **Nepřidávat `hf 14a sniff`**, pokud o něj uživatel výslovně nepožádá.
8. Nezahrnovat PM5 Control Center do sledovaného projektu.
9. **Vynechat profily vyměnitelných/vlastních antén.** Uživatel jejich implementaci výslovně odmítl.
10. Fyzické testy PM5+BWM jsou odložené, protože zařízení není nyní k dispozici. Software/CI úspěch se nesmí vydávat za fyzické ověření.
11. Pracovat po jednom uceleném bodu, neparalelizovat body. Po každém commitu ověřit CI přesného nového SHA. **Nový commit nevytvářet, dokud relevantní CI aktuálního HEAD neskončí.** Při selhání stáhnout logy neúspěšných jobů, zjistit příčinu, opravit a znovu ověřit.
12. Při každém pokračování zobrazit přehled: hotovo, rozpracováno, zbývá a další krok.
13. **Reuse Before Build — povinná kontrola před novým vývojem.** Před vytvořením nové služby, frameworku, pluginu nebo testovací infrastruktury prověřit existující závislosti a veřejná řešení. Zaznamenat kompatibilitu, licenci, údržbu, bezpečnost a skutečný obsah implementace/testů. Výsledek klasifikovat jako (A) přímo použitelná funkce, (B) použitelný návrhový/testovací vzor, nebo (C) nutná vlastní implementace. Nepřidávat závislost jen proto, že existuje; nepřebírat kód bez kontroly licence a architektury. Tato kontrola platí pro všechny body 0–17.


## 2. Stavový model

- **DONE — software:** implementace a automatické testy v deklarovaném rozsahu dokončeny.
- **CI GREEN:** relevantní CI na přesném SHA úspěšné.
- **HARDWARE DEFERRED / NOT VERIFIED:** fyzické chování zatím nebylo ověřeno.
- **IN PROGRESS:** práce probíhá, nelze uzavřít.
- **PLANNED:** dosud neimplementováno.
- **BLOCKED:** čeká na externí závislost nebo bezpečné technické řešení.

Dokončení softwaru, CI a fyzické ověření jsou tři oddělené stavy.

## 3. Hlavní přehled bodů 0–17

| # | Oblast | Stav | Poznámka / pořadí |
|---:|---|---|---|
| 0 | Základní architektonická a bezpečnostní pravidla | ACTIVE — závazná | Platí pro všechny body |
| 1 | Smart Antenna | SOFTWARE IMPLEMENTED; hardware deferred | Automatické a bezpečné řízení LF/HF anténního kontroléru |
| 2 | Antenna Resonance | SOFTWARE IMPLEMENTED; hardware deferred | Skutečné měření přes nativní `hw tune` |
| 3 | Battery & Power telemetry | SOFTWARE DONE; CI GREEN; hardware deferred | Dokončeno v softwaru; fyzické měření až v bodu 15 |
| 4 | Native Client Stability | SOFTWARE DONE; CI GREEN; HARDWARE DEFERRED | 4.1 cooperative cancel + 4.2 application-level BLE/BWM ownership; fyzické PM5/BWM ověření v bodu 15 |
| 5 | Research Engine 6E + RFID Identity & Emulation Pipeline | 5.3.1 SOFTWARE CLOSED; 5.3.2 EXTERNAL AI BRIEF READY | Model, evidence, ledger a UI ověřeny; kompletní CI GREEN na HEAD 0640c793; generování kandidátů předáno externí AI |
| 6 | FR-RESEARCH-006 — automatická diagnostika LF/HF | SPECIFIED; implementation pending | Víceúrovňová řízená diagnostika |
| 7 | HF/LF Field Readers | PARTIAL / REMAINING | R-block recovery a Type2 NDEF read-only |
| 8 | RFID Scenarios A/B | SOFTWARE IMPLEMENTED; CI GREEN; hardware deferred | Identifikace a syntetická emulace čtečky |
| 9 | Terminal / Macro / App Stability / PM5 Power Management | SOFTWARE DONE; CI GREEN; HARDWARE DEFERRED | Softwarově uzavřeno 31. 12. 2026; fyzické PM5/BWM ověření v bodě 15 |
| 10 | Evidence Vault / Work Orders / Reader Analyzer | PARTIAL | Plná evidence, metadata a ověřené API |
| 11 | Wireless Workbench | IN PROGRESS | BLE/TCP stabilita a recovery bez druhého transportu |
| 12 | Connection Diagnostics / BWM | PLANNED / PARTIAL | Diagnostika spojení a BWM |
| 13 | Adaptive Android UI | PLANNED | Telefon, tablet a navigace |
| 14 | UX / Documentation / Release | PLANNED | Lokalizace, nápověda, kompatibilita a balíčky |
| 15 | Physical PM5+BWM validation | DEFERRED | Až bude hardware k dispozici |
| 16 | Continuous RFID Security & Quality Assurance | PARTIALLY ENABLED | Průřezové security CI; fuzz/HIL navazují po přípravě harnessu a hardware |
| 17 | Selektivní GitHub Actions / CI optimalizace | IN PROGRESS | Fail-closed klasifikace, modulové testy, podmíněné platformní buildy a povinný souhrnný výsledek; ověřeno GREEN |

## 4. Podrobný rozsah bodů

### Bod 0 — Architektura a pravidla

- Nativní Iceman klient je autoritativní implementace příkazů, RF protokolů a transportu.
- Frontend nesmí obcházet command queue ani vytvářet paralelní spojení.
- Zachovat upstream kompatibilitu a minimalizovat změny v klientovi/pluginu.
- Všechny výsledky označovat podle původu: nativní výstup, parser, heuristika, syntetická fixture nebo fyzické měření.
- Žádné falešné tvrzení o identifikaci čipu, autentizaci, úspěšném přístupu nebo dokončení operace.

**Akceptace:** architektonické kontroly a regresní testy potvrzují jedinou nativní cestu příkazů, zachování dat a bezpečné chování při odpojení.

### Bod 1 — Smart Antenna

- LF volby: 125, 134, 250, 375 a 500 kHz; HF 13,56 MHz.
- Respektovat skutečný PM5 anténní kontrolér a jeho mapovací registr; neplést konfiguraci kontroléru s frekvencí právě vynucenou konkrétní LF operací.
- Povolit nejvýše jednu LF frekvenci. High-Q je účinné pouze pro 125/134 kHz; mimo ně jej UI nesmí nabízet jako účinné nastavení.
- Bezpečný postup zápisu: nejprve načíst původní hodnotu, ověřit dostupnost kontroléru, validovat kombinaci, vyžádat potvrzení, zapsat a znovu načíst pro read-back.
- Při selhání čtení **nepoužívat výchozí konfiguraci a nepokračovat zápisem**.
- Rozlišovat uloženou konfiguraci a aktuálně aktivní frekvenci operace.
- Stav fyzické antény se nesmí odhadovat. Profily vyměnitelných/vlastních antén jsou výslovně mimo rozsah.

**Akceptace:** testy registru, validace kombinací, read-before-write/read-after-write, odmítnutí neznámého stavu a žádný zápis při chybě čtení. Fyzické ověření zůstává v bodu 15.

### Bod 2 — Antenna Resonance

- Měřit skutečné LF 125/134 kHz a HF 13,56 MHz pomocí podporované nativní cesty, zejména `hw tune`.
- Zobrazit skutečné naměřené hodnoty, čas měření, stav a případně graf.
- Žádné generované/falešné hodnoty ani graf bez zdrojových vzorků.
- Nejdříve ověřit dostupnost a význam polí ve výstupu konkrétní verze klienta/firmware.
- Lokalizace CS/EN/ZH.

**Akceptace:** parser golden fixtures, chybové a neúplné výstupy, žádná záměna rezonance za garantovaný dosah nebo kvalitu čtení. Hardware v bodu 15.

### Bod 3 — Battery & Power telemetry

<badge color="success">Software dokončen</badge>

- BWM bateriová telemetrie z existujícího nativního `hw status`.
- Background dotaz pouze tehdy, když je command queue volná, neběží automatizace a uplynula 1,5s prodleva po posledním příkazu.
- Při obsazené frontě dotaz přeskočit, nikoli zařadit za RFID příkaz.
- Ruční refresh zůstává okamžitý, pokud lze bezpečně získat exkluzivní slot.
- Timeout UI nesmí předstírat zrušení nativního příkazu; fronta zůstává obsazená až do skutečného dokončení.
- Zobrazovat stáří dat; starší než 45 sekund označit jako zastaralá.
- Ponechat poslední platnou telemetrii při přeskočení nebo chybě aktualizace.
- Žádné odhadované napětí/procenta.

**Důkaz:** commit `d8facac` a parity fix `67a0139`; Build a RFID CI pro `67a0139` úspěšné. Pozdější testovací a macro změny jsou na aktuálním HEAD `69dbc3d`, jehož Build CI, RFID PR CI a RFID push CI jsou úspěšné.

**Zbývá:** fyzicky ověřit telemetrii, standby proud, RGB LED a skutečné chování BWM na konkrétním PM5. To je bod 15, nikoli důvod znovu otevírat hotovou softwarovou část.

### Bod 4 — Native Client Stability

**Stav: bod 4.1 cooperative cancel je dokončen a CI GREEN; bod 4.2 je zúžen na aplikační správu BLE/BWM relace.**

**Rozhodnutí o rozsahu bodu 4.2:**
- **USB Proxmark5 → PC (Windows/Linux) se vyřazuje z vlastní reconnect opravy ProxmarkStudia.** Studio nebude vyvíjet vlastní USB reconnect mechanismus ani opravovat obecné USB chyby. USB zůstává podporovanou cestou přes existující upstream/plugin implementaci; případné závady se pouze přiřadí správné vrstvě a předají do repozitáře, který ji vlastní.
- **Obecné USB/BLE/BWM transportní chyby a reconnect nativního klienta patří do upstreamu `RfidResearchGroup/proxmark3`.** Chyby Tauri/Android integrační vrstvy patří do `xianglin1998/tauri-plugin-proxmark3`. ProxmarkStudio nebude kopírovat ani nahrazovat jejich implementaci.
- **Bluetooth BLE/BWM zůstává v bodu 4.2 pouze v rozsahu vlastní aplikační nadstavby Studia.** Nejprve se musí určit a doložit původ každé závady. Pokud vzniká v upstream klientovi nebo pluginu, nebude opravována v ProxmarkStudio; zaznamená se jako externí závislost/závada a případně se připraví reprodukce pro vlastnící repozitář.
- Studio smí opravovat pouze vlastní chyby v aplikační orchestraci BLE/BWM: souběžné pokusy, zastaralé výsledky, konzistenci stavu UI, vlastnictví a cleanup lokálního loopback bridge a bezpečné ukončení vlastní relace.
- Lokální loopback TCP bridge na `127.0.0.1` zůstává interním adaptérem pro předání dat do nativního klienta. Externí TCP, DNS, Wi-Fi, internet, RFCOMM a Android SPP nejsou součástí tohoto úkolu.
- **USB reconnect race testy a USB session lifecycle refactoring se z tohoto bodu odstraňují.** Ponechají se pouze testy, které ověřují sdílené aplikační invarianty a BLE/BWM nadstavbu, pokud jsou relevantní a nevyžadují zásah do obecného USB transportu.

**Nový název bodu 4.2:** `Application-Level BLE/BWM Session Management`.

**Akceptace 4.2:** audit prokáže, které závody vznikají přímo ve Studiu; opravit pouze potvrzené aplikační chyby. Ověřit souběh BLE connect/disconnect, disconnect během BLE bridge open, opožděné dokončení a late-success cleanup, opakované reconnect cykly a ochranu novější relace před zastaralým pokusem. Timeout nesmí být považován za skutečné zrušení nativní operace. Zachovat command queue a zákaz automatického replay. CI Android/Windows/Linux musí ověřit změny, které se skutečně týkají Studia. Pokud audit nepotvrdí chybu ve Studiu, implementační oprava se neprovádí a bod se uzavře jako bez lokální opravy s evidencí externí příčiny. Fyzické PM5+BWM ověření zůstává v bodu 15.

**Nově potvrzené aplikační závody (BLE/BWM scope):** `connectBle()` může zahájit nový pokus, zatímco předchozí BLE open ještě čeká; `disconnect()` nemusí vlastnit bridge, jehož otevření ještě neskončilo; timeout nativního `pm3.connect()` neukončuje podkladovou operaci. Opožděný úspěch starého pokusu proto nesmí odpojit ani uklidit novější relaci.

**Akceptace 4.2:** koordinace pouze BLE/BWM connect/disconnect na úrovni Studia, stale-attempt cleanup bez zásahu do novější relace, bezpečné pořadí native client → vlastní BLE bridge cleanup, deterministické testy souběhu a opožděného dokončení, následně CI Android/Windows/Linux. USB reconnect, obecný USB transport a Android USB/SPP lifecycle jsou mimo tento bod. Fyzické PM5+BWM ověření zůstává v bodu 15.

**Audit Reuse Before Build a nezávislá kontrola (1. 1. 2027, read-only):**
- `tauri-plugin-blec` (aktuálně používaná závislost) poskytuje BLE GATT vrstvu a Rust mock backend; jeho testy jsou využitelné jako referenční scénáře, ale mock nenahrazuje testování TypeScript koordinátoru ani globální nativní PM3 relace. Neprovádět změny v pluginu.
- `tauri-plugin-serialplugin` je pouze zdroj návrhových/testovacích vzorů pro sériové porty; nepřidávat jako závislost. `tauri-plugin-ble-central` nebyl shledán vhodnou náhradou.
- Vlastní `BleSessionCoordinator` zůstává nutný, protože BLE plugin nezná vlastnictví lokálního PM3 bridge ani globální nativní PM3 relace. Nesmí se z něj stát obecný transportní framework.
- Nezávislý audit na SHA `a3339574a318080a68265b7b31179483bd99d774` prokázal riziko, že opožděný BLE cleanup odpojí novější TCP relaci; dále nesoulad UI/nativního stavu při adopci obnovené relace, ztrátu vlastnictví po chybě `pm3.disconnect()` a opožděné vrácení timeoutu volajícímu. Tyto nálezy vyžadují opravu v aplikační vrstvě Studia.
- Koordinátor musí bezpečně vlastnit a vypořádat jednu globální nativní relaci napříč transportními přechody. Před každým přechodem z rozpracovaného BLE pokusu na jiný transport musí být BLE pokus zneplatněn; nesmí však dojít k zavedení vlastního USB reconnectu ani k refaktoringu obecného USB/SPP lifecycle.
- Obnovenou relaci lze adoptovat pouze tehdy, je-li její původ spolehlivě identifikován. Samotná adresa `127.0.0.1` / `localhost` nestačí k rozlišení BLE bridge od jiné lokální TCP relace. Při nejasném původu se musí zvolit bezpečný, explicitní stav a diagnostika, nikoli chybná klasifikace.
- Chyba `pm3.disconnect()` nesmí vést k falešnému uvolnění vlastnictví. Bridge lze zavřít pouze podle ověřené bezpečné strategie; další nativní connect nesmí začít, dokud není předchozí relace bezpečně vypořádána.
- Timeout musí oddělit odpověď volajícímu od interního vlastnictví nedokončené nativní operace. Nekončící Promise může znamenat stav `stuck`; aplikace nesmí spustit další nativní connect. Časovač pro `openBleBridge()` a časovač nativního connectu musí být posuzovány odděleně. Stav `stuck` lze uvolnit až po skutečném dokončení a úspěšném cleanupu, nikoli pouze v `finally`.
- Navržené testy musí zahrnout minimálně: BLE → TCP závod, obnovu/adopci relace, selhání disconnectu, okamžitý timeout volajícímu, nikdy nedokončený native Promise, late-success cleanup, opakované cykly a ztrátu linky během connectu. Store testy musí ověřit i pravdivost UI stavu.
- Nezávislá AI je auditorem, nikoli autorem změn. Její závěry se přijímají až po kontrole proti aktuálnímu kódu a reprodukovatelným testům.

**Statická kontrola dodaného patch 4.2 (1. 1. 2027; patch zatím není aplikován):**
- **R1 — vysoká, chybná adopce bridge:** `init()` správně označí obnovený loopback jako `unknown`, ale následně `bleSessions.adopt(loopback ? { close: () => stopBleBridge() } : null)` přiřadí neznámé relaci globální BLE cleanup. To odporuje pravidlu neodvozovat původ z `127.0.0.1` a může zastavit BLE bridge, jehož vlastnictví nebylo prokázáno. Neznámou relaci lze převzít pro nativní disconnect, ale bridge se nesmí zavírat naslepo; případný cleanup vyžaduje doloženou identitu/vlastnictví.
- **R2 — vysoká, ztráta vlastnictví při chybě bridge close:** `closeBridge()` v koordinátoru nastaví `owner.bridge = null` i po rejectu/timeoutu `bridge.close()`. Následné `release()` může nastavit `this.owner = null` a zahodit jedinou referenci na neuzavřený bridge. Oprava musí zachovat bridge ownership až do potvrzeného close; při neúspěchu musí zůstat stav blokující nový connect a další bezpečný pokus o cleanup.
- **Chybějící regresní testy:** `connection-session.test.mjs` neobsahuje odmítnutí/timeout bridge close ani opakovaný cleanup po selhání. Test obnovené `unknown` relace neověřuje, že `stopBleBridge()` není volán pro neznámý původ. Tyto testy jsou podmínkou akceptace.
- Historický závěr se vztahuje pouze k prvnímu kandidátnímu diffu. Nálezy R1/R2 byly následně vypořádány v aplikační implementaci a ověřeny regresními testy; finální stav je doložen zeleným CI runem `53173862633` na HEAD `2add43202660000f56da522d1614a7c51a4916f4`. Původní auditní záznam zůstává jako historie, nikoli jako aktuální blokace.

**Historické CI před finální opravou:** Build run `53127878543` selhal v Command Center/BLE/transport suite a required summary. Tento stav byl později opraven: finální CI run `53173862633` na HEAD `2add43202660000f56da522d1614a7c51a4916f4` dokončil všechny relevantní required checks úspěšně, včetně BLE coordinator, transport regression, Android, Windows, Linux, Native/Rust, TypeScript a RFID protocol tests. Původní neúspěšný run není aktuální stav bodu 4.2.


Audit zjistil:
- Nativní plugin v0.2.9 serializuje `execute_stream()`, `connect()` a `disconnect()` přes globální `PM3_LOCK`.
- `send_input()` zůstává vyhrazen pouze pro skutečný interaktivní prompt. Nesmí se používat jako cancel. Upstream `kbd_enter_pressed()` nejprve kontroluje `kbd_set_hook()`; aplikace používá atomický token-bound request a rozlišuje `requested` od `observed`. Pozorování znamená pouze to, že hook spotřeboval požadavek, nikoli potvrzení firmware. `SendCommandNG()` navíc kontroluje stav komunikačního vlákna pod TX mutexem před zařazením příkazu. Podrobnosti: `docs/PROXMARK3_NATIVE_PLUGIN_LIFECYCLE_AUDIT.md` §19.
- Nativní příkaz běží synchronně přes `pm3_console()` / `CommandReceived()`.
- `CloseProxmark()` ukončuje komunikační vlákno, ale samo o sobě nedokazuje bezpečné přerušení právě vykonávaného command dispatcheru.
- `CMD_BREAK_LOOP` funguje jen v podporovaných čekacích smyčkách; není univerzální násilné ukončení.
- MrBoogus implementace má užitečné principy potvrzení BREAK_LOOP a resetu parseru, ale její mutex nelze slepě kopírovat: běžná transakce může držet mutex a zabránit odeslání BREAK_LOOP.

Pořadí implementace po bodu 9:
1. **4.1 — cooperative cancel: HOTOVO.** Atomický token-bound request, requested/observed/not-observed stav, upstream hook a dead-transport TX guard jsou ověřené v CI.
2. **4.1 — UI: HOTOVO.** Macro, Terminal a Reader Simulation používají AbortSignal → `request_cancel`; žádný Enter ani `0x03` jako cancel. `send_input` zůstává pouze pro prompt.
3. **4.1 — dead transport: HOTOVO.** `SendCommandNG()` odmítne zařadit TX, pokud komunikační vlákno zemřelo; request sám neprovádí souběžný zápis.
4. Zabránit souběžnému disconnect/execute a závodům při reconnectu.
5. Zachovat nativní cleanup a upstream minimální diff; žádné násilné souběžné `pm3x_close()` během běžícího příkazu.

**Akceptace:** testy cancel závodů, timeoutů, odpojení, fronty, cleanup a opětovného připojení; CI Android/Windows/Linux. Fyzický test později.

### Bod 4.2 — aplikační vlastnictví jediné nativní relace (SOFTWARE DONE / CI GREEN)

- [x] Potvrzen zdrojový problém na HEAD `f98b183`: BLE disconnect potlačoval chybu koordinátoru a pokračoval k automatickému reconnectu; běžné transporty neměly jednotnou aplikační bránu pro již vlastněnou nativní relaci.
- [x] Přidána vlastní služba `NativeSessionOwnership` v ProxmarkStudio. Serializuje přístup k jedinému nativnímu PM3 klientovi ze stávajících BLE/TCP/USB/SPP vstupních bodů; u USB/SPP jde pouze o napojení na společnou ownership gate, nikoli o refactoring jejich transportního lifecycle.
- [x] Nový connect nejprve vypořádá předchozího vlastníka. Při chybě disconnectu zůstává vlastnictví zachováno a další connect je fail-closed; timeout volajícího nezruší interní čekání na skutečné dokončení nativního connectu.
- [x] BLE coordinator používá generaci původního BLE pokusu, nikoli aktuální globální generaci; starý bridge-open callback nemůže převzít generaci novějšího TCP/USB pokusu.
- [x] Neúspěšný ruční disconnect ponechá UI ve stavu `error`, zachová kontext transportu a u BLE nastaví link status `unknown`; nikdy nezobrazí úspěšné odpojení, pokud cleanup selhal.
- [x] BLE/TCP loss callbacks používají generation-gated cleanup; ne-BLE cleanup uvolňuje pouze přesně zachyceného vlastníka nativní relace, takže nemůže odpojit novější BLE/TCP session. Při přechodu se nejprve vypořádá BLE coordinator a teprve poté se smí otevřít nový nativní klient.
- [x] Startup adoption zaznamená vlastnictví existující nativní relace, ale neodvozuje BLE bridge z loopback adresy.
- [x] Změna existujícího upstreamového store je evidována v `UPSTREAM_PARITY_BASELINE.json` a vysvětlena v `UPSTREAM_PARITY_AND_EXPANSION_PLAN.md`; parity test zůstává zapnutý.
- [x] BLE coordinator uvolňuje pouze nativní relaci podle její uložené generace, nikoli libovolného aktuálního vlastníka.
- [x] BLE/TCP loss callback po každém asynchronním cleanupu znovu ověří generaci; starý callback nesmí naplánovat reconnect ani změnit stav nové relace.
- [x] USB/SPP presence polling, reconnect a obecný transport lifecycle zůstávají beze změny; stávající vstupní body pouze předávají nativní connect/release přes společnou ownership gate, aby neobešly jedinou nativní relaci.
- [x] Přidány behaviorální testy pro monotonic generation, failed disconnect/retry, late native connect, stale loss callback, adoption a opakované connect/disconnect cykly.
- [x] Nové behavior testy se importují z existujícího `scripts/ble-session-coordinator.test.mjs`; běží tedy v již povinném `pnpm test:ble-session`. `package.json` ani CI workflow se nemění, aby zůstala zachována upstream parity baseline.
- [x] Kandidát byl sloučen z validační větve `validation/native-session-gate-4-2` do `feature/wireless-workbench`; následné opravy BLE attempt generation a test assertions jsou součástí HEAD `2add43202660000f56da522d1614a7c51a4916f4`.
- [x] Kompletní CI run `53173862633` na přesném HEAD `2add43202660000f56da522d1614a7c51a4916f4` je GREEN: CI classifier, Native/Rust, Android/universal, TypeScript, Command Center/BLE/transport, RFID protocol tests, Windows x64, Linux x64 a required checks summary.
- [x] Bod 4.2 je **SOFTWARE DONE / CI GREEN**. Fyzické PM5/BWM ověření zůstává **HARDWARE DEFERRED** v bodu 15. Žádné změny upstream Proxmark3 ani nativního Tauri pluginu; žádný USB reconnect refactoring; žádný automatický replay RFID příkazů.

### Bod 5 — Research Engine 6E + RFID Identity & Emulation Pipeline

**Stav: 5.2 AUDIT COMPLETE; 5.3.1 SOFTWARE CLOSED / CI GREEN; 5.3.2 EXTERNAL AI IMPLEMENTATION PENDING.** Domain model, protocol profile fixtures, ledger persistence, manifest companion export/import, operator-entered identity UI and final regression hardening are implemented and verified on HEAD `0640c7934de1ecc9eb43476e3b03a3c779f3214a`. All exact-HEAD workflows are GREEN. This is a software-scope closeout only: no automatic live RF capture callsite or physical PM5/BWM validation is claimed. The identity model now preserves raw bytes, explicit representation metadata, versioned normalization provenance, exact profile ID+version and partial-bit uncertainty. The central registry covers ISO14443-A/B, ISO15693, FeliCa and the evidence-pending EM410x 64-bit LF logical-frame profile. EM410x is limited to an opaque 40-bit field; its separate frame validator checks 64-bit framing/parity. Wider LF families remain unsupported until separately evidenced. The identity model is not yet a replacement for the existing evidence ledger or a new persistence store.

#### 5.1 Stávající Research Engine 6E — zachovat a dokončit

- Audit šesti strategií: BitFlip, NibbleByteMutation, IncrementalDecremental, PatternBased, ChecksumBrute a ManufacturerPrefix.
- Ověřit algoritmy, matematické předpoklady, složitost, determinismus, limity, přerušení, deduplikaci a chybové stavy.
- HF/LF dekodéry, protokolová primitiva, technologický katalog, benchmark rychlosti/úspěšnosti a opakovatelná evidence.
- Porovnávat původní C# zdroje, současný TypeScript syntetický simulátor a nativní Iceman chování. Tyto implementace se nesmějí považovat za totožné jen proto, že používají podobné názvy strategií.
- Syntetická data, fixture a fuzzing nesmějí být vydávány za skutečné RF/protokolové ověření.

**Akceptace:** reprodukční test před každou opravou, golden fixtures, benchmark tam, kde je relevantní, a transparentní původ dat.

#### 5.2 Audit a vypořádání AI-generated návrhu — AUDIT COMPLETE

**Stav: AUDIT COMPLETE.** Audit zahrnul původní dodaný návrh i skutečné C# implementace v `sirvan0010-alt/proxmark` na PR #17 (`9634ed3adc8ef71dc55c5d65c38bc1d5f18c0133`) a PR #18 (`c4b7cc044525c58f774c7e56d00e306682aac038`). Jejich CI runs `51189583254` a `53065962524` jsou GREEN. Tyto výsledky ověřují C# větve, nikoli port do ProxmarkStudio.

Vstupní materiál: `Vložený text(20270101-012101).txt` (TypeScript návrh RFID Identity/Research Engine) a související C# zdrojové implementace v historickém repozitáři. C# kód není součástí aktivního ProxmarkStudio a nesmí se mechanicky kopírovat.

- [x] Zmapovat každý navržený soubor, typ, funkci a test proti aktuálnímu HEAD ProxmarkStudio; určit, co už existuje, co je duplicitní a co chybí.
- [x] Každou navrženou část přiřadit ke správné vrstvě současné architektury TypeScript → Tauri/Rust → nativní Proxmark klient. UI nesmí obsahovat protokolovou logiku a nesmí vzniknout druhý RFID engine ani paralelní transport.
- [x] Nezávisle auditovat datové kontrakty, bajtové a délkové validace, UID varianty, protokolové předpoklady, checksum/BCC/paritu, statistiku a skórování, determinismus, deduplikaci, limity CPU/RAM, cancellation, chybové stavy a provenienci.
- [x] Ověřit příkazy a jejich parametry proti připnuté verzi nativního klienta: názvy příkazů, argumenty, typy, výchozí hodnoty, podporované technologie a skutečný význam návratových stavů. Příklad příkazu v AI textu není důkazem správné syntaxe ani podpory firmware.
- [x] Prověřit práci se soubory: BIN/EML serializaci, délky a integritu, bezpečné cesty, existující Tauri file API a ochranu před nechtěným přepsáním.
- [x] Prověřit všechny přiznané chyby návrhu a testů, odstranit neexistující symboly a nahradit testovací předpoklady nezávislými golden vectors.
- [x] U každého nálezu rozhodnout: opravit a převzít, přepracovat podle existující architektury, ponechat pouze jako referenci, nebo odmítnout jako duplicitu/chybný návrh. Nepřenášet soubory mechanicky a nepřepisovat funkční existující moduly.
- [x] Výsledky zaznamenat do samostatného auditního dokumentu s ID nálezů, závažností, jistotou, zdrojovým místem, reprodukcí, doporučenou opravou a stavem.

**Výchozí evidence návrhu:** autor materiálu uvádí 20 testů, ale žádný nebyl spuštěn; build, CI a hardware nebyly ověřeny. V návrhu jsou výslovně přiznány chyby importu `createHidden` a použití `Classic1KSize()` místo `CLASSIC_1K_BYTES`. Chybí také dokončené napojení ukládání souborů a evidence na existující služby. Tyto body se musí ověřit proti aktuálnímu kódu; nejde o uzavřený seznam nálezů.

**Výstup:** [RFID Identity / Research Engine AI Proposal Audit](RFID_IDENTITY_RESEARCH_ENGINE_AI_PROPOSAL_AUDIT_2027-01-01.md) — detailní nálezy, rozhodovací mapa, přesné C# zdroje a CI evidence. Audit je dokončen; implementace se řídí bodem 5.3. AI návrh ani C# kód se automaticky nepřebírá jako zdroj pravdy.

#### 5.3 Cílové schopnosti — šest navazujících modulů

Pořadí níže zachovává šest požadovaných schopností. Jejich technické závislosti se budou řešit uvnitř jednotlivých etap; například analýza vzorků musí být dostupná před skórováním kandidátů, i když samostatný generátor kandidáty vytváří už v předchozí etapě.

**Závěrečný audit UI a regression hardening (2. 1. 2027):** Commit `0640c7934de1ecc9eb43476e3b03a3c779f3214a` obnovil chybějící import `saveWirelessLedger` při zachování `updateWirelessLedgerAtomically`. Kompletní CI pro přesný HEAD je GREEN: Build `53311922240`, CodeQL `53311922229`, Workflow Security `53311922211`, Security Analysis `53311922243` a OpenSSF Scorecard `53311915612`. TypeScript, Android/universal, Windows/Linux, Rust, RFID, Command Center/BLE/transport a security gates prošly. 5.3.1 je tímto uzavřen v softwarovém rozsahu. Live RF capture callsite ani fyzické PM5/BWM chování se tím nepotvrzují; obojí zůstává samostatně evidováno.

**5.3.1 Datový model skutečných RFID identit a validace**
- Zavést typovaný model pozorované identity pro podporované LF/HF rodiny a verze profilů.
- Oddělit beze ztráty: skutečně pozorované hodnoty, operátorem zadané hodnoty, syntetické/testovací hodnoty a odvozené hypotézy.
- Uchovávat technologii/profil, délku a pořadí bajtů či bitů, zdroj, čas, zařízení/firmware/klienta, validační výsledky a míru jistoty.
- Raw bajty zůstávají beze změny; byte/bit order a bit offset jsou explicitní metadata. Normalizovaná kopie vyžaduje verzi metody a zaznamenanou zdrojovou/cílovou reprezentaci.
- Částečné bitové pozorování se nesmí označit za kompletní identifikátor. Profil se vyhledává přes přesné ID i verzi; neověřený profil zůstává `unverified` a čekající normativní review je viditelně uvedeno jako warning.
- Aktuální registr pokrývá ISO14443-A/B, ISO15693, FeliCa a EM410x. EM410x je omezen na 64bitový již demodulovaný logický rámec a neprůhledné 40bitové pole; profil zůstává evidence-pending. HID, IO, AWID a další LF rodiny nejsou tímto přidáním automaticky podporovány.
- Validovat délky, rozsahy bajtů, strukturu a pouze ty CRC/BCC/paritní podmínky, které jsou doložené konkrétním profilem. Neznámý profil zůstává `unknown`; identita se nesmí odvozovat pouze z délky UID nebo prefixu.
- Navázat na existující `protocolProfileRegistry`, `wirelessTestLedger` a RunManifest. Nové identity se ukládají přímo k existujícím credential záznamům jako volitelné `rfidIdentities`; stará pole `identifier`/`rawData`, původní záznamy i schema ledgeru v1 zůstávají beze změny. RunManifest P0 1.0.0 zůstává neměnný a zachovává zpětnou kompatibilitu; export používá verzovaný, SHA-256 manifestově svázaný companion bundle `RfidIdentityEvidenceBundleV1`. Import ověřuje původní manifest, vazbu runId/hash a integritu identity záznamů; importované důkazy zůstávají `unverified` a nikdy neautorizují hardware akce. Uzavření 5.3.1 vyžaduje round-trip a backward-compatibility testy včetně raw bytes, UID/field dat a provenience.

**5.3.2 Generování kandidátních UID a jejich variant**
- Vytvářet kandidáty pouze z explicitně zvoleného vstupu, profilu a strategie; rozlišovat varianty od skutečně pozorovaných identit.
- Zajistit deterministický seed/reprodukovatelnost, tvrdé limity počtu kandidátů, času a paměti, cancellation, deduplikaci a úplnou provenienci použité strategie.
- Každý kandidát musí projít profile-aware validací a nést stav `valid / invalid / unverified`; syntaktická validita nesmí být prezentována jako důkaz vydání nebo funkčnosti credential.
- Generátor musí podporovat využití kandidátů v celém workflow aplikace včetně RF vysílání, emulace, maker a autorizovaného testování zákaznických karet i systémů. Integrace využívá existující command queue, cancellation a stavové řízení aplikace. Syntetické kandidáty, pozorované identity a odvozené hypotézy zůstávají jasně rozlišeny.

**Realizační předání:** `docs/RFID_CANDIDATE_GENERATION_EXTERNAL_AI_BRIEF_2027-01-02.md` obsahuje závaznou technickou specifikaci, kontrakty, limity, testovací a auditní požadavky pro externí implementaci. Externí AI implementuje; ChatGPT provádí samostatný audit, opravy a integraci až po obdržení skutečného diffu. Žádná implementace 5.3.2 zatím není deklarována.

**5.3.3 Analýza vzorků, rozpoznávání vzorů a skórování kandidátů**
- Importovat a normalizovat více vzorků bez tichého ořezávání nebo změny jejich původní reprezentace.
- Analyzovat délky, společné prefixy/suffixy, pozicové distribuce, sekvence, entropii a případné kontrolní součty pouze s přesně definovaným matematickým a protokolovým významem.
- Oddělit pozorované vlastnosti od heuristik a hypotéz; skóre musí mít vysvětlitelný rozpad na jednotlivé složky.
- Skóre není pravděpodobnost platnosti, identity výrobce, autentizace ani úspěchu na čtečce. Neověřený checksum nebo prefix nesmí být prezentován jako potvrzený údaj.
- Ověřit výpočty ručně spočítanými golden vectors, negativními vzorky, smíšenými délkami a adversariálními vstupy.

**5.3.4 Generování HID Prox H10301 identit**
- Implementovat samostatný typovaný formátový modul pro 26bitový H10301/Wiegand: facility code, card number, bitové pořadí a sudou/lichou paritu podle ověřené specifikace.
- Validovat rozsahy polí, bitovou délku, parity a round-trip encode/decode.
- Oddělit dekódovanou pozorovanou hodnotu od nově vytvořené syntetické/testovací hodnoty; uvádět přesný formát a provenienci.
- Testovat výhradně známými vektory a vlastními/autorizovanými testovacími hodnotami. Nepředpokládat, že syntakticky správný 26bitový kód je vydaným nebo autorizovaným credential.

**5.3.5 Sestavování MIFARE Classic 1K/4K dumpů BIN/EML**
- Zavést přesné modely paměťové geometrie Classic 1K a 4K, sektorů, bloků, trailerů a povinných délek.
- Vstupní bajty validovat v rozsahu 0–255; kontrolovat velikost, zarovnání, UID a metadata proti zvolenému profilu.
- Podporovat převod BIN ↔ EML s round-trip integritou, zachováním všech bajtů a explicitním hlášením neúplných/nezadaných bloků.
- Žádné tiché doplňování sektorových trailerů, transportních klíčů nebo výchozích hodnot. Jakékoli doplnění musí být výslovné, viditelné a samostatně auditovatelné.
- Oddělit sestavení datového souboru od zápisu na tag nebo jeho emulace; samotný builder nesmí provádět RF operace.

**5.3.6 Plánování emulace prostřednictvím příkazů Proxmark3**
- Vytvořit deklarativní plán kroků, nikoli druhý příkazový engine. Každý krok musí odkazovat na ověřený příkaz a verzi nativního klienta, typované argumenty, předpoklady, očekávaný výstup a chybové větve.
- Před spuštěním zobrazit preflight: kompatibilitu zařízení/firmware, dostupné resources, validaci vstupních dat, rozsah operace a požadované potvrzení operátora.
- Příkazy předávat výhradně přes existující nativní klient a command queue; žádný přímý paralelní transport ani obcházení fronty.
- Importovaný manifest nebo vytvořený plán nikdy sám o sobě neopravňuje ke spuštění. Plánování, potvrzení a skutečné spuštění musí být oddělené kroky; žádné automatické replay po odpojení.
- Testovat nejprve serializaci plánu a mock/fixture výstupy. Fyzické RF ověření provést samostatně na vlastním nebo výslovně autorizovaném testovacím vybavení.

#### 5.4 Samostatné audity deseti upstreamových souborů

Každý soubor je samostatná auditní položka. Originální zdroj se pouze připne a archivuje pro porovnání; upstream repozitář `RfidResearchGroup/proxmark3` se v rámci tohoto projektu nemění. Případná oprava nebo adaptace patří výhradně do ProxmarkStudio a musí mít vlastní testy. Každý audit zaznamená přesný upstream commit/blob SHA, účel a závislosti, vstupy/výstupy, nezávislé AI druhé názory, doložené nálezy a jejich jistotu, návrh adaptace, regresní testy a výsledek CI. Výstupy ukládat do `research/upstream/reports/AI_SECOND_OPINION/`.

- **5.4.1 — `client/src/cmdhf14a.c`:** HF ISO14443-A příkazy, argumenty, stavové větve a validace.
- **5.4.2 — `client/src/cmdhfmf.c`:** MIFARE Classic operace, dumpy, datové hranice a integrita.
- **5.4.3 — `client/src/cmdlfhid.c`:** LF HID dekódování, formáty a parity.
- **5.4.4 — `client/src/cmdlfem410x.c`:** EM410x framing, parity, varianty a dekodér.
- **5.4.5 — `armsrc/iso14443a.c`:** nízkoúrovňový ISO14443-A stavový automat, časování a RF hranice.
- **5.4.6 — `client/pyscripts/pm3_mfd2eml.py`:** MFD → EML, mapování paměti a zachování bajtů.
- **5.4.7 — `client/pyscripts/pm3_eml2mfd.py`:** EML → MFD, zpětná kompatibilita a round-trip integrita.
- **5.4.8 — `doc/commands.json`:** strojově čitelný katalog příkazů a soulad s klientem.
- **5.4.9 — `doc/cheatsheet.md`:** dokumentace, přesnost syntaxe a úplnost příkladů.
- **5.4.10 — `hidsio.c`:** HID I/O; před auditem ověřit přesnou cestu a umístění v připnutém upstream stromu, nepředpokládat kořen repozitáře.

Stav všech deseti položek: PLANNED. Žádný upstream soubor se nebude měnit. Audit nesmí odvozovat protokolovou správnost jen z komentáře nebo AI shody; tvrzení musí být doložena zdrojem, testem nebo explicitně označena jako hypotéza.

#### 5.5 Společné akceptační a validační brány

- Každý modul má samostatné kontrakty, pozitivní/negativní golden fixtures, testy hranic a testy poškozených vstupů.
- Povinné jsou determinismus, reprodukovatelnost, bounded memory/time, cancellation, přesná provenience a bezpečné chybové stavy.
- Původní data, normalizovaná data, generované hodnoty a odvozené hypotézy musí být v API i UI nezaměnitelné.
- File import/export musí projít round-trip testy a nesmí tiše měnit nebo ztrácet UID, bloky, klíče či metadata.
- Příkazové plány musí být ověřeny proti přesnému pinned klientovi; test parseru nebo mocku není fyzický test.
- Po každém uceleném implementačním celku spustit odpovídající testy a relevantní Android/Windows/Linux CI na přesném SHA. Commit je povolen až po dokončení povinné CI brány aktuálního HEAD.
- Stav softwaru, CI a fyzického ověření evidovat odděleně. PM5+BWM hardware test zůstává deferred, dokud není zařízení k dispozici.

**Související technické podklady:** `docs/RFID_RESEARCH_ENGINE_INVENTORY_AND_REPAIR_PLAN.md`, `docs/RFID_RESEARCH_ENGINE_PHASE_5_PLAN.md`, `docs/PROXMARK5_PHASE4_GENERATORS_AND_FUZZ_AUDIT.md` a upstream RRG/Iceman zdrojové soubory připnuté na konkrétní commit.

**Aktuální realizační krok (2. 1. 2027):** HEAD `0ab2122806d4a5ca2f03c43852253823cdca8977` má všech 22 CI checků GREEN, včetně Android/universal, Windows x64, Linux x64, RFID golden vectors, Command Center/BLE/transport, TypeScript, Rust, CodeQL, Semgrep, actionlint, zizmor, Dependency Review a Scorecard. Implementační commit `20ff55eb213c5dded655794c1a0c76b3b57d72ad` má rovněž CI GREEN. Raw/normalized reprezentace, přesné verze profilu a ochrana částečných bitů jsou CI ověřené. EM410x nyní dostává vlastní položku v centrálním registru (100–150 kHz, nominálně 125 kHz), přesnou verzi profilu, 40bitový neprůhledný identifikátor a odkazy na výrobní datasheet i připnutý upstream dekodér. Samostatné testy ověřují standardní a PSK paritu, framing, sloupcovou paritu, stop bit, skenování a dekódování. Profil zůstává evidence-pending, dokud nebude dokončeno širší pokrytí LF rodin a formální clause review; syntetické golden vektory nejsou fyzickým RF ověřením.

**Následující krok:** dokončit UI pro operátorem zadanou identitu, ověřit regresní testy a zelené CI přesného commitu. Poté uzavřít 5.3.1 a připravit úplné technické zadání pro externí AI k bodu 5.3.2. Zadání musí plně zohlednit RF vysílání, emulaci, makra a autorizované testování zákaznických karet i systémů.
 
### Bod 6 — FR-RESEARCH-006: automatická diagnostika LF/HF

**Stav: specifikace schválena, implementace čeká.**

Sekvenční orchestrátor:
1. Preflight: zařízení, firmware, klient, transport, schopnosti, oprávnění a plán.
2. Discovery: schválené LF/HF vyhledávací kroky; zvlášť evidovat nález, negativní výsledek, šum, timeout a nejednoznačnost.
3. Classification: normalizace protokolových polí, provenience a jistota `confirmed / probable / unknown / conflicting`.
4. Specialized detection: jen kroky odpovídající klasifikaci a potvrzené operátorem.
5. Detailní report: pozorování, interpretace, jistota, vynechané kroky, příkazy, čas, firmware a transport.

Bezpečnostní omezení:
- Klientský příkaz `auto` zůstává restricted; upstream může spouštět i `hf mf autopwn`.
- Aplikační orchestrátor musí být samostatný a nesmí automaticky volat `auto`/ `autopwn`.
- Žádné automatické hádání klíčů, autentizační útoky, zápisy, replay nebo emulace.
- RF kroky vyžadují výslovné potvrzení; po výpadku se nereplayují.

**Akceptace:** testy LF-only, HF ISO14443-A, neznámých technologií, šumu, konfliktů, specializovaných větví a reportů; CI včetně golden fixtures.

### Bod 7 — HF/LF Field Readers

- Dokončit HF ISO14443-A reader a LF EM410x/HID/IO/AWID watch scénáře.
- Přidat robustní R-block recovery a zpracování chyb/timeoutů.
- Přidat Type2 NDEF čtení pouze read-only.
- Stop používat jen u příkazů, u kterých je upstream mechanismus ověřen.
- Oddělit šum, timeout, chybný rámec, ztrátu transportu a skutečný negativní výsledek.
- Nepřidávat `hf 14a sniff` bez výslovného požadavku.

**Akceptace:** protokolové golden testy, regresní testy opakování a chyb, read-only garance pro NDEF.

### Bod 8 — RFID Scenarios A/B

**Software a CI dokončeny; fyzické ověření odloženo.**

- **A — Identifikovat HF/LF čip (read-only):** schválené `hf search` a `lf search`; `hf 14a info` jen při nalezeném ISO14443-A. Neprovádět automaticky `hf mf info`, pokud by spouštělo probing klíčů nebo autentizované čtení.
- **B — Otestovat čtečku syntetickým HF tagem:** základní režim `hf 14a sim -t 4 --uid <UID>`; rozšířený APDU režim přes existující `hf_14a_simapdu` skript, pokud jsou resources ověřené.
- B používá syntetické UID, potvrzení oprávnění, bounded běh a kooperativní cancel přes upstream hook při ručním stopu/po 15 sekundách; nejde o garanci ukončení.
- 15 sekund je okamžik odeslání požadavku na zastavení, nikoli garance ukončení v této lhůtě.
- Počet APDU výměn neprokazuje, že čtečka tag přijala, autentizovala nebo udělila přístup.
- Zachovat existující nativní stream/queue.

**Akceptace:** testy syntaxe, validace UID, resource check, UI přepínače, timeoutu, chyby odeslání stopu a přesných textů výsledku. Fyzické ověření v bodu 15.

### Bod 9 — Terminal / Macro / App Stability / PM5 Power Management

<badge color="warning">Aktuální priorita — nedokončeno</badge>

Tento bod se musí dokončit celý před zahájením implementace bodu 4.

#### 9.1 MACRO-001 — stabilní serializace a import/export maker

- Ověřená chyba: `toRaw(root)` odstraní pouze kořenový Vue Proxy; pokud je do objektu/pole výslovně vložen další reaktivní Proxy, `structuredClone(toRaw(root))` končí `DataCloneError`.
- Commit `69dbc3d` přidal pouze kořenové `toRaw()`; původní regresní test používal reaktivní kořen, ale neprokazoval samostatně vložený vnořený Proxy.
- Připravena oprava `src/services/commandCenter/plainData.ts`: rekurzivní rozbalení Proxy přes injektovaný `toRaw` callback, podpora polí, plain objektů, Date, Map a Set, detekce cyklů a odmítnutí nepodporovaných instancí před `structuredClone()`.
- Store maker i zachycení zakázkové evidence používají `clonePlainData(..., toRaw)`; regresní testy výslovně ověřují selhání starého postupu a zachování UID, Key A/B, zdrojového příkazu a polohy.
- Import JSON nadále prochází validací; technické hodnoty a metadata se nesmějí ztratit.
- Zachovat názvy, kroky, pořadí, podmínky, větvení, UID, klíče A/B a metadata evidence.
- Import nesmí ztratit technické hodnoty ani volitelnou polohu.
- Chybný import musí skončit srozumitelnou chybou a nesmí poškodit původní makro.
- **Auditní oprava 29. 12. 2026:** každé reálné makro rezervuje nativní příkazový stream jedinou runCommandSequenceExclusive() lease po celou dobu sekvence, včetně prodlev, dotazů technikovi a podmíněných větví. Každý executeStream() krok předává stejnou lease; běžné terminálové příkazy zůstávají za makrem ve frontě a background telemetrie se při aktivní sekvenci přeskočí. Přerušení aktivního nativního příkazu nadále používá existující sendInput() kanál.
- **Oprava queue lifecycle:** vrácený Promise běžného příkazu i celé sekvence se dokončí až po snížení pending a vyhodnocení idle waiterů, a to při úspěchu i chybě. Tím se odstraní závod, kdy příkaz již skončil, ale fronta se ještě krátce hlásila jako obsazená. Regresní test ověřuje obě větve.
- **Akceptace:** sekvence makra se nesmí prokládat terminálovým příkazem ani bateriovou telemetrií; po úspěchu, chybě i zrušení se lease uvolní a odložené příkazy bezpečně pokračují. Nový CI běh musí potvrdit přesný commit opravy.

#### 9.2 TERM-001 — terminál

- Kopírovat celý aktuální výstup i označený výběr.
- Implementováno: IndexedDB archiv příkazů a stream chunků, TXT/JSON export, copy-all/copy-selection a oddělení archivu od xterm scrollbacku.
- Doplněna omezená fronta archivu: maximálně 1 048 576 čekajících znaků včetně rozpracovaného zápisu; při přetížení se archivace explicitně označí jako neúplná a UI zobrazí varování, místo neomezeného růstu paměti nebo tichého zahazování.
- Čas chunku se zachytí při přijetí prvního stream chunku v dávce, nikoli až při pozdějším dokončení zápisu do IndexedDB.
- Opraven `finish()`: navazující `put()` se provádí přímo v `get.onsuccess`, tedy v aktivní IndexedDB transakci.
- Databáze se korektně zavře při `versionchange`, aby neblokovala migraci/novější verzi aplikace.
- Zobrazení terminálu nyní průběžně vyprazdňuje extrémně dlouhé řádky po částech; úplný surový výstup zůstává odděleně v archivu.
- Přidány unit testy fronty: pořadí dávek, timestamp přijetí, limit čekajících dat, explicitní overflow a selhání zápisu.
- `fake-indexeddb` integrační testy pokrývají zápis/čtení příkazů a chunků, řazení, timestampy, zachování UID a klíčů A/B, TXT/JSON export, prázdný archiv a zavření DB. Copy-limit regresní test ověřuje, že překročení limitu při sestavování hlavičky příkazu i při čtení chunků vrátí aplikační chybu bez abortu readonly transakce a archiv zůstane následně použitelný.
- Export TXT/JSON nyní čte IndexedDB přes kurzory a vytváří Blob po částech; clipboard limit se vynucuje během čtení, nikoli až po sestavení celého archivu.
- Unit testy quota a transaction abort jsou doplněny. Na HEAD `94f227b` zůstává jediná chybná assertion v testu abortu: běžící archiv má `outputChars=0` až do `finish()`; oprava testu je připravena. Zbývá ověřit CI a následně provést velkoobjemové testy v reálném WebView a fyzické ověření Android/desktop exportu. Fronta archivu je pouze omezená; nepředstavuje nativní backpressure a při overflow se běžící nativní příkaz automaticky nepozastaví.
- Nezaměňovat xterm scrollback limit za úplnou historii běhu.
- Zachovat dlouhý nativní výstup odděleně od zkráceného UI bufferu.
- Ověřit Android touch selection/copy, desktop, export a velké objemy dat.

#### 9.3 APP-001 — stabilita dlouhého výstupu a makro běhu

- Prověřit incident `hw detectreader`, při němž vysoký počet `HF 13.56MHz Field Change` řádků předcházel pádu aplikace. Příčina zatím není definitivně potvrzena.
- Audit upstream nativního pluginu v0.2.9 odhalil, že execute_stream() současně streamuje chunk události do UI a průběžně ukládá celý výstup do neomezeného Rust Vec, který následně vrací jako jeden output string. To vytváří druhou úplnou kopii vysokofrekvenčního výstupu a je silný kandidát na příčinu paměťového pádu.
- Implementace v overlay ověřeného pluginu 0.2.9: `collectOutput` je volitelný parametr Tauri stream příkazu (výchozí `true`), terminál jej nastavuje na `false`; nativní vrstva proto neuchovává druhou kompletní kopii výstupu. Rust vrací počet předaných Unicode znaků, frontend jej porovnává s doručenými událostmi a při nesouladu označí archiv jako neúplný. Výstupní události se slučují do dávek do 16 KiB / nejméně jednou za 16 ms; chyba emitování se vrací jako explicitní `TERMINAL_STREAM_EVENT_DELIVERY_FAILED`. Patcher fail-closed ověřuje přesné SHA-1 blob otisky zdrojů pluginu 0.2.9. První CI běh na SHA `0d3966a17dbe821a34999c25f316fd4cd00c026a` odhalil chybně escapovaný JavaScript template literal v `pm3.ts` a chybějící aktualizaci parity hashe `package.json`; Android/Windows/Linux buildy a TypeScript kontrola proto selhaly. Regresní sada přesto prošla 172 testy. Následující oprava řeší syntaxi a parity hash, čekání na stream marker i při nativní chybě, zachování úplného makro výstupu při chybě/přerušení a uvolnění UI bufferu při odpojení. CI na SHA `8600434d6d330bb8ee797e3ab85d29b5b16254af` potvrdilo: 168/169 regresních testů prošlo; jeden selhal na Node ESM importu bez `.ts` u makro enginu. Android/Windows buildy a linuxový resolver test selhaly kvůli neimportovaným `Instant`/`Duration` v patchovaném Rust souboru; jde o chybu patcheru, ne upstream pluginu. Oprava kvalifikuje `std::time::*`, přidává regresní assertions a doplňuje `.ts` runtime importy. OSV-Scanner zůstává samostatně červený kvůli známým 14 advisory matchům v šesti závislostech; příčina dřívějšího pádu aplikace zatím není fyzicky potvrzena.
- Zkontrolovat frontu výstupu, dávkování, backpressure, vykreslování, paměť, lifecycle obrazovky a transport.
- Oddělit úplný log od omezeného terminálového zobrazení.
- Zajistit bezpečné uvolnění streamů a zdrojů při stopu, odchodu z obrazovky a odpojení.
- Opravit lifecycle terminálu: příkaz drží referenci na původní xterm; po odpojení/unmountu se zruší pouze čekající spuštění a potlačí zápisy do UI, zatímco běžící nativní příkaz doběhne a úplný výstup se dál archivuje.
- Přidat dokončovací bariéru streamu na stejném Tauri event kanálu jako chunky; kontrola `streamed_chars` proběhne až po doručení finálního markeru do JS callbacku.
- Omezit pouze reaktivní makro preview na posledních 65 536 znaků na krok; úplný výstup se nesmí ztratit, zkrátit ani redigovat a bude uložen v samostatném archivu běhů maker. Historie a evidence mají držet archivní referenci, ne další kopii velkého textu.
- Při makru nativní výstup sbírat pouze jednou ve frontendové části (native `collect_output=false`); chunky průběžně ukládat do IndexedDB archivu. `MacroRunResult`, historie, AI analýza a zakázková evidence mají používat archivní reference; úplný výstup musí být obnovitelný i při chybě streamu a při přerušení. Náhled UI zůstává omezený.
- Makra musí zachovat sekvenční běh a nesmí spouštět souběžné RFID příkazy.
- Přidat regresní test dlouhého rychlého výstupu a ověřit chyby importu/exportu.
- **Implementační stav APP-001 (uzavřeno softwarově 31. 12. 2026):** archivní služba je napojena na `MacrosView.vue`/MacroEngine; native pull raw/text dávky ukládá atomicky do IndexedDB a dlouhodobé stavy používají omezené preview a `archiveRef`. Historie, AI Planner, capture, plannerObservation a Work Orders používají archivní reference nebo načítání úplného výstupu na vyžádání. APP-001.5 Work Orders reference je hotová. Cancellation status/reason a zátěžová obnova více přerušených segmentů jsou ověřeny na CI run `53047120507`, SHA `71da6ac0af1b53c693cdba4eeb8c6ad2f27aebc4`. Reálný Android WebView CDP quota test, skutečný `QuotaExceededError`, persistence po WebView recreation a recovery po force-stop celého Android procesu jsou zelené. APP-001.6 Android velkoobjemový export/import ověřil 8 MiB raw + 8 MiB text (512+512 chunků po 16 KiB), exportní Blob větší než 18 MiB, metadata/segmenty, sekvence a FNV-1a integritu obou datových proudů po importu do čisté IndexedDB databáze. Kompletní Build run `53048912960` na SHA `3956b6e142f91d9f1cde67162d89e88983404828` a všechny relevantní security workflows jsou GREEN. **APP-001 je softwarově uzavřen; fyzické PM5/BWM ověření zůstává výhradně v bodě 15.**
- **APP-001.1 — nativní pull stream (hotovo, CI GREEN):** overlay pinned pluginu `tauri-plugin-proxmark3` v0.2.9 doplňuje `start_stream`, `read_stream_chunk` a `close_stream`. Nativní C callback předává původní bajty přes bounded `sync_channel` (16 bloků, každý nejvýše 4 KiB); frontend čte nejvýše 4 bloky na jeden pull. Callback používá pouze `try_send`, při prvním overflow přepne stream do sticky overflow stavu, přesně počítá zahozené bajty a dál vyprazdňuje C reader. Pull API vrací `producerDone`, návratový kód/chybu, overflow a počet ztracených bajtů. Nativní worker drží `PM3_LOCK` po celou dobu příkazu; startup handshake potvrzuje získání locku před návratem `start_stream`. Registry je spravována v Tauri pluginu a při opuštění spotřebitele zůstává fronta omezená, takže C reader není blokován IndexedDB ani UI. Patcher fail-closed ověřuje zdrojové SHA a přítomnost všech tří příkazů/registrace; přidány regresní testy patcheru pro raw bytes, bounded queue, lifecycle a registraci. **Podbod je implementován a CI GREEN; fyzické PM5/BWM ověření zůstává samostatně odloženo do bodu 15.**

- **APP-001.4 — historie a AI analýza přes archivní reference:** historie běhů ukládá pouze bounded preview a `archiveRef`; při požadavku „Analyzovat výstup v AI“ se úplný text každého dokončeného příkazového segmentu načte z IndexedDB až na vyžádání. Nedokončené/poškozené segmenty se nikdy nevydávají za úplný výstup: AI vstup obsahuje zřetelné upozornění a případný omezený náhled je označen jako náhled. Chybějící archiv blokuje analýzu místo tichého použití neúplných dat. Legacy záznamy bez reference zůstávají kompatibilní. Přidány regresní testy úplného výstupu, neúplného archivu, chybějící reference a legacy historie.

#### 9.4 PM5 Power Management — rozděleno na implementační podbody

**Stav k 31. 12. 2026: 9.4.1–9.4.6 softwarově dokončeno a CI GREEN** na SHA `1ff30a9bd7ba07ea27020b2aa78ece6a4dd26f18`. Globální bateriový indikátor a bezpečné řízení BWM auto-off prošly TypeScript, device-info, battery-indicator, PM5 power-management, Android, Windows, Linux a bezpečnostními kontrolami. Fyzické PM5+BWM ověření zůstává výhradně v bodě 15.

- 9.4.1–9.4.3: fronta/telemetrie, parser timeoutu a obnova firmware defaults implementovány; relevantní CI ověřeno na předchozích commitech.
- 9.4.4: samostatná route `/power-management`, firmware status přes idle-only lease, timeout presets/custom v minutách, save, disable-idle a potvrzovaná obnova defaults; read-only `pm5 bwm powersave`. CI na `37e4834f` prošlo pro Android/universal, Windows/Linux x64, Command Center, RFID golden vectors, upstream parity a security. OSV Scanner zůstává samostatný dependency debt; aktuální běh na HEAD `5905c1f` hlásí 15 advisories v 7 balíčcích (3 Critical, 2 High, 5 Medium, 5 Unknown). Automatický upgrade bez triage se neprovádí.
- 9.4.5 – první implementační iterace: globální `BatteryIndicator.vue` ve frameless desktop titlebaru, mobilní hlavičce, širokém/tabletovém sidebaru a terminálové liště; rozbalovací detail zobrazuje SOC, napětí, podepsaný proud, stav nabíjení a teplotu pouze pokud jsou v parseru. Centrální polling každých 15 sekund pouze při viditelné aplikaci a připojení; volá stávající `refreshBattery({ background: true })`, který přeskočí obsazenou frontu/makro a dodržuje cooldown. Duplicitní polling na Battery stránce odstraněn. Semafor 50–100 zelená, 20–49 oranžová, 10–19 červená, 0–9 kritická červená; chybějící SOC neutrální. Přidány testy hranic a stáří vzorku. Fyzické ověření PM5+BWM zůstává pending.
- Samostatná stránka Power Management a bezpečné nastavení BWM idle auto-off.
- Časové hodnoty se v UI zobrazují v minutách/hodinách; sekundy se používají pouze v interním převodu na firmware CLI.
- Přidat akci **Výchozí firmware**, která obnoví výchozí hodnoty PM5 firmware: hlavní auto-off povolen, idle timeout vypnutý (0 s), USB unplug auto-off zapnutý. Jde o výchozí hodnoty definované firmwarem `armsrc/appmain.c`: `g_autooff_enabled=true`, `PM5_AUTOOFF_IDLE_MS=0`, `g_autooff_unplug=true`.
- Výchozí akce není totéž co „Vypnout idle auto-off“: obnovuje také výchozí USB unplug pravidlo. Před potvrzením musí UI jasně upozornit, že po odpojení USB může PM5 přejít do skutečného vypnutí. Samostatné ovládání unplug/powersave se do UI nepřidává.
- Před zápisem vždy načíst úplný aktuální stav. Neúplný/nepodporovaný stav znamená fail-closed bez zápisu.
- `pm5 bwm idle -t <sekundy>` má firmware rozsah 1–604800 s; UI nabízí celé minuty 1–10080 min. Převod minuty × 60 musí být bezpečný a testovaný.
- Firmware CLI SET automaticky nastavuje hlavní auto-off enable na true. Proto před každým zápisem vyhodnotit aktuální unplug trigger a upozornit na případnou aktivaci již uloženého USB vypínání.
- Sekvence read → confirm → write → read-back musí držet jedinou command-queue lease; žádné vnořené `pm3.execute()` uvnitř rezervované fronty.
- Zobrazovat pouze skutečně dostupnou telemetrii. Neznámé USB/BLE/BWM hodnoty se nesmějí odvozovat z pouhého stavu transportu.
- Žádné tlačítko okamžitého vypnutí PM5: veřejný bezpečný příkaz nebyl potvrzen. Rozlišovat vypnutí, standby a odpojení aplikace.
- Trvalý bateriový indikátor bude vpravo nahoře na všech obrazovkách včetně terminálu; zobrazí skutečné procento, stav nabíjení a zastaralost/neznámý stav. Kliknutí otevře Battery stránku. Telemetrie se aktualizuje jen při volné frontě a s cooldownem; RFID operace nesmí být přerušena. Upstream BWM `hw status` poskytuje SOC v %, napětí, proud v mA a podle dostupnosti také teplotu a kapacitní údaje; parser `src/services/deviceInfo.ts` již zpracovává `socPct`, `voltageMv`, `currentMa` a `tempC10`. 9.4.5 proto propojuje existující ověřený parser s globálním UX, nevytváří nový parser ani odhadované hodnoty. Proud zachovává znaménko: kladný při nabíjení, záporný při vybíjení.

##### 9.4.1 — Queue foundation a bezpečné čtení telemetrie
- Přidat idle-only a background multi-command sequence reservation s lease.
- Opravit současné `refreshBattery()`, které rezervuje frontu a uvnitř znovu volá `pm3.execute()`; nahradit ho `executeWithLease()`.
- Testovat, že rezervovaná sekvence neumožní vnořenému příkazu čekat za sebou samým, a že background refresh přeskočí obsazenou frontu.
- **Akceptace:** command queue, TypeScript build a Command Center regresní testy.

##### 9.4.2 — Firmware stav, limity a bezpečné nastavení
- Parser úplného `pm5 bwm idle` stavu včetně `enabled`, `idle_s`, `unplug`, `persisted` a kompatibility staršího firmware.
- UI zobrazuje timeout v minutách (1–10080); převod na sekundy probíhá pouze při sestavení CLI příkazu.
- Změna timeoutu: read-before-write, explicitní potvrzení vedlejšího účinku hlavního auto-off enable, zápis a read-back.
- Pokud nelze zjistit unplug stav nebo firmware vrátí neúplný status, zápis zablokovat.
- **Akceptace:** testy parseru, limitů, starého firmware, chyb a zachování unplug nastavení.

##### 9.4.3 — Výchozí firmware a reset nastavení
- Tlačítko **Výchozí firmware** obnoví přesně: enabled=on, idle=off (0 s), unplug=on.
- Aktuální upstream CLI nemá jediný atomický reset příkaz. Provedení bude jedna queue lease se sekvenčními `pm5 bwm unplug --on` a `pm5 bwm idle --off`, následované opětovným načtením úplného stavu.
- Před potvrzením jasně sdělit, že unplug auto-off bude zapnutý a odpojení USB může PM5 vypnout.
- Při částečném selhání načíst skutečný stav a zobrazit, které hodnoty se změnily; nikdy nehlásit úspěšný reset bez read-back.
- **Akceptace:** testy výchozích hodnot, partial failure, read-back a potvrzovacího dialogu.

##### 9.4.4 — Power Management UX
- Samostatná stránka a navigační položka s aktuálním stavem BWM, idle timeoutem a jasným stavem podpory firmware.
- Předvolby a vlastní timeout v minutách; žádné zobrazování sekund uživateli.
- Samostatné akce **Uložit**, **Vypnout idle auto-off** a **Výchozí firmware** s odlišnou sémantikou.
- USB unplug a BWM powersave pouze informativně; bez samostatných přepínačů.
- **Akceptace:** desktop/mobile layout, klávesnice, potvrzení, disabled/loading/error/stale stavy a CS/EN/ZH.

##### 9.4.5 — Trvalý bateriový indikátor
- Globální komponenta vpravo nahoře, viditelná ve všech routách včetně terminálu a mobilního rozhraní.
- Zobrazit procento pouze z reálné telemetrie; bez dat zobrazit neutrální neznámý stav, zastaralá data viditelně odlišit. Zdrojem jsou existující `BatteryInfo.socPct`, `voltageMv`, `currentMa`, `chargeState` a `tempC10` z parseru `src/services/deviceInfo.ts` a nativního `hw status`; žádné dopočítávání SOC z napětí.
- Kliknutím otevřít Battery stránku; přístupnost přes aria-label/title.
- Použít stávající connection store a nativní PM3 transport; žádný nový transport ani samostatný battery store.
- Desktop: kapsle s ikonou baterie a procenty; po rozkliknutí napětí, proud v mA, stav nabíjení a teplota, pokud ji firmware skutečně hlásí. Mobilní zobrazení zachová ikonu a procenta; detailní hodnoty budou po rozkliknutí.
- Semafor SOC: zelená 50–100 %, oranžová 20–49 %, červená 10–19 %, kritická červená 0–9 %. Chybějící SOC má neutrální unknown stav; nikdy se nesmí nahradit hodnotou odvozenou z napětí.
- Rozlišovat charging / pre-charge / discharging / complete / idle / unknown; zachovat znaménko proudu z parseru.
- Background polling pozastavit nebo přeskočit při RFID příkazu, streamu, makru či jiné aktivní queue automatizaci. Použít pouze stávající idle-only background lease a cooldown; žádné čekání za RFID příkazem.
- Všechny chybějící jednotlivé hodnoty zobrazit jako `—`; fyzické ověření skutečných údajů zůstává deferred do bodu 15.
- Background aktualizace pouze při volné frontě a po cooldownu; nevyvolávat dotaz během RFID příkazu/makra/streamu.
- **Akceptace:** všechny routy, mobil/desktop/terminál, unknown/stale/connected/disconnected, žádné překrytí ovládacích prvků.

##### 9.4.6 — Integrace, testy a uzavření
- Android/universal, Windows x64, Linux x64; Command Center, queue, device-info a upstream parity testy.
- Security workflows: CodeQL, Semgrep, GitHub Actions Workflow Security a OpenSSF Scorecard. OSV Scanner je vyřazen z CI na výslovné rozhodnutí uživatele; žádné automatické dependency upgrady se nespouštějí.
- Fyzické ověření timeoutu, skutečného vypnutí a odběru zůstává odloženo do bodu 15.

#### 9.5 Ověření a uzavření bodu 9

**Závěrečný audit bodu 9 — 31. 12. 2026:** všechny softwarové akceptační brány 9.1–9.4 jsou splněny a CI GREEN na SHA `1ff30a9bd7ba07ea27020b2aa78ece6a4dd26f18`. 9.1 MACRO-001: import/export, vnořené Vue Proxy, zachování technických hodnot a serializace maker; Command Center testy prošly. 9.2 TERM-001: copy-all/copy-selection, IndexedDB archiv, TXT/JSON export, omezená fronta a dlouhý výstup; relevantní regresní testy prošly. 9.3 APP-001: archiv, native pull, cancellation/recovery, skutečná Android WebView kvóta, process-death recovery a 16MiB Android export/import; detailní evidence je v APP-001 closeout výše. 9.4 PM5 Power Management: ověřen globální 15s battery polling pouze při viditelné aplikaci a volné command queue, indikátor v desktop titlebaru, mobilní hlavičce, sidebaru a terminálu, reálné/unknown/stale stavy bez odvozování SOC, read-before-write a read-back pro BWM nastavení a bezpečná obnova firmware defaults. Žádné okamžité vypnutí PM5 se nepřidává. Fyzické měření standby proudu, LED, reálného vypnutí a ověření PM5+BWM zůstává deferred do bodu 15. **Bod 9 je uzavřen softwarově; další implementační bod je 4 — Native Client Stability.**


- Testy maker včetně nested Vue proxies, import/export a evidence.
- Testy terminálového copy-all, výběru a exportu.
- Testy dlouhého výstupu, backpressure, lifecycle a cleanup.
- Testy Power Management příkazů, validace, potvrzení a blokování při aktivní RFID práci.
- CI Android, Windows, Linux a RFID/Command Center.
- Fyzické měření standby proudu, LED a vypnutí je odloženo do bodu 15; bod 9 lze uzavřít softwarově pouze pro ověřitelné softwarové chování a jasně označit hardware jako deferred.

**Aktuální stav:** MACRO-001 je implementován a jeho CI brána byla zelená. TERM-001 má implementované IndexedDB archivování, omezenou frontu s explicitním overflow stavem, copy-all/copy-selection a TXT/JSON export. CI na HEAD `18673f49ef37e374d5f4e2f522669719008176e4` potvrdilo Android/universal, Windows x64, Linux x64, Command Center/engine, RFID command/upstream parity regressions, protocol golden vectors, CodeQL, Semgrep, Actionlint, zizmor, Scorecard a Dependency Review. OSV-Scanner zůstává samostatně neúspěšný kvůli známým dependency advisories; aktuální počet na HEAD `5905c1f` je 15 v 7 balíčcích; nejde o regresi TERM-001. TERM-001 je softwarově uzavřen; fyzické ověření dlouhého výstupu je odloženo do bodu 15. Commit `164315315a8f56bb4f8b1065b1227b1f5ddd640d` opravil `zh.ts` parity otisk; následné CI potvrdilo Android/universal, Windows x64, Linux x64, protokolové golden vectors, CodeQL, Semgrep, Actionlint, zizmor a Scorecard. Všechny samostatné terminálové/Command Center testy včetně integračních testů archivu proběhly, ale RFID parity a navazující Command Center job skončily pouze kvůli neaktualizovanému otisku `src/views/TerminalView.vue` (baseline `383d7f4058858238b807c54e64b5ec6a14b92b07`, skutečný blob `d3c1068700097d990e599cbde8912ad42d8f510a`). Android, Windows a Linux buildy jsou zelené. Tento commit aktualizuje přesně tento otisk a zdokumentuje důvod; následné CI musí znovu potvrdit parity a celý testovací job, než bude TERM-001 uzavřen. OSV-Scanner samostatně hlásí 14 známých advisory matches (6 balíčků, 3 critical, 2 high, 4 medium, 5 unknown); jde o samostatný dluh závislostí, nikoli regresi TERM-001. Bod 9 jako celek není hotový. Na HEAD `8feeec5b6d0fc657bad89ac1576f595a0cd3cf7c` dne 28. 12. 2026 doběhlo CodeQL zeleně, ale Build selhal: patcher kvůli změněnému upstream anchoru `std::time::Instant::now()` a Command Center harness kvůli importu `macroValidation.ts`. Oprava patcheru zachovává původní upstream anchor a používá plně kvalifikované `std::time::*` pouze v generovaném Tauri commandu; makro engine vrací extensionless importy pro CommonJS test harness. OSV-Scanner nadále hlásí 14 známých advisory findings a je veden jako samostatný dependency debt.

### Bod 16 — Continuous RFID Security & Quality Assurance

**Stav: CI základ nasazen; rozšiřování RFID fuzzingu a nativních sanitizerů navazuje po přípravě cílových harnessů.**
Tento bod je průřezový pro aplikaci, nativní bridge, RFID protokolové dekodéry, CI workflow a pozdější fyzické PM5+BWM testy. **Nemění schválené pořadí práce 3 → kompletně 9 → 4.**

#### 16.1 CodeQL — statická analýza zdrojového kódu
- GitHub CodeQL pro JavaScript/TypeScript, Rust, C/C++ a GitHub Actions workflow.
- Použít podporovaný režim bez plného buildu pro Rust a C/C++; build CI zůstává samostatnou kontrolou.
- Bezpečnostní dotazy; výsledky publikovat jako code-scanning alerty.
- CodeQL není RFID protokolový validátor a nenahrazuje golden testy.

#### 16.2 Semgrep — bezpečnostní vzory a vlastní pravidla
- Spouštět pravidla security-audit a OWASP Top 10.
- Postupně doplnit projektová pravidla: neověřené příkazy, nebezpečné zacházení se vstupem, obcházení command queue, nebezpečný souběh transportu a RFID operací, nesprávné zacházení s chybovým stavem.
- Výsledky triagovat; výjimky musí mít zdůvodnění a nesmí se přidávat jen kvůli zelenému CI.
- Community scan má omezení v mezifunkční analýze; nepovažovat jej za úplný pentest.

#### 16.3 Závislosti — Dependency Review (informativní)
- Dependency Review zůstává na pull requestech pro změny manifestů a lockfiles.
- Výsledek je informativní (`continue-on-error`); nesmí blokovat build ani testy.
- Pokud GitHub Dependency Graph není zapnutý/dostupný, workflow vypíše upozornění. Ruční zapnutí lze zvážit samostatně v GitHub Settings → Security and analysis → Dependency Graph.
- **OSV-Scanner byl na výslovné rozhodnutí uživatele vyřazen z CI.** Historické OSV nálezy zůstávají pouze historickou evidencí; jejich vyřazení z CI neznamená, že byly opraveny.
- Neprovádět automatické aktualizace závislostí jako náhradu za OSV-Scanner. Bezpečnostní posouzení závislostí řešit odděleně pouze na výslovnou žádost.
- Nevynucovat automatické upgrady bez regresních testů.

#### 16.4 Bezpečnost GitHub Actions a repozitáře
- Actionlint: kontroluje syntaxi, typy výrazů, odkazy na actions a shell. Neznámý label ubuntu-26.04 se ignoruje pouze přesným pravidlem, protože jej GitHub runner podporuje; ostatní chyby zůstávají blokující.
- zizmor: kontroluje triggery, oprávnění tokenů, secrets a supply-chain vzory. Opraveno: SHA pinning všech použitých actions, odstranění secrets: inherit, přesun matrix/output hodnot do env, omezení zápisu Rust cache a kontrola Dependabot cooldown.
- OpenSSF Scorecard CLI: pravidelně hodnotit nastavení repozitáře, CI, branch protection, připínání závislostí a bezpečnostní postupy.
- První validní lokální report na HEAD 4df4225 dosáhl skóre 7.0. Skóre 10: Dangerous-Workflow, Dependency-Update-Tool, SAST a Token-Permissions. Hlavní nedostatky: Vulnerabilities 0, Security-Policy 0, Fuzzing 0; Pinned-Dependencies 9 kvůli instalaci Semgrep bez pevné verze. SECURITY.md a pevná verze Semgrep se doplňují; fuzzing/sanitizéry zůstávají samostatnými úkoly.
- Scorecard GitHub Action se nyní nepoužívá, protože upstream dokumentace uvádí omezení pro fork repozitáře; použije se CLI report.
- Akce a oprávnění workflow držet na nejnižší potřebné úrovni; výsledky nesmí automaticky získávat write oprávnění.

#### 16.5 RFID Protocol Fuzzing
- Připravit samostatné fuzz harnessy pro čisté parsery/dekodéry ISO14443-A/B, ISO15693, ISO-DEP, ATS, LF a trace import.
- Vstupy: zkrácené rámce, náhodné délky, chybné CRC, neplatné NVB/bitové délky, opakované/konfliktní odpovědi, extrémní hodnoty a poškozené exporty.
- Každý nalezený crash nebo chybná klasifikace se převede na trvalý regresní golden test.
- Krátký fuzz smoke test v PR; delší noční běh s uložením reprodukčních vstupů a seedů.
- Fuzzing nikdy nesmí bez výslovného schválení vysílat náhodné RF příkazy na fyzické zařízení. Výchozí režim je čistě softwarový.
- Workflow se zapne pro konkrétní target až po vytvoření a otestování harnessu; nevytvářet falešně zelený job bez fuzz targetů.

#### 16.6 Sanitizéry a nativní analýza
- Rust: podle možností cílového crate spouštět Clippy, testy a AddressSanitizer/UndefinedBehaviorSanitizer na podporovaném Linux runneru.
- C/C++: Clang Static Analyzer, cppcheck a AddressSanitizer/UndefinedBehaviorSanitizer pro zdrojové části, které jsou skutečně součástí tohoto repozitáře a lze je sestavit.
- Nativní Iceman firmware a FPGA nejsou automaticky považovány za součást aplikace; nejprve určit přesný zdrojový checkout, build konfiguraci a dostupnost testovacích targetů.
- Sanitizer build nesmí nahrazovat produkční multiplatformní build.

#### 16.7 OpenSSF Scorecard a reporty
- Uchovávat strojově čitelné výsledky, čas kontroly, commit SHA, verze nástrojů a odkazy na advisories.
- U každého nálezu uvést severity, confidence, postiženou komponentu, reprodukci, opravu a stav.
- Nezavádět automatické potlačení nálezů ani automatické opravy bez kontroly.

#### 16.8 Hardware-in-the-Loop a PM5 pentest
- Po návratu PM5+BWM připravit oddělený self-hosted runner a izolované testovací prostředí.
- Whitelist povolených příkazů, testovací tagy/čtečka, read-only výchozí režim, explicitní potvrzení RF a zápisových operací.
- Ověřit USB/BLE, ztrátu spojení, cancel, queue, napájení, anténní kontrolér a reálné RF odpovědi.
- Žádné automatické flashování, destruktivní zápisy, replay ani testování cizích čteček/tagů.
- Výsledky označovat jako software simulation, CI, nebo fyzické měření; tyto důkazy nezaměňovat.

#### 16.9 Výslovné výjimky a hranice
- **Gitleaks není zařazen na výslovné přání uživatele.** Tento bod tedy nezajišťuje samostatnou kontrolu tajných údajů/credentials.
- Žádný bezpečnostní nástroj nesmí automaticky redigovat, maskovat nebo odstraňovat UID, klíče A/B ani technická data zakázkového RFID protokolu.
- Plné technické RFID záznamy zůstávají zachovány; případné tajné přístupové údaje do CI jsou samostatná kategorie a nesmějí být zaměňovány s RFID evidencí.
- Bezpečnostní workflow nesmí samo spouštět autentizační útoky, hádání klíčů, zápisy na tagy, `hf 14a sniff` ani jiné RF operace.

**Akceptace bodu 16:** aktivní a zelené CodeQL, Semgrep, actionlint, zizmor a Scorecard CLI; Dependency Review zůstává informativní a nesmí blokovat CI; OSV-Scanner je z CI vyřazen; otestované fuzz harnessy; doložené hranice sanitizerů; po získání hardware bezpečný HIL report. Pouhá instalace nástroje se nepočítá jako úspěšný bezpečnostní audit.
### Bod 10 — Evidence Vault / Work Orders / Reader Analyzer

- Zachovat úplné technické záznamy: UID, klíče A/B, další identifikátory, původní příkaz a kompletní nativní výstup.
- Export/import musí zachovat technická data bez automatické redakce.
- Volitelná poloha jako samostatná textová metadata; zadává ji uživatel, může ji upravit nebo smazat bez ztráty ostatních dat.
- Zachovat vazbu evidence na čas, zařízení, firmware, transport, příkaz a původ dat.
- Work Orders mají podporovat připojení evidence a její export/import.
- Reader Analyzer implementovat pouze nad ověřeným API a skutečnými daty; žádné domyšlené dekódování.

**Akceptace:** round-trip export/import včetně UID/klíčů/původního výstupu a polohy, test mazání pouze polohy a zachování technických dat.

### Bod 11 — Wireless Workbench

- Stabilita BLE/TCP, reconnect, obnova stavu a diagnostika.
- Žádný druhý BLE/USB transport ani duplikovaný engine.
- Rozlišovat GATT spojení, klientskou relaci a TCP bridge.
- Žádný automatický replay příkazů po reconnectu.
- Při ztrátě spojení bezpečně označit běžící operaci jako přerušenou/neznámou, nikoli jako úspěšnou.
- Zachovat možnost používat původní nativní terminál.

**Akceptace:** testy lifecycle, opakovaného connect/disconnect, timeoutů, duplicitních relací a fyzický BLE/TCP test v bodu 15, pokud vyžaduje hardware.

### Bod 12 — Connection Diagnostics / BWM

- Zobrazit transport, stav klientské relace, dobu odezvy/latenci, poslední chybu a dostupné BWM údaje.
- Diagnostiku transportu neprezentovat jako RF kvalitu nebo dosah antény.
- Historie chyb nesmí obsahovat vymyšlené nebo dopočítané hodnoty.
- Respektovat command queue a nevyžadovat telemetrii během RFID práce.

**Akceptace:** testy latence, nedostupnosti, zastaralých dat a rozdílných stavů transportu/klienta.

### Bod 13 — Adaptive Android UI

- Optimalizovat telefonní zobrazení, malé displeje, tablet a navigaci.
- Zachovat rychlý přístup k terminálu, My Buttons, anténě, baterii a makrům.
- Nezakrývat aktivní stav příkazu ani stop ovládání.
- Zachovat desktopovou použitelnost Windows/Linux.
- iOS/macOS zůstávají mimo rozsah.

**Akceptace:** responzivní testy/snapshoty a manuální kontrola Android telefonu/tabletu.

### Bod 14 — UX / dokumentace / release

- Sjednotit terminologii a CS/EN/ZH lokalizaci.
- Dokumentovat příkazy, oprávnění, limity, podporované firmware a rozdíl mezi softwarovým a fyzickým ověřením.
- Připravit uživatelskou nápovědu, troubleshooting, release notes a kompatibilitní matici.
- Vydávat pouze balíčky pro Android, Windows a Linux.
- Všechny známé limity a odložené hardwarové testy uvést transparentně.

**Akceptace:** čisté buildy podporovaných platforem, reprodukovatelné release artefakty a úplná dokumentace omezení.

### Bod 15 — Fyzické PM5+BWM ověření

**DEFERRED — hardware není nyní k dispozici.**

Testovací seznam po získání zařízení:
1. Smart Antenna: skutečné LF frekvence, HF, High-Q, read-back a chování při chybě čtení.
2. Antenna Resonance: skutečné LF/HF měření a porovnání s nativním klientem.
3. Battery telemetry: napětí, proud, procenta, teplota, nabíjení, fault flags a stáří dat.
4. Standby proud: USB/baterie, idle a aktivní stavy.
5. RGB LED: ověřit zelenou LED po vypnutí PM5 a zbytkovou spotřebu. Podezření na samostatný RGB kontrolér je zatím pouze hypotéza podle zdrojového kódu; ověřit měřením a schématem.
6. BWM idle auto-off: skutečné vypnutí po nastaveném čase.
7. Skutečné PM5 power-off: pouze po ověření příkazu a bezpečné sémantiky firmware.
8. BLE reconnect a chování při fyzickém výpadku.
9. RFID scénáře A/B a Field Readers.
10. Dlouhý terminálový výstup a export na Androidu.

Každý fyzický test musí uvést PM5 variantu, BWM revizi, firmware, klienta, transport, přesný postup, očekávání, výsledek a surovou evidenci. Dokud test neproběhne, stav zůstává HARDWARE NOT VERIFIED.

## 5. Aktuální pracovní pořadí a další krok

1. **Bod 3 — Battery & Power:** software dokončen; fyzické testy čekají na bod 15.
2. **Bod 9 — SOFTWARE DONE / CI GREEN:** MACRO-001, TERM-001, APP-001 a PM5 Power Management softwarově uzavřeny; fyzické ověření zůstává v bodě 15.
3. **Bod 4.2 — Native Client Stability: SOFTWARE DONE / CI GREEN** na `2add43202660000f56da522d1614a7c51a4916f4`; hardware deferred do bodu 15.
4. **Bod 5.2 — AI návrh RFID Identity/Research Engine: AUDIT COMPLETE**; auditní report je uložen v `docs/RFID_IDENTITY_RESEARCH_ENGINE_AI_PROPOSAL_AUDIT_2027-01-01.md`.
5. **Bod 5.3.1 — SOFTWARE CLOSED / CI GREEN:** commit `0640c7934de1ecc9eb43476e3b03a3c779f3214a`; všech pět workflow pro přesný SHA dokončeno GREEN. Model, profily, ledger, companion bundle, operátorské UI, bit-offset helper i atomická persistence jsou uzavřeny v softwarovém rozsahu. Live RF capture callsite a fyzické PM5/BWM ověření zůstávají mimo tento closeout.
6. **Bod 5.3.2 — EXTERNAL AI BRIEF READY:** technická specifikace je uložena v `docs/RFID_CANDIDATE_GENERATION_EXTERNAL_AI_BRIEF_2027-01-02.md`. Čeká se na skutečný implementační výstup externí AI; ChatGPT nebude předstírat jeho provedení.

## 6. CI a pravidla commitů

- Povinné cíle: Android, Windows x64, Linux x64 a relevantní RFID/Command Center testy.
- iOS/macOS nejsou podporované cíle a jejich legacy joby nesmějí být důvodem k rozšiřování rozsahu.
- Před commitem ověřit, že relevantní CI aktuálního HEAD skončilo.
- Po commitu ověřit všechny relevantní workflow pro přesný nový SHA.
- Při selhání získat logy neúspěšných jobů, opravit příčinu a znovu spustit/ověřit CI.
- Žádné obcházení testů, vypínání parity nebo označování neúspěšných kontrol za úspěšné.
- CI green nepotvrzuje fyzické RFID, RF, USB, BLE ani BWM chování.

## 7. Historie posledního ověřeného stavu

- `67a01391e7df7767c79bb0ab7810eca219bce69d`: parity baseline oprava pro bod 3; Build a RFID CI úspěšné.
- `69dbc3d7e7b22cbed5f4afc77ef93566e84c1ec4`: oprava klonování Vue Proxy v makrech/evidenci a regresní testy.
  - Build CI: [52226697904 — SUCCESS](https://github.com/sirvan0010-alt/ProxmarkStudio/actions/runs/52226697904)
  - RFID PR CI: [52226697871 — SUCCESS](https://github.com/sirvan0010-alt/ProxmarkStudio/actions/runs/52226697871)
  - RFID push CI: [52226694195 — SUCCESS](https://github.com/sirvan0010-alt/ProxmarkStudio/actions/runs/52226694195)
- [Commit 69dbc3d](https://github.com/sirvan0010-alt/ProxmarkStudio/commit/69dbc3d7e7b22cbed5f4afc77ef93566e84c1ec4)

- `0d3effb454c42b0c5f588f9ab76a41de60ccdf72`: oprava syntaxe TerminalView a upstream parity baseline.
  - Build CI: [52229990063 — SUCCESS](https://github.com/sirvan0010-alt/ProxmarkStudio/actions/runs/52229990063)
  - RFID CI: [52229989842 — SUCCESS](https://github.com/sirvan0010-alt/ProxmarkStudio/actions/runs/52229989842)
- Bod 16 přidán v navazujícím commitu; nová bezpečnostní workflow se musí ověřit na přesném SHA.

- `d3b3bdb691f50475e17bd15c0a13c81e703d6417`: přidání bodu 16 a prvních security workflow.
  - Build CI [52231086318 — SUCCESS](https://github.com/sirvan0010-alt/ProxmarkStudio/actions/runs/52231086318)
  - RFID CI [52231086341 — SUCCESS](https://github.com/sirvan0010-alt/ProxmarkStudio/actions/runs/52231086341)
  - CodeQL PR [52231086330 — SUCCESS](https://github.com/sirvan0010-alt/ProxmarkStudio/actions/runs/52231086330); push [52231079379 — SUCCESS](https://github.com/sirvan0010-alt/ProxmarkStudio/actions/runs/52231079379)
  - Security workflow [52231086321] selhal kvůli nepodporovanému OSV argumentu, nalezenému `secrets: inherit` a vypnutému Dependency Graph; workflow audit [52231086458] odhalil nepřipnuté actions, cache rizika, shell injection a actionlint upozornění; Scorecard [52231079406] selhal při zápisu reportu z kontejneru.


### Bezpečnostní a CI evidence — HEAD 4df4225f2b2440ff67ef4206d58f9d150b8778e4

- Build CI 52232584985: Linux x64, Windows x64 a Android/universal buildy úspěšné; Command Center job selhal pouze kvůli parity baseline hashi .github/workflows/build.yml.
- RFID CI 52232584980: parity kontrola blokována stejným zastaralým hashem.
- CodeQL 52232584974 PR a 52232579100 push: všechny čtyři jazyky úspěšné.
- Semgrep: úspěšný; Scorecard 52232579109: úspěšný, skóre 7.0.
- OSV-Scanner 52232584966/52232579007: 22 advisory matches, 3 critical a 2 high. Aktualizace opravitelných balíčků proběhne přes ručně spouštěný workflow Dependency Refresh; nepodporované upstream Rust závislosti mají časově omezené a zdůvodněné výjimky v src-tauri/osv-scanner.toml.
- Workflow Security 52232584979/52232579005: actionlint odmítl nestandardní $/ self-reference a zizmor našel dvě cache-policy chyby; následující commit vrací GitHub standardní ./ syntax a Rust cache přepíná do read-only režimu.


### 9.4.6 – integration audit corrections

- [x] Always read back PM5 auto-off state after timeout/unplug writes, including when a write acknowledgement fails; preserve the USB-unplug setting and report errors separately from verified runtime state.
- [x] Retain a previously confirmed BWM sample if one `hw status` response omits Battery; keep its original sample timestamp so stale detection remains accurate and polling can continue.
- [ ] Physical PM5+BWM verification remains pending until the hardware is available.


### CI follow-up — HEAD 94776794d965c4e98dc88a6bf94e5408c526685b

- Build run 52680692187: Linux x64, Windows x64 and Android/universal builds passed; Command Center / engine tests failed in `scripts/macro-run-archive.test.mjs`.
- Exact cause from the failed job log: Node.js 22.24.0 type-strip mode rejects angle-bracket TypeScript assertions (`<T>expr`) with `ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX`. The failing expression was only the runtime status allow-list type assertion in `src/services/macroRunArchive.ts`; the other 185/186 tests passed.
- Corrective change: use the supported `expr as MacroRunArchiveStatus[]` syntax. This is a parser compatibility correction, not a change to archive validation semantics.
- Android/universal, Windows x64, Linux x64, CodeQL, RFID protocol primitives, Workflow Security and Security Analysis passed on this SHA. The failed test job must pass on the follow-up SHA before raw-byte v3 can be considered complete.
- No physical PM5+BWM verification is claimed.

### APP-001.3 — Archive v2 groundwork + raw-byte v3 (30. 12. 2026)

### Raw-byte v3 CI follow-up — HEAD 4095e9fc982bd7a1420d6600809753d744572abc

- Build run 52682817670 completed: Android/universal, Windows x64 and Linux x64 builds passed. Command Center / engine tests failed on one incorrect assertion: `get()` returns `null`, not `undefined`, for a missing run. This is a test expectation correction; no production defect was indicated by that failure.
- The raw-byte v3 closeout remains open. Next change tightens imported run/segment counter and type validation, rejects overlapping segment ranges, corrects the missing-record assertion, and adds a byte-exact 1 MiB export/import regression test using 64 × 16 KiB chunks.
- IndexedDB quota exhaustion is not yet simulated; do not claim quota behavior has been verified. No physical PM5+BWM verification is claimed.


- [x] Add `appendBatch()`: validates contiguous sequence numbers and persists a whole text batch inside one IndexedDB read/write transaction.
- [x] Keep `append()` as a compatibility wrapper over `appendBatch()`; existing macro-history callers remain supported.
- [x] Update active segment output counters in the same transaction as the batch.
- [x] Add regression coverage for batch persistence, sequence-gap rejection and rollback after an externally aborted IndexedDB read/write transaction; the raw-chunk records and run counters must both remain unchanged.
- [~] Raw-byte v3 implementation includes a separate byte-exact store, raw byte/chunk counters, atomic batch writes, v3 JSON bundle export/import, v2 text-store compatibility and independent raw sequence ranges on macro segments. Bundle import validates run counters, byte totals, canonical Base64, segment identity/ranges, lifecycle timestamps and segment output totals before opening a write transaction. Regression coverage includes tampered metadata, invalid ranges, Base64, terminal lifecycle metadata and a byte-exact 1 MiB export/import round-trip (64 × 16 KiB chunks). CI is green on `5028754cc98aa4f6101490c4653a797ae3caf0f0`; this follow-up adds the lifecycle guards. Real IndexedDB quota exhaustion is still not simulated and remains a completion gate.
- [x] Explicit segment fail handling and idempotent recovery API: failed runs close their active segment with the last persisted sequence while keeping both run and segment incomplete; interrupted `running` records are marked as errors and recovered exactly once when `recoverInterruptedRuns()` is invoked. Automatic invocation is integrated at app bootstrap and guarded before each new macro.
- [ ] Explicit cancellation-specific segment status/reason and recovery stress tests.
- [x] Archive-aware self-contained JSON bundle export/import and byte-exact 1 MiB stress round-trip (64 × 16 KiB chunks). [x] Real IndexedDB quota exhaustion is verified in Android WebView with a live CDP override; the separate queue failpoint remains a service-level failure-path test, not the browser-quota proof.
- [x] APP-001.2 frontend pull coordinator implemented in `src/services/nativePullStream.ts` and `src/services/pm3.ts`: native start/read/close replaces the old push-event listener; each next pull waits for the asynchronous raw-batch callback; persistence/observer failures and native overflow are reported as incomplete after draining; cancellation sends the native interrupt and drains queued output with a bounded drain timeout. IndexedDB callback is integrated in APP-001.4. Regression tests cover persistence gating, persistence failure drain, overflow accounting, cancellation and read-error cleanup.


## 8. Zrychlený způsob realizace — závazný od 29. 12. 2026

Cílem je zkrátit dobu realizace bez snížení technické kvality. Nezavádět nové funkce mimo schválený rozsah, pokud audit neprokáže konkrétní nutnost.

- **Nejdřív konsolidovat, potom implementovat:** před zahájením dalšího celku zkontrolovat existující kód, testy, historii commitů a tento plán; odstranit duplicity a opravit zastaralé stavové zápisy.
- **Větší ucelené změnové celky:** související implementaci, regresní testy, dokumentaci a aktualizaci plánu spojit do jednoho výsledného commitu. Neprovádět commit po každé drobné úpravě.
- **Jeden aktivní celek v danou chvíli:** neparalelizovat nesouvisející body. Uvnitř celku lze provést více souvisejících oprav před jedním commitem.
- **CI zůstává povinnou branou:** před změnou ověřit stav HEAD; po commitu ověřit relevantní PR i push workflow na přesném SHA. Při chybě stáhnout logy všech neúspěšných jobů a opravit příčinu. Žádné vypínání testů nebo obcházení parity.
- **Stavy se nesmějí nadsazovat:** API připravené k volání není automatická integrace; test recovery metody není test startup hooku; software/CI není fyzické ověření.
- **Přehled při každém pokračování:** hotovo / právě řešený celek / zbývá / další krok.

### APP-001 — konsolidované realizační celky

1. **Hotovo — nativní pull infrastruktura:** start_stream, read_stream_chunk, close_stream, bounded nativní fronta, overflow accounting a držení PM3_LOCK během příkazu. Fyzický PM5+BWM test zůstává odložen.
2. **Hotovo — archivní základ:** appendBatch, transakční aktualizace počítadel, fail handling a idempotentní recovery API včetně automatického spuštění recovery při bootstrapu aplikace a fail-closed kontroly před novým makrem.
3. **Hotovo — APP-001.2 frontend pull coordinator:** `executeStream()` používá native start/read/close místo push eventů; raw-byte dávky předává asynchronnímu callbacku a další dávku vyžádá až po jeho dokončení. Při chybě persistence/observeru nebo overflow pokračuje v drainování a označí výsledek jako neúplný. Zachovává mock režim, command queue lease, průběžné UTF-8 dekódování a podporuje Ctrl+C interrupt při abortu s omezeným drain timeoutem. IndexedDB callback je integrován v APP-001.4.
4. **Hotovo — APP-001.3 raw-byte archiv v3 (implementace a regresní testy):** samostatný IndexedDB `rawChunks` store; byte-exact zápis včetně NUL a neplatného UTF-8; nezávislé sekvence raw/text chunků; transakční `appendStreamBatch()`/`appendRawBatch()`; kontrola počítadel a návaznosti sekvencí; segmentové byte counters; finish/fail/recovery API; validace importovaných metadat a rozsahů; self-contained JSON export/import a 1 MiB round-trip test. Export čte kurzory po částech do Blob parts, ale není constant-memory; import stále parsuje celý JSON. Skutečná 2MiB kvóta Android WebView je ověřena samostatným CDP/IndexedDB testem.
5. **Hotovo — APP-001.4 integrace archivu do skutečného běhu maker:** run/segment lifecycle, raw-batch callback `nativePullStream` → `appendStreamBatch()`, persistence bariéra před dalším pull, bezpečné dokončení/fail, bounded preview a archive reference.
6. **Hotovo — streamový MacroEngine a historie:** podmínky přes hranice chunků, capture z úplného archivu na vyžádání, runId/archive reference v events, history, AI Planner, plannerObservation a Work Orders; bez neomezeného `rawChunks: string[]` nebo plného outputu v dlouhodobých stavech.
7. **Právě na řadě — cancellation/recovery closeout:** explicitní status a důvod zrušení segmentu, atomické uzavření aktivního segmentu při abortu, idempotentní recovery stress testy. Následně ověřit velký Android export/import.

Pořadí celků se nesmí měnit bez konkrétní technické závislosti doložené auditem.

### Raw-byte v3 lifecycle validation follow-up — 30. 12. 2026

- Import now rejects terminal runs without an end timestamp (regardless of the `complete` flag) and rejects run/segment end timestamps earlier than their start timestamps.
- Imported terminal segments must have an end timestamp and an exclusive text end sequence; incomplete segments remain valid when they were closed by the existing failure/recovery path.
- Raw-byte aggregate totals are required to remain safe integers.
- Added regression tests for missing/retrograde run and segment timestamps and missing segment end sequence. The 1 MiB byte-exact stress round-trip remains covered.
- Transaction-abort coverage forces an actual abort of a fake-indexeddb read/write transaction after raw chunk and run-metadata writes are queued, then verifies that neither records nor counters persist and that a subsequent write succeeds. This verifies IndexedDB atomic rollback, not browser quota exhaustion. The separate queue failpoint remains a service-level failure-path test; real browser/WebView quota exhaustion is separately verified by Android instrumentation.
- Export now serializes text/raw chunks into Blob parts one cursor item at a time, avoiding full in-memory chunk arrays plus a second complete JSON string. This reduces transient duplicate allocations but is not constant-memory: Blob parts remain resident until consumed, and import still parses the complete JSON bundle.
- No physical PM5+BWM verification is claimed.


### APP-001 — aktuální konsolidovaný stav auditu (30. 12. 2026)

Tento stavový blok je autoritativní pro další práci a upřesňuje starší historické zápisy výše.

- Výchozí SHA před implementací APP-001.4: `5be736ab1f0f73ab67a8eb1e158938a9e21aa930`; větev `feature/wireless-workbench` i Draft PR #4 odpovídaly stejnému SHA. Build, Android universal, Windows/Linux x64, Rust, TypeScript, Command Center/BLE/transport, RFID, CodeQL, Semgrep, Dependency Review, Actionlint, Zizmor, OpenSSF Scorecard a povinný souhrnný check byly kompletně GREEN.
- APP-001.1 nativní pull infrastruktura a APP-001.2 frontend pull coordinator zůstávají dokončené; APP-001.3 raw-byte archiv v3 poskytuje oddělené text/raw úložiště, atomický append, export/import a recovery API.
- **APP-001.4 implementace v tomto commitu:** `MacrosView` nyní před spuštěním čeká na startup recovery, zakládá run a segmenty, propojuje `executeStream.onStreamBatch` s atomickým `appendStreamBatch`, čeká na dokončení persistence před dalším native pull a před finalizací ověřuje/uzavírá segmenty a běh. Při chybě zápisu, přerušení nebo neúplném native streamu se běh označí jako error/incomplete; žádný příkaz se automaticky neopakuje.
- Zrušeno neomezené `rawChunks: string[]` v `MacrosView`. Výstup v `MacroRunResult`, eventech, kontextu a localStorage historii zůstává jako omezený náhled; plný text se načítá z archivu pouze na vyžádání pro podmínky, proměnné a capture. Capture předá úplný nativní výstup do zakázkové evidence, ale do dlouhodobého výsledku běhu uloží jen náhled. Výsledek nese `archiveRef` s `runId` a verzí schématu.
- `recoverInterruptedRuns()` se nyní spouští při bootstrapu aplikace a zároveň je fail-closed gate před každým novým makrem. Při chybě recovery se nové makro nespustí. Testy pokrývají čtení kompletního textu segmentu a on-demand načítání archivu v MacroEngine.
- **CI je GREEN na SHA `c6c9928911a9ea0ff585b1cd86b31b0d10b47271`.** Skutečná IndexedDB kvóta Android WebView, WebView recreation i process-death recovery byly ověřeny v Build run `53045036754`; fyzické PM5+BWM ověření se neprohlašuje.
- **Dokončeno v navazujícím celku:** historie běhů nyní nabízí otevření úplného archivu na vyžádání, načítá jej z IndexedDB podle `archiveRef`, zobrazuje stav neúplných segmentů a omezených náhledů a umožňuje archiv skrýt bez ztráty uložených dat. Plný výstup se neukládá do localStorage historie; UI jej drží pouze po dobu otevření aktuální obrazovky. Stejná bezpečná resolver služba slouží AI Planneru. Přidány regresní testy pro úplný archiv, neúplné segmenty, chybějící archiv a legacy historii.
- Dokončeno po ověření CI `53045036754`: skutečná 2MiB IndexedDB kvóta Android WebView přes CDP, chybová cesta archivu, WebView recreation i process-death recovery v novém PID. Work Orders archivní reference mimo capture cestu jsou hotové (APP-001.5).
- Žádné automatické opakování příkazů po restartu. Přerušené běhy se pouze označí jako neúplné/chybové a zpřístupní se jejich zachovaná data.
- Žádné fyzické PM5+BWM ověření není tímto zápisem deklarováno.

### Raw-byte archive export memory follow-up — 30. 12. 2026

- `exportBundle()` now walks IndexedDB cursors and appends one serialized chunk at a time to Blob parts instead of first building full `textChunks` and `rawChunks` arrays and then a second complete JSON string.
- This reduces transient duplicate allocations for large exports. It is not constant-memory: Blob parts remain resident until consumed, and `importBundle()` still parses the complete JSON bundle. A future streaming import/export API would be a separate interface change.
- Existing byte-exact round-trip and 1 MiB stress tests cover the serialized bundle contract; CI must validate this implementation on the new commit.

- Follow-up audit tightened this further: every imported run must have an end timestamp because `status: running` is already rejected. An error/cancelled run cannot be imported as terminal while still carrying a null end time, even if its `complete` flag is false.



### Bod 17.4 — CI ověření (30. 12. 2026)

- HEAD `c00bdd959faa2d3e7020c6208c59713b7eeae47b` byl potvrzen na větvi `feature/wireless-workbench` i jako head Draft PR #4.
- Build run 52767326614: classifier, matrix preparation, Android/universal, Windows x64, Linux x64, Rust unit tests, TypeScript type-check, Command Center/BLE/transport a RFID reusable workflow — vše úspěšné.
- Workflow Security run 52767326272 (actionlint, zizmor), Security Analysis run 52767326425 (Dependency Review, Semgrep), CodeQL run 52767326297 (Actions, Rust, JavaScript/TypeScript, C/C++) a Scorecard run 52767313194 — vše úspěšné.
- Bod 17.4 je uzavřen; žádné testy ani bezpečnostní kontroly nebyly vypnuty.

### Bod 17 — Selektivní GitHub Actions / CI optimalizace

Cíl: zkrátit čekání na běžné změny tím, že se spustí pouze relevantní testovací sady a platformní buildy. Kompletní CI zůstává povinné pro změny workflow/CI infrastruktury, neznámé nebo nejednoznačné změny, dokončování větších celků a vydání. Žádné testy ani bezpečnostní kontroly se nesmějí vypnout nebo označit za úspěšné bez skutečného provedení.

#### 17.0 — aktuální audit a technický návrh
- [x] Znovu ověřit aktuální HEAD větve `feature/wireless-workbench` a otevřený Draft PR #4.
- [x] Projít současné workflow Build, RFID protocol primitives, CodeQL, Security Analysis, Workflow Security, Scorecard, Dependency Refresh a sign-request.
- [x] Potvrdit duplicity: Build PR spouští Command Center a RFID testy současně s RFID workflow; RFID workflow znovu provádí command-center/parity testy; `test:command-center` samo volá `test:operator-parity`; feature-branch push a PR spouštějí paralelní běhy CodeQL, Security Analysis a Workflow Security.
- [x] Potvrdit, že aktuální test `native pull persists decoded text atomically with raw bytes, including UTF-8 split and decoder flush` na HEAD d7b399b prochází. Aktuální selhání je zastaralý blob SHA v upstream parity baseline pro `src/services/pm3.ts`, nikoliv tento native-pull test.
- [x] Navrhnout jeden fail-closed klasifikátor změněných cest, oddělené testovací oblasti, podmíněné platformní buildy a závěrečný souhrnný CI job.

#### 17.1 — oprava existující CI chyby
- [~] Aktualizovat `docs/UPSTREAM_PARITY_BASELINE.json` pro aktuální blob `src/services/pm3.ts` a zaznamenat přesný důvod změny. Počet změněných původních souborů zůstává 38.
- [x] Na přesném SHA `b37118521c0fc7fd67b09096404adb8d536952d4` ověřit PR Build (Android, Windows, Linux), RFID PR workflow a bezpečnostní push/PR workflow; všechny dokončily GREEN.

#### 17.2 — centrální klasifikátor změn
- [x] Přidat testovaný Node.js klasifikátor změněných souborů bez další externí GitHub Action (`scripts/ci-change-classifier.mjs`).
- [x] Rozlišit UI, RFID, BLE, transport, makra, nativní jádro, dokumentaci, CI konfiguraci a platformně specifické soubory.
- [x] Při neznámé cestě, neúplném diffu, prázdném diffu nebo chybě klasifikace bezpečně přejít na Full CI.
- [x] Změny workflow, klasifikátoru, package/lockfile, Cargo manifestů a společné nativní konfigurace spustí rozšířenou kontrolu.
- [x] Přidat do Build workflow klasifikační job, který předává výsledky jako job outputs; zatím je nepoužívá k přeskočení buildů ani testů.
- [x] Pokrýt klasifikátor osmi Node.js testy včetně kombinovaných oblastí a všech fail-closed případů.
- [x] Opravit návaznou kontrolu upstream parity: zaznamenat aktuální blob `build.yml` a zdůvodnit přidaný klasifikátor.
- [x] Opravit Zizmor nález použitím GitHub self-repository syntaxe pro reusable signing workflow.
- [x] Potvrdit kompletní CI GREEN na přesném SHA `f0900fcafc38d1202e69655c2e7bfa1cc18368e9`; Build, Android/Linux/Windows, RFID, aplikační testy a bezpečnostní kontroly dokončily GREEN.

#### 17.3 — oddělené testovací sady
- [x] Oddělit RFID trace/manifest/golden/profile/annotation/source-registry testy do vlastního podmíněného jobu.
- [x] Oddělit Phase 6 transport invariants a společnou Command Center/macro integrační sadu od RFID protokolové sady.
- [x] Oddělit aplikační TypeScript type-check do samostatného jobu, spouštěného pro aplikační oblasti.
- [x] Oddělit nativní Rust resource test od desktop build matrix; zachovat checksum ověření pluginu před Cargo testem.
- [x] Použít výstupy fail-closed classifieru pro výběr relevantních testovacích jobů; Full CI spouští všechny sady.
- [x] Zachovat všechny dosavadní testovací příkazy a jejich kontrolní obsah; žádné testy nebyly odstraněny ani oslabeny.
- [~] Monolitický `scripts/command-center.test.mjs` stále obsahuje makra, BLE, transport i další integrační scénáře. Proto se celý běh spouští při změně kterékoli z těchto oblastí; jeho jemnější rozdělení vyžaduje bezpečné oddělení testů a zůstává navazující úkol, nikoli předstírané selektivní spuštění.
- [x] Ověřit rozdělení na přesném SHA `f0900fcafc38d1202e69655c2e7bfa1cc18368e9`; classifier, všechny testovací sady, Android/Linux/Windows a bezpečnostní workflow dokončily GREEN.
- [x] Navazující bod 17.4 odstranil duplicitní běhy mezi Build a samostatným RFID workflow.

#### 17.4 — odstranění duplicitních běhů
- [x] RFID testy mají jediného vlastníka v centrálním Build CI; `.github/workflows/rfid-primitives.yml` je nyní pouze reusable workflow přes `workflow_call`, bez vlastních push/PR triggerů. Build jej volá podmíněně podle fail-closed classifieru a používá neměnný SHA odkaz.
- [x] Odstranit druhý běh Command Center/upstream parity z RFID workflow. Parity se spouští jednou přes `pnpm test:command-center`; TypeScript type-check vlastní Build workflow. RFID reusable sada zachovává všechny RFID testy a doplňuje source-registry test, který dříve běžel pouze v Build.
- [x] Odstranit feature-branch push duplicity CodeQL, Semgrep a workflow-security; PR kontroly zůstávají. Main push, PR, plánované a ruční bezpečnostní běhy zůstávají zachované. Scorecard ponechat i pro feature push, protože nemá samostatný PR trigger a jeho kontrola by jinak na této větvi chyběla.
- [x] Zachovat CodeQL, Semgrep, Scorecard, actionlint a zizmor. OSV Scanner a Gitleaks nepřidávat; automatické dependency updates nezavádět.
- [x] Ověřit reusable workflow, přesné pokrytí testů, bezpečnostní triggery a parity baseline na SHA `c00bdd959faa2d3e7020c6208c59713b7eeae47b`; Build, RFID, Android/Windows/Linux a bezpečnostní workflow dokončily GREEN.

#### 17.5 — podmíněné platformní buildy
- [x] Android, Windows a Linux sestavovat samostatně podle výstupů fail-closed klasifikátoru; Android job má vlastní podmínku a desktop matrix přijímá samostatné Windows/Linux přepínače.
- [x] Změny společného nativního kódu, pluginů a společných závislostí zůstávají Full CI a spustí všechny tři platformy.
- [x] Čistě Android změny spustí Android; platformně specifické Windows/Linux změny pouze odpovídající desktopový cíl.
- [x] UI a dokumentační změny nespouštějí platformní buildy. Neznámé testovací skripty a nejednoznačné cesty zůstávají fail-closed do Full CI.
- [x] Ruční spuštění a release tagy vynucují Full CI, aby release vždy obsahoval všechny tři platformní artefakty.
- [x] Přidány regresní testy pro samostatné cíle a společné závislosti; kompletní CI GREEN na SHA `027030ed032d643b2616d0137ed607d794cbf92c` (Build 52770896602, CodeQL 52770896367, Security Analysis 52770896363, Workflow Security 52770896435, Scorecard 52770882296).


### Bod 17.5 — CI ověření (30. 12. 2026)

- HEAD `027030ed032d643b2616d0137ed607d794cbf92c` byl potvrzen na větvi `feature/wireless-workbench` i jako head Draft PR #4.
- Build run 52770896602: classifier, desktop matrix, TypeScript, Command Center/BLE/transport, Rust, RFID, Android, Windows x64 a Linux x64 — vše úspěšné.
- CodeQL run 52770896367, Security Analysis 52770896363, Workflow Security 52770896435 a OpenSSF Scorecard 52770882296 — vše úspěšné.
- Bod 17.5 je uzavřen jako GREEN; Android, Windows a Linux byly skutečně sestaveny.

#### 17.6 — Full CI a povinný výsledek
- [x] Zachovat Full CI pro workflow/CI změny, neznámé změny, ruční spuštění a release tagy; klasifikátor při neúplných nebo neplatných výstupech vynutí bezpečný Full CI.
- [x] Přidat `CI / required checks summary` s `if: always()`, který vyhodnotí výsledek klasifikátoru, testovací sady, platformní buildy i podmíněné release/signing joby. Skipped je přijatelné pouze u nevybraného jobu.
- [x] Neúspěšný, zrušený nebo neočekávaně přeskočený vybraný job způsobí neúspěšný souhrn; selhání i nevybraného jobu se také nezamlčí. Přidány jednotkové testy pro Full CI, selektivní běhy, release, signing a fail-closed scénáře.

#### 17.6 — ověření povinného souhrnu (30. 12. 2026)
- [x] Na přesném SHA `96481d9689555d22891d7892ad834ec30675eb6a` ověřit Build run `52773196259`; klasifikátor, Command Center/BLE/transport, RFID reusable workflow, TypeScript, Rust, Android, Windows, Linux i `CI / required checks summary` dokončily úspěšně.
- [x] CodeQL run `52773196167`, Workflow Security run `52773196144` a Security Analysis run `52773196235` dokončily úspěšně.
- [x] Branch `feature/wireless-workbench` i head Draft PR #4 odpovídaly stejnému SHA. Android APK a desktopové artefakty byly vytvořeny; AAB/signing kroky byly správně přeskočeny mimo release tag.

#### 17.7 — závěrečný audit a uzavření
- [x] Ověřit klasifikátor pro UI, RFID, BLE, transport, makra, společné nativní kódové cesty, Android/Windows/Linux specifické soubory, workflow/dependency změny, dokumentaci, neznámé cesty a prázdný/neúplný diff; doplnit regresní kontrolu hlavního push triggeru.
- [x] Ověřit Full CI fallback, docs-only, Android-only, Windows/Linux-only, společné závislosti, release podmínky, tag signing a povinný souhrnný job.
- [x] Odstranit `push.paths` filtr z Build workflow. Klasifikátor nyní rozhoduje i pro všechny změny na `main`; žádná podporovaná cesta nemůže být vynechána už při triggeru. Přidán regresní test, který zakazuje návrat tohoto filtru.
- [x] Po prvním CI běhu na SHA `fc744b7837e54e46ebcac760dd8633c9c0e20c2b` opravit návaznou upstream parity evidenci: test správně zachytil nový blob `.github/workflows/build.yml` `97d410f03bfc9d1919e36b151401f13f588e16fa`; baseline nyní obsahuje tento přesný otisk a důvod odstranění `push.paths`. Test nebyl oslaben ani změněn.
- [x] Zachovat všechny testy, bezpečnostní kontroly a fail-closed chování; žádná kontrola nebyla vypnuta ani oslabena.
- [x] Dokončit kompletní CI na finálním SHA `aec9f69b7a1c9e05b7cae4e0ab36ad738b6acec3`; Build, CodeQL, Workflow Security, Security Analysis a OpenSSF Scorecard dokončily úspěšně včetně povinného `CI / required checks summary`.


### Bod 17.7 — finální CI ověření a uzavření (30. 12. 2026)

- [x] Branch `feature/wireless-workbench` i head Draft PR #4 byly ověřeny na stejném SHA `aec9f69b7a1c9e05b7cae4e0ab36ad738b6acec3`.
- [x] Build run `52779405943`: classifier, Rust unit tests, TypeScript, Command Center/BLE/transport, RFID protocol tests, Android universal, Windows x64, Linux x64 a `CI / required checks summary` — vše `success`. Release assets a signing request byly správně `skipped`, protože nešlo o release/tag běh.
- [x] CodeQL run `52779405584` (C/C++, Rust, Actions, JavaScript/TypeScript), Workflow Security run `52779405550` (actionlint, zizmor), Security Analysis run `52779405733` (Dependency Review, Semgrep) a OpenSSF Scorecard run `52779396348` — všechny joby `success`.
- [x] Bod 17.7 a celý bod 17 jsou uzavřeny jako CI GREEN. Toto potvrzuje automatizované softwarové testy a buildy; fyzické PM5+BWM ověření zůstává oddělené v bodu 15.


### APP-001.5 — Work Orders: archivní reference mimo capture cestu (30. 12. 2026)

- Work Orders nyní umožňuje samostatně vybrat již dokončený běh maker z IndexedDB a připojit jeho `runId` jako verzovanou archivní referenci k důkazu. Tím lze připojit i běh, který nevznikl přes Macro Capture.
- Evidence ukládá pouze `{ runId, schemaVersion }`; úplný nativní výstup se nekopíruje do localStorage zakázek. Původní UID, klíče A/B a další technická data zůstávají v původním archivu bez redakce.
- Seznam nezobrazuje právě běžící makra. Neúplné/error archivy lze připojit, ale jejich stav je výslovně označen; samotná reference netvrdí, že je archiv úplný.
- U důkazu je dostupný export úplného TXT archivu. Pokud byl archiv odstraněn z lokální IndexedDB nebo evidence importována na jiné zařízení, reference zůstane zachována a UI oznámí, že lokální obsah není dostupný.
- Validace zachovává kompatibilitu starých záznamů bez reference a odmítá prázdné, nadměrně dlouhé nebo nepodporované reference. JSON export/import Work Orders referenci zachovává jako běžné metadata.
- Přidány regresní testy referenčního formátu; TypeScript/build a celý CI musí ověřit UI i integraci na novém SHA.
- Reálná WebView quota/lifecycle a velké Android export/import testy zůstávají samostatnými completion gates. Fyzické PM5+BWM ověření se neprohlašuje.


#### APP-001.5 — oprava CI harnessu (30. 12. 2026)

- [x] Diagnostika Build runu `52807609005`: jediný selhávající testovací proces `scripts/command-center.test.mjs` nedokázal načíst novou přímou závislost `workOrderArchiveReference.ts`, protože testovací harness transpileuje služby do dočasného adresáře, ale tuto novou závislost do něj nekopíroval. Samotné nové testy archivní reference prošly (2/2); ostatních 47 testů v sadě také.
- [x] Oprava harnessu: před kompilací `workOrders.ts` nyní kompiluje i jeho přímou závislost do odpovídající cesty v dočasném adresáři. Žádný test ani kontrola nebyly odstraněny nebo oslabeny.
- [x] Diagnostika Build runu `52811060800` na SHA `29ad0fac39b129224e587af20f1e597e2ebd27fe`: všech 211 Command Center testů včetně obou testů archivní reference prošlo. Samostatná upstream parity kontrola správně odhalila neaktualizovaný blob SHA souboru `package.json` (`022698e3…` místo skutečného `766b152c3dc10305b41f869452372d425b6f3d25`).
- [x] Android universal, Windows x64, Linux x64, TypeScript, Rust a RFID protocol testy v tomto běhu dokončily úspěšně; CodeQL, Semgrep, Dependency Review, actionlint, zizmor a Scorecard rovněž úspěšné. Povinný souhrn CI správně selhal kvůli upstream parity testu.
- [x] Opravit pouze auditní baseline: aktualizovat přesný blob SHA `package.json` a zdůvodnit přidání regresního testu Work Orders. Počet změněných původních souborů zůstává 39; žádný test ani kontrola nebyly vypnuty nebo oslabeny.
- [x] Znovu ověřit celý CI na opravném SHA `3dccd2935f41284ee38395a7da47e30feed064a0`: Build run `52814698350` dokončil Android universal, Windows x64, Linux x64, Rust, TypeScript, Command Center/BLE/transport, RFID golden vectors a povinný souhrn úspěšně. CodeQL run `52814698141`, Security Analysis `52814698246`, Workflow Security `52814698206` a OpenSSF Scorecard `52814686666` dokončily úspěšně. Celkem 20 relevantních check-runs `success`; dva release/signing joby byly správně `skipped` mimo release. Větev i Draft PR #4 odpovídají tomuto SHA. APP-001.5 je tímto softwarově a CI uzavřen; reálná WebView quota/lifecycle a velké Android export/import testy zůstávají samostatnou completion gate bodu 9, fyzické PM5+BWM ověření bodem 15.


### APP-001 — skutečný Android WebView quota/lifecycle test (30. 12. 2026)

- IndexedDB schéma se zvýšilo z verze 3 na verzi 4 a při zahájení běhu rezervuje 64 KiB v odděleném object store `failureReserves`.
- Při úspěšném dokončení, explicitním selhání nebo startup recovery se rezerva odstraní ve stejné atomické transakci jako aktualizace metadat. Při `QuotaExceededError` se tak uvolní místo pro trvalý záznam neúplného běhu; pokud rezervu nelze při zahájení vytvořit, běh se bezpečně nezahájí.
- Přidán Android instrumentační test, který načte skutečný produkční `macroRunArchive.ts` do Android WebView, zaplní IndexedDB na stejném originu až do skutečného `QuotaExceededError`, ověří odmítnutí další dávky, uložení stavu error/incomplete pomocí rezervy a zachování již uložených dat po znovuotevření archivu v novém WebView.
- Android CI nově spouští test na emulátoru s omezenou /data partition; samotný APK build není vydáván za provedení WebView testu.
- Unit testy doplňují migraci v3→v4, přítomnost 64 KiB rezervy a její uvolnění při selhání. CI na tomto commitu musí potvrdit instrumentační běh; do té doby zůstává WebView quota/lifecycle gate otevřená.
- Fyzické ověření na uživatelově telefonu a export/import velkých archivů zůstávají samostatné kroky. Fyzické PM5+BWM ověření se neprohlašuje.


### APP-001 — oprava CI závad po běhu 52829204093 (31. 12. 2026)

- [x] Původní Build run `52829204093` se uzavřel jako `failure`; branch i Draft PR #4 zůstaly na SHA `90fad37c9cf23bb31166295bdea285c9f2ab5f78`.
- [x] Android job `163534557023` selhal při konfiguraci Android asset SourceSet: AGP 9 odmítá Provider předaný přes `srcDir`. Oprava předává konkrétní adresář `.get().asFile`; explicitní závislost `preBuild -> generateMacroArchiveWebViewTestBundle` zůstává zachována.
- [x] Workflow Security job `163534268468` našel ShellCheck SC2034 u proměnné `attempt`. Čekací cyklus emulátoru byl převeden na explicitní `while` počítadlo bez potlačení kontroly.
- [ ] Command Center job `163534556022` byl po přibližně šesti hodinách zrušen. Jeho log obsahuje 164 úspěšných testových případů, ale proces po posledním testu neskončil; GitHub následně zaznamenal `The operation was canceled`. Výsledek proto není GREEN. Je nutné diagnostikovat a odstranit neukončený event-loop handle / procesní zdroj, nikoli použít force-exit nebo zkrátit testy.
- [ ] Nový CI běh musí potvrdit Android sestavení, reálný WebView quota test, všech 164+ integračních testů včetně čistého ukončení procesu, ShellCheck/actionlint a všechny ostatní povinné kontroly.
- [ ] APP-001 quota/lifecycle gate zůstává otevřená do skutečného úspěšného instrumentačního běhu a následného testu obnovy po ukončení Android procesu.


### APP-001 — CI časové limity a diagnostika dlouhých testů (31. 12. 2026)

- [x] Ověřit Build run `52934578639` na SHA `102e86d6ca527238d4e73b03d72c581dd322e2ef`: po přibližně 36 minutách zůstávaly aktivní pouze Command Center/BLE/transport integrační sada a Android WebView quota/lifecycle instrumentační test. Ostatní build, TypeScript, Rust, RFID, CodeQL, Semgrep, Dependency Review, actionlint, zizmor a Scorecard kontroly byly úspěšné.
- [x] Potvrdit příčinu rizika dlouhého čekání: oba joby neměly vlastní `timeout-minutes`, takže mohly využít výchozí dlouhý limit GitHub Actions. Předchozí Command Center běh byl po přibližně šesti hodinách zrušen po 164 úspěšných testových případech, ale bez řádného ukončení procesu.
- [x] Přidat explicitní horní limit 30 minut pro Command Center/BLE/transport job a 45 minut pro Android job. Limity platí pro celý job včetně instalace/build kroků; žádný test ani kontrola se nevynechává a nepoužívá se force-exit.
- [ ] Nový CI běh musí ověřit, zda Command Center testy skončí přirozeně do 30 minut a zda WebView kvóta/lifecycle test projde do 45 minut. Timeout je ochranná hranice, nikoli náhrada opravy případného visícího Node event-loop handle.
- [ ] Pokud Command Center dosáhne limitu, analyzovat poslední dokončený test, aktivní handles a procesy a opravit skutečný zdroj; testy neoslabovat.


### APP-001 — Diagnostika CI timeoutů (31. 12. 2026)

- [x] Potvrdit, že Build run `52939828937` na SHA `b0e2b9a2a27e56bb0dda53330b047d2b91a1c5fa` skončil jako `cancelled`, nikoli úspěšně; povinný CI summary správně označil Command Center i Android jako FAIL.
- [x] Command Center: všech 164 případů doběhlo, ale Node proces zůstal aktivní až do 30minutového timeoutu. Přidána dočasná diagnostika `async_hooks`, která při dokončení testů vypíše typy a zásobníky dosud aktivních prostředků. Nepoužívá se `--test-force-exit` ani jiné vynucené ukončení.
- [x] Android: log prokázal, že `emulator -avd macro-quota-test` nenašel vytvořený AVD a následný `adb wait-for-device` čekal až do timeoutu. Vytvoření AVD nyní používá explicitní `ANDROID_AVD_HOME` a `--path`, ověřuje INI soubor i výpis AVD před startem emulátoru a má samostatný 120s limit pro čekání na zařízení.
- [ ] Nový CI musí dodat diagnostický výpis Node aktivních prostředků, prokázat čisté ukončení všech Command Center testů, nabootovat Android emulátor a dokončit skutečný WebView quota/lifecycle instrumentační test.
- [ ] APP-001 zůstává otevřený; žádný aplikační bod se neuzavírá na základě pouhého sestavení APK.


### APP-001 — KVM oprávnění a hlubší diagnostika Node Timeout (31. 12. 2026)

- [x] Build run `52949973090` na SHA `09bcc2c4950c85eebd04e3550a73eca0ac9970ee` skončil jako `failure`; povinný souhrn správně označil Android i Command Center jako FAIL. CodeQL, Security Analysis a Workflow Security dokončily úspěšně; Windows, Linux, Rust, TypeScript, RFID a klasifikátor rovněž.
- [x] Android APK se sestavilo a AVD `macro-quota-test` se vytvořil i správně našel. Emulator se ale nespustil: runner neměl oprávnění k `/dev/kvm` a QEMU výslovně odmítl x86_64 emulaci bez hardwarové akcelerace. WebView quota test se proto vůbec nezačal provádět.
- [x] Command Center dokončil všech 164 testových případů, ale Node proces nedoběhl do konce a job byl po 30 minutách zrušen. Diagnostika zachytila jediný aktivní `Timeout` (asyncId 18022, triggerAsyncId 18019); dosavadní stack výpis končil uvnitř Node timer internals, protože zobrazoval jen prvních pět rámců a nezahrnoval volající kód.
- [ ] Před startem Android emulátoru explicitně ověřit existenci `/dev/kvm`, udělit na jednorázovém GitHub runneru čtení/zápis a ověřit obě oprávnění. Pokud zařízení neexistuje, job má skončit s konkrétní chybou, ne čekat na ADB.
- [ ] Rozšířit diagnostický stack aktivního Node async prostředku tak, aby obsahoval i volající rámce; podle dalšího výpisu určit a opravit skutečný zdroj Timeoutu. Nepoužívat `--test-force-exit`, neodstraňovat testy a neměnit jejich očekávání.
- [ ] APP-001 zůstává otevřený do skutečného úspěšného Android WebView quota/lifecycle instrumentačního testu, čistého ukončení Command Center a následného ověření obnovy po zániku Android procesu.


### APP-001 — oprava umístění Android KVM oprávnění a vyhodnocení Node diagnostiky (31. 12. 2026)

- [x] Build run `52955325127` na SHA `04787cc62d74189027ea62d5d0ede01fa4a42bc7` skončil jako `failure`; Android APK se sestavilo, ale emulátor selhal na `/dev/kvm`. Kontrola KVM sice prošla, ale byla omylem vložena do jobu Command Center, nikoli do Android jobu. Android job proto nikdy neprovedl udělení oprávnění.
- [x] Přesunout KVM kontrolu a oprávnění do Android jobu bezprostředně po checkoutu a před spuštění emulátoru; odstranit chybně umístěný krok z Command Center jobu. Krok ověřuje skutečná read/write oprávnění stejného uživatele, který spouští emulator.
- [x] Upřesnit Node diagnostiku: aktivní-resource mapa z `async_hooks` stále obsahovala krátký testovací Timeout z `setTimeout(..., 2)`, ale `process.getActiveResourcesInfo()` v okamžiku snapshotu hlásilo pouze `PipeWrap`. Událost `destroy` se může zpozdit až do garbage collection, takže samotná mapa není důkazem aktivního timeru. Tento timer se proto nepovažuje za potvrzenou příčinu visícího procesu.
- [ ] Nový Build musí potvrdit, že KVM oprávnění projde přímo v Android jobu, emulátor nabootuje a skutečný WebView quota/lifecycle instrumentační test doběhne.
- [ ] Command Center musí doběhnout s přirozeným ukončením procesu. Pokud znovu zůstane viset, pokračovat diagnostikou child procesů, workerů, otevřených handles a spuštění jednotlivých testových souborů; nepoužívat force-exit a neoslabovat testy.
- [ ] APP-001 zůstává otevřený do úspěšného Android WebView quota/lifecycle testu, čistého ukončení Command Center a následného ověření recovery po zániku Android procesu.


### APP-001 — skutečné omezení Android /data pro WebView quota test (31. 12. 2026)

- [x] Build run `52962143873` na SHA `b82bf1334049fd6006eded08a47af47dcd0291c5`: KVM kontrola prošla, AVD nabootoval a instrumentační test se skutečně spustil.
- [x] Android test selhal konkrétně proto, že po zapsání 448 MiB do pomocné IndexedDB databáze WebView nevrátilo `QuotaExceededError`; test správně odmítl pokračovat bez důkazu dosažení kvóty.
- [x] Ověřeno v oficiální dokumentaci Android Emulator: parametr `-partition-size` nastavuje systémovou partition, nikoli uživatelskou `/data`. Předchozí konfigurace tedy neomezovala databázové úložiště, které test potřebuje. <https://developer.android.com/studio/run/emulator-commandline>
- [ ] V AVD nastavit `disk.dataPartition.size=512M`, spustit jej s `-wipe-data` a po bootu ověřit skutečnou velikost `/data` přes `adb shell df -k /data`; neočekávaná velikost musí selhat s diagnostikou.
- [ ] Při nedosažení kvóty připojit do chyby skutečný počet zapsaných bajtů a `navigator.storage.estimate()`, aby další běh rozlišil chybnou kapacitu disku od kvóty Chromium/WebView.
- [ ] Command Center na původním SHA stále běží; jeho výsledek se vyhodnotí samostatně. APP-001 zůstává otevřený do zeleného Android quota/lifecycle testu, čistého ukončení Command Center a následného recovery testu.


### APP-001 — oprava zdrojové userdata.img a rozšíření diagnostiky Node handles (31. 12. 2026)

- [x] Build run `52965671077` na SHA `f99b84b90da40db3a800f321d516e2f097c2ec3c`: KVM kontrola a Android APK build prošly, ale Android quota test skončil před instrumentací. Po bootu měl `/data` kapacitu `6082144 KiB`, přestože AVD `config.ini` obsahoval `disk.dataPartition.size=512M`.
- [x] Upřesnit příčinu: při `-wipe-data` emulátor kopíruje počáteční systémový `userdata.img`; samotné nastavení cílové velikosti v AVD tedy nestačí, pokud počáteční obraz definuje větší partition. Oficiální CLI dokumentace popisuje `-initdata` jako explicitní zdroj počátečních uživatelských dat a `-wipe-data` jako kopírování tohoto obrazu.
- [x] Oprava Android CI: vytvořit dočasnou kopii systémového `userdata.img`, ověřit, že jde o ext filesystem, provést kontrolu a zmenšení na 512 MiB pomocí `e2fsck`/`resize2fs`, zkrátit soubor na přesnou velikost a předat jej emulátoru přes `-initdata`. Po bootu zůstává povinná kontrola skutečné kapacity `/data` přes `adb df`; při odchylce test fail-closed skončí.
- [x] Build run `52965671077` současně potvrdil, že všech 164 integračních testových případů doběhlo, ale Command Center proces zůstal viset až do 30minutového timeoutu. `process.getActiveResourcesInfo()` ukázalo pouze `PipeWrap`; dosavadní diagnostika proto neprokázala timer jako příčinu.
- [x] Rozšířit diagnostiku testovacího procesu o `process._getActiveHandles()`, `process._getActiveRequests()` a aktivní libuv handles z Node diagnostic reportu. Výpis slouží pouze k určení vlastníka otevřených prostředků; nepoužívá force-exit a nemění testovací očekávání.
- [ ] Nový CI běh musí potvrdit, že zmenšený počáteční obraz vede ke skutečné `/data` partition přibližně 512 MiB a že Android WebView instrumentační test dosáhne reálného `QuotaExceededError`, uloží chybový stav pomocí rezervy a obnoví archiv v novém WebView.
- [ ] Z nového Node diagnostického výpisu určit a opravit konkrétní otevřený handle/proces, aby se všechna integrační testovací vlákna a procesy přirozeně ukončily. Testy ani kontroly se nesmějí vypnout nebo obejít.
- [x] Build run `52974093535` na `cb5b7e2` potvrdil, že Android 35 system-image adresář existuje, ale v něm není samostatný soubor `userdata.img`; původní `test -f` proto ukončil Android quota job před startem emulátoru. Oprava nejprve hledá šablonu v instalovaném system-image adresáři; pokud ji balíček neposkytuje, vytvoří čistý 512 MiB ext4 počáteční obraz pomocí `mkfs.ext4`. Obě větve ověřují filesystem, přesnou velikost a kontrolu `e2fsck` před předáním přes `-initdata`. Reálný boot a kapacita `/data` zůstávají povinným CI gate; samotné vytvoření obrazu se nepovažuje za ověření.
- [ ] APP-001 zůstává otevřený do úspěšného Android WebView quota/lifecycle testu, čistého ukončení Command Center a následného recovery testu po zániku Android procesu.
- [x] Build run `52970783099` na `e534142` potvrdil, že Windows/Linux, TypeScript, Rust a RFID testy prošly, ale Android job skončil ještě před přípravou userdata obrazu. Příčina: workflow předpokládalo, že každá verze `avdmanager` zapíše `image.sysdir.1` do `config.ini`; na runneru tato položka chyběla, takže fail-closed kontrola `test -n "$image_sysdir"` ukončila krok dříve, než se spustil emulator. Oprava používá přesnou cestu SDK balíčku `system-images/android-35/google_apis/x86_64` odpovídající explicitnímu `--package`, ověřuje její existenci a při nesouladu vypíše konfiguraci a nalezené adresáře.


### APP-001 — oprava výběru Android data image a izolace Node testů (31. 12. 2026)

- [x] Znovu přečíst úplný Android job log `164025918241` na SHA `3739ccf52aa061dfebb5ead306747f3c9813fdac`: kontrola `/dev/kvm` skutečně prošla a zařízení nabootovalo. Předchozí vysvětlení, že runner nemá KVM, se na tento běh nevztahovalo. Skutečná chyba byla pouze kontrola `/data`: 6 082 144 KiB místo očekávaných přibližně 512 MiB.
- [x] Ověřit implementaci Android Emulatoru: `-initdata` určuje počáteční obraz, který se kopíruje do pracovního obrazu; `-data` určuje přímo pracovní obraz uživatelské partition. Dosavadní workflow vytvářelo omezený obraz, ale předávalo jej pouze jako init image. Nová oprava předává ověřený 512MiB ext4 obraz přímo přes `-data` a ponechává kontrolu skutečného `/data` i skutečný WebView test jako povinné brány. Zdroje: Android Emulator CLI a implementace `handleCommonEmulatorOptions`.
- [x] Změnit `test:command-center` tak, aby každý ze šesti existujících testovacích souborů běžel v samostatném Node procesu, postupně a bez vynechání testů. Nový runner má pro každý soubor pětiminutový limit a vypíše přesný soubor, který neprojde nebo se neukončí. Nepoužívá force-exit a nemění testovací očekávání. Tím se oddělí problém konkrétní testovací sady od zbytku a další CI log poskytne použitelnou lokalizaci.
- [ ] Nový Build musí potvrdit, že `-data` skutečně vytvoří přibližně 512MiB `/data` a že instrumentační test dosáhne reálného `QuotaExceededError`, uloží neúplný běh a obnoví archiv v novém WebView.
- [ ] Nový Build musí určit konkrétní Node testovací soubor, který nedokončí čisté ukončení; poté opravit skutečný otevřený prostředek v daném souboru. Izolace je diagnostika a ochranný limit, nikoli prohlášení, že příčina Node hang je již odstraněna.
- [ ] APP-001 zůstává otevřený do zeleného Android WebView quota/lifecycle testu, čistého ukončení celé testovací sady a následného recovery testu po zániku Android procesu.



### APP-001 — oprava izolovaného migračního testu IndexedDB (31. 12. 2026)

- [x] Build run `52982781046` na SHA `cc91cec98f662b2b51ab73042f97b41035fb1ec9`: všech šest ostatních kontrolních oblastí (Rust, TypeScript, RFID, CodeQL, Semgrep, Dependency Review, actionlint, zizmor a Scorecard) dokončilo úspěšně; Command Center selhal v `scripts/macro-run-archive.test.mjs`.
- [x] Root cause z logu: migrační test vytvořil transakci pouze nad object store `runs`, ale následně do stejné transakce zapisoval také do `segments`. Fake IndexedDB proto vyhodil `NotFoundError`. Chyba nastala před `try/finally`, takže staré spojení zůstalo otevřené a blokovalo mazání databáze v následujícím testu; následný timeout byl sekundární následek.
- [x] Oprava rozšiřuje scope seedovací transakce na `['runs', 'segments']`. Test zůstává plně aktivní, jeho očekávání se nemění a není použito vynucené ukončení.
- [ ] Nový CI běh musí potvrdit úspěšnou migraci v3→v4, úplné dokončení všech šesti izolovaných testovacích souborů a přirozené ukončení Node procesu.
- [ ] Android `/data` kapacita a reálný WebView quota/lifecycle test stále čekají na dokončení aktuálního Build běhu; APP-001 zůstává otevřený.


### APP-001 — aktualizace parity baseline pro izolovaný test runner (31. 12. 2026)

- [x] Oprava IndexedDB migrace z předchozího commitu byla potvrzena: všech šest izolovaných testovacích souborů nyní úspěšně dokončilo běh, včetně migrace v3→v4.
- [x] Nový CI běh odhalil navazující, samostatnou chybu: `test:command-center` po izolovaných testech spouští `test:operator-parity`, ale změna `package.json` nebyla zapsána do `docs/UPSTREAM_PARITY_BASELINE.json`. Kontrola správně odmítla nezdokumentovanou změnu upstream souboru.
- [x] Aktualizována položka `package.json` v parity baseline na aktuální blob SHA a popsán přesný důvod změny. Žádné testy ani kontroly nejsou vypnuty.
- [ ] Nový CI běh musí potvrdit úspěch upstream parity, kompletní Command Center job a Android WebView quota/lifecycle test.


### APP-001 — doplnění Android Gradle parity baseline (31. 12. 2026)

- [x] Build run `52984977833` na SHA `90717474e78b17d153d3fa385f9fcf1758282229` potvrdil, že všech šest izolovaných testovacích souborů proběhlo úspěšně; Command Center následně selhal v `test:upstream-parity`.
- [x] Root cause: parity baseline neobsahovala novější změny `src-tauri/gen/android/app/build.gradle.kts` potřebné pro reálný Android WebView test — instrumentation runner, AndroidX test dependencies a generování/připojení produkčního macro-archive JS assetu. Kontrola správně odmítla nesoulad blob SHA `73feb6cd9f29903ed6df530917f754a13b1d88ce` vs. skutečný `fdefd31ebed99aaeb844acf7e9f081856284c792`.
- [x] Aktualizována pouze odpovídající položka parity baseline a její zdůvodnění; Android testovací konfigurace zůstává beze změny a žádná kontrola nebyla vypnuta.
- [ ] Nový CI běh musí potvrdit úspěšný upstream parity test a kompletní Command Center job. Android build a skutečný WebView quota/lifecycle test zůstávají samostatnou povinnou branou; APP-001 se neuzavírá před jejich úspěchem.


### APP-001 — oprava velikosti Android userdata pro instalaci instrumentační aplikace (31. 12. 2026)

- [x] Build run `52986147475` na SHA `5349ffee40029cf39c5059357f4517e02e168f54` potvrdil úspěch Command Center, Rust, TypeScript, RFID, Linux a Windows; Android APK build také prošel, ale instrumentační test nedokázal nainstalovat APK.
- [x] Root cause z úplného Android logu: skutečná `/data` partition měla 498 900 KiB, z nichž 488 120 KiB již zabíral systém po bootu. Zbývalo 0 KiB, takže Package Installer odmítl 132 272 470B testovací APK chybou `Requested internal only, but not enough space`. Test se vůbec nespustil; nešlo o chybu IndexedDB ani archivní služby.
- [x] Opravit rozpor v testovací infrastruktuře: 512MiB partition byla menší než samotná systémová režie Android 35 a instrumentační balík. Zvětšit pracovní ext4 `/data` obraz na 2 GiB, zachovat ověření skutečné velikosti guest partition a rozšířit horní bezpečnostní limit zaplňování IndexedDB na 1536 MiB. Test nadále vyžaduje skutečný `QuotaExceededError`, úspěšný zápis chybového stavu a obnovu v novém WebView; žádná část testu se nevynechává.
- [ ] Nový CI běh musí potvrdit, že APK i test APK lze nainstalovat, zaplnění dosáhne reálné kvóty v limitu 1536 MiB a archiv se obnoví po vytvoření druhého WebView.
- [ ] APP-001 zůstává otevřený do úspěšného reálného Android WebView quota/lifecycle testu a samostatného ověření recovery po zániku Android procesu.


### APP-001 — oprava skutečné kapacity WebView quota testu (31. 12. 2026)

- [x] Build run `52988964550` na SHA `354640c45710904518c53cdb9e9e64c08f11c7bc` potvrdil, že Android APK i instrumentační APK lze sestavit a nainstalovat; skutečný WebView test se spustil.
- [x] Root cause z logu: 2 GiB `/data` měla po startu Androidu kapacitu 1 992 552 KiB, ale volných bylo pouze 1 316 028 KiB. Testovací filler mohl zapsat až 1 536 MiB, a proto vyčerpal fyzický filesystem dříve, než WebView vrátilo `QuotaExceededError`; Chromium skončilo chybou `DataError: Failed to write blobs (IOError)`. Nejde o prokázanou chybu archivu.
- [x] Zvětšit ověřovaný ext4 obraz a guest `/data` na 4 GiB, před testem navíc vyžadovat alespoň 3,2 GiB skutečně volného místa; rozšířit filler budget na 3 072 MiB. Test zůstává plně aktivní a stále vyžaduje skutečný `QuotaExceededError`, uložení error/incomplete stavu a obnovu v novém WebView.
- [x] Doplnit do instrumentační chyby fázi testu, počet skutečně zapsaných bajtů, výsledek dosažení kvóty, `navigator.storage.estimate()` a název chyby, aby případné další selhání šlo jednoznačně diagnostikovat.
- [ ] Nový CI běh musí potvrdit, že WebView dosáhne skutečné kvóty bez vyčerpání hostitelského úložiště, archiv bezpečně uloží chybový stav a data přežijí vytvoření druhého WebView.
- [ ] APP-001 zůstává otevřený také do samostatného ověření recovery po zániku Android procesu; tento commit žádnou z těchto completion gates nepředjímá.


### APP-001 — deterministická WebView quota kontrola přes CDP (31. 12. 2026)

- [x] Build run \`52996084500\` na SHA \`bd70bd04193e92851dd68b45fb8e8db209d00e74\` dokončil všechny povinné Build joby včetně Android instrumentačního testu úspěšně. Dosavadní test prokázal skutečné \`QuotaExceededError\`, uložení error/incomplete stavu a obnovu po vytvoření druhé instance WebView, ale potřeboval 4GiB userdata image a až 3GiB filler zápisů.
- [x] Zvolit novou strategii: standardní Android AVD storage bez umělého vyčerpávání \`/data\`; hostitelský Node 22 proces se připojí k testovacímu WebView přes ADB forward a DevTools Protocol.
- [x] Přidat runtime probe \`Storage.getUsageAndQuota\` → \`Storage.overrideQuotaForOrigin\` → opětovné \`Storage.getUsageAndQuota\`. CDP režim je uznán pouze při \`overrideActive=true\` a potvrzené kvótě 2MiB; pouhá existence WebView DevTools socketu nestačí.
- [x] Připravit fail-closed fallback: pokud CDP target nebo quota override nejsou dostupné, instrumentační test použije výslovně označený \`injected-failpoint\` na hranici archivační služby. Tento režim ověřuje persistence/error handling a WebView lifecycle, ale **neprokazuje skutečné vyčerpání browserové kvóty**. CI log musí uvést použitý režim.
- [x] Odstranit vlastní 4GiB ext4 userdata image, 3.2GiB volné místo gate a 3GiB filler loop. Android \`/data\` se pouze vypíše diagnosticky; test ji nezaplavuje.
- [ ] Nový CI musí potvrdit, že CDP runtime probe funguje v aktuálním Android System WebView a skutečná IndexedDB vrací \`QuotaExceededError\` při 2MiB kvótě. Pokud běží fallback, zůstává browser-quota gate otevřená a výsledek se nesmí prezentovat jako skutečný quota test.
- [ ] Samostatně přidat a ověřit obnovu archivu po násilném ukončení celého Android procesu aplikace. Opětovné vytvoření WebView ve stejném procesu není ekvivalentní process-death testu.
- [ ] APP-001 zůstává otevřený do skutečného CDP/IndexedDB quota testu, persistence testu a process-death recovery gate.

### APP-001 — oprava časování CDP probe a instrumentace WebView (31. 12. 2026)

- [x] Vyhodnotit úplný Android job log `164102704963` na SHA `d724c128da3947a92adebcaf28356fdc2e65113e`: Android build i instrumentační test prošly, ale hostitelský CDP controller vypsal „WebView DevTools target not found“ a test přešel na explicitní `injected-failpoint` fallback. Tím nebyla ověřena skutečná browserová kvóta.
- [x] Root cause určit z časové osy: Node controller čekal na WebView DevTools target pouze 12 sekund od spuštění Gradle. Samotné sestavení a instalace instrumentačního APK trvaly déle než minutu; testovací WebView vzniká až uvnitř instrumentačního testu. Současně JavaScript ve WebView čekal na řadič pouze 15 sekund. Oba limity tedy skončily dříve, než WebView vůbec existovalo. Nešlo o důkaz, že Android System WebView CDP nepodporuje.
- [x] Prodloužit oba synchronizované limity na 300 sekund: hostitelský controller nyní zůstane aktivní přes Gradle build/install a čeká na vznik cílového WebView; stránka čeká po stejnou dobu na výsledek CDP probe. Žádné testy ani fallback nejsou odstraněny.
- [ ] Nový Android CI běh musí v logu potvrdit `Verified real WebView CDP quota override`, `overrideActive=true`, kvótu 2 MiB a skutečný IndexedDB `QuotaExceededError`. Pokud se znovu použije fallback, zaznamenat přesnou příčinu a browser-quota gate ponechat otevřenou.
- [ ] Po skutečném quota testu samostatně implementovat a ověřit obnovu archivu po násilném ukončení celého Android procesu aplikace. Opětovné vytvoření WebView ve stejném procesu není ekvivalentní process-death testu.
- [ ] APP-001 zůstává otevřený do skutečného CDP/IndexedDB quota testu, persistence testu a process-death recovery gate.

### APP-001 — rozšíření CDP diagnostiky a pokrytí celého Android testu (31. 12. 2026)

- [x] Build run `53004167662` na SHA `20c526bec29214afd2ef696b55d8c1baf00cecdf` dokončil všechny Build joby úspěšně; CodeQL, Security Analysis, GitHub Actions Workflow Security a OpenSSF Scorecard také GREEN.
- [x] Úplný Android log potvrdil, že po prodloužení na 300 sekund se CDP target stále nenašel; test proto poctivě skončil v `injected-failpoint` režimu. Skutečná browserová kvóta nebyla ověřena.
- [x] Audit řadiče odhalil dvě nedostatečnosti: limit 300 sekund běžel už během Gradle sestavení a instalace, takže nepokrýval celou dobu od vzniku WebView; navíc `readWebViewSocket()` vybíral pouze první nalezený DevTools socket a ostatní procesy WebView ignoroval.
- [x] Řadič nyní čeká až 900 sekund, prochází všechny nalezené `webview_devtools_remote_<pid>` sockety, každý samostatně připojí a hledá přesnou URL testovacího originu. Při neúspěchu vypíše nalezené sockety, poslední seznam DevTools targetů a chybu ADB/HTTP.
- [x] JavaScript stránky nyní čeká 900 sekund a instrumentační latch 960 sekund, aby testovací WebView neztratil spojení jen proto, že Gradle sestavení a instalace trvaly déle.
- [ ] Nový Android běh musí potvrdit CDP target, `overrideActive=true`, kvótu 2 MiB a skutečný IndexedDB `QuotaExceededError`; při fallbacku zůstává gate otevřená.
- [ ] Po skutečném quota testu samostatně ověřit obnovu po násilném ukončení celého Android procesu.
- [ ] APP-001 zůstává otevřený do skutečného browser-quota testu a process-death recovery gate.

### APP-001 — identifikace instrumentovaného WebView přes CDP Runtime (31. 12. 2026)

- [x] Build run `53007954984` na SHA `d929d51dd07ebfb5cfd825515dc7e9db43f8cbd6` dokončil Android job úspěšně; úplný log potvrdil, že se našel socket `webview_devtools_remote_3916`.
- [x] Log zároveň ukázal jediný DevTools page target s URL `about:blank`. Předchozí řadič chybně vyžadoval, aby `target.url` obsahovala testovací doménu; proto skutečný instrumentovaný WebView nevybral, přestože jeho DevTools socket existoval.
- [x] Změnit identifikaci cíle: řadič nyní otevře každý page target a přes `Runtime.evaluate` ověří přítomnost obou testovacích objektů `window.NativeTest` a `window.MacroRunArchiveTest`. To identifikuje skutečnou instrumentovanou stránku nezávisle na tom, zda Chromium uvádí URL jako `about:blank`.
- [x] Diagnostika nově zaznamená URL, origin a přítomnost testovacího bridge/API pro každý kandidátní target; při neúspěchu vypíše posledních deset probe výsledků.
- [ ] Nový Android CI běh musí prokázat nalezení instrumentovaného WebView, aktivní CDP quota override 2 MiB a skutečný IndexedDB `QuotaExceededError`. Pokud selže samotná metoda `Storage.overrideQuotaForOrigin`, zjistit podporu konkrétní verze Android System WebView a zvolit přesný podporovaný testovací mechanismus; fallback se nesmí vydávat za browser quota.
- [ ] Po skutečném quota testu samostatně ověřit obnovu po násilném ukončení celého Android procesu.
- [ ] APP-001 zůstává otevřený do skutečného browser-quota testu a process-death recovery gate.

### APP-001 — zachování CDP quota override po dobu IndexedDB testu (31. 12. 2026)

- [x] Build run `53012155789` na SHA `d74457eff1d426a6dddee24428cc7fa45470cd94` správně identifikoval instrumentované WebView a CDP potvrdilo `overrideActive=true`, `quota=2097152`.
- [x] Skutečný IndexedDB test ale zapisoval nad 2 MiB a nedostal `QuotaExceededError`; CI proto správně selhalo. Log `navigator.storage.estimate()` ukázal původní kvótu přibližně 3,7 GB.
- [x] Root cause z Chromium implementace: `StorageHandler::Disable()` uvolňuje `quota_override_handle_`; uzavření DevTools WebSocketu tedy ruší kvótové přepsání. Řadič předchozí verze WebSocket zavřel hned po nastavení kvóty a před zahájením zápisů.
- [x] Opravit životní cyklus: po ověření 2MiB override ponechat CDP WebSocket otevřený po celou dobu Android instrumentation/IndexedDB zápisového testu a zavřít jej až po ukončení Gradle testu. Při chybě CDP se fallback nadále výslovně označuje jako failpoint.
- [ ] Nový Android běh musí potvrdit, že IndexedDB zápis skutečně skončí `QuotaExceededError` při aktivním 2MiB override a že `archive.fail()` bezpečně uloží chybový stav.
- [ ] Po skutečném quota testu samostatně ověřit obnovu po násilném ukončení celého Android procesu.
- [ ] APP-001 zůstává otevřený do skutečného browser-quota testu a process-death recovery gate.

### APP-001 — skutečná CDP/IndexedDB kvóta potvrzena; process-death recovery (31. 12. 2026)

- [x] Build run `53014120460` na SHA `b41bcc5406d4aa09cf28042dbd56080f73b00fc1` dokončil Build, Android/universal, Windows x64, Linux x64, Command Center, Rust, TypeScript, RFID golden vectors, CodeQL, Workflow Security, Security Analysis a OpenSSF Scorecard GREEN.
- [x] Android log prokázal instrumentovaný WebView na originu `https://macro-archive-quota.test/`, `Storage.overrideQuotaForOrigin` s `overrideActive=true`, kvótu 2 097 152 B a úspěšný instrumentační test v režimu `cdp` (nikoli `injected-failpoint`). Test požaduje skutečný IndexedDB `QuotaExceededError`, ověřuje `archive.fail()`, konzistentní metadata/chunky a obnovení po vytvoření druhého WebView.
- [x] Předchozí root cause potvrzen: CDP quota override je vlastněn DevTools session; uzavření WebSocketu ruší override. Oprava ponechává WebSocket otevřený až do konce Android instrumentation testu.
- [ ] Process-death gate: testovací Activity pouze v debug variantě vytvoří přes produkční archive service neúplný error běh, uloží textové i raw chunky a synchronně zapíše kontrolní výsledek do app-private souboru.
- [ ] Hostitelský Node řadič po seed fázi provede `am force-stop` nad skutečným target applicationId, ověří, že proces zanikl, a znovu spustí Activity v novém procesu. Druhá fáze musí načíst stejný IndexedDB origin a ověřit error metadata, segment i původní raw/text chunky.
- [ ] Testovací Activity a asset bundle jsou pouze v debug/test cestě; produkční release manifest ani produkční UI se nerozšiřují.
- [ ] APP-001 zůstává otevřený do zeleného process-death testu. Teprve poté pokračovat dalším otevřeným bodem Master Planu: raw-byte archive v3 a navázání frontend pull coordinatoru na IndexedDB bez převodu raw bajtů na text.
### APP-001 — dynamické nalezení Android applicationId pro process-death test (31. 12. 2026)

- [x] Build run `53016396898` na SHA `86def3e0be95c9f82f9437cdee6c33ab9ec74bcf` potvrdil, že APK se sestaví a skutečný CDP/IndexedDB quota test opět projde v režimu `cdp`.
- [x] Nový process-death host řadič se zastavil ještě před seed fází: `run-as: unknown package: com.rfidresearchgroup.proxmarkstudio.custom`. Předpokládané `applicationId` se neshodovalo s runtime package ID univerzálního Android variantu; žádná process-death obnova tedy zatím nebyla provedena.
- [x] Odstranit natvrdo zadaný package ID. Host řadič nyní prohledá nainstalované balíčky s prefixem `com.rfidresearchgroup.proxmarkstudio`, přes `dumpsys package` vybere právě ten, který obsahuje debug-only `MacroArchiveLifecycleTestActivity`, a odmítne nejednoznačný nebo chybějící výsledek.
- [ ] Nový Android CI běh musí potvrdit seed archiv v nalezeném app package, úspěšný `am force-stop`, nepřítomnost cílového PID, nové spuštění Activity a obnovu původních error metadat i raw/text chunků.
- [ ] APP-001 zůstává otevřený do zeleného process-death testu; poté pokračovat dalším otevřeným bodem Master Planu — raw-byte archive v3 a napojením frontend pull coordinatoru na IndexedDB.
### APP-001 — package discovery přes Android Package Manager (31. 12. 2026)

- [x] Build run `53019143080` na SHA `9d7962f5a2fa6ccb0e68afdd20e4d2a5700d9755` znovu potvrdil zelený skutečný CDP/IndexedDB quota test, ale process-death orchestrace selhala před seed fází: filtrování `pm list packages` nenašlo žádný balíček s předpokládaným prefixem. Z tohoto běhu nebyl proveden žádný force-stop ani recovery test.
- [x] Nahradit prefixové hádání package ID jednoznačným resolverem Android Package Manageru: debug-only Activity nyní deklaruje unikátní action `com.rfidresearchgroup.proxmarkstudio.MACRO_ARCHIVE_LIFECYCLE_TEST`; host řadič použije `cmd package resolve-activity --brief -a` a z vráceného komponentu získá skutečné runtime package ID i plné jméno Activity.
- [ ] Nový Android CI běh musí potvrdit úspěšné rozlišení Activity, seed archivu, skutečný zánik procesu po `am force-stop`, relaunch v novém procesu a obnovu error metadat i raw/text chunků.
- [ ] APP-001 zůstává otevřený do zeleného process-death testu; poté pokračovat raw-byte archive v3 a napojením frontend pull coordinatoru na IndexedDB.
### APP-001 — získání runtime package ID z instrumentace (31. 12. 2026)

- [x] Build run `53021331909` na SHA `1b4fcdbf702fefee8bab5bebd797d611c370de15` znovu potvrdil skutečný CDP/IndexedDB quota test v režimu `cdp`, ale Android Package Manager nedokázal rozlišit debug Activity podle testovací action (`No activity found`). Process-death seed ani force-stop nebyly provedeny.
- [x] Zrušit závislost na resolveru intent action. Android instrumentation nyní vypíše skutečné `InstrumentationRegistry.getInstrumentation().targetContext.packageName` do tagu `MacroArchiveQuotaTest`; hostitelský Node řadič získá přesné runtime package ID z Android logcat a ověří v `dumpsys package`, že v něm existuje debug-only `MacroArchiveLifecycleTestActivity`.
- [x] Debug Activity zůstává pouze v `src/debug` a je spouštěna explicitním komponentem; produkční manifest/UI se nemění.
- [ ] Nový Android CI běh musí potvrdit, že runtime package ID je správně nalezeno, seed fáze uloží archiv, `am force-stop` skutečně odstraní PID, relaunch vytvoří nový proces a archiv obnoví error metadata i raw/text chunky.
- [ ] APP-001 zůstává otevřený do zeleného process-death testu; poté pokračovat raw-byte archive v3 a napojením frontend pull coordinatoru na IndexedDB.
### APP-001 — opětovná instalace debug APK před process-death testem (31. 12. 2026)

- [x] Build run `53023596910` na SHA `b7f40ed34f0799eb9ce0f4734d3e6a8736877989` potvrdil úspěšný Android WebView/IndexedDB test. CDP session zůstala otevřená po celou dobu testu, aby Chromium quota override nezanikl; instrumentační test prošel, jinak by Gradle úlohu `connectedUniversalDebugAndroidTest` označil jako failed.
- [x] Zbývající chyba nastala až v následném process-death testu: po dokončení `connectedAndroidTest` Gradle uklidil testovací instalaci cílového APK. Hostitelský Node řadič pak správně načetl `applicationId` z instrumentation logu, ale `dumpsys package` hlásil `Unable to find package`.
- [x] Před spuštěním lifecycle Activity řadič nyní znovu nainstaluje již sestavený `app/build/outputs/apk/universal/debug/app-universal-debug.apk`, ověří instalaci přes `pm path` a teprve poté ověří registraci debug Activity.
- [ ] Nový Android CI běh musí potvrdit seed archiv v aplikaci, skutečné ukončení cílového procesu, nové PID po relaunch a přečtení stejného IndexedDB archivu v novém procesu.
- [ ] APP-001 zůstává otevřený do zeleného Android běhu včetně process-death recovery a do všech dalších relevantních CI kontrol.

### APP-001 — oprava falešně negativní kontroly registrace lifecycle Activity (31. 12. 2026)

- [x] Build run `53043294510` na SHA `670153aa296a65a7db2c5f09c353bd9629197347` prošel všemi ostatními relevantními kontrolami; Android WebView quota test i IndexedDB persistence po vytvoření druhého WebView doběhly úspěšně.
- [x] CDP řadič ponechal DevTools WebSocket otevřený až do dokončení instrumentačního testu, protože Chromium při odpojení klienta ruší quota override. Instrumentační test tedy ověřil skutečný `QuotaExceededError` a konzistenci archivu.
- [x] Následný process-death běh správně znovu nainstaloval univerzální debug APK a `pm path` potvrdil instalaci balíčku. Selhala pouze diagnostická podmínka hledající název explicitní Activity v textovém výstupu `dumpsys package`; tento výpis není spolehlivým API pro ověření explicitně spouštěné Activity.
- [x] Odstranit falešně negativní stringovou kontrolu. Řadič ověří instalaci balíčku a skutečnou registraci Activity ověří přímo při `am start -W -n`; případná chyba spuštění je vyhodnocena jako skutečné selhání.
- [ ] Nový Android běh musí potvrdit seed archiv, skutečné ukončení cílového procesu, nové PID po relaunch a přečtení stejného IndexedDB archivu v novém procesu.
- [ ] APP-001 zůstává otevřený do zeleného Android běhu včetně process-death recovery a do všech dalších relevantních CI kontrol.

### APP-001 — cancellation/recovery and Android export/import closeout (31. 12. 2026)

- [x] Reálná browserová IndexedDB kvóta Android WebView, skutečný `QuotaExceededError`, persistence po WebView recreation a recovery po force-stop celého Android procesu byly potvrzeny na CI run `53047120507`, SHA `71da6ac0af1b53c693cdba4eeb8c6ad2f27aebc4`. Proces PID `4517` byl ukončen; nový proces PID `4631` obnovil stejný archiv.
- [x] Explicitní segmentový `status` (`running/success/error/cancelled`) a `reason`; uživatelský abort uzavírá aktivní segment i běh jako `cancelled`/incomplete. Zachována zpětná kompatibilita starších záznamů a export/import.
- [x] Recovery stress test ověřuje mnoho přerušených aktivních segmentů, idempotenci, zachování text/raw chunků, koncové sekvence a uvolnění nouzových rezerv.
- [x] Android WebView velkoobjemový export/import na CI run `53048912960`, SHA `3956b6e142f91d9f1cde67162d89e88983404828`: 512 textových a 512 raw chunků po 16 KiB (8 MiB + 8 MiB), produkční `exportBundle()` Blob větší než 18 MiB, import do čisté IndexedDB databáze, ověření metadata/segmentu, sekvencí, bajtů/znaků a FNV-1a hashů.
- [x] Kompletní Build, required checks, Android/universal, Windows/Linux x64, Rust, TypeScript, Command Center/BLE/transport, RFID, CodeQL, Semgrep/Security Analysis, Workflow Security a OpenSSF Scorecard GREEN na SHA `3956b6e142f91d9f1cde67162d89e88983404828`.
- [x] **APP-001 je softwarově uzavřen.** Fyzické PM5/BWM ověření se nepovažuje za splněné a zůstává výhradně v bodě 15.

- **APP-001.6 — Android velkoobjemový export/import (hotovo, CI GREEN):** reálný Android WebView ověřil celý produkční `exportBundle()`/`importBundle()` tok, 16 MiB dat, 512+512 chunků, segment a metadata, pořadí a hashovou integritu po importu do čisté databáze.

### Bod 4.1 — cooperative cancel hook (hotovo, CI GREEN)

- [x] Ověřena upstream cesta `kbd_set_hook()` → `kbd_enter_pressed()` → `CMD_BREAK_LOOP` na připnutém RRG SHA; zdokumentována skutečnost, že `0x03` není rozpoznán jako Enter.
- [x] Potvrzeno, že současný UI Enter přes stdin může být interpretován jako odpověď interaktivního promptu; raw stdin nesmí zůstat obecným cancel API.
- [x] Implementován atomický C cancel hook, Tauri `request_cancel(stream_id)`, requested/observed/completed/not-observed state a dead-transport guard.
- [x] Macro/Terminal/ReaderSimulation cancel používají AbortSignal → native request; žádné Enter/0x03 jako cancel.
- [x] Patcher drift/marker tests, cancellation races/timeout/cleanup tests a Android/Windows/Linux CI GREEN.
- [x] Ověřeno: `kbd_enter_pressed()` volá hook před čtením stdin; přesný symbol `CmdListenReaderField` v pinned RRG stromu neexistuje. Smyčky bez polling hooku vracejí not-observed, nikoli falešné potvrzení.


**4.1 je uzavřen.** CI run 53060081951 na SHA `a077cdc5d99dad2f7c5c62ccb07e5d865b1cd135` je GREEN; CodeQL 53060081978, Workflow Security 53060081936, Security Analysis 53060081911 a OpenSSF Scorecard 53060077186 jsou GREEN. Android log potvrzuje CDP quota override 2 MiB, skutečný WebView quota test a force-stop recovery mezi PID 4952 → 5079. Další implementační bod je 5.3.1 — datový model pozorované RFID identity a validace; fyzické PM5/BWM ověření zůstává deferred v bodu 15.
