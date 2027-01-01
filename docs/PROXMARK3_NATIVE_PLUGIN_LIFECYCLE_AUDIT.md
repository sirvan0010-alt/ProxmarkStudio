# Fáze 6 — hloubkový audit nativního Proxmark3 pluginu

**Datum:** 2026-12-23  
**Aplikační větev / PR:** feature/wireless-workbench / [PR #4](https://github.com/sirvan0010-alt/ProxmarkStudio/pull/4), Draft  
**Aplikační baseline při auditu:** 281827b779b8b0ea5445eb613560829c212e1d54  
**Plugin:** [xianglin1998/tauri-plugin-proxmark3, v0.2.9](https://github.com/xianglin1998/tauri-plugin-proxmark3/tree/v0.2.9)  
**Stav:** statický rozbor dokončen; návrhy oprav a testovací matice připraveny. Zdrojový kód pluginu nebyl změněn. Fyzický PM5/BWM test nebyl proveden.

## 1. Rozsah a důkazní základ

Kontrolovány byly soubory pluginu v0.2.9:
- shim/pm3_bridge.c — blob 2350cd17b82110d8cef47e4db9ef11610c0da928
- shim/pm3_bridge.h — blob d6930304c81b3481b635c863649488f594269e9c
- src/bridge.rs — blob 602ef96e2673217b5d56a9659de8fa14bceae7b2
- src/commands.rs — blob a16f74976bf1f54bf9ea5d6408b5a31d6f38f8ae
- src/models.rs — blob 6cbadf159e86c84769c112997a9b294951ae0e75
- src/error.rs — blob 919e5ea9fc97c14146a70da89e0c14747835466a
- build.rs — blob 625e0cabcd253303378d79d439c97f55dbe32c04
- Cargo.toml — blob 9e24e553163f1c9970d888668b5b024eb4a6ac04

Srovnávací upstream zdroje RRG:
- client/src/pm3.c — blob e059ce6e344c7148245bc5e63ac6266b8e6ac200
- client/src/comms.c — blob 88e8b748b7217a0aa4c85f852c61e079a368f6a9 (pinned commit 86a854f)
- client/src/comms.h — blob 3d24240b92fd54cbecc553752e235c77df11c60a
- client/src/ui.c — blob 3999cd63070292bb7de52dc1d39425b3ec600a2b
- client/src/ui.h — blob 0431594ba622b6a498d631edf27f4579caabe45f

**Provenance ověřena:** plugin tag v0.2.9 odpovídá plugin commitu `5d1d5e61d7bde163f49cf3e6b82be914f9787c3b`; jeho gitlink submodulu `RfidResearchGroup/proxmark3` ukazuje přesně na commit `86a854f88975fe39fcbea6e852518edbb53e2d74`. V této pinned revizi jsou přítomny `SetOutputCallback()` i `pm3_console_stream()`. Podrobný důkaz a omezení callbacku jsou v sekci 13. Starší text v tomto dokumentu, který uvádí neověřenou provenance, je tímto nahrazen.

## 2. Shrnutí

Největší rizika jsou v obcházení globální synchronizace, neúplném lifecycle cleanupu a neomezeném zachytávání výstupu.

1. execute() a execute_stream() čtou pm3x_is_open() před získáním PM3_LOCK. connect() mění procesové HOME před lockem. send_input() lock záměrně obchází a sdílí globální error buffer.
2. pm3x_open() ignoruje návrat OpenProxmark(). Upstream OpenProxmark() nekontroluje pthread_create(); při selhání alokace device objektu po spuštění threadu je cleanup rizikový.
3. pm3x_is_open() je pouze logický příznak relace, nikoli důkaz živého transportu.
4. C capture zapisuje do tmpfile() bez limitu a poté alokuje celý obsah. Rust stream současně neomezeně ukládá výstup do collected.
5. StreamState.pending může růst bez omezení, pokud výstup obsahuje neplatný UTF-8 byte; invalidní prefix se neodstraní a další chunky jej dále zvětšují.
6. Upstream pm3_console_stream() používá SetOutputCallback(), ale callback je podle API volán pod print lockem a nesmí volat PM3 API. Rust callback navíc musí zachytit panic, aby unwind nepřekročil C ABI.
7. Input pipe je vytvořena jednou, její write FD se při close neuvolňuje a send_input() může blokovat při zaplnění pipe.

## 3. Souběh a synchronizace

### CONC-001 — čtení stavu mimo mutex
**High / Confirmed.** V bridge.rs execute() a execute_stream() volají pm3x_is_open() před lock(). C g_opened/g_offline a klientský singleton jsou globální stav. Čtení C bool současně se zápisem bez atomiky nebo mutexu je data race; pozdější zamčení před vlastní command funkcí předchozí závod neodstraňuje.

**Návrh:** přesunout rozhodnutí o automatickém offline open pod jediný session lock. Zavést interní ensure_session_unlocked(), volaný pouze s drženým guardem. Status, connect, disconnect, execute i execute_stream musí číst/měnit lifecycle podle stejného synchronizačního pravidla.

### CONC-002 — HOME mimo lock
**Medium / Confirmed.** connect() volá set_home() před získáním mutexu. C pm3x_set_home() mění procesové prostředí přes setenv/_putenv_s. Souběžné connect/init operace mohou pozorovat nesourodý stav.

**Návrh:** serializovat změnu HOME a inicializaci klienta pod lifecycle lockem. Pokud klient umožní explicitní user-data path, preferovat izolovanou konfiguraci před procesovým environmentem. Po inicializaci změnu HOME odmítnout nebo vyžadovat úplný teardown.

### CONC-003 — input obchází lock a sdílí error buffer
**Medium / Confirmed.** send_input() musí běžet během commandu, který drží mutex, proto command lock záměrně nebere. Při chybě však pm3x_send_input() zapisuje do globálního g_last_error, který mohou současně číst/zapisovat jiné operace.

**Návrh:** oddělit input synchronization od command/session mutexu. Chybu inputu vracet samostatně, přes thread-local stav nebo samostatný error lock; nesdílet mutable g_last_error bez synchronizace.

### CONC-004 — globální klient a stdout
**High / Confirmed.** Upstream používá globální g_session, g_conn, command parser a globální print callback. Přesměrování fd 1 v C bridge ovlivňuje celý proces. PM3_LOCK chrání jen volání přes plugin; jiné části host procesu mohou psát do stdout souběžně.

**Návrh:** ponechat jednu globální serializaci PM3 command API. Preferovat upstream output callback, pokud je dostupný v pinned submodule. Pokud zůstane fd redirection kvůli přímým printf(), zavést procesový capture lock pro všechny cesty měnící fd 1 a zdokumentovat omezení.

### CONC-005 — panic přes C ABI
**High / Confirmed jako FFI pravidlo.** stream_trampoline() volá generické FnMut(&str) přes extern C callback. Panic nesmí projít přes C stack.

**Návrh:** obalit uživatelský callback v catch_unwind(AssertUnwindSafe(...)), uložit panic/error flag a po návratu z C funkce vrátit strukturovanou chybu. Nikdy nepřenášet unwind přes C.

## 4. Lifecycle připojení

### LIFE-001 — ignorovaný návrat OpenProxmark()
**High / Confirmed.** pm3x_open() volá OpenProxmark(), ale ignoruje jeho bool návrat. Následně odvozuje úspěch z g_session.pm3_present. Upstream nastavuje pm3_present=true po vytvoření communication threadu, ale před dokončením alokace pm3_device_t; příznak proto není dostatečný důkaz dokončeného open kontraktu.

**Návrh:** vyhodnotit návrat OpenProxmark() přímo. Po neúspěchu rollback: worker neběží, port zavřený, pm3_present=false, current_device=NULL, g_opened=false, g_offline=false. Nevolat TestProxmark() po neúspěšném open.

### LIFE-002 — nekontrolovaný pthread_create()
**High / Confirmed ve zkoumaném upstream zdroji.** OpenProxmark() ignoruje návrat pthread_create(). Pokračuje nastavením pm3_present=true. Při selhání threadu může být session označena jako otevřená bez workeru; CloseProxmark() následně joinuje neověřený handle.

**Návrh:** kontrolovat návrat pthread_create(); označit worker jako started pouze při úspěchu. Cleanup smí joinovat pouze skutečně vytvořený thread. Při selhání vrátit chybu a zavřít UART.

### LIFE-003 — selhání alokace po spuštění threadu
**High / Confirmed jako riziková cleanup sekvence.** OpenProxmark() spustí communication thread před alokací pm3_device_t. Při selhání calloc zavře sp, ale v této větvi není odpovídající g_conn.run=false a pthread_join(). Worker může ještě používat zavíraný port. C bridge navíc ignoruje návrat OpenProxmark().

**Návrh:** alokovat device state před spuštěním workeru, nebo při každém selhání po startu workeru provést stop → wake → join → close. Upstream fix je preferovaný; lokální patch musí být malý a testovaný.

### LIFE-004 — opakované open s jiným portem
**Medium / Confirmed.** pm3x_open() vrátí PM3X_OK, pokud g_opened již platí, aniž porovná požadovaný port s aktivním. connect(COM4) po existujícím connect(COM3) tedy může hlásit úspěch a ponechat COM3.

**Návrh:** stejný port = idempotentní úspěch; jiný port = explicitní AlreadyConnectedDifferentPort chyba; přepnutí pouze explicitním disconnect → connect nebo atomickou transakcí s rollbackem.

### LIFE-005 — logický open není zdraví transportu
**Medium / Confirmed.** pm3x_is_open() vrací g_opened. Po výpadku TCP/USB může zůstat true až do detekce chyby upstream communication threadem. Upstream má IsCommunicationThreadDead() a IsReconnectedOk(); tyto lokální signály jsou lepší než samotné g_opened, ale nejsou aktivním end-to-end pingem.

**Návrh:** oddělit sessionOpen od transportHealth. Stavy: closed, offline, connecting, connected, degraded, lost, closing, error. Connected znamená lokálně potvrzený stav open/worker, ne nepřetržitě ověřenou dostupnost vzdáleného TCP peeru. Aktivní ping musí být explicitní diagnostická operace s timeoutem, nikoli vedlejší účinek status getteru.

### LIFE-006 — cleanup a opakované relace
**Medium / Probable.** Po CloseProxmark() se current_device nastaví na NULL, ale device struktura se ve zkoumaném CloseProxmark() neuvolňuje. Input write FD a stdin pipe zůstávají vytvořené po dobu procesu. Je třeba ověřit, zda jde o záměrný process-lifetime, nebo únik dalších zdrojů.

**Návrh:** vlastnit device handle explicitně a uvolnit jej po stop/join workeru a zrušení odkazů. U input pipe určit její lifecycle a reset bufferu mezi relacemi.

### LIFE-007 — disconnect neumí zrušit probíhající command
**Medium / Confirmed na úrovni API.** execute() a execute_stream() drží PM3_LOCK po dobu commandu; disconnect() čeká na stejný lock. Dlouhý command proto nelze tímto API přerušit přes disconnect.

**Návrh:** definovat cancellation kontrakt. Nezavírat transport z druhého threadu, pokud upstream není pro takové přerušení navržen. Cancel API musí mít podporu upstreamu nebo dokumentovaný abort mechanismus a testy timeoutů.

### LIFE-008 — nesoulad dokumentace portu
**Low / Confirmed.** Rust komentář u connect(None) uvádí offline nebo první automaticky nalezené zařízení. C implementace pm3x_open(NULL) však USB neprohledává a otevře offline session; C header to rovněž popisuje.

**Návrh:** sjednotit dokumentaci: None = offline session. Automatické hledání zařízení vyžaduje samostatnou funkci.

## 5. Výstupní data a paměť

### OUT-001 — neomezené tmpfile capture
**High / Confirmed.** pm3x_capture_begin() přesměruje stdout do tmpfile(). pm3x_capture_end() zjistí velikost přes ftell() a alokuje size+1 bajtů. Není zde limit ani explicitní truncation. Velký výstup může vyčerpat disk nebo RAM.

Další zjištění: zachycuje se stdout, nikoli stderr; PrintAndLogEx(ERR) používá stderr. Přesměrování fd 1 je globální. Návrat dup2/_dup2 při obnově stdout se nekontroluje. Krátký fread není explicitně hlášen. Typ long použitý ftell má na některých Windows ABI užší rozsah než size_t.

**Návrh:** preferovat callback/stream API, zavést konfigurovatelný limit a metadata truncated/capturedBytes/droppedBytes. Nikdy netruncovat potichu. Selhání obnovy stdout musí být explicitní capture error.

### OUT-002 — neomezené Rust collected
**High / Confirmed.** StreamState.collected roste přes extend_from_slice() bez limitu. Streamování do UI tedy stále drží kompletní kopii v RAM.

**Návrh:** limit retained output. Po dosažení limitu pokračovat ve streamování podle zvolené politiky, přestat ukládat další bajty, počítat dropped bytes a vrátit outputTruncated=true. Limit zvolit po měření reálných příkazů.

### OUT-003 — invalid UTF-8 může nafukovat pending
**High / Confirmed.** stream_trampoline() odstraní jen validní UTF-8 prefix. Pokud je první bajt nevalidní, valid_up_to() je 0; celý pending zůstane a další chunky se připojují. U binárního nebo poškozeného výstupu může buffer růst po celou dobu commandu.

**Návrh:** použít inkrementální UTF-8 decoder, který nevalidní sekvenci nahradí replacement character a pokračuje. Pokud je nutná přesná evidence, uchovávat raw bytes odděleně v bounded capture.

### OUT-004 — duplicita bufferů a kopírování
**Medium / Confirmed.** Stream drží collected i pending; data se převádějí do String a následně sanitizují. U velkých výstupů se násobí RAM a kopírování.

**Návrh:** jeden bounded byte accumulator + inkrementální decoder/sanitizer. Nabídnout stream-only režim bez finální kopie, pokud ji frontend nepotřebuje.

### OUT-005 — pomalý konzument blokuje command
**Medium / Confirmed.** C reader thread předává každý chunk synchronně callbacku. Pokud callback zpomalí, pipe se zaplní a command thread blokuje při zápisu stdout. Backpressure není sama o sobě chyba, ale musí mít definovanou latenci, overflow a cancel politiku.

**Návrh:** bounded queue s backpressure, nebo explicitní dropped-byte counter; nikdy nezahazovat data potichu. Chyba callbacku musí být přenesena zpět do command výsledku.

### OUT-006 — upstream callback API
**Enhancement / Confirmed existence v kontrolovaném upstream blobu; pinned dostupnost neověřena.** Upstream pm3.c obsahuje pm3_console_stream(), které používá SetOutputCallback(). ui.c callback volá pod g_print_lock; API uvádí, že callback nesmí volat pm3_* funkce. Je to vhodný základ pro stream standardních PM3 logů a může odstranit vlastní pipe/reader thread i fd redirection. Přímé printf/fprintf mimo UI callback nemusí být zachyceny.

**Návrh:** prototypovat callback cestu až po ověření pinned submodule. Callback pouze předává bounded data, nevolá PM3 API, neprovádí dlouhé I/O a zachytává panic. Přímý stdout/stderr fallback zachovat jen pokud je prokázaně potřebný.

### OUT-007 — upstream grabber je také neomezený
**Medium / Confirmed.** upstream fill_grabber() rozšiřuje g_grabbed_output po blocích MAX_PRINT_BUFFER bez tvrdého stropu. Přechod na pm3_console(capture=true) sám o sobě bounded memory nezajistí.

**Návrh:** limitovat výstup v callback vrstvě nebo doplnit upstream bounded capture kontrakt.

### OUT-008 — stderr není zachycen
**Medium / Confirmed.** PrintAndLogEx(ERR) používá stderr, bridge přesměrovává pouze stdout; část chybových hlášení se nemusí objevit v CommandOutput.output.

**Návrh:** definovat výstupní kontrakt pro stdout/log callback/stderr, případně je sloučit s explicitním zdrojem.

## 6. Input pipe

### IN-001 — blokující input write
**Medium / Confirmed.** pm3x_send_input() zapisuje celý řetězec v cyklu write/_write. Pipe je blokující; pokud konzument stdin nečte a pipe se zaplní, volání se může zablokovat. Tauri input command je synchronní a přímo volá send_input(), nikoli spawn_blocking.

**Návrh:** limitovat payload, provádět write mimo UI/runtime thread, mít timeout/cancel a stav „command čeká na interaktivní vstup“. Bez aktivního promptu input odmítnout.

### IN-002 — stale input mezi relacemi
**Medium / Probable.** g_input_write_fd se vytváří jednou a pm3x_close() jej neuzavírá ani nečistí. Nepřečtená data mohou zůstat ve stdin pipe a být spotřebována později.

**Návrh:** testovat input bez promptu, close/reopen a následující interaktivní command. Vázat input na aktivní prompt a session generation; buffer mezi relacemi explicitně resetovat.

## 7. Doporučená cílová architektura

1. **Session manager:** jeden mutex chrání veškerý stav klientského singletonu. Stavový automat closed → opening → offline/connected → degraded/lost → closing → closed.
2. **Operation lease:** command získá lease pro jednu operaci. Disconnect nejprve zabrání novým operacím, potom čeká na ukončení nebo bezpečný podporovaný cancel, až pak zavře transport.
3. **Transport health:** oddělit logical open od lokálně detekovaného stavu communication threadu. Status getter neposílá skryté pingy.
4. **Output adapter:** preferovat pm3_console_stream() po ověření pinned submodule. Callback nesmí volat PM3 API, nesmí unwindovat přes FFI a předává data do bounded bufferu.
5. **Bounded evidence:** retained text má limit; truncation/drop metadata jsou explicitní. Raw bytes, decoded text a UI chunks mají definovaný kontrakt.
6. **Input channel:** input je povolen pouze pro právě čekající prompt, omezen délkou, časem a generací session.
7. **Error model:** rozlišit transport error, command status, capture error, output truncated, callback failure a session lifecycle error.

Nepřecházet rovnou na lock-free architekturu. Pro globální upstream klient je nejbezpečnější jednoduchá serializace a jasný ownership.

## 8. Regresní testovací matice

### Rust unit / model tests
- [ ] execute() při closed session provede právě jedno offline open.
- [ ] paralelní execute() a disconnect() nemohou číst/zapisovat lifecycle mimo lock.
- [ ] paralelní connect() na stejný port je idempotentní.
- [ ] connect() na jiný port vrátí definovanou chybu.
- [ ] set_home() nemůže závodit s init/connect.
- [ ] callback panic je zachycen a nepřekročí FFI.
- [ ] invalid UTF-8 na začátku i uprostřed streamu nevede k neomezenému pending.
- [ ] hranice UTF-8 2/3/4-byte znaků přes chunky zachová správný text.
- [ ] výstup nad cap nastaví truncation metadata a nepřekročí limit.
- [ ] command status a capture status jsou nezávislé.
- [ ] slow consumer a queue overflow mají deterministickou politiku.
- [ ] input bez aktivního promptu je odmítnut.
- [ ] input při close/reopen nepřenese stale bytes.

### C bridge fault injection
- [ ] OpenProxmark() vrátí false → žádné TestProxmark, worker ani otevřený port.
- [ ] pthread_create() selže → správný error a cleanup bez join neplatného handle.
- [ ] alokace device objektu selže po port open → stop/wake/join/close.
- [ ] startup ping timeout a capabilities mismatch → kompletní teardown.
- [ ] dup2/_dup2 setup/restore failure → chyba je viditelná a stdout/stderr zůstane obnoven.
- [ ] short fread je explicitně detekován.
- [ ] opakované open/close N cyklů nezvyšuje živé thready, FD ani alokace.
- [ ] ztráta TCP peeru → communication thread přejde do dead/lost.
- [ ] status getter neodesílá nevyžádaný command.

### Output stress / sanitizer tests
- [ ] nulový, malý a velmi velký výstup; výstup nad cap.
- [ ] invalid UTF-8 a libovolné binární bajty.
- [ ] ANSI CSI/OSC a progress carriage-return rozdělené přes chunky.
- [ ] cizí thread zapisuje stdout/stderr během commandu.
- [ ] pomalý konzument, callback error a callback panic.
- [ ] ASan/LSan/UBSan na Linux host build; TSan pro izolované testy, pokud toolchain dovolí.

## 9. Platformní dopady a CI

| Platforma | Povinné ověření | Poznámky |
|---|---|---|
| Android arm64-v8a | C/Rust build, unit tests, bounded output, FFI callback, lifecycle tests | Bionic, pthread, pipe/tmpfile; následně fyzické USB/BWM testy |
| Windows x64 GNU/MinGW | build, pipe/short-write, _dup2 restore, GUI bez konzole, COM fault injection | Plugin uvádí GNU ABI, nikoli MSVC |
| Linux x64 | build, PTY/TCP loopback, fd restore, ASan/LSan a concurrency stress | Nejvhodnější pro sanitizery a TCP disconnect |
| macOS/iOS | není projektová podmínka | Nespouštět pouze pro formální coverage |

Android rizika: blokující input write, životní cyklus procesu, Bionic/POSIX rozdíly a NDK ABI. USB/BLE/BWM vyžadují fyzický test.  
Windows rizika: _dup2, _dup/_close, _pipe, _read/_write, GUI proces bez konzole a limity long/ftell.  
Linux: vhodný host pro fault injection, PTY/TCP, sanitizery a opakované FD/thread testy.  
Všechny platformy musí mít shodný session/output kontrakt; platformní rozdíly patří do izolovaných C helperů.

## 10. Doporučené pořadí oprav

**P0 — lifecycle correctness**
1. Vyhodnotit návrat OpenProxmark(); nevolat TestProxmark po neúspěšném open.
2. Opravit kontrolu pthread_create() a cleanup.
3. Zavést jediný synchronizovaný session state path.
4. Definovat opakované connect na stejný/jiný port.

**P1 — output/input safety**
5. Přidat bounded output a explicitní truncation metadata.
6. Opravit invalid UTF-8 pending buffer a zachytit callback panic.
7. Ověřit pm3_console_stream() na pinned submodule; zkontrolovat stderr a přímé printf cesty.
8. Ošetřit stdout/stderr restore.
9. Zamezit blokujícímu input write v Tauri runtime threadu a vázat input na aktivní prompt.

**P2 — observability**
10. Přidat transport health stav odvozený z lokálních signálů.
11. Měřit opakované lifecycle cykly, FD/thread/memory.
12. Sjednotit dokumentaci port None a error model.

## 11. Co není prokázáno

- Pinned dostupnost callback API je potvrzena; jeho vhodnost a přínos v hybridním prototypu ale dosud nejsou runtime ověřeny.
- Nebyl proveden běh s reálným PM5/BWM.
- Nebyl proveden runtime stress test, ASan/LSan/TSan ani měření paměti.
- P0 opravy jsou nyní připravené jako verzovaný overlay v aplikaci; jejich kompilace a runtime ověření čekají na CI a testovací běhy.
- CONC/LIFE/OUT/IN jsou pracovní ID tohoto rozboru; před implementací se mají sladit s master registrem INT nálezů.

## 12. Zdroje

- [Plugin v0.2.9 — C bridge](https://github.com/xianglin1998/tauri-plugin-proxmark3/blob/v0.2.9/shim/pm3_bridge.c)
- [Plugin v0.2.9 — Rust bridge](https://github.com/xianglin1998/tauri-plugin-proxmark3/blob/v0.2.9/src/bridge.rs)
- [Plugin v0.2.9 — Tauri commands](https://github.com/xianglin1998/tauri-plugin-proxmark3/blob/v0.2.9/src/commands.rs)
- [RRG pm3.c — audited blob](https://github.com/RfidResearchGroup/proxmark3/blob/e059ce6e344c7148245bc5e63ac6266b8e6ac200/client/src/pm3.c)
- [RRG comms.c — audited blob](https://github.com/RfidResearchGroup/proxmark3/blob/86a854f88975fe39fcbea6e852518edbb53e2d74/client/src/comms.c)
- [RRG comms.h — audited blob](https://github.com/RfidResearchGroup/proxmark3/blob/3d24240b92fd54cbecc553752e235c77df11c60a/client/src/comms.h)
- [RRG ui.c — audited blob](https://github.com/RfidResearchGroup/proxmark3/blob/3999cd63070292bb7de52dc1d39425b3ec600a2b/client/src/ui.c)
- [Plugin README / platform matrix](https://github.com/xianglin1998/tauri-plugin-proxmark3/blob/v0.2.9/README.md)


## 13. Upřesnění pinned upstream revize a rozdílu callback vs. printf (2026-12-23)

Tato sekce nahrazuje starší poznámku v sekci 1 a původní nejistotu v OUT-006. Pinned revize byla dodatečně ověřena přímo z gitlinku submodulu v pluginu v0.2.9.

### 13.1 Přesná provenance

- Plugin: `xianglin1998/tauri-plugin-proxmark3`, tag `v0.2.9`.
- Commit pluginu: `5d1d5e61d7bde163f49cf3e6b82be914f9787c3b`.
- Gitlink `proxmark3` v tomto plugin commitu ukazuje přesně na RRG commit `86a854f88975fe39fcbea6e852518edbb53e2d74`.
- V tomto pinned RRG commitu byly ověřeny `client/src/ui.h`, `client/src/ui.c`, `client/src/pm3.c`, `client/src/comms.c` a `client/src/comms.h`.

Nejde tedy pouze o API nalezené v aktuálním upstream masteru: `SetOutputCallback()` a `pm3_console_stream()` jsou přítomné také v přesné revizi RRG, kterou používá plugin v0.2.9.

### 13.2 Co je upstream output callback

Callback je běžná funkce, kterou předáme klientské knihovně. Když klient vytváří standardní výstup přes svůj tiskový/logovací systém, zavolá tuto funkci a předá jí textový blok a kontext.

Relevantní API v pinned zdroji:

- `output_cb_t`: typ ukazatele na funkci s argumenty `const char *text` a `void *ctx`.
- `SetOutputCallback(cb, ctx, prev_cb, prev_ctx)`: nastaví callback a umožní zachovat/předat předchozí callback a kontext.
- `output_cb_emit()`: předává text z logovací vrstvy do registrovaného callbacku.
- `pm3_console_stream()`: spouští příkazovou cestu s callbackovým streamováním výstupu.

Callback je volán pod `g_print_lock`. Proto:
- nesmí rekurzivně volat PM3 API ani znovu tisknout přes stejnou logovací cestu;
- nesmí provádět dlouhé blokující operace;
- musí předávat data bezpečným a omezeným způsobem;
- Rust callback nesmí dovolit, aby panic/unwind překročil hranici C ABI.

Callback je určen pro výstup, který prochází upstream logovacím systémem. Není to univerzální zachytávač všech zápisů do standardních výstupních deskriptorů.

### 13.3 Co dělá printf() a proč ho callback sám nezachytí

- `printf(...)` formátuje text a zapisuje jej přímo na standardní výstup `stdout` (deskriptor 1).
- `fprintf(stdout, ...)` zapisuje rovněž na `stdout`.
- `fprintf(stderr, ...)` zapisuje na standardní chybový výstup `stderr` (deskriptor 2).
- Tyto přímé zápisy obcházejí `SetOutputCallback()`, pokud je daná cesta výslovně nepřesměruje přes upstream logovací API.

V pinned RRG zdrojích jsou přímé výpisy `printf()/fprintf()` mimo callbackovou logovací cestu skutečně přítomné. Například některé help výpisy používají přímý stdout výstup. Samotné zapojení callbacku by proto mohlo způsobit, že část výstupu příkazů v aplikaci neuvidíme. Callback také automaticky nezachytí `stderr`.

### 13.4 Proč zkoumáme kombinaci callbacku a printf

Současný bridge používá zachytávání přesměrováním stdout do pipe a čtením pipe v reader threadu. To umí zachytit přímé `printf()` zápisy, ale samo o sobě neřeší všechny problémy: globální změnu fd 1, souběžné zápisy jiných threadů, neomezené buffery, pomalého konzumenta ani výstup na stderr.

Experimentální hybrid má ověřit, zda lze:
1. standardní PM3 logovací výstup předávat přes upstream callback;
2. přímé `printf()/fprintf(stdout,...)` výpisy nadále zachytit přes stdout pipe;
3. zachovat úplnost výstupu bez nechtěných duplicit;
4. správně definovat pořadí chunků a chování při souběžném výstupu;
5. přidat bounded buffering, explicitní overflow/truncation metadata a bezpečné obnovení stdout;
6. podle potřeby samostatně zachytit stderr, nikoli předstírat, že jej callback nebo stdout pipe automaticky pokrývá.

### 13.5 Co od prototypu očekáváme — a co netvrdíme

Prototyp vzniká proto, abychom ověřili úplnost, pořadí, bezpečnost a náklady obou cest. Není předem rozhodnuto, že hybrid je čistší, rychlejší nebo paměťově úspornější. Callback běží pod print lockem a jeho zápis do plné pipe by mohl blokovat logovací cestu; návrh proto musí otestovat bounded neblokující předání nebo jinou bezpečnou strategii.

Porovnáme jej se současným pipe capture na stejných testovacích výstupech:
- shoda obsahu včetně help výpisů a přímých stdout zápisů;
- chybějící a duplicitní řádky;
- relativní pořadí logovacích a přímých výpisů;
- chování stderr;
- maximální paměť, throughput a latence;
- chování při pomalém konzumentovi, overflow a chybě callbacku.

**Rozhodovací pravidlo:** hybrid přijmout pouze při prokazatelném zlepšení bez ztráty výstupu a bez nového deadlock/race rizika. Pokud nepřinese měřitelný přínos, zachováme současnou architekturu a bezpečně ji opravíme — zejména limity, chybové stavy a obnovu deskriptorů.

### 13.6 Aktualizovaný stav OUT-006

**Pinned API confirmed.** Původní tvrzení „pinned dostupnost neověřena“ již neplatí. Callback API existuje v přesném submodule commitu `86a854f88975fe39fcbea6e852518edbb53e2d74`. Zůstává otevřené implementační ověření prototypu, test úplnosti výstupu a rozhodnutí, zda hybrid skutečně přináší výhodu. Žádná implementace callback hybridu zatím není součástí tohoto dokumentačního commitu.


## 14. P0 lifecycle — ověřená implementační základna (2026-12-23)

Tato sekce odděluje staticky potvrzené chyby od dosud neprovedených oprav.

### 14.1 Přesné zdrojové soubory

- Plugin `shim/pm3_bridge.c`: blob `2350cd17b82110d8cef47e4db9ef11610c0da928`.
- Plugin `src/bridge.rs`: blob `602ef96e2673217b5d56a9659de8fa14bceae7b2`.
- Pinned upstream `client/src/comms.c`: blob `88e8b748b7217a0aa4c85f852c61e079a368f6a9` v RRG commit `86a854f88975fe39fcbea6e852518edbb53e2d74`.
- Plugin crate je do aplikace extrahován skripty `scripts/setup-plugin.sh` a `scripts/setup-plugin.ps1`; `src-tauri/Cargo.toml` odkazuje na lokální cestu `../_temp/plugin-crate/tauri-plugin-proxmark3-0.2.9`.

### 14.2 Reprodukovatelný patch overlay — implementován, CI čeká

Overlay je uložen v aplikaci a upravuje pouze rozbalenou kopii plugin crate v `_temp`; upstream repozitáře ani jejich tagy se nemění.

- Plugin crate `tauri-plugin-proxmark3-0.2.9.crate` je ověřován SHA-256 `458d3a9fa93b87a35ddaedbdafce75af26f271963dce542bfcfe1ee9fbad50d8`.
- `scripts/setup-plugin.sh` a `scripts/setup-plugin.ps1` nyní vždy ověří archiv, znovu jej čistě rozbalí a zavolají `scripts/patch-proxmark-plugin.mjs`. Nedůvěřují existujícímu `_temp` adresáři.
- Patcher kontroluje Git blob SHA-1 pěti přesných originálních souborů: C bridge `2350cd17b82110d8cef47e4db9ef11610c0da928`, Rust bridge `602ef96e2673217b5d56a9659de8fa14bceae7b2`, pinned RRG `comms.c` `88e8b748b7217a0aa4c85f852c61e079a368f6a9`, `comms.h` `3d24240b92fd54cbecc553752e235c77df11c60a` a `proxmark3.c` `81584432d69a85d0ba2e11edaf26933641f091c2`.
- Při jiné revizi nebo neočekávaném obsahu build skončí chybou; opakované spuštění nad overlay verzí ověřuje přítomnost všech markerů a klíčových invariantů.
- `build.yml` spouští `node --test scripts/patch-proxmark-plugin.test.mjs`; následné Android, Windows GNU/MinGW a Linux buildy kompilují skutečně patchovaný crate.

Základní overlay byl ověřen pro commit `638d9600395ffe66ddd8f8a07d53cb747f2cc830`: transformační testy patcheru 5/5, Command Center / engine tests, Android universal, Windows x64 GNU/MinGW, Linux x64 a macOS ARM64 skončily úspěšně; iOS unsigned zůstalo queued a není podmínkou projektu. Rozšíření o třetí reconnect worker je navazující připravená sada, která ještě není součástí tohoto CI. Fault-injection skutečných chyb pthread/UART, runtime stress a fyzické PM5/BWM ověření zůstávají otevřené.

### 14.3 P0 opravy, které je nutné implementovat

1. V `pm3x_open()` vyhodnotit bool návrat `OpenProxmark()`; po false nevolat `TestProxmark()` a vrátit konkrétní chybu.
2. V pinned `OpenProxmark()` alokovat `pm3_device_t` před spuštěním communication threadu, kontrolovat návrat `pthread_create()` a při chybě bezpečně vrátit `g_conn.run=false`, zavřít UART a uvolnit pouze nově alokovaný device state. Stejnou chybu prověřit v `OpenProxmarkSilent()`.
3. V Rust bridge přesunout kontrolu `pm3x_is_open()` a případné offline open pod jediný `PM3_LOCK`; současné `execute()` a `execute_stream()` čtou stav před lockem a následně samostatně volají `connect()`.
4. V C bridge odmítnout opakované otevření jiného portu. Stejný port může být idempotentní; jiný port musí vrátit explicitní chybu a nesmí předstírat úspěch.
5. Přidat fault-injection/regresní testy pro neúspěšné open, selhání thread creation, selhání alokace, duplicitní open, port mismatch a souběh execute/disconnect.

**Implementační stav overlay:** základní sada obsahuje (1) kontrolu bool návratu `OpenProxmark()`, (2) alokaci device objektu před startem threadu a kontrolu `pthread_create()` v `OpenProxmark()` i `OpenProxmarkSilent()`, (3) rollback UART/thread/device při chybě startu, (4) kontrolu session stavu a offline auto-open uvnitř `PM3_LOCK` v `execute()`/`execute_stream()` a serializaci `set_home()`, (5) explicitní odmítnutí jiného portu při otevřené relaci. Navazující připravená sada přidává (6) kontrolu `pthread_attr_init()`, `pthread_attr_setdetachstate()` a `pthread_create()` v `StartReconnectProxmark()`, detached worker bez globálního joinable handle, změnu návratu API na `bool` a explicitní chybovou větev v `check_comm()`. Základní sada prošla CI pro commit `638d960`; navazující reconnect rozšíření zatím není commitnuté ani CI ověřené. Node testy ověřují transformace a fail-closed chování patcheru, nikoli fault injection skutečného C threadu či UART. Fyzické PM5/BWM ověření zůstává samostatným omezením.


### 14.4 Dodatečný nález — reconnect worker thread

**Pinned source:** RRG `client/src/comms.c` na commitu `86a854f88975fe39fcbea6e852518edbb53e2d74`.

- `StartReconnectProxmark()` na řádcích 449–451 volá `pthread_create(&reconnect_thread, NULL, &uart_reconnect, &g_conn)` bez kontroly návratové hodnoty.
- Caller `check_comm()` v `client/src/proxmark3.c` (řádky 373–387) nejprve vyhodnotí mrtvý komunikační thread a `g_session.pm3_present`, zavolá `CloseProxmark()` a poté spustí reconnect worker. `CloseProxmark()` nastaví `g_session.pm3_present = false`; reconnect worker ji nastaví zpět až při úspěšném `OpenProxmarkSilent()`.
- Pokud `pthread_create()` selže, worker vůbec neběží, `reconnect_ok` nedostane úspěšný stav a automatická reconnect cesta nemá další pokus: podmínka v `check_comm()` pro opakované spuštění vyžaduje `g_session.pm3_present`, které zůstalo false. Z pohledu operátora tak může automatické obnovení zůstat viset v offline stavu; ruční `hw connect` je oddělená cesta.
- `reconnect_thread` je v pinned stromu deklarován a zapisován pouze v `comms.c`; nebyl nalezen `pthread_join(reconnect_thread)` ani `pthread_detach(reconnect_thread)`. Thread vytvořený standardním `pthread_create()` je joinable; po opakovaných úspěšných reconnect cyklech proto hrozí kumulace nevyzvednutých thread resources.

**Klasifikace:** Medium / Confirmed na úrovni zdrojového kódu. Nejde o jednu ze dvou startovacích cest, které overlay již patchuje; jde o třetí samostatný `pthread_create()`.

**Implementační rozhodnutí:** nález byl převeden do připraveného overlay jako koordinovaná změna tří souborů. `StartReconnectProxmark()` nyní vrací `bool`, používá detached `pthread_attr_t`, kontroluje `pthread_attr_init()`, `pthread_attr_setdetachstate()` i `pthread_create()`, a odstraní se nevyužívaný globální joinable handle. `comms.h` deklaruje nový návratový kontrakt a caller v `proxmark3.c` při selhání vypíše explicitní chybu a nenastaví reconnect prompt jako aktivní. Patcher nově hash-guarduje i `comms.h` a `proxmark3.c`.

Tím je staticky ošetřeno tiché selhání startu a joinable thread resource leak. Zůstává otevřené runtime fault-injection pro selhání inicializace atributů / `pthread_create()`, opakované reconnect cykly a souběh automatického reconnectu s ručním `hw connect`. Detached worker stále běží ve své reconnect smyčce, dokud se zařízení nevrátí nebo proces neskončí; cancel/stop kontrakt není tímto patchem vyřešen. Testy patcheru ověřují pouze transformaci zdroje, nikoli skutečné selhání pthread API.
---

## 15. Dodatečný nález — závod automatického reconnectu a ručního připojení (2026-12-23)

**Stav:** zdrojově potvrzený problém; oprava zatím neimplementována. Brání uzavření bodu 4 miniplánu.

### 15.1 Důkaz

- Pinned RRG proxmark3.c, blob 81584432d69a85d0ba2e11edaf26933641f091c2: check_comm() zavolá CloseProxmark() a poté StartReconnectProxmark().
- Pinned RRG comms.c, blob 88e8b748b7217a0aa4c85f852c61e079a368f6a9: uart_reconnect() opakuje OpenProxmarkSilent(), následně TestProxmark() a případně CloseProxmark().
- Pinned RRG cmdhw.c, blob c3fb6c24a4af7d77eb392b736c50a32acdb7154a: CmdConnect() při pm3_present == false přeskočí CloseProxmark() a přímo volá OpenProxmark().

### 15.2 Dopad

Reconnect worker a ruční hw connect používají stejné globální prostředky: sp, g_conn, communication_thread, g_session.current_device a příznaky session. Po automatickém odpojení může reconnect worker stále opakovat open pokusy, zatímco pm3_present je false. Operátor může v tomto stavu spustit hw connect; CmdConnect() nepozná aktivní reconnect worker a otevře port souběžně.

PTHREAD_CREATE_DETACHED řeší joinable resource leak, ale neumožňuje worker zastavit ani počkat na uvolnění globálního transportního stavu. Závod proto zůstává.

### 15.3 Požadovaná oprava

Preferovaná varianta je řízený lifecycle reconnect workeru: ponechat joinable handle; přidat atomický cancellation flag; doplnit StopReconnectProxmark(), která požádá worker o ukončení a provede pthread_join(); v CmdConnect() nejprve zastavit a joinovat worker a teprve poté otevřít ruční spojení; po automatickém reconnectu worker rovněž reapnout; zabránit spuštění druhého workeru, dokud předchozí není joinován. Cancellation se musí kontrolovat mezi retry pokusy a nesmí se zavírat UART z druhého vlákna, dokud jej worker používá.

### 15.4 Povinné testy

- Selhání pthread_create() → explicitní chyba a konzistentní offline stav.
- Cancellation mezi retry pokusy → worker se ukončí a join proběhne.
- Ruční hw connect během čekání, OpenProxmarkSilent() i TestProxmark() → žádný souběžný přístup ke globálnímu UART/session stavu.
- Automatický reconnect uspěje → prompt se obnoví a worker se reapne.
- Opakované start/stop cykly → žádný souběžný worker ani kumulace joinable resources.
- Skutečné injektování chyb pthread_attr_init(), pthread_attr_setdetachstate() a pthread_create(); textové Node testy patcheru nejsou fault injection.

**Rozhodnutí:** neprovádět další izolovanou úpravu StartReconnectProxmark(). Koordinovaně upravit comms.c, comms.h, proxmark3.c a cmdhw.c. Přednost má řízené zastavení a join před detached workerem, protože aplikace musí podporovat ruční připojení během reconnectu.

## 16. Stav miniplánu 6C po commitu 75b0f65 (aktualizace 2026-12-23)

| Bod | Stav | Důkaz / zbývající práce |
|---|---|---|
| 1. CI baseline a opravy | Hotovo pro povinné cíle | Pro HEAD 75b0f652e63d5de843c5723fefb10cc1f0dd9a54: engine tests, Android universal, Windows x64, Linux x64 a RFID protocol primitives success. Volitelné macOS ARM64 a iOS unsigned mohou zůstat queued. |
| 2. Upstream provenance / callback audit | Hotovo | Přesná provenance pluginu a pinned RRG revize; callback vs. přímé stdout/stderr cesty v sekci 13. |
| 3. P0 lifecycle / návratové hodnoty / synchronizace | Částečně implementováno; runtime otevřeno | Commit c2f0fe6 kontroluje dvě komunikační thread-start cesty a Rust session lock; reconnect worker startup je v overlay kontrolován, ale detach lifecycle neřeší souběh s ručním connectem. |
| 4. Fault injection a regresní testy | Rozpracováno | Stávající Node testy ověřují patch transformace, nikoli skutečné POSIX fault injection. Přidat C test seam/harness a scénáře v sekci 15.4. |
| 5. Bounded output, UTF-8, callback prototyp | Nezahájeno | Omezit retained output a pending, explicitní truncation; otestovat invalid UTF-8. Callback/hybrid přijmout jen po srovnávacím měření s pipe capture. |
| 6. Interaktivní input a diagnostika | Nezahájeno | Prompt/session-scoped input, délkový limit, blokující write, stale bytes, samostatný error stav a bezpečné diagnostické stavy. |
| 7. Android arm64, Windows x64 GNU/MinGW, Linux x64 | CI build hotov | Všechny tři povinné buildy success; chybí runtime/fyzické testy a fault injection podle platformní matice. |
| 8. Integrace a vyhodnocení | Čeká | Po dokončení bodů 4–7 aktualizovat plán, důkazy a omezení; chybějící HW testy neoznačovat jako PASS. |

**Omezení:** fyzický PM5/BWM, BLE/SPP/TCP reálné relace, USB reconnect a RF transakce nebyly tímto CI ověřeny. Zůstanou explicitně čekající na zařízení; absence těchto testů neblokuje softwarové CI, ale blokuje tvrzení o fyzické validaci.


## 17. Návrhová kontrola řízeného reconnect lifecycle (2026-12-23)

**Stav:** návrh zpřesněn; implementace nebyla aplikována. Patcher zůstal beze změny, protože transformace reconnect bloku neprošla bezpečnou kontrolou přesného upstream anchoru. Nebyl vytvořen commit s částečnou nebo neověřenou opravou.

### 17.1 Požadovaný kontrakt

- `StartReconnectProxmark()` vrací `bool`; při již aktivním workeru nesmí vytvořit druhé vlákno.
- Worker je joinable a jeho handle i stav jsou vlastněny jedním lifecycle koordinátorem.
- Cancellation je atomická a kontroluje se před každým dalším retry pokusem.
- `StopReconnectProxmark()` nastaví cancellation a provede join. Teprve úspěšný join dovoluje ruční cestě otevřít, zavřít nebo jinak měnit transport.
- Po úspěšném automatickém reconnectu musí hlavní vlákno worker reapnout před dalším lifecycle přechodem.
- `CmdConnect()` musí provést stop/join i v offline stavu, protože právě tehdy je současný upstream guard `if (g_session.pm3_present)` přeskočen.
- Chyba joinu je fail-closed: ruční open se nesmí provést.

### 17.2 Důležitá omezení cancellation

Cancellation flag sám o sobě nepřeruší právě probíhající `OpenProxmarkSilent()` nebo `TestProxmark()`. Ruční `hw connect` proto může čekat na dokončení aktuálního pokusu; nesmí však souběžně manipulovat se sdíleným `sp`, `g_conn` nebo `g_session`. Nesmí se zavádět druhé vlákno, které by během joinu zavíralo UART pod workerem.

Před implementací je nutné ověřit, zda všechny cesty `OpenProxmarkSilent()`, `TestProxmark()` a `CloseProxmark()` mají konečný timeout a zda join nemůže čekat neomezeně. Pokud ne, je nutné nejprve doplnit omezené timeouty nebo bezpečný cancellation point na úrovni transportu; nesmí se použít nebezpečné `pthread_cancel()`.

### 17.3 Testovací seam a regresní matice

Fault injection musí být skutečná, nikoli pouze textové hledání ve výsledném patchi. Navržené rozhraní testovací vrstvy má injektovat wrappery pro:
- `pthread_create` (chyba vytvoření a úspěšný start),
- `OpenProxmarkSilent` (opakovaný neúspěch, dlouhý pokus, úspěch),
- `TestProxmark` (úspěch/chyba),
- `CloseProxmark` (ověření, že jej worker volá jen ve vlastnictví svého pokusu),
- `pthread_join` (úspěch a chybový návrat).

Minimální regresní scénáře:
1. Start workeru selže → explicitní chyba, offline stav, žádný handle označený jako aktivní.
2. Dva souběžné požadavky na start → právě jeden worker.
3. Stop mezi retry pokusy → worker skončí a join proběhne.
4. Stop během blokujícího open/test → žádný konkurenční open; join čeká pouze po definovanou horní mez.
5. Ruční connect během reconnectu → nejprve stop/join, až potom jediný nový open.
6. Auto reconnect uspěje → prompt se obnoví a dokončený worker je joinován právě jednou.
7. Opakované start/stop → žádný souběžný worker ani nevyzvednuté joinable resources.
8. Join selže → fail-closed; žádný nový open a stav workeru se nesmí falešně označit jako uvolněný.

### 17.4 Další krok

Implementaci rozdělit na malé změny: nejprve seam a testy lifecycle koordinátoru, potom overlay změny `comms.c/.h`, následně caller `proxmark3.c` a nakonec `cmdhw.c`. Patcher musí hash-guardovat všechny čtyři upstream soubory a jeho testy musí ověřit i idempotenci a odmítnutí driftu. Až poté spustit Android, Windows x64 a Linux x64 CI. Fyzický PM5/BWM test zůstává samostatný důkaz, nikoli náhrada fault injection.

## 18. Ověřená cesta kooperativního cancel signálu (2026-12-31)

### 18.1 Upstream fakta na připnutém RRG SHA `86a854f88975fe39fcbea6e852518edbb53e2d74`

- `client/src/util.h` deklaruje `kbd_set_hook(bool (*hook)(void))`; `client/src/util.c` ukládá hook a `kbd_enter_pressed()` jej volá před čtením stdin. Pokud hook vrátí true, funkce vrátí true.
- `kbd_enter_pressed()` při čtení stdin rozpoznává pouze `\n` a `\r` jako Enter; bajt `0x03` (Ctrl-C) není rozpoznán jako přerušení.
- Upstream příkazové smyčky po `kbd_enter_pressed()` volají `SendCommandNG(CMD_BREAK_LOOP, NULL, 0)`. Jde o klientem podporovanou cestu k přerušení příkazů, které tuto polling funkci používají.
- Plugin `pm3x_send_input()` pouze zapisuje do stdin pipe. Není to přímé API `CMD_BREAK_LOOP`; write může čekat na místo v pipe a jeho data mohou být interpretována jako interaktivní odpověď.
- Aktuální frontend má dvě cesty: `nativePullStream.ts` posílá `0x03`, zatímco `nativeCommandInterrupt.ts`, `MacrosView.vue` a `TerminalView.vue` posílají Enter. Enter sice upstream rozpozná, ale může být nebezpečný pro interaktivní prompt; `0x03` samotný cancel nevyvolá.

### 18.2 Bezpečný implementační návrh

1. V C bridge instalovat vlastní `kbd_set_hook()` callback po `pm3_init()`. Callback pouze atomicky spotřebuje cancel flag; `CMD_BREAK_LOOP` stále odešle původní upstream command loop na svém vlastním vlákně.
2. Exponovat `request_cancel(stream_id)` Tauri command. Ověřit, že stream existuje a producent ještě běží; pouze nastavit atomický flag. Nezískávat `PM3_LOCK`, který vlastní běžící command thread.
3. Před startem streamu vymazat cancel/observed flag; po návratu příkazu vrátit `cancel_requested` a `cancel_observed` ve stream read response. `cancel_observed` znamená, že upstream polling hook požadavek skutečně spotřeboval; neprohlašovat jej za potvrzení firmware.
4. `nativePullStream` má při AbortSignal zavolat `request_cancel`, nadále drainovat výstup a rozlišit requested / observed / completed / not-observed. Pokud příkaz hook nepolluje, neprohlašovat jej za přerušený.
5. Přidat ochranu do `SendCommandNG`: pokud je communication thread dead, nepřidávat nový TX buffer ani neposílat `CMD_BREAK_LOOP`. Kontrolu zopakovat pod `txBufferMutex`, aby se zmenšilo závodní okno.
6. Odstranit Enter/0x03 jako cancel transport z UI; ponechat `send_input` výhradně pro skutečný interaktivní stdin. Ctrl-C a makro stop mají volat AbortSignal → `request_cancel`.

### 18.3 Testy a omezení

- Patcher musí hash-guardovat `shim/pm3_bridge.c`, `src/bridge.rs`, `src/commands.rs`, `src/lib.rs` a upstream `proxmark3/client/src/comms.c`; musí odmítnout drift a zůstat idempotentní.
- Node regresní testy pokryjí request idempotenci, neaktivní/ukončený stream, observed vs. not-observed, timeout drain a cleanup.
- Build CI Android arm64, Windows x64 GNU/MinGW a Linux x64 musí kompilovat nový C/Rust overlay. C hook runtime/fault injection test je samostatný důkaz; textový patcher test jej nenahrazuje.
- Hook přeruší pouze upstream command loops, které volají `kbd_enter_pressed()`. U nepodporovaného příkazu zůstává stav `requested/not-observed`; aplikace nesmí tvrdit, že firmware příkaz skutečně přerušila.
- Ztráta transportu je oddělený stav: žádný break packet se nesmí enqueueovat po smrti communication thread. Je nutné ověřit všechny upstream polling smyčky a jejich ukončení po dead-thread signal; zvláštní pozornost vyžaduje `CmdListenReaderField`, který po timeoutu znovu vstupuje do smyčky.

**Auditní závěr:** současný `0x03` interrupt není upstream-supported cancel. Nejbezpečnější ověřená cesta je upstream `kbd_set_hook()` + atomický request flag; implementace ještě nebyla provedena a nesmí být označena jako hotová.


## 19. Implementace 4.1 — token-bound cooperative cancel

### 19.1 Native hook a token state

Pinned plugin tauri-plugin-proxmark3 v0.2.9 dostává minimální overlay; zdrojový Proxmark3 klient je připnut na RRG SHA 86a854f88975fe39fcbea6e852518edbb53e2d74.

- pm3x_ensure_init() registruje kbd_set_hook(pm3x_cancel_hook) až po pm3_init(); pm3x_close() hook odstraní.
- C bridge drží atomický 64bit state: horních 60 bitů je monotónní stream generation token, dolní bity jsou active/requested/pending/observed.
- Rust execute_stream_pull() nejprve pod PM3_LOCK připraví token, až poté oznámí on_started. Cancel tak nemůže předběhnout armování nativního příkazu.
- Tauri request_cancel(stream_id) ověří, že stream stále existuje a jeho producer ještě neskončil. C request je lock-free a nečeká na PM3_LOCK; starý token nemůže zasáhnout nový stream.
- kbd_enter_pressed() nejprve volá hook. Hook atomicky spotřebuje pending request, nastaví observed a vrátí true; podporovaná upstream smyčka pak vykoná svůj běžný break path.
- observed znamená pouze „nativní klientská smyčka hook přečetla“. Neznamená potvrzení firmware, RF zařízení ani úspěšné odeslání CMD_BREAK_LOOP.
- Když command polling smyčka hook nevolá, frontend obdrží PULL_STREAM_CANCEL_NOT_OBSERVED; příkaz se nesmí označit za skutečně přerušený a může pokračovat do přirozeného dokončení.
- SendCommandNG() kontroluje IsCommunicationThreadDead() pod txBufferMutex před čekáním i znovu po čekání, ještě před naplněním TX bufferu. Po dead-thread stavu se CMD_BREAK_LOOP ani jiný NG paket nezařadí do mrtvého dispatcheru.
- Pokud frontend po limitu drainu zavře stream, Tauri označí close jako deferred; registry/token zůstane dostupný až do návratu nativního produceru a následně se uklidí.

### 19.2 Frontend a interaktivní stdin

- Macro Stop, Terminal Ctrl+C a Reader Simulation Stop abortují příslušný AbortController; native pull coordinator volá plugin:proxmark3|request_cancel.
- 0x03 ani Enter se již nepoužívají jako obecný cancel signál.
- send_input() zůstává dostupný pro skutečné interaktivní prompt odpovědi (Enter, Tab, Escape); jeho stávající input-pipe omezení IN-001/IN-002 zůstávají samostatným bodem auditu.
- PULL_STREAM_CANCEL_NOT_OBSERVED se ukládá do chybového výsledku a UI jej nesmí zaměnit za potvrzené ukončení.

### 19.3 Upstream polling scope a limity

Na připnutém client/src/util.c Linux i Windows implementace kbd_enter_pressed() nejprve volají s_kbd_hook. Ve zdrojovém client/src/cmdlf.c jsou například LF smyčky, které tuto funkci pravidelně volají. Cancel je proto kooperativní, nikoli násilný.

Auditní název CmdListenReaderField nebyl nalezen jako symbol v pinned RRG zdrojovém stromu; konkrétní funkci je nutné identifikovat podle skutečného příkazu a nesmí se předpokládat, že existuje. Každý command, který kbd_enter_pressed() nevolá, může skončit pouze přirozeně nebo chybou transportu; frontend obdrží not-observed stav.

### 19.4 Testovací důkazy a otevřené gates

- Patcher ověřuje přesné blob SHA pluginu v0.2.9, přidává deklarace do C headeru, C hook, Rust bridge, Tauri command/registration a dead-transport guard.
- Patcher testy kontrolují generation token, armování před start acknowledgement, deferred cleanup a fail-closed TX guard.
- Frontend regresní testy kontrolují, že Ctrl+C/Stop neodesílá stdin data a že not-observed stav je explicitní.
- CI evidence: Build run 53060081951 na SHA a077cdc5d99dad2f7c5c62ccb07e5d865b1cd135 je GREEN; Android/universal, Windows/Linux x64, Rust, TypeScript, Command Center/BLE/transport, RFID a required checks prošly. CodeQL 53060081978, Workflow Security 53060081936, Security Analysis 53060081911 a OpenSSF Scorecard 53060077186 jsou GREEN. Android log potvrzuje CDP override 2 MiB (overrideActive=true), skutečný WebView quota test a force-stop recovery mezi PID 4952 → 5079.
- 4.1 je uzavřen. 4.2 disconnect/reconnect a plná session lifecycle synchronizace nejsou součástí tohoto overlay a zůstávají samostatným dalším bodem.
