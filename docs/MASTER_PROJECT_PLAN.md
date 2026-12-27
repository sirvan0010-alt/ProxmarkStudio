# ProxmarkStudio — hlavní plán projektu

> **Účel:** jediný autoritativní přehled hlavních fází 6A–6F, jejich návazností, funkčních požadavků, ověřovacích kritérií a otevřených omezení. Historické dílčí checklisty nejsou paralelním pracovním plánem.

- Repozitář: `sirvan0010-alt/ProxmarkStudio`
- Pracovní větev: `feature/wireless-workbench`
- Pull request: [#4](https://github.com/sirvan0010-alt/ProxmarkStudio/pull/4) — musí zůstat **open + Draft**.
- Aplikace / výchozí bod tohoto vydání plánu: commit `cbeeef78f381e449dd124089f5b648df18830f76`.
- Připnutý upstream klient Proxmark3: `RfidResearchGroup/proxmark3` @ `86a854f88975fe39fcbea6e852518edbb53e2d74`.
- Nativní plugin: `xianglin1998/tauri-plugin-proxmark3` @ `v0.2.9`, commit `5d1d5e61d7bde163f49cf3e6b82be914f9787c3b`.

## 1. Stavová legenda

- **DONE** — dokončeno v uvedeném rozsahu a doloženo.
- **IN PROGRESS** — práce probíhá; není uzavřena.
- **BLOCKED / DEFERRED** — čeká na externí opravu, hardware nebo jinou podmínku.
- **PLANNED** — dosud nezačato.
- **NOT VERIFIED** — implementace nebo dokumentace existuje, ale chybí požadovaný důkaz.

Stav implementace se nesmí zaměňovat za stav ověření. Úspěšný unit test není důkaz fyzického chování PM5/BWM.

## 1A. Aktivní pořadí práce podle priority

Tento seznam je závazné pořadí další práce; nižší priorita se nezačíná na úkor rozpracované vyšší priority.

| Pořadí | Priorita | Úkol | Stav | Podmínka dokončení |
|---:|---|---|---|---|
| 1 | P0 | **Smart Antenna** — oddělené řízení mapovacího registru a ruční evidence výměnné antény, přesně jedna LF frekvence (nebo výchozí 125 kHz), bezpečný zápis a read-back | SOFTWARE UPDATED — CI běží; hardware NOT VERIFIED | Nativní `pm5 ant`, potvrzení zápisu, read-before-write/read-after-write, testy registru, odmítnutí více LF frekvencí a High-Q mimo 125/134 kHz; fyzická anténa se eviduje ručně, nikoli autodetekcí |
| 2 | P0 | **Live Antenna Resonance** — měření LF 125/134 kHz a HF, skutečné hodnoty, čas měření a graf | PLANNED | Převzít měřicí chování reference, nejprve ověřit nativní datovou cestu; žádné falešné vzorky ani graf bez zdrojových dat |
| 3 | P0 | **Battery & Power** — dokončený software a fyzické ověření PM5+BWM | SOFTWARE IMPLEMENTED / HARDWARE NOT VERIFIED | USB a případně BLE smoke test na identifikovaném zařízení a firmware |
| 4 | P0 | **CI a upstream parity** — oprava baseline a ověření každého nového HEAD | BLOCKING GATE | Všechny relevantní testy a Android/Windows/Linux buildy úspěšné před dalším commitem |
| 5 | P1 | **Research Engine 6E** — nezávislý audit šesti generátorů, oprav matematických/logických chyb a výkonu | IN PROGRESS | Každá oprava má reprodukční test, benchmark podle potřeby a zachovanou původní funkčnost |
| 6 | P1 | **6E-001 automatická diagnostika LF/HF** | PLANNED | Preflight → discovery → classification → specializované testy → report; příkaz `auto` zůstává restricted |
| 7 | P1 | **Field Readers** — HF ISO14443-A a LF EM410x/HID/IO/AWID | PARTIAL | Nativní příkazy, čisté zastavení, rozlišení šumu/timeoutu/chyby |
| 8 | P1 | **RFID scénáře A/B a makra** | IN PROGRESS | Oddělené oprávněné scénáře, bezpečná serializace a regresní testy |
| 9 | P1 | **TERM-001 / MACRO-001 / APP-001** — kopírování/export terminálu, import maker, stabilita dlouhého výstupu | OPEN | Opravené reprodukce a testy na Androidu |
| 10 | P2 | **Evidence a adaptivní rozvržení** — využít existující úložiště, doplnit měřené mezery mobil/tablet | PLANNED | Bez druhého úložiště a bez neověřených tvrzení o šifrování |
| 11 | P2 | **Link diagnostics** — ping, latence, stav transportu | PLANNED | Měří pouze transport, nesmí být zaměněno za RF výkon |
| 12 | P3 | **Závěrečné UX a dokumentace** | PLANNED | Po dokončení P0/P1, s úplným seznamem omezení a ověřovacích důkazů |

## 2. Přehled hlavních fází

| Fáze | Rozsah | Stav | Výsledek / návaznost |
|---|---|---|---|
| 6A | Historická fáze před auditem transportů; přesný původní název a úplný rozsah se z dostupných verzovaných podkladů nepodařilo spolehlivě rekonstruovat. Historické materiály zahrnují šest strategií UID generátoru a související Research Engine analýzu. | DONE — historický audit doložen | Zachovat původní dokumenty; nepřepisovat odhadovaný název jako ověřený fakt. |
| 6B | Historická fáze před 6C; přesný původní název a hranice rozsahu nejsou spolehlivě rekonstruovatelné. Podklady pokrývají transportní a integrační práci, ale nejde o potvrzení konkrétního původního názvu fáze. | DONE — historické podklady existují; přesný štítek NOT VERIFIED | Navazuje audit nativního pluginu v 6C. |
| 6C | Audit nativního Proxmark3 pluginu, transportních cest a reconnect lifecycle. | DONE — audit; reconnect BLOCKED / DEFERRED | Auditní závěr a implementační brána jsou v `PROXMARK3_NATIVE_PLUGIN_LIFECYCLE_AUDIT.md` a `PHASE6C_RECONNECT_LIFECYCLE_IMPLEMENTATION_GATE.md`. Nativní reconnect oprava se nyní v našem forku neprovádí. |
| 6D | Evidence, historie, klasifikace výsledků, bezpečnost, limity úložiště, validace adopcí a oddělení BLE GATT stavu od klientské relace. | DONE — softwarový rozsah a automatické CI | INT-020, INT-021, RE-005, INT-022 a INT-023 prošly relevantními testy. Fyzické BLE ověření a BWM telemetrie nejsou součástí tohoto uzavření; jsou přeneseny do 6F / PM5-BAT-001. |
| 6E | Hloubkový audit šesti C# generátorů, algoritmů, analyzátorů, efektivity, chyb a testů; fuzzing a výzkumné nástroje. | IN PROGRESS — první zdrojová revize zahájena | Původní C# zdroj je připnut na `15f8ef07…`; probíhá nezávislá revize nálezů a porovnání se syntetickým simulátorem v aplikaci. Žádné výsledky nejsou zatím prohlášeny za opravené. |
| 6F | Integrační ověření, upstream parity, dokumentace, CI, hardwarové smoke testy a závěrečné uzavření. | PLANNED | Zahrne fyzické BLE ověření, PM5/BWM smoke test, Battery Monitor telemetrii a závěrečný seznam omezení. |

### Historická poznámka k 6A a 6B

Názvy 6A a 6B se zde záměrně nedoplňují odhadem. V repozitáři jsou starší fáze 0–5 a dílčí auditní dokumenty; ty dokládají historické oblasti práce, ale neumožňují s jistotou obnovit přesný původní název a hranice 6A/6B. Tento plán proto zachovává nejistotu místo vytváření falešné historie.

## 3. Fáze 6C — nativní plugin a reconnect

**Audit nativního pluginu: DONE. Reconnect lifecycle repair: DEFERRED.**

- Audit pokrývá vlastnictví reconnect workeru, souběh open/close, transportní lifecycle a cesty přes flash, knihovní API a ruční connect.
- Současný upstream návrh nelze bezpečně opravit pouhou změnou detached/joinable threadu nebo wrapperem v Rust/Tauri. Worker i další upstream volající sdílejí transportní stav.
- V našem forku se neprovádějí další pokusy o produkční opravu reconnect lifecycle.
- Čeká se na relevantní upstream opravu Icemana. Po jejím vydání se provede cílené porovnání s připnutým pluginem a rozhodne se o převzetí.
- App-level bounded auto-reconnect v connection store není oprava nativního reconnect workeru. Nesmí být takto prezentován.

## 4. Fáze 6D — evidence, historie a bezpečnost

**Stav: DONE pro softwarový rozsah.** Relevantní automatické testy a CI prošly na commitu `cbeeef78`. Fyzické BLE chování a bateriová telemetrie BWM zůstávají výslovně neověřené a jsou sledovány ve fázi 6F.

| ID | Oblast | Implementační záměr / přijaté pravidlo | Stav ověření |
|---|---|---|---|
| INT-020 | Klasifikace evidence | Textové rozpoznání protokolu a výsledku je označeno jako heuristika včetně metody a verze parseru. Heuristika není protokolový důkaz. | VERIFIED — Command Center/engine CI prošlo |
| INT-021 | Historie a zakázky | Limit úložiště 4 MiB; při překročení zápis odmítnout. Bez automatického ořezu, mazání nebo nahrazování původních dat. | VERIFIED — regresní testy a Command Center CI prošly |
| RE-005 | Adopce upstream zdroje | Adopce musí odkazovat na zdroj patřící do stejné analýzy a na validaci stejné analýzy i přesného zdroje. | VERIFIED — upstream parity/regression workflow prošel |
| INT-022 | BLE stav | GATT link stav je samostatný od Proxmark klientské relace a loopback TCP bridge. Telemetrie baterie se nesmí odhadovat. | SOFTWARE VERIFIED — CI prošlo; fyzické BLE chování NOT VERIFIED, přeneseno do 6F |
| INT-023 | Zachování dat a redakce | Lokální evidence zachovává původní obsah; redakce se provádí pouze explicitně při exportu. | VERIFIED — regresní testy a Command Center CI prošly |

Podrobnější implementační záznam: `PHASE6D_EVIDENCE_STORAGE_SECURITY.md`.

### Pravidla 6D

1. Výsledek odvozený z textu se nikdy nesmí prezentovat jako ověřená protokolová validace.
2. Historie a zakázky se při překročení limitu nesmějí tiše zkrátit ani smazat.
3. Selhání zápisu musí zachovat předchozí data a být viditelné operátorovi.
4. Adopce zdroje musí být svázána s přesnou analýzou, zdrojem a validací.
5. Raw evidence zůstává lokálně zachována; redakce je explicitní exportní krok.
6. Externí AI nesmí dostat citlivá data bez předchozího explicitního souhlasu a kontroly payloadu.
7. BLE GATT stav, klientská relace a bridge stav jsou odlišné veličiny a nesmějí se zaměňovat.

## 5. Fáze 6E — generátory, fuzzing a výzkumné nástroje

**Stav: IN PROGRESS.** První hloubková zdrojová revize je vedena v `PHASE6E_GENERATORS_DEEP_REVIEW.md`. Původní inventura fáze 4 zůstává historickým statickým auditem; fáze 6E řeší ověření, nezávislou revizi, prioritizaci a případné bezpečné opravy.

Základní inventura původního Research Engine uvádí šest strategií:

- `BitFlip`
- `NibbleByteMutation`
- `IncrementalDecremental`
- `PatternBased`
- `ChecksumBrute`
- `ManufacturerPrefix`

Pro každou strategii a související analyzátor se posoudí:
- skutečný algoritmus, vstupy, výstupy a matematické předpoklady;
- časová a paměťová složitost, limity, determinismus a možnost přerušení;
- chybové a hraniční stavy, validace vstupů a deduplikace;
- testy, golden fixtures a reprodukovatelnost;
- rozdíl mezi původní C# implementací, simulátorem v aplikaci a upstream funkcemi Iceman.

**Důležité rozlišení:** syntetický generátor nebo fuzzovací fixture není validátor skutečného RFID protokolu. Shoda názvu strategie ani náhodná XOR/LRC shoda nedokazuje platný identifikátor, checksum nebo oprávnění. Testovací generátory nesmějí vytvářet falešné tvrzení o skutečné RF validaci.

Podkladové dokumenty: `PROXMARK5_PHASE4_GENERATORS_AND_FUZZ_AUDIT.md`, `PROXMARK5_ATTACKS_GENERATORS_STUDY_AND_AUDIT_PLAN.md` a `RFID_RESEARCH_ENGINE_INVENTORY_AND_REPAIR_PLAN.md`.

### 6E-001 — víceúrovňová automatická diagnostika LF/HF a protokolů

**Stav: PLANNED — požadavek přijat 24. 12. 2026; zatím bez implementace.**

Cíl: aplikace má nabídnout vlastní řízený diagnostický orchestrátor, aby operátor nemusel po obecném vyhledávání ručně odhadovat a spouštět specializované příkazy. Orchestrátor naváže na existující Proxmark klient, command catalogue, transportní služby a Research Engine.

Požadovaný tok:
1. **Preflight a oprávnění:** ověřit zařízení, klienta/firmware, dostupné schopnosti, relaci a transport. Předem sestavit plán podle katalogové klasifikace. Rozlišit pasivní metadata od RF operací aktivujících/interrog ujících RF front-end; u RF operací vyžadovat explicitní potvrzení operátora pro daný běh. Zachovat zákaz automatického replay po výpadku.
2. **Discovery:** provést pouze schválené LF/HF vyhledávací kroky. Evidovat nálezy, negativní výsledky, šum, timeouty a nejednoznačnost odděleně. Nenalezení LF není důkazem absence LF části.
3. **Classification:** normalizovat UID (pouze dočasný runtime kontext), ATQA, SAK, ATS, délky, výrobce, verzi klienta/firmware a provenienci každého údaje. Využít verzované protokolové profily. Každý závěr označit jako `confirmed`, `probable`, `unknown` nebo `conflicting`; uvést podpůrné důkazy. Samotné UID/ATQA/SAK/ATS nesmí potvrdit konkrétní generaci čipu.
4. **Specialized detection:** podle klasifikace vybrat jen relevantní specializované kroky. Pro kandidáty DESFire nabídnout větev `hf mfdes info`, pokud je příkaz katalogově schválen a operátor potvrdil požadovanou RF operaci. Výstup smí potvrdit jen pole, která skutečně vrací. Automaticky neprovádět hádání klíčů, autentizační útoky, změny dat, zápis, emulaci, replay ani obcházení přístupových pravidel.
5. **Detailed report:** oddělit pozorování, interpretaci, jistotu, neprovedené kroky a doporučení. Uvést příkazy, čas, zařízení, verzi klienta/firmware, transport, potvrzení operátora a důvod přeskočení kroku. Rozlišit „technologie nalezena“, „typ čipu potvrzen“, „aplikační obsah zjištěn“ a „kryptografická autentizace ověřena“. Historie/export musí respektovat redakci citlivých údajů podle 6D.

**Bezpečnostní invariant příkazu `auto`:** Proxmark klientský příkaz `auto` zůstává `restricted`. Nesmí být použit jako implementace aplikačního orchestrátoru, protože upstream `CmdAuto` může vedle vyhledávání spustit také `hf mf autopwn -f mfc_default_keys`. Aplikační automatická diagnostika musí být samostatná orchestrace katalogově schválených kroků a nesmí obcházet zákaz `auto`/`autopwn` v quick actions a makrech.

**Referenční terénní případ — anonymizovaný DESFire EV1:**
- Obecné `auto` nedalo použitelnou identifikaci chipsetu; LF část vyhodnotila zachycený signál jako šum.
- `hf search` a `hf 14a info` nalezly ISO14443-A a uvedly DESFire EV1 jako možný typ.
- `hf mf info` rozpoznal MIFARE DESFire.
- Specializované `hf mfdes info` vrátilo HW verzi 1.0, SW verzi 1.4, typ DESFire EV1, deklarovanou kapacitu 4096 B a počet aplikací 0.
- UID, batch/serial údaje a další identifikátory fyzické karty se do repozitáře ani golden fixture nepřenášejí. Fixture musí být syntetická nebo bezpečně anonymizovaná. „0 applications“ je výsledek konkrétního příkazu, nikoliv důkaz o přístupových oprávněních nebo kompletní historii karty.

**Akceptační kritéria:**
- Testy pokrývají LF-only, HF ISO14443-A, neznámou technologii, šum/negativní nález, nejednoznačné a konfliktní výsledky.
- DESFire fixture ověřuje přechod od obecného kandidáta k potvrzení specializovaným výstupem a extrakci verzí/kapacity/počtu aplikací.
- Neúspěšný/přeskočený krok není negativním důkazem o technologii.
- Katalogová politika je vynucena i v orchestrátoru; `auto` a `autopwn` zůstávají blokované.
- RF kroky vyžadují explicitní potvrzení; běh je sekvenční a po odpojení se automaticky neopakuje.
- Report/historie rozlišují fakta, heuristiky a neznámé údaje; testy ověřují redakci UID, batch údajů a citlivých dat.
- Golden fixtures a regresní testy jsou součástí RFID/Command Center CI. Fyzické ověření vyžaduje doložený test na konkrétním PM5/BWM.


### 6E-002 — Macro Engine RFID scenarios A / B

**Status: FIRST SOFTWARE SLICE IN PROGRESS — 27. 12. 2026.**

Two separate operator actions are required:

- **A — Prověřit možnost kopie mého čipu:** operator-confirmed `hf search` + `lf search`, followed by `hf 14a info` only when ISO14443-A is found. Do not automatically call `hf mf info`: upstream implementation probes default/backdoor keys and performs authenticated reads. This is an identification/feasibility report, not credential duplication. No copying of access identities, key probing/recovery, authentication bypass, replay or writes.
- **B — Otestovat čtečku syntetickým HF tagem:** bounded ISO14443-A type-4 emulation using the pinned native hf 14a sim command and a fresh synthetic UID. Require explicit owned/authorised-reader confirmation, no attack flags/authentication/replay, and request stop on Enter or after 15 seconds; the pinned plugin does not yet prove a hard cancellation guarantee.

**Known limitation:** the pinned plugin v0.2.9 streams client stdout and supports stdin input, but does not expose decoded RF/APDU frame events. B may report that a simulator session ran; it must not claim tag acceptance, authentication outcome or transaction analysis until a verified observation/correlation API is available. Hardware-facing results remain NOT VERIFIED until a physical PM5 test.

**Acceptance:** separate A/B controls; RF confirmation; stop request and explicit timeout limitation; no concurrent macro/RF scenario; synthetic UID only for B; read-only command list for A; clear distinction between identification, emulation execution, reader recognition and authorisation; tests for cancellation, timeout, errors and unsupported frame telemetry.

## 6. Fáze 6F — integrace a uzavření

**Stav: IN PROGRESS.**

### 6F-002 — PM5/BWM Field Dashboard a parity rozšíření Androidu

**Průběžný výsledek — kontrolní bod 50 %:** dokončen upstream-first audit a první implementační řez: bateriová telemetrie v existujícím panelu zařízení, nativní anténní/HF/LF/BWM tlačítka v My Buttons, průběžný výstup a Stop (Enter) pro ověřené smyčky. Přidány přímé testy datového katalogu tlačítek a bateriového parseru. CI cíle jsou zúženy na Android, Windows a Linux. Android, Windows a Linux buildy na tomto commitu prošly; jediná neúspěšná kontrola byla upstream parity baseline, jehož záznam právě doplňujeme. Fyzické PM5+BWM ověření stále čeká.

**Stav: IN PROGRESS — adopční plán schválen 26. 12. 2026; zdrojová implementace zahájena auditem rozhraní.**

Cíl: rozšířit ProxmarkStudio o Android-first provozní funkce při maximálním zachování chování a kódu původního Proxmark/Iceman klienta. Platí zásada upstream-first / thin-UI: nejprve zpřístupnit existující nativní příkazy a jejich výstup; nový kód pouze pro prokázanou mezeru. Žádné duplicitní protokolové implementace, obecné frameworky ani paralelní transporty. Detailní pravidla jsou v `PM5_BWM_FIELD_FEATURES_ADOPTION_PLAN.md`.

Rozsah a pořadí:
1. **P0 — Battery & Power telemetry:** První implementace čte SoC, napětí, proud se znaménkem, teplotu, charging state a remaining/full capacity z již existujícího výstupu `hw status`; zobrazuje je v existujícím panelu zařízení při běžném probe. Bez periodického polling frameworku. Health/fault zůstávají další dílčí krok; neznámé hodnoty jsou null, nikdy se neodhadují.
2. **P0 — Smart Antenna:** převzít mapování registru a ovládací funkce referenční implementace, ale používat nativní Iceman CLI `pm5 ant -m` / `pm5 ant -m --set <decimal>`. Zápis vyžaduje načtení původního stavu, explicitní potvrzení a nezávislé opětovné načtení. Žádný přímý binární transport v UI. Samostatně následuje Live Antenna Resonance.
3. **P1 — Field readers:** nativní `hf 14a reader -@` a LF `em 410x`, `hid`, `io`, `awid` watch příkazy. Přidat je do stávajícího My Buttons; Stop posílá Enter pouze pro příkazy, které ho upstream podporují.
4. **P1 — Evidence Vault:** audit prokázal existující Files workspace, Trace Analysis export a Work Orders evidence records. Nevytvářet druhé úložiště ani tvrdit šifrování localStorage; případný Vault bude pouze index nad existujícími zdroji.
5. **P1 — Adaptive Android layout:** využít již existující responsive CSS; doplnit jen konkrétní mezery zjištěné na telefonu/tabletu/foldable.
6. **P2 — Link diagnostics and device feedback:** využít existující `hw ping`, `lf tune --rgb` a no-argument BWM status příkazy `pm5 bwm idle`, `unplug`, `powersave`, `wifi status`. Změnové volby zůstávají explicitně mimo read-only tlačítka.

Architektonická brána:
- Veškeré příkazy a telemetrie musí jít přes existující embedded Proxmark klient / jeho oficiální command transport. Nesmí vzniknout druhý BLE GATT klient ani paralelní raw transport v UI. Před novým adaptérem, parserem, store nebo frameworkem se musí prokázat, že existující nativní příkaz a stav aplikace nestačí. Preferovat tenkou UI vrstvu nad původním klientem.
- Upstream audit pinned `86a854f8`: `armsrc/bwm_charger.c::bwm_print_battery_status` is called from `SendStatus()` and prints BWM gauge data as part of `hw status`; `client/src/cmdbwm.c` contains native BWM status/configuration commands; `include/pm3_cmd.h` defines `CMD_PM5_BWM_GET_BATTERY` (0x0184) and the packed 19-byte `bwm_battery_info_t`. The current text wrapper can already execute `hw status`, so no typed opcode bridge is required for the first UI readout.
- Neimplementovat raw BLE v Kotlin/Compose ani v TypeScriptu. Neobcházet command queue, transportní lifecycle ani oddělení BLE GATT / client session / TCP bridge.
- BWM telemetry parser musí ověřovat přesný payload layout, délku, rozsahy a signed current. Výsledek parseru je PROTOCOL evidence; HARDWARE VERIFIED až po testu na reálném PM5+BWM.
- U každého panelu odlišit: not supported, unavailable, stale, malformed, reported, protocol verified a hardware verified.
- Žádné automatické RF příkazy po připojení. LF/HF čtečky se spouštějí vědomě operátorem a běží přes command queue; po výpadku se příkazy nereplayují.

Akceptace:
- Unit/golden testy payload decoderu a textových parserů včetně malformed/truncated/unknown hodnot.
- Testy command queue, timeoutů, odpojení, stale dat a nekompatibilního firmware.
- Android build + UI testy/snapshoty.
- USB a BLE/BWM manuální smoke testy na fyzickém PM5; TCP/SPP podle dostupnosti.
- CI úspěch a hardware evidence jsou dvě samostatné brány.

### PM5/BWM battery charger diagnostics — první implementační rozšíření

**Stav: IMPLEMENTED IN SOFTWARE / HARDWARE NOT VERIFIED.** Parser `hw status` nyní zachycuje explicitně vypsaný řádek `Charger`, pojmenované AW32001E fault flags a rozlišuje explicitní „no fault“, konkrétní poruchy a diagnostiku, která nebyla vypsána. UI zobrazí pouze skutečně přítomný report. Chybějící řádek se nesmí vydávat za potvrzení bezporuchového stavu. Základní kontrola rozsahů napětí a teploty odmítá fyzikálně nepravděpodobné hodnoty.

Upstream `armsrc/bwm_charger.c` čte AW32001E REG09 dvakrát, protože první čtení vrací latched history a druhé live state; `hw status` tedy není bez vedlejšího účinku na historii poruch. Proto se nepřidává polling ani automatické opakování. Fyzické ověření skutečného BWM a chování read-on-clear zůstává otevřené.

### CI a platformní cíle

Pro tento projekt jsou podporované cíle Android, Windows a Linux. iOS/macOS jsou vyřazené z produktových i CI cílů. Aktuální Build workflow již spouští pouze Android a desktopovou matici Windows/Linux; release závisí pouze na těchto podporovaných jobech. Test matice ověřuje stejné cíle pro branch i version tag.



Fáze 6F uzavře:
- integrační testy frontend ↔ Tauri ↔ nativní klient ↔ transport;
- upstream parity baseline a zdokumentování každé záměrné odchylky;
- regresní testy evidence, úložiště, historie, migrací a BLE stavů;
- platformní CI pro podporované cíle projektu: Android, Windows a Linux. iOS/macOS joby nejsou ve workflow plánovány a nejsou součástí release; historické běhy mohou zůstat v historii GitHub Actions;
- dokumentaci a odkazy na reprodukovatelné důkazy;
- fyzické testy PM5/BWM, pokud vyžadují skutečné zařízení;
- TERM-001 — terminál: kopírování celého výstupu i označené části, export diagnostického protokolu a zachování formátování i časových údajů;
- MACRO-001 — oprava ukládání a importu maker; odstranit chybu `Failed to execute "structuredClone" on window. Object could not be cloned.` a ověřit bezpečnou serializaci maker včetně podmínek a větvení;
- APP-001 — odolnost terminálu vůči dlouhému/průběžnému výstupu: omezené a řízené zpracování výstupních dávek, backpressure, možnost bezpečně zastavit běžící příkaz a korektní uvolnění zdrojů. Incident z 24. 12. 2026: při `hw detectreader` aplikace zobrazila velké množství řádků `HF 13.56MHz Field Change` a následně spadla. Příčina zatím není potvrzena; ověřit, zda jde o zahlcení terminálu, transportní fronty, vykreslování nebo jinou chybu. Nepovažovat zatím za prokázanou příčinu samotný objem výstupu;
- závěrečný seznam omezení, která zůstávají pouze staticky analyzovaná nebo čekají na upstream.

Build nebo unit test sám o sobě neprokazuje RF, USB, BLE ani chování fyzického BWM modulu.

## 7. Registr funkčních požadavků aplikace

Tento registr uchovává produktové požadavky napříč fázemi. Neznamená, že jsou všechny položky již implementované.

| ID | Požadavek | Stav / hranice |
|---|---|---|
| FR-WIRELESS-001 | Wireless Workbench pro PM5 přes BLE, Bluetooth SPP a Wi-Fi/TCP; USB/serial zůstává v běžném device workspace. | Základní workspace existuje; úplná fyzická validace NOT VERIFIED. |
| FR-TRANSPORT-002 | Diagnostika spojení, jasné stavy transportu a klientské relace, bezpečné odpojení a řízené zotavení. | Část implementována; nativní reconnect lifecycle DEFERRED dle 6C. |
| FR-CMD-003 | Příkazy a makra zůstávají explicitně řízené operátorem, sekvenční a přerušitelné; aplikace nesmí automaticky přehrávat příkazy po výpadku. | Zachovat jako bezpečnostní invariant. |
| FR-EVIDENCE-004 | Evidence, historie, zakázky, trace import/export a provenance výsledků. | Navazuje 6D a 6F; fyzické ověření podle typu evidence. |
| FR-RESEARCH-005 | Research Engine, analyzátory, generátory a fuzzing s transparentním původem a klasifikací syntetických dat. | Detailní audit v 6E. |
| FR-RESEARCH-006 | Víceúrovňová automatická LF/HF diagnostika: discovery → classification → specializované testy → strukturovaný report s proveniencí a jistotou. | PLANNED — specifikace 6E-001; `auto`/`autopwn` zůstávají restricted. |
| PM5-BAT-001 | Trvalé monitorování baterie Proxmark5/BWM. | PLANNED — skutečný zdroj telemetrie zatím není ověřen ani implementován. |
| TERM-001 | Terminál: kopírování celého výstupu i výběru, export diagnostického protokolu, zachování formátování a časových údajů. | PLANNED — požadavek doplněn 24. 12. 2026. |
| MACRO-001 | Opravit ukládání/import maker; odstranit chybu structuredClone a ověřit serializaci maker s podmínkami/větvením. | OPEN — reprodukovaná chyba v Android aplikaci; oprava a regresní testy čekají. |
| APP-001 | Odolnost terminálu vůči velkému/průběžnému výstupu, backpressure, bezpečné zastavení příkazu a cleanup. | OPEN — pád po vysokém objemu výpisů `hw detectreader` nahlášen 24. 12. 2026; kořenová příčina NOT VERIFIED. |

### PM5-BAT-001 — trvalé monitorování baterie Proxmark5/BWM

Požadované chování:
1. Zjistit v BWM firmware a protokolu, zda existuje skutečný zdroj telemetrie napětí/stavu baterie a jak se bezpečně čte.
2. Ověřit přesný význam, jednotky, rozsah, aktualizační interval a chybové stavy telemetrie.
3. Navrhnout datový model s časem měření, zdrojem a stavem platnosti.
4. Zobrazit trvalý indikátor v horní stavové liště a detail baterie v detailu připojení.
5. Rozlišovat stavy **OK / nízká / kritická / neznámá / nedostupná telemetrie**.
6. Napětí a procenta zobrazovat pouze při dostupném a ověřeném skutečném měření. Nikdy nevyrábět odhadované hodnoty, pokud zdroj neexistuje.
7. Ověřit chování při výpadku, zastarání, chybné hodnotě a opětovném navázání BLE.
8. Provést fyzický smoke test na skutečném PM5/BWM a uložit surové důkazy, firmware verzi a postup.

Pouhé zobrazení textu „telemetrie nedostupná“ není implementací Battery Monitoru. Bez ověřeného zdroje napětí a procent zůstávají tyto hodnoty neznámé/nedostupné.

### TERM-001 — terminálový výstup a export

Požadované chování:
1. Umožnit kopírovat celý aktuální výstup terminálu.
2. Umožnit označit a kopírovat pouze vybranou část textu.
3. Exportovat diagnostický protokol do souboru.
4. Zachovat pořadí řádků, formátování a časové údaje; export musí být jednoznačně označen jako úplný nebo zkrácený.
5. Ověřit funkčnost na Androidu včetně xterm.js a Bluetooth transportu.

### MACRO-001 — ukládání a import maker

Požadované chování:
1. Opravit selhání ukládání s chybou `structuredClone`.
2. Identifikovat neklonovatelné hodnoty v modelu editoru; ukládat pouze explicitní serializovatelný datový model, nikoli živé objekty UI/runtime.
3. Zachovat názvy maker, příkazy, pořadí, podmínky a větvení ANO/NE.
4. Ověřit vytvoření, uložení, zavření editoru, opětovné načtení, export/import a běh neškodného testovacího makra.
5. Při chybě zachovat původní makro a zobrazit srozumitelnou chybu; žádná tichá ztráta dat.

### APP-001 — stabilita terminálu při dlouhém výstupu

Požadované chování:
1. Zvládnout dlouhý i rychle přicházející výstup bez pádu aplikace nebo ztráty transportní relace.
2. Zavést řízené dávkování/backpressure a limity vykreslovací fronty; případné omezení historie musí být viditelné a nesmí být zaměněno za úplný diagnostický záznam.
3. Poskytnout operátorovi funkční zastavení běžícího příkazu a po zastavení bezpečně ukončit odběr dat a uvolnit zdroje.
4. Ošetřit odpojení Bluetooth, zrušení obrazovky a opětovné připojení během příchozího proudu.
5. Přidat regresní test s dlouhým proudem řádků a test fyzického Android/Bluetooth běhu. Incident s `hw detectreader` je reprodukční vodítko, nikoli potvrzená diagnóza příčiny.

## 8. Povinné ověřovací a bezpečnostní zásady

- **Žádný automatický replay:** po ztrátě spojení se nesmějí automaticky opakovat příkazy ani části maker; zejména ne ne-idempotentní nebo stav měnící operace.
- **Žádná falešná validace:** syntetická data, heuristiky a textové odhady nesmějí být povýšeny na skutečné protokolové důkazy.
- **Provenance:** každý důkaz má nést původ, verzi nástroje/klienta, čas a rozsah, pokud jsou dostupné.
- **Zachování originálu:** žádné tiché mazání, ořezávání nebo přepis historie; neúspěšný zápis nesmí zničit původní data.
- **Redakce:** pouze explicitně při exportu; interní raw evidence zůstává zachována.
- **Externí AI:** explicitní souhlas a kontrola/redakce payloadu před odesláním.
- **Hardware:** fyzické výsledky se označí jako ověřené až po doložení testu na konkrétním zařízení a firmware.
- **Upstream parity:** každá záměrná změna původního upstream souboru musí mít aktualizovaný blob hash a věcný důvod v `UPSTREAM_PARITY_BASELINE.json`; test se nesmí obcházet ani vypínat.
- **CI a commity:** před každým dalším commitem musí doběhnout všechny relevantní CI běhy pro aktuální HEAD a jejich selhání musí být analyzována. Po novém commitu se znovu čeká na CI tohoto nového HEAD.
- **PR:** PR #4 zůstává otevřený a v Draft stavu.

## 9. Aktuální CI baseline a nejbližší navazující krok

Ověřený HEAD: `3aee29da22c4c8e563716e29e6aca5f13f678f43` (23. 12. 2026; historický snapshot).

**Novější CI snapshot před dokumentační aktualizací 24. 12. 2026:** HEAD `5b8af3337bcc6881056cd5fc98a46e6d825b2caa`.
- RFID protocol primitives run `51595567269`: **SUCCESS**.
- Build run `51595567272`: workflow summary **FAILURE** kvůli zrušenému legacy iOS/arm64 jobu; Android/universal, Windows/x64, Linux/x64, macOS/arm64 a Command Center/engine tests jsou **SUCCESS**.
- Povinné Android, Windows a Linux prošly; iOS/macOS legacy joby nejsou required.
- Tento snapshot patří předchozímu HEAD, nikoliv následujícímu dokumentačnímu commitu. Nový commit musí projít vlastním relevantním CI; fyzické PM5/BWM ověření z něj nelze odvozovat.
- RFID protocol primitives run `51403753124`: **SUCCESS** — golden vectors, manifest/schema, fixtures, protocol profiles, trace import/export, read-only trace annotations, command regressions a upstream parity.
- Build run `51403753472`: celkový workflow summary je **FAILURE** pouze kvůli legacy jobům iOS a macOS, které skončily `cancelled`. Všechny podporované cíle jsou **SUCCESS**: Android/universal (APK build), Windows/x64, Linux/x64 a Command Center/engine tests.
- Command Center/engine tests: **133/133 passed**. Pinned Proxmark3 patch overlay, Android transport invariants, macro engine, native trace import/export, RFID primitives, manifest/schema, golden fixtures, protocol profile registry a upstream source registry prošly.
- PR #4 zůstává otevřený jako Draft; tento commit se neslučuje.

**Pravidlo vyhodnocení platforem:** povinné CI cíle jsou Android, Windows a Linux. iOS a macOS jsou nepodporované/vyřazené; jejich legacy joby se mohou ve workflow zobrazovat jako queued nebo cancelled, ale nejsou required a neblokují projekt. Celkový stav workflow může být kvůli těmto jobům `failure`, aniž by selhal některý podporovaný cíl.

Nejbližší krok: dokončit Smart Antenna, poté Live Antenna Resonance. Po každém novém HEAD ověřit CI a parity; fyzické PM5/BWM a anténní ověření zůstávají samostatnou hardwarovou branou. 6E pokračuje po P0 anténních funkcích.

## 10. Autorita plánu

Tento soubor je hlavním přehledem fází a funkčních požadavků. Podrobné auditní dokumenty zůstávají technickými důkazy a specifikacemi jednotlivých oblastí; jejich obsah se tímto plánem nenahrazuje. Historický osmibodový miniplán není aktivním plánem práce a znovu se neobnovuje.
