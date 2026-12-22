# Fáze 5 — audit integrace nativního Proxmark klienta

**Datum kontroly:** 2026-12-22  
**Cílová větev:** `feature/wireless-workbench`  
**Kontrolovaný aplikační commit:** `47bce9c037b64ef32184750b55b257b8cee5fb6e`  
**PR:** [#4 — Wireless Workbench](https://github.com/sirvan0010-alt/ProxmarkStudio/pull/4)  
**Rozsah této revize:** aplikační TypeScript cesta k nativnímu pluginu, fronta příkazů a Research Engine adapter. Interní implementace transportního pluginu a fyzické zařízení nejsou v této revizi plně ověřeny.

## 1. Závěr

Fáze 5 má potvrzenou skutečnou aplikační cestu k nativnímu Proxmark klientovi. Nejde pouze o offline simulátor:

`src/services/pm3.ts` používá Tauri invoke příkazy `plugin:proxmark3|connect`, `disconnect`, `execute`, `execute_stream`, `status`, `version` a `input`. Streaming přijímá události `proxmark3://output`.

`src/services/researchDeviceAdapterCore.ts` je tenká vrstva nad aktivní nativní relací. Před spuštěním kontroluje, že relace je otevřená a není offline, načítá verzi klienta a předává operátorův příkaz nativnímu klientovi bez přepisování textu a bez druhého aplikačního příkazového allowlistu.

`src/services/commandQueue.ts` serializuje příkazy, blokuje nové příkazy při bezpečném odpojování a čeká na dokončení příkazů i registrovaných automatizací.

**Výsledek:** aplikační vrstva a její kontrakt jsou staticky zkontrolovány. Fázi 5 však nelze označit za plně uzavřenou: v této revizi nebyl kompletně auditován vnitřní kód USB/BLE/SPP/TCP transportního pluginu, nebyl proveden Android/BWM smoke test ani test s fyzickým Proxmark5. Závěry o reálném RF chování proto zůstávají otevřené.

## 2. Zkontrolované zdroje a důkazy

| Soubor | Blob SHA | Ověřený obsah |
|---|---|---|
| `src/services/pm3.ts` | `dc59f5fa7570d820d1c008cbbd777d7dbcb5a80a` | Nativní Tauri příkazy, streaming event, mock/browser větev a přenos vstupu do stdin. |
| `src/services/commandQueue.ts` | `3646bd2d2058049eacba676cec7866ad97b5318c` | Serializace, počítání čekajících příkazů a automatizací, foreground kontrola a čekání před disconnectem. |
| `src/services/researchDeviceAdapterCore.ts` | `e130f2e22e1fb57e1bfaf0654f0ef36215c73a2b` | Kontrola aktivní relace, zjištění verze, zachování příkazu a výstupu, metadata důkazu. |

Blob SHA identifikuje kontrolovanou verzi souboru; řádková čísla se mají při každé změně znovu načíst.

## 3. Datový tok

### 3.1 Připojení

1. UI zavolá `connect(port)`.
2. V Tauri prostředí se předá `plugin:proxmark3|connect` s vybraným portem.
3. Nativní plugin vrátí `SessionInfo`: `open`, `offline`, `port`, `version`.

Browser preview má oddělenou mock větev. Mock výstup a jeho pevná verze nejsou důkazem připojení ani schopností fyzického zařízení.

### 3.2 Jednorázový příkaz

1. `execute(command)` vloží práci do `runCommandExclusive`.
2. Fronta zkontroluje foreground stav aplikace a zda se kanál neodpojuje.
3. Tauri větev předá nezměněný text příkazu přes `plugin:proxmark3|execute`.
4. Vrátí se status, výstup a doba běhu.

### 3.3 Streaming

1. `executeStream` získá exkluzivní místo ve stejné frontě.
2. Před nativním voláním se přihlásí k `proxmark3://output`.
3. Každý chunk je předán callbacku UI/volající vrstvy.
4. Po dokončení nebo chybě se listener odhlásí ve `finally`.
5. Finální návrat obsahuje status, kompletní výstup a dobu běhu.

Tato vrstva sama nedokazuje, že transportní plugin správně zachovává hranice rámců, pořadí bajtů, úplnost zápisu ani chování při fragmentaci. To musí být ověřeno na implementaci pluginu a následně testem.

### 3.4 Vstup do běžícího příkazu

`sendInput(data)` volá `plugin:proxmark3|input`. Tato operace je určena pro vstup do právě běžícího interaktivního příkazu. Nesmí být chápána jako nový paralelní příkaz; její správné párování s aktivním během musí potvrdit nativní plugin.

### 3.5 Odpojení

Výchozí `disconnect()` používá `runAfterCommandQueueIdle`:
- dočasně zakáže nové příkazy;
- čeká na nulový počet čekajících příkazů a aktivních automatizací;
- při timeoutu odpojení odmítne;
- teprve poté zavolá nativní disconnect;
- po dokončení obnoví přijímání příkazů.

Volba `waitForIdle: false` tuto ochranu explicitně obchází. Je to riziková/force cesta: při jejím použití může být aktivní příkaz nebo stream přerušen. Není doloženo, že nativní příkaz bude bezpečně zastaven nebo že jeho částečný výsledek bude možné považovat za úplný.

## 4. Auditní nálezy

| ID | Závažnost / jistota | Místo | Zjištění | Doporučené ověření / opatření |
|---|---|---|---|---|
| INT-001 | Medium / Confirmed | `pm3.ts: disconnect({ waitForIdle: false })` | Veřejná volba umožňuje obejít čekání na prázdnou frontu a odpojit relaci i při probíhající práci. | V UI ji nepoužívat jako běžnou cestu. Pojmenovat ji jako force disconnect, vyžadovat explicitní potvrzení a zobrazit varování o ztrátě výstupu/neznámém stavu příkazu. |
| INT-002 | Medium / Confirmed | `commandQueue.ts: beginAutomation` a `runAfterCommandQueueIdle` | `beginAutomation()` navyšuje čítač automatizací, ale samo nekontroluje `acceptingCommands`. Samotné příkazy jsou při odpojování blokovány; kontrakt zahájení automatizace proto není stejně přísný jako kontrakt příkazů. | Přidat test závodu automation-start vs. disconnect. Rozhodnout, zda začátek automatizace musí atomicky odmítnout start při zavřeném kanálu. |
| INT-003 | Medium / Confirmed | `pm3.ts: executeStream` | Stream čeká na dokončení nativního invoke. Aplikační vrstva nemá doložený in-flight cancellation kontrakt ani skutečné přerušení nativního příkazu. | UI musí rozlišit „zastavit další kroky“ od „zastavit právě běžící nativní příkaz“. Timeout nesmí být simulován pouhým `Promise.race`. |
| INT-004 | Low / Confirmed | `pm3.ts: browser/mock větev` | Browser preview vrací pevné simulované výstupy a verzi klienta. Preview může vypadat jako reálná identifikace čipu, ačkoliv není spojeno s hardwarem. | Trvale označit mock/offline režim v UI a v exportu. Mock výsledky nikdy nevydávat za RF evidence. |
| INT-005 | Medium / Probable | `pm3.ts: proxmark3://output` | Událost streamu je globální název bez identifikátoru relace/příkazu v aplikačním payload typu. Serializace omezuje souběh přes tuto frontu, ale izolace vůči jiným producentům/listenerům není doložena jen tímto souborem. | Prověřit nativní event emitter a lifecycle při reconnectu. Pokud plugin podporuje více relací, zavést korelační ID; jinak doložit single-session invariant. |
| INT-006 | Medium / Confirmed | `researchDeviceAdapterCore.ts: runCommand` | Adapter kontroluje relaci před příkazem, ale mezi `status()`, `version()` a `executeStream()` může stav relace změnit odpojení nebo chyba transportu. | Nativní plugin musí být autoritou pro atomické ověření session při execute; přidat test odpojení mezi kontrolou a spuštěním. |
| INT-007 | Enhancement / Confirmed | `researchDeviceAdapterCore.ts: ResearchCommandResult` | Výsledek ukládá command, status, output, duration, čas, verzi a port, ale nemá explicitní transportní identifikátor, firmware verzi, stav úplnosti streamu ani příčinu přerušení. | Rozšířit evidenci až podle skutečných polí dostupných z pluginu; nevyplňovat neznámé hodnoty odhadem. |

### Poznámka k předchozím tvrzením o Android USB/BLE chybách

Předchozí pracovní poznámka uváděla možné problémy s částečným `bulkTransfer` zápisem, zahozenými chybami BLE/TCP a enumerací zařízení. Tyto tři body nebyly v této revizi doloženy konkrétními zdrojovými soubory a řádky transportního pluginu, proto je **neoznačuji za potvrzené nálezy**. Zůstávají jako kontrolní otázky pro audit pluginu, nikoli jako prokázané vady.

## 5. Co je již potvrzeno a co nikoli

### Potvrzeno staticky
- [x] Aplikace má skutečné Tauri rozhraní k nativnímu Proxmark pluginu.
- [x] Jednorázové příkazy a streaming používají stejnou exkluzivní frontu.
- [x] Výchozí odpojení čeká na dokončení příkazů a automatizací.
- [x] Research adapter předává příkaz nativnímu klientovi a nevytváří druhý příkazový allowlist.
- [x] Browser mock větev je oddělena od Tauri nativní větve.
- [x] Identifikována rizika force disconnect, absence in-flight cancellation a chybějících metadat úplnosti.

### Neověřeno — nutné doplnit
- [ ] Přesná revize a interní implementace připnutého `tauri-plugin-proxmark3`.
- [ ] Skutečný seznam příkazů a verzí obsažených v embedded klientovi; porovnání s katalogem.
- [ ] Android USB CDC: částečné zápisy, délky, timeouty, přerušení, odpojení a enumerace.
- [ ] Android Bluetooth SPP a BLE/BWM: fragmentace, backpressure, pořadí, retry, ztráta spojení a cleanup.
- [ ] Wi-Fi/TCP: framing, reconnect, částečné čtení/zápis a chybové stavy.
- [ ] Ověření, že stream vrácený invoke odpovídá všem doručeným chunkům bez ztráty/duplicity.
- [ ] Ověření, že po odpojení nebo timeoutu není nejistý příkaz automaticky opakován.
- [ ] Fyzický Proxmark5/BWM smoke test s bezpečným read-only příkazem a laboratorním testovacím tagem.
- [ ] Reálné ověření výstupu, evidence a exportu na Androidu.

## 6. Testovací matice pro dokončení fáze

| ID | Scénář | Očekávaný výsledek |
|---|---|---|
| T5-01 | Dva současně vyvolané příkazy | Nativní klient dostane příkazy sériově; výstupy se nepromíchají. |
| T5-02 | Odpojení během čekající fronty | Nové příkazy jsou blokovány; existující fronta se dokončí nebo odpojení skončí jasným timeoutem. |
| T5-03 | Force disconnect během běžícího příkazu | UI varuje, výsledek je označen jako přerušený/nejistý; žádné automatické opakování. |
| T5-04 | Stream rozdělený do náhodných chunků | Složený výstup je přesně shodný s referenčním výstupem. |
| T5-05 | Callback chunku vyhodí chybu | Stav nativního příkazu zůstane korektní; listener se uklidí. |
| T5-06 | Odpojení mezi status/version/execute | Příkaz se bezpečně odmítne; žádné falešné potvrzení provedení. |
| T5-07 | Timeout nebo transportní chyba | Chyba je viditelná, relace přejde do správného stavu, nejistý příkaz se neopakuje. |
| T5-08 | BLE/TCP fragmentace a backpressure | Žádná ztráta, duplicita ani přeuspořádání dat; paměť zůstane omezená. |
| T5-09 | USB částečný zápis | Smyčka dopíše zbytek nebo vrátí jednoznačnou chybu; částečný zápis se nevydává za úplný. |
| T5-10 | Reconnect po výpadku | Nová relace je oddělená; staré eventy ani výstup se nepřiřadí nové relaci. |
| T5-11 | Mock vs. hardware | Každý mock výsledek je zřetelně označen jako simulace a nelze jej zaměnit za hardware evidence. |
| T5-12 | Android/BWM read-only smoke test | Zaznamená se verze klienta/firmwaru, transport, příkaz, status, úplný výstup a omezení testu. |

## 7. CI a validační stav

Pro kontrolovaný commit `47bce9c037b64ef32184750b55b257b8cee5fb6e`:

- RFID protocol primitives, run `51094155722`: **success**.
- Build, run `51094155637`: **failure** jako celek, protože job `iOS / arm64 (unsigned)` skončil `cancelled`.
- Command Center / engine tests: success.
- Android universal build: success.
- Windows x64 build: success.
- Linux x64 build: success.
- macOS arm64 desktop build: success.

Závěr CI proto není „všechny joby zelené“. Podstatné cílové Android/Windows/Linux joby a desktop macOS job uspěly; iOS job byl zrušen. iOS není podmínkou projektu a nemá se bez konkrétní potřeby znovu spouštět. Žádný z těchto CI výsledků nedokazuje fyzickou RF komunikaci ani funkčnost BWM.

## 8. Rozhodnutí a další postup

1. Považovat aplikační cestu UI → Tauri plugin → nativní klient za staticky doloženou.
2. Opravit nebo otestovat INT-001 až INT-006 v navazující opravné etapě; INT-007 je rozšíření evidence podle skutečných možností pluginu.
3. Dokončit audit vnitřní implementace pluginu pro USB/BLE/SPP/TCP a zjistit přesnou připnutou upstream revizi.
4. Spustit cílené testy transportů a streamingu; fyzické testy provést, až bude dostupný PM5/BWM.
5. Teprve po těchto bodech označit fázi 5 jako plně dokončenou.

**Stav fáze 5: částečně uzavřena — aplikační integrační vrstva staticky auditována; interní transportní plugin a hardwarové ověření zůstávají otevřené.**
