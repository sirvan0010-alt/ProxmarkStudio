# Fáze 5 — audit integrace nativního Proxmark klienta a transportů

**Datum kontroly:** 2026-12-22  
**Cílová větev:** `feature/wireless-workbench`  
**Kontrolovaný aplikační HEAD (CI kontrola):** `37d3ec55eda5e4ac335f695064b61ce188744f3f`  
**PR:** [#4 — Wireless Workbench](https://github.com/sirvan0010-alt/ProxmarkStudio/pull/4)  
**Rozsah:** statický audit TypeScript/Rust/C/Kotlin vrstvy, připnutých upstream balíčků, BLE/BWM, Android USB CDC/SPP, Wi-Fi/TCP, katalogu příkazů a evidence.

## 1. Závěr

**Statická část fáze 5 je dokončena.** Už je dohledán a prohlédnut skutečný zdrojový kód nativního pluginu i transportů; nejde tedy jen o audit aplikačních wrapperů.

Potvrzená architektura:

- Aplikace volá skutečný Tauri plugin `tauri-plugin-proxmark3 0.2.9`, který obsahuje staticky sestavený Iceman klient.
- Rust/C bridge předává příkazy nativnímu klientovi; jeho command parser zůstává autoritou pro podporu příkazů.
- Android USB CDC a Bluetooth SPP se převádějí na lokální TCP stream, který spotřebuje nativní klient.
- BLE/BWM používá `tauri-plugin-blec 0.18.0` a stejný lokální TCP bridge.
- Wi-Fi/TCP používá nativní síťový transport klienta.
- Katalog aplikace obsahuje 1 141 unikátních příkazů a přesně odpovídá dokumentovanému dumpu `doc/commands.md` z embedded revize `86a854f...`.

Audit původně odhalil **nesoulad připnuté revize klienta pro resources/firmware**. Oprava INT-008 je nyní implementována ve zdrojích: výchozí `PM3_CLIENT_COMMIT` odpovídá embedded pluginu 0.2.9 (`86a854f88975fe39fcbea6e852518edbb53e2d74`) a společný resolver používá tento pin pro runtime `Iceman/master/release (no_git)`. Regresní Rust testy pokrývají `no_git`, odpovídající krátký hash, cizí krátký hash a verzi bez hashe. Firmware resolver nadále používá `current_client_commit()`, takže resources i firmware sdílejí stejnou volbu revize. CI pro tuto změnu je po commitu ještě nutné vyhodnotit.

**Fáze 5 není dokončena jako hardwarová validace.** Zbývá runtime výpis příkazů z reálného embedded klienta a fyzické testy PM5/BWM, USB, BLE a TCP. Statický audit ani CI tyto testy nenahrazují.

## 2. Přesná provenience a kontrolované zdroje

### 2.1 Nativní Proxmark plugin

| Položka | Ověřená hodnota |
|---|---|
| Upstream plugin | [xianglin1998/tauri-plugin-proxmark3](https://github.com/xianglin1998/tauri-plugin-proxmark3) |
| Release | [v0.2.9](https://github.com/xianglin1998/tauri-plugin-proxmark3/releases/tag/v0.2.9) |
| SHA-256 crate | `458d3a9fa93b87a35ddaedbdafce75af26f271963dce542bfcfe1ee9fbad50d8` |
| Embedded Iceman commit | `86a854f88975fe39fcbea6e852518edbb53e2d74` |
| Release verze klienta | `Iceman/HEAD/v4.23346-1871-g86a854f88` |
| Aplikační download | `scripts/setup-plugin.sh`, verze `0.2.9`, stejný SHA-256 |

Release `v0.2.9` obsahuje crate, resources a firmware sestavené z klientské revize `86a854f...`. Release `v0.2.8` je naopak z revize `e28401f...`. Nejde o zaměnitelné balíčky.

### 2.2 BLE plugin

- [tauri-plugin-blec v0.18.0](https://github.com/MnlPhlp/tauri-plugin-blec/tree/v0.18.0)
- Commit: `d1b38b43e22ccaf8b10ef6fde963537551974dee`.
- Android implementace používá vlastní GATT lifecycle, frontu operací, timeouty, retry a disconnect cleanup.
- Aplikace používá `getMtu()`, při chybě výchozí chunk 20 B a jinak MTU − 3 B. Zápisy serializuje přes `SerializedBleWriteQueue`.

### 2.3 Klíčové aplikační soubory

| Soubor | Blob SHA | Co bylo ověřeno |
|---|---|---|
| `scripts/setup-plugin.sh` | `d448b3158c0559d38b699726cfbf599956d84834` | Verze pluginu 0.2.9 a kontrola SHA-256 staženého crate. |
| `src-tauri/Cargo.toml` | `da04dac4269edc9fe011cb272b24eb0922f693ba` | Lokální cesta k rozbalenému nativnímu pluginu a transport pluginu. |
| `src-tauri/build.rs` | `e96e7b91dcb306f5bb914aae2f5971bfe0acc310` | Fallback `PM3_CLIENT_COMMIT`. |
| `src-tauri/src/resources.rs` | `ac3194e3b9bba285df44a0db04725f17ea763c83` | Odvození klientského commitu a výběr resources release. |
| `src-tauri/src/system.rs` | `8ffb5f29f8e5dfe48234f84ef16ba3c3722b5348` | Diagnostické zobrazení compile-time pinu. |
| `src/services/commandCenter/catalog.ts` | `f1e53dcde7ef14e2af2113efd17112327a1cbd36` | Mapování `no_git` verze na embedded commit. |
| `src/data/command-catalog-iceman-86a854f.json` | `b83c31ee43bd8301f764c5d304e454eede73df82` | 1 141 příkazů, verze 0.2.9 a commit 86a854. |
| `src-tauri/src/bridge.rs` | `f834d6601795bd0a07f5e0fc297911033efd9fa4` | Loopback TCP bridge a fronta dat. |
| `src/services/androidTransport.ts` | `034acb457cf688505e00020b9e6eb3344bbb28c3` | Android USB/SPP → loopback TCP. |
| `src/services/ble.ts` | `14ba5e1078f77767ff5d1518a1a81322a10f870e` | BLE UART, BWM UUID, MTU, stream a disconnect listener. |
| `src/services/serializedBleWriteQueue.ts` | `46421f0d995c81de91427df2db95c849dbfbfdc9` | Serializace BLE zápisů. |
| `plugins/tauri-plugin-transport/build.rs` | `0a163aa7ba8011bffa7cf55ef5a522d383873679` | Generovaný seznam Android transport příkazů. |
| `plugins/tauri-plugin-transport/permissions/default.toml` | `03a042c5e74b65912b7bf3b820afa264a68fb71a` | Výchozí ACL transport pluginu. |
| `TransportPlugin.kt` | `d50c5c6735936f64502f0ed663d919f1dd44dfcb` | USB CDC, Bluetooth SPP, write, close a foreground service. |
| `src/services/researchDeviceAdapterCore.ts` | `e130f2e22e1fb57e1bfaf0654f0ef36215c73a2b` | Předání příkazu a metadata nativního výsledku. |
| `src/services/commandCenter/macroEngine.ts` | `01b2bb6cc8cde278494ec0a31123d69facedf2d6` | Makra, capture a heuristická klasifikace výstupu. |
| `src/stores/macroHistory.ts` | `6b9d5289bd1234ac452fd0adcc2bd20e0c7416ad` | Lokální historie a její limity. |
| `src/services/workOrders.ts` | `8382e5ce79f175eccc49c2d8923549135fc67fec` | Lokální evidence zakázek a důkazů. |
| `src/services/proxmarkTraceEvidence.ts` | `6147373ad0d40b7a7b23db5b3b6cf6f988f3495a` | Parser/serializer binárního .trace a jeho limity. |

Blob SHA identifikuje přesnou kontrolovanou verzi souboru. Při změně souboru se musí znovu načíst.

## 3. Architektura transportů

### 3.1 Nativní klient

Plugin `tauri-plugin-proxmark3` obsahuje Rust příkazy a C shim nad statickou knihovnou klienta. Rust wrapper serializuje hlavní operace přes `PM3_LOCK`; streamovací výstup čte samostatné vlákno a předává ho callbackem.

Upstream test `tests/offline.rs` ověřuje verzi, offline `hw version`, `data -h`, neznámý příkaz a streaming. To potvrzuje sestavení/linkování klienta a základní offline běh, **nikoli USB/BLE/TCP ani RF komunikaci**.

### 3.2 Android USB CDC a Bluetooth SPP

1. Kotlin plugin otevře USB CDC nebo RFCOMM SPP.
2. Data se přenášejí přes událost `transport:data` a příkaz `transport:write`.
3. `androidTransport.ts` je převádí na lokální TCP bridge.
4. Embedded klient se připojí na `tcp:127.0.0.1:<port>`.

USB CDC používá `bulkTransfer`; SPP používá RFCOMM socket. SPP se páruje a zkouší secure RFCOMM, následně fallbacky.

### 3.3 BLE/BWM

1. `tauri-plugin-blec` zajišťuje BLE scan, permission, GATT connect, služby, MTU, notifikace a zápisy.
2. Pro PM5 BWM aplikace hledá service `AE86` a characteristic `AE88`; používá ji jako obousměrný UART.
3. BLE payload jde přes `ble_bridge_write` do lokálního TCP streamu.
4. Výstup nativního klienta se přes `bridge://data` vrací do BLE zápisové fronty.

BLE cesta poslouchá také `bridge://state` a při ztrátě klientského TCP spojení vyvolá disconnect callback.

### 3.4 Wi-Fi/TCP

Wi-Fi/TCP používá nativní transport klienta `tcp:host:port`, nikoli Android USB/SPP plugin. V upstream revizi `86a854f...` byly staticky zkontrolovány `client/src/uart/uart_posix.c`, `uart_win32.c` a `client/src/comms.c`:

- POSIX i Windows TCP zápis opakuje částečné zápisy až do odeslání celé délky a používá čekání na zápis s timeoutem.
- TCP používá `TCP_NODELAY`.
- Příjem detekuje uzavření socketu a klientská komunikační vrstva umí skládat opožděné/fragmentované rámce do limitu 3 s.
- Následuje kontrola délky, postamble a CRC rámce.

To je statický důkaz implementace, nikoli test konkrétní Wi-Fi sítě nebo zařízení.

## 4. Katalog a rozdíly mezi příkazovými plochami

Katalog `command-catalog-iceman-86a854f.json` obsahuje **1 141 položek, 1 141 unikátních příkazů**. Porovnání normalizovaných názvů proti `doc/commands.md` na přesném upstream commitu `86a854f...` dalo:

- dokumentace: 1 141 řádků / 1 141 unikátních příkazů;
- JSON katalog: 1 141 položek / 1 141 unikátních příkazů;
- chybějící položky: 0;
- položky navíc: 0;
- duplicity: 0.

Všechny položky katalogu jsou označeny jako `verified`, ale zdrojem je upstream command dump. Znamená to shodu s dokumentovaným katalogem na konkrétní revizi, nikoli runtime ověření všech 1 141 příkazů na fyzickém PM5.

Staticky byly porovnány tyto plochy:

- Terminál předává operátorův text nativnímu klientovi.
- Rychlá tlačítka předávají příkaz přes `executeStream`; jejich potvrzení je volitelná uživatelská vlastnost.
- Makra validují strukturu, délku a počet kroků, ale schopnost příkazu rozhoduje nativní klient.
- Katalog poskytuje metadata, nápovědu a rizikové štítky; nejde o globální druhý allowlist.
- AI Command Center je poradní/plánovací vrstva; neprovádí automaticky příkazy bez operátorova kroku.

**Nenašel jsem druhý globální aplikační command allowlist.** To odpovídá záměru projektu zachovat nativní příkazový jazyk.

## 5. Auditní nálezy

Původní aplikační nálezy INT-001 až INT-007 zůstávají platné:

| ID | Závažnost / jistota | Zjištění |
|---|---|---|
| INT-001 | Medium / Confirmed | `disconnect({ waitForIdle: false })` obchází čekání na prázdnou frontu; má být pouze explicitní force disconnect s varováním o nejistém stavu příkazu. |
| INT-002 | Medium / Confirmed | `beginAutomation()` samo nekontroluje `acceptingCommands`; start automatizace může závodit s odpojováním. |
| INT-003 | Medium / Confirmed | Aplikační `executeStream` nemá doložený in-flight cancellation kontrakt; `Promise.race` samo nativní příkaz nepřeruší. |
| INT-004 | Low / Confirmed | Browser preview vrací pevné mock výstupy/verzi; musí zůstat trvale označen jako mock. |
| INT-005 | Medium / Probable | `proxmark3://output` nemá korelační ID relace/příkazu; izolace jiných producentů není doložena pouze aplikačním payloadem. |
| INT-006 | Medium / Confirmed | Kontrola session, načtení verze a execute nejsou atomická operace; stav se může mezi kroky změnit. |
| INT-007 | Enhancement / Confirmed | `ResearchCommandResult` neobsahuje transport ID, firmware verzi, stav úplnosti streamu ani příčinu přerušení. |

Nové nálezy z dokončeného statického auditu:

| ID | Závažnost / jistota | Zjištění a dopad |
|---|---|---|
| INT-008 | **High / Confirmed → source fix implemented; relevant CI success** | **Opravený nesoulad embedded klientského commitu a fallback pinu.** Výchozí `PM3_CLIENT_COMMIT` v `src-tauri/build.rs` je nyní `86a854f88975fe39fcbea6e852518edbb53e2d74`; explicitní proměnná prostředí zůstává zachována. `resources.rs` používá čistý `resolve_client_commit(version, pinned_commit)`: `Iceman/master/release (no_git)` a odpovídající krátký hash vrací jako plný pin; jiný hash zachová; verze bez hashe použije pin. `firmware.rs` používá stejnou `current_client_commit()`. Přidáno pět regresních Rust testů a cílený Linux CI krok. Zdrojová oprava je součástí kontrolovaného HEAD. RFID protocol primitives run `51117522698` (#898) prošel; Build run `51117522932` (#780) má úspěšné relevantní joby Android universal, Linux x64, Windows x64, Command Center/engine tests a pinned-client resolver. macOS/iOS joby byly zrušeny a nejsou podmínkou projektu. |
| INT-009 | **High / Confirmed** | **Android USB zápis neřeší částečný ani nulový přenos.** Kotlin `bulkTransfer` odmítá jen záporný výsledek a vrací `bytesWritten`; `androidTransport.ts` návratovou délku ignoruje. Částečný zápis nebo timeout s nulou se může tvářit jako úspěch a zkrátit stream. Android API vrací skutečný počet přenesených bajtů, nikoli příslib celé délky. |
| INT-010 | Medium / Confirmed | **Android transport tiše zahazuje chyby.** `writeBleBridge(...).catch(() => {})` a `plugin:transport|write.catch(() => {})` nevyvolají `onLost`, nezobrazí chybu a neukončí relaci. Data se mohou ztratit bez jasného stavu UI. |
| INT-011 | Medium / Confirmed | **Android foreground service příkazy nejsou povolené v ACL.** Kotlin má `startConnectionForeground` a `stopConnectionForeground`; frontend je volá. Nejsou však v `plugins/tauri-plugin-transport/build.rs::COMMANDS` ani v `permissions/default.toml`. Aplikace používá `transport:default`, takže tyto invoke požadavky nemají výchozí povolení; volající pouze loguje warning. Zamýšlené foreground udržení spojení proto není spolehlivě aktivováno. |
| INT-012 | Medium / Confirmed | **Neomezený backpressure.** Rust bridge používá neomezené `mpsc::channel<Vec<u8>>`; `ble_bridge_write` nemá limit payloadu/fronty. `SerializedBleWriteQueue` řadí Promise úlohy a kopíruje data bez maximálního počtu čekajících bajtů. Při pomalém BLE/TCP příjemci může růst paměť. |
| INT-013 | **Medium / Confirmed** | **Android reader thread lifecycle race.** `closeAll()` nastaví sdílený `closed`, přeruší vlákna a zavře spojení, ale nečeká na jejich ukončení. Nové otevření nastaví stejný `closed` zpět na false. Staré USB/SPP reader vlákno tak může doběhnout do nové relace nebo vyvolat opožděný disconnect. Chybí generation/session token. |
| INT-014 | Medium / Confirmed | **USB CDC control transfer výsledky se ignorují.** Výsledky `controlTransfer` pro line coding a control line state nejsou kontrolovány; otevření může pokračovat, i když zařízení nastavení odmítlo. |
| INT-015 | Medium / Confirmed | **Android USB/SPP nesleduje stav lokálního TCP bridge klienta.** `bridge.rs` emituje `bridge://state=false` po ukončení TCP klienta. BLE cesta tento event poslouchá, ale `androidTransport.ts` nikoli; poslouchá jen transport data/disconnect a bridge data. Watcher USB/SPP kontroluje přítomnost fyzického zařízení, ne stav lokálního TCP klienta. Při ztrátě bridge při stále připojeném USB/SPP může UI zůstat ve stavu connected. |
| INT-016 | Medium / Confirmed | **Session status není kontrola živého transportu.** `pm3x_is_open()` vrací pouze lokální `g_opened` flag, který se nastavuje při open a čistí při explicitním close. Neověřuje živý TCP socket. `ConnectionStore` u TCP periodicky kontroluje `pm3.status()`, takže výpadek vzdálené TCP linky za nečinnosti nemusí být odhalen, dokud další příkaz nevyvolá chybu. |
| INT-017 | Medium / Confirmed | **Opakované connect na jiný port může klamně uspět.** `pm3x_open()` při `g_opened == true` okamžitě vrací OK bez porovnání požadovaného portu. Přímý caller může požádat o jiné zařízení, ale zůstane stará relace. UI běžně před připojením odpojuje, pluginový kontrakt je přesto chybný. |
| INT-018 | Medium / Confirmed | **Race při kontrole otevřené relace.** Rust `execute()` a `execute_stream()` čtou `pm3x_is_open()` ještě před získáním `PM3_LOCK`. C `g_opened` není atomický a disconnect jej mění pod mutexem; čtení mimo stejný zámek není synchronizované. |
| INT-019 | Medium / Confirmed | **Nativní výstup nemá maximální velikost.** C bridge zachytává celý výstup do tmpfile/heap; Rust `StreamState.collected` a `pending` ukládají celý stream do vektorů. Velký výstup může vyčerpat RAM. Streaming callback přitom už průběžně dostává data. |
| INT-020 | Medium / Confirmed | **Macro capture je heuristika, nikoli protokolová validace.** `macroEngine.ts` odhaduje protokol a výsledek pomocí textových regexů. Raw nativní výstup ukládá, což je správně, ale odvozené `protocol/outcome` nemají confidence ani označení `heuristic`; nesmí být prezentovány jako ověřený protokolový výsledek. |
| INT-021 | Medium / Confirmed | **Lokální historie a evidence nemají praktický limit.** `MACRO_HISTORY_LIMIT` a limity `WORK_ORDER_LIMITS` jsou `MAX_SAFE_INTEGER`; kompletní raw výstupy se ukládají do localStorage. Trace parser má naproti tomu explicitní limit 64 MiB a 100 000 rámců. Bez limitu historie může dojít k vyčerpání kvóty/velké migraci. |
| INT-022 | Low / Confirmed | **BLEC může odstranit expirovaný queued write bez explicitního reject.** Android `Peripheral.kt` přesune expirované položky do `to_reject`, zaloguje je a odstraní z fronty, ale v této větvi nevolá `invoke.reject`. Volající pak čeká na vnější IPC timeout. Aplikace vlastní zápisy serializuje, takže dopad je omezený; přesto patří do BLE regresních testů. |
| INT-023 | Low / Confirmed | **Nejednotná dokumentace null portu.** Rust komentář uvádí offline nebo auto-detekci prvního zařízení, ale C implementace `pm3x_open(NULL)` výslovně neprohledává USB a otevře offline session. Dokumentace má odpovídat skutečnému chování. |
| INT-024 | **Medium / Confirmed** | **Souběžné Android USB permission requesty si přepisují stav.** `TransportPlugin` má pouze jednu globální trojici `pendingInvoke`, `pendingDevice`, `pendingBaud`. Druhé `openUsb()` před dokončením prvního requestu přepíše první Invoke a zařízení/baud rate. Permission receiver následně vyřeší jen poslední uložený request; předchozí Invoke může zůstat nevyřízený. Opravit serializací requestů s explicitním reject souběhu nebo korelačním ID; každý Invoke musí skončit resolve/reject. |

### Poznámka k Android USB API

Android `UsbDeviceConnection.bulkTransfer` vrací počet skutečně přenesených bajtů; nula je možný výsledek bez přenosu a záporná hodnota značí chybu. `controlTransfer` vrací počet přenesených bajtů nebo chybu; u `SET_LINE_CODING` musí být ověřeno přesně 7 bajtů, zatímco zero-length request může legitimně vrátit 0. Viz [Android UsbDeviceConnection API](https://developer.android.com/reference/android/hardware/usb/UsbDeviceConnection). Implementace proto musí ověřit přesnou délku a případný zbytek opakovaně doposlat nebo skončit chybou.

## 6. Výstupy, mock/hardware a evidence

- `ResearchCommandResult` uchovává command, status, output, duration, observedAt, clientVersion, sessionPort a `evidenceKind=native-client-command`. Chybí transport kind, firmware version, model zařízení, session/correlation ID a explicitní stav úplnosti streamu.
- Research adapter vyžaduje otevřenou ne-offline relaci a předává příkaz bez druhého allowlistu. Otevřená session ale není důkazem úspěšné RF komunikace s tagem.
- Browser preview má samostatnou mock větev; mock výstup nesmí být označen jako hardware evidence. Makra mají stav `simulated` pro dry-run.
- `ProxmarkTraceEvidence` zachovává binární .trace data beze ztráty, nepředstírá absolutní čas/protokol a má limity 64 MiB / 100 000 rámců.
- Macro capture zachovává kompletní raw output, ale odvozený protokol/outcome je heuristika (INT-020).
- Lokální historie a work-order evidence zachovávají raw data; automatické tiché redigování nebylo nalezeno. Je však nutné přidat limity a jasně oddělit lokální surovou evidenci od exportu (INT-021).

## 7. Testovací matice pro uzavření dynamické části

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
| T5-09 | USB částečný/nulový zápis | Smyčka dopíše zbytek nebo vrátí chybu; neúplný zápis se nevydává za úplný. |
| T5-10 | Reconnect po výpadku | Nová relace je oddělená; staré eventy ani výstup se nepřiřadí nové relaci. |
| T5-11 | Mock vs. hardware | Každý mock výsledek je zřetelně označen jako simulace. |
| T5-12 | Android/BWM read-only smoke test | Zaznamená se verze klienta/firmwaru, transport, příkaz, status, úplný výstup a omezení testu. |
| T5-13 | Runtime version `no_git` | Rust regresní test ověří, že resources i firmware společný resolver zvolí pin 86a854; release lookup se tímto statickým testem ani CI neověřuje vůči živému GitHub API. |
| T5-14 | USB bulkTransfer vrátí 0, částečnou délku nebo chybu | Nulový/částečný přenos se neoprávněně neoznačí za úspěšný. |
| T5-15 | Start/stop foreground service | Oba příkazy projdou Tauri ACL a služba se skutečně spustí/zastaví. |
| T5-16 | TCP bridge klient skončí při aktivním USB/SPP | Android transport vyvolá lost callback, uklidí bridge a UI přejde do správného stavu. |
| T5-17 | Pomalý BLE příjemce | Fronty mají pevný byte limit, backpressure je viditelný a paměť neroste bez omezení. |
| T5-18 | Rychlý reconnect USB/SPP | Staré reader vlákno nemůže emitovat data/disconnect do nové generace relace. |
| T5-19 | Connect na jiný port při otevřené session | Plugin odmítne požadavek nebo bezpečně přepne; nikdy nevrátí falešný úspěch. |
| T5-20 | Idle výpadek TCP | Watchdog rozpozná mrtvý transport, nikoli pouze lokální `g_opened` flag. |
| T5-21 | Velký command output | Stream zůstane průběžný; finální buffer má limit a explicitní informaci o zkrácení. |
| T5-22 | Macro capture | Heuristický výsledek je označen jako heuristika a raw výstup zůstává zachován. |
| T5-23 | BLE write timeout v plugin queue | Každý čekající invoke dostane úspěch nebo explicitní reject; žádný visící request. |
| T5-24 | Runtime dump příkazů | Skutečný `help` dump embedded klienta se porovná s 1 141 položkami katalogu. |
| T5-25 | Fyzický PM5/BWM | Read-only smoke test na skutečném zařízení a laboratorním testovacím tagu. |

## 8. CI a validační stav

Pro kontrolovaný HEAD `37d3ec55eda5e4ac335f695064b61ce188744f3f`:

- RFID protocol primitives, run `51117522698` (#898): **success**, oba joby.
- Build, run `51117522932` (#780): workflow jako celek má **failure**, protože macOS/iOS joby byly zrušeny.
- Command Center / engine tests: **success**.
- Android universal: **success**, APK build a upload artefaktu; AAB krok byl přeskočen.
- Windows x64: **success**, build a portable package.
- Linux x64: **success**, build a upload artefaktu; pinned-client resolver test **success**.
- Prepare desktop build matrix: **success**.
- macOS/iOS nejsou podmínkou projektu; jejich zrušení neblokuje pokračování. Celkový workflow výsledek ale nesmí být označen jako success.

Žádný z těchto CI běhů nedokazuje fyzickou RF komunikaci, skutečný BWM link, částečné USB zápisy ani funkčnost firmware na PM5.

## 9. Rozhodnutí a další postup

1. **Statický audit fáze 5 je uzavřen.** Interní plugin a transportní zdroje byly dohledány a zkontrolovány.
2. **INT-008: zdrojová oprava implementována a relevantní CI prošlo.** Android/Linux/Windows buildy a pinned-client resolver test prošly. To potvrzuje sestavitelnost a regresní test resolveru, nikoli instalaci resources ani flashování firmwaru na zařízení.
3. INT-013 je po kontrole sdíleného `closed` flagu a reader threadů potvrzený; INT-024 je potvrzený z jediné globální sady pending permission fields.
4. V opravné etapě řešit nejprve INT-009 až INT-016 a INT-024: úplnost USB zápisu, propagaci chyb, ACL foreground služby, bounded queues, lifecycle, disconnect detekci a korelaci USB permission requestů.
5. Následně řešit session race, limity výstupu a kvalitu evidence (INT-017 až INT-023).
6. Po P1/P2 opravách pokračovat detailním rozborem šesti strategií Research Engine.
7. Hardwarové testy PM5/BWM, USB, BLE a TCP zůstávají samostatnou otevřenou validační etapou.

**Stav fáze 5: statický audit uzavřen; INT-008 má implementovanou zdrojovou opravu, regresní testy a úspěšné relevantní CI. INT-013 a INT-024 jsou potvrzené. Opravy transportních nálezů, dynamická validace a fyzický hardware zůstávají otevřené.**

## 10. Aktualizace opravné sady transportu – commit 9af300b

Kontrola GitHub Actions pro HEAD `9af300b9bff07c76c28424faa56156c2a6a4024b`:

- Build #782, run `51123583054`: Android universal **success**, Linux x64 **success**, Windows x64 **success**, macOS ARM64 **success**. iOS unsigned job byl zrušen a není podmínkou projektu.
- Command Center testy: **130/130 success**. Následný operator parity test selhal na neaktualizovaném záznamu Android `TransportPlugin.kt` v upstream baseline.
- RFID protocol primitives #900, run `51123566405`, a #901, run `51123583020`: protocol primitives / golden vectors **success**; operator command and upstream parity regressions selhaly na stejném neaktualizovaném záznamu baseline.
- Žádný z uvedených výsledků nedokládá fyzický USB/BLE/RF provoz.

### Oprava parity baseline

Šest záznamů `currentBlobSha` bylo zastaralých: Android `TransportPlugin.kt`, plugin `build.rs`, `permissions/default.toml`, Rust `bridge.rs`, `androidTransport.ts` a `ble.ts`. Aktualizace používá Git blob SHA přímo z rekurzivního Git tree commitu `9af300b`; upstream SHA a pinned upstream commit zůstávají beze změny. Důvody změn jsou uvedeny u každého souboru. Nový `serializedBleWriteQueue.ts` je nový soubor a není započítán jako změna původního upstream souboru. Po přepočtu je `changedOriginalFileCount=29`.

### Dodatečně opravená race condition generace Android relace

Při kontrole opravy INT-013 bylo zjištěno, že USB cesta četla `sessionGeneration` až po otevření zařízení a nastavení CDC parametrů. Pokud mezitím přišel `closeAll()`, mohla být později načtená generace chybně přijata jako token právě otevíraného spojení; aktivace USB/SPP resource polí navíc nebyla atomická vůči zavření relace.

Opravná sada nyní:
- rezervuje generaci při zahájení USB/SPP open operace;
- chrání změny lifecycle a aktivaci resource polí společným `sessionLock`;
- odmítne a zavře USB connection, pokud byla relace během přípravy nahrazena;
- odmítne a zavře SPP socket, pokud už není aktuální generace;
- spouští reader až po atomické aktivaci aktuální relace.

Tato oprava je staticky zkontrolovaná; její Android kompilace a CI musí být potvrzeny na novém commitu. Fyzický reconnect test na PM5/BWM zůstává otevřený.


## 11. CI kontrola HEAD 3d4be5f a uzavření opravné sady

Kontrola GitHub Actions pro HEAD `3d4be5f07ef782afdaafabf77b99f73b6bd98aa6`:

- Build #783, run `51143152112`: Android universal **success** (APK sestaveno), Windows x64 **success**, Linux x64 **success**; macOS ARM64 a iOS unsigned byly zrušeny a nejsou podmínkou projektu.
- Command Center / engine: **130/130 testů success**. Následná parity kontrola selhala výhradně kvůli zastaralému `currentBlobSha` Android `TransportPlugin.kt` v baseline: očekáváno `93cefb82650e0d3d5cda3734f5e3647978602661`, skutečný blob v HEAD `361df0d748d318c4ddea2bce86bee0e4003d3121`.
- RFID protocol primitives #902, run `51143153108`: protocol primitives, golden vectors, trace import/export, manifest kontrakty a protokolové profily **success**; samostatný upstream parity job selhal na stejném stale SHA.
- Šest souborů baseline bylo v předchozí aktualizaci opraveno; při této kontrole je znovu nesprávný pouze Android `TransportPlugin.kt`. Ostatních pět záznamů zůstává beze změny. Opravený `currentBlobSha` je převzat z Git blob SHA souboru v přesném HEAD. `upstreamBlobSha` a pinned upstream revize se nemění. `changedOriginalFileCount=29`.

### Rozsah uzavření

Opravná sada transportního lifecycle je implementována. Na tomto HEAD jsou potvrzeny Android, Linux a Windows buildy, 130/130 testů Command Center a protokolové golden/regresní testy. Zbývající selhání je evidenční chyba baseline, nikoli selhání protokolové implementace. Po opravě baseline musí nové CI na následujícím HEAD potvrdit oba parity joby; teprve poté bude fáze 5 uzavřena podle dohodnutých kritérií.

Neověřeno bez fyzického zařízení: USB/BWM reconnect, SPP reconnect v reálném prostředí, skutečné RF transakce, chování s konkrétním PM5 firmware a dlouhodobá stabilita. Tyto body zůstávají explicitně jako hardware smoke testy; neblokují statické uzavření fáze 5, ale nesmějí být prezentovány jako ověřené.



## 12. Konečné uzavření fáze 5 – HEAD 6cb6c04

Kontrola aktuální větve `feature/wireless-workbench` a PR #4 potvrdila HEAD `6cb6c04293305e3b3240797d1abbbff8af71dd74`. Commit navazuje přímo na `3d4be5f` a opravuje jediný zbývající nesoulad parity baseline: `currentBlobSha` Android `TransportPlugin.kt` je nyní `361df0d748d318c4ddea2bce86bee0e4003d3121`, shodně se skutečným Git blob SHA souboru v tomto HEAD. `upstreamBlobSha`, pinned upstream revize a `changedOriginalFileCount=29` zůstaly zachovány.

### Relevantní CI pro HEAD 6cb6c04

- Build #784, run `51154316041`: Android universal **success**, Linux x64 **success**, Windows x64 **success**, macOS ARM64 **success**, Command Center / engine tests **success**. iOS unsigned byl zrušen; není podmínkou projektu.
- RFID protocol primitives #903, run `51154316296`: Protocol primitives / golden vectors **success** a Operator command and upstream parity regressions **success**.
- Tím je potvrzeno, že oprava baseline odstranila předchozí parity selhání. Command Center / engine job na tomto HEAD skončil úspěšně; nejde pouze o izolovaný výsledek 130/130 testů z předchozího běhu.
- PR #4 zůstává otevřený jako Draft; tento záznam PR nemění ani nemerguje.

### Konečné rozhodnutí

**FÁZE 5 JE UZAVŘENA v rozsahu zdrojového auditu, oprav transportního lifecycle, regresních/parity testů a relevantního multiplatformního CI.** Splněny jsou dohodnuté podmínky: opravná sada transportu je dokončena, parity baseline odpovídá přesnému Git blob SHA, Command Center i RFID/operator parity testy prošly a Android/Linux/Windows buildy prošly.

Následující body jsou výslovně **neověřené hardwarové limity**, nikoli další rozšiřování fáze 5:
- fyzický USB reconnect a dlouhodobá stabilita na Proxmark5;
- skutečný BWM/BLE link a reconnect;
- reálné SPP/TCP chování v cílovém prostředí;
- RF transakce s laboratorním tagem a ověření proti konkrétní verzi firmware;
- reálné ověření telemetrie baterie a případných specifik BWM.

CI potvrzuje sestavitelnost a automatizované softwarové kontrakty, nikoli fyzickou RF komunikaci ani funkčnost na konkrétním kusu PM5/BWM. Tyto testy se provedou až po dostupnosti zařízení a budou zaznamenány jako hardware validační výsledky. Nejsou důvodem držet fázi 5 otevřenou.

Další práce pokračuje podle hlavního plánu ve **fázi 6**; zjištění z fází 1–5 se zachovávají jako podklad. Do fáze 5 se bez nového kritického důkazu nevracíme a nerozšiřujeme její seznam nálezů.
