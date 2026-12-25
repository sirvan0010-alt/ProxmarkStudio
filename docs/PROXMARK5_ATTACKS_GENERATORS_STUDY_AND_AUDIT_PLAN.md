# Proxmark5 / Iceman — studijní plán útoků, generátorů a technický audit

**Aktuální stav k 2026-12-22:** fáze 0–5 staticky uzavřeny. Fáze 5 má dokončený audit nativního pluginu a transportů; runtime/hardwarová validace PM5/BWM zůstává otevřená. Fáze 6 navazuje opravami a dynamickou validací.  
**Cílový repozitář:** `sirvan0010-alt/ProxmarkStudio`  
**Pracovní větev:** `feature/wireless-workbench`  
**Pull request:** [#4](https://github.com/sirvan0010-alt/ProxmarkStudio/pull/4), Draft  
**Výchozí auditovaný HEAD při založení plánu:** `f2e590088a177416245d636f6fe32c983c6bfa1d`  
**Upstream:** [RfidResearchGroup/proxmark3](https://github.com/RfidResearchGroup/proxmark3) — konkrétní commit se musí zaznamenat u každé jednotlivé analýzy.

## 1. Účel

Vytvořit v repozitáři dlouhodobou „studijní školu“ nativních funkcí Proxmark3/Iceman používaných s Proxmark5. Postupně zmapovat a odborně vysvětlit všechny relevantní útoky, kontroly, generátory, analyzátory a související podpůrný kód. Každou funkci sledovat od registrace příkazu přes klientskou implementaci až po firmware, paketový protokol, závislosti a testy.

Nejde pouze o seznam příkazů. Cílem je zjistit:
- co přesně daná funkce dělá a jaké části systému používá;
- které soubory, funkce a přesné řádky tvoří její implementaci;
- kde se provádí práce v klientovi a kde ve firmwaru Proxmark5;
- jaké vstupy, výstupy, stavy a chybové větve existují;
- zda je implementace správná, stabilní, přenositelná a dostatečně testovaná;
- zda jsou v kódu chyby, neúplnosti, nejasné předpoklady nebo zbytečné režie;
- jak lze zlepšit kvalitu, robustnost, diagnostiku, udržovatelnost a měřitelný výkon.

Výsledky musí být reprodukovatelné a průběžně ukládané v tomto repozitáři. Rozsah analýzy se nesmí odvozovat pouze z názvů příkazů v katalogu: rozhodující je skutečný zdrojový kód a registrace příkazů v konkrétní revizi upstreamu.

## 2. Rozsah a priority

### 2.1 Hlavní předmět studia

Zahrnout všechny relevantní funkce dostupné v nativním klientovi a firmwaru, nikoli pouze MIFARE Classic. Inventura musí pokrýt:
- útokové a autentizační výzkumné funkce;
- kontroly známých/slabých klíčů a diagnostické testy;
- generátory, mutátory, fuzzery, brute-force a kandidátní generátory;
- analyzátory nonce, parity, NACK, trace, rámců a protokolových odpovědí;
- offline výpočetní části a jejich závislosti;
- pomocné skripty, Lua, slovníky, tabulky, testovací vektory a datové soubory;
- klientské orchestrace, firmware handlery, packet structures a transportní rozhraní.

První konkrétní skupina pro podrobnou analýzu je MIFARE Classic: `autopwn`, `chk`, `fchk`, `darkside`, `nested`, `hardnested`, `staticnested`, `sen`, `brute`, `nack` a související offline nástroje. Tento seznam je počáteční bod, nikoli konečný rozsah.

Následně inventarizovat další protokolové rodiny a příkazy podle aktuálního upstream katalogu a zdrojového stromu. Žádná rodina se nesmí prohlásit za kompletně zkontrolovanou jen podle dokumentace.

### 2.2 Generátory

Samostatně projít všechny generátory v projektu:
- šest původních strategií Research Engine: `BitFlip`, `NibbleByteMutation`, `IncrementalDecremental`, `PatternBased`, `ChecksumBrute`, `ManufacturerPrefix`;
- generátory dat, kandidátů, sekvencí, klíčových tabulek, testovacích vektorů a fuzzovacích vstupů v upstream klientovi;
- generátory a mutátory v pomocných skriptech a knihovnách.

U každého určit, zda generuje syntetická testovací data, obecné kandidáty, protokolově strukturovaná data nebo jiný typ výstupu. Nesmí se zaměňovat syntetický testovací generátor s validátorem protokolové správnosti. Názvy typu „checksum“ nebo „manufacturer“ samy o sobě nedokazují, že výstup odpovídá skutečnému protokolu či přidělovacím pravidlům.

### 2.3 Praktické priority projektu

1. Proxmark5 s BWM a bezdrátovým připojením.
2. Embedded nativní klient používaný aplikací ProxmarkStudio.
3. Android jako důležitá cílová platforma pro mobilní použití; Windows/Linux jako podpůrné prostředí pro vývoj a ověření.
4. Zdrojová kompatibilita s aktuálním upstream Icemanem.
5. Přesná dokumentace a reprodukovatelné testy.

### 2.4 Co není prioritou

- Samostatné hluboké studium Crypto1 není hlavní cíl. Crypto1 vysvětlit jen v rozsahu nezbytném k pochopení konkrétního algoritmu, datového toku nebo chyby.
- Vývoj, ladění a udržování macOS aplikace/buildů není projektový cíl. macOS buildy se nemají znovu spouštět pouze kvůli formálnímu pokrytí platformy.
- Neprovádět obecné multiplatformní rozšiřování, které nepřináší užitek pro Proxmark5/BWM, Android, Windows/Linux nebo nativní klient.

## 3. Jednotná karta každé funkce

Každá funkce dostane vlastní záznam v dokumentaci. Záznam musí obsahovat následující položky.

### A. Identifikace a zdroje
- název funkce a přesná syntaxe příkazu;
- protokolová rodina a účel;
- upstream repozitář, branch/tag a přesný commit SHA;
- soubory, symboly/funkce a přesné rozsahy řádků;
- místo registrace příkazu a cesta volání;
- SHA nebo hash kontrolovaných souborů, pokud je dostupný.

### B. Vysvětlení implementace
- srozumitelný popis funkce a odborných pojmů;
- vstupy, výstupy, stavové proměnné a vedlejší účinky;
- posloupnost volání mezi klientem, knihovnami, firmwarem a hardwarem;
- příslušné packet ID, datové struktury a limity přenosu;
- co je offline výpočet a co vyžaduje komunikaci s hardwarem;
- ukládání souborů, historie, logů a diagnostických informací.

### C. Audit správnosti a robustnosti
- validace vstupů, délek, rozsahů a formátů;
- práce s buffery, pamětí, indexy, celočíselnými přetečeními a limity;
- chybové návraty, timeouty, přerušení, retry a odpojení zařízení;
- konzistence stavů klienta a firmwaru;
- správné uvolnění zdrojů a bezpečné ukončení operace;
- determinismus, reprodukovatelnost a korektní zpracování neúplných dat;
- kompatibilita mezi verzemi klienta, firmwaru, transportu a platformy;
- srozumitelnost výstupu a diagnostika neúspěšných stavů.

### D. Testy a důkazy
- existující unit/integration/golden testy;
- chybějící hraniční a regresní případy;
- syntetické fixtures a laboratorní testovací data;
- reprodukční kroky pro potvrzenou chybu;
- přesný výsledek CI a commit, na kterém byl test proveden;
- oddělení ověřených faktů, odhadů a hypotéz.

### E. Efektivnost a kvalita
Měřit a vyhodnocovat zejména:
- dobu běhu jednotlivých fází;
- spotřebu RAM a velikost pracovních dat;
- CPU zátěž a využití dostupných optimalizací;
- režii transportu, buffering a zpracování výstupu;
- počet zbytečných alokací, kopií a opakovaných výpočtů;
- odezvu UI, možnost přerušení a chování při dlouhých úlohách;
- stabilitu při opakovaném běhu a při přerušení.

Výkonnostní tvrzení musí být podložena měřením na uvedeném zařízení a uvedené verzi. Odhad se nesmí prezentovat jako naměřený výsledek.

### F. Závěr a opravy
- seznam nálezů se závažností a jistotou;
- přesné místo problému;
- navržená oprava a možné vedlejší dopady;
- test, který opravu prokáže;
- stav: `not-started`, `in-progress`, `reviewed`, `fix-proposed`, `fixed`, `verified` nebo `deferred`.

## 4. Klasifikace nálezů

Závažnost:
- **Critical** — pád, poškození dat, nekontrolované chování nebo zásadní porušení správnosti.
- **High** — významná chyba funkce, ztráta výsledků, nekorektní stav zařízení nebo závažná nestabilita.
- **Medium** — chybná hraniční situace, neúplná validace, výrazná režie nebo nedostatečná diagnostika.
- **Low** — menší nekonzistence, dokumentace, čitelnost nebo drobná neefektivita.
- **Enhancement** — měřitelně přínosné zlepšení bez potvrzené vady.

Jistota:
- **Confirmed** — reprodukováno nebo jednoznačně prokázáno zdrojovým kódem/testem.
- **Probable** — silné indicie, ale chybí reprodukce nebo úplný důkaz.
- **Hypothesis** — návrh k ověření, nikoliv tvrzení o chybě.

Každý nález musí mít důkaz, nikoliv pouze obecný komentář typu „kód by šel optimalizovat“.

## 5. Pořadí práce

### Fáze 0 — Stabilizace zdrojů
- [ ] Zjistit aktuální HEAD naší větve a stav PR #4.
- [ ] Zaznamenat přesný commit upstream Iceman.
- [ ] Ověřit přesnou verzi a commit `tauri-plugin-proxmark3` skutečně zabudovaný v aplikaci.
- [ ] Zjistit, zda je klient přibalený do Android buildu shodný s desktopovým klientem.
- [ ] Založit manifest zdrojů s cestami, hashi, počty řádků a datem kontroly.
- [ ] Oddělit upstream zdroj, lokální fork a kód aplikace.

### Fáze 1 — Kompletní inventura nativních funkcí
- [ ] Projít `doc/commands.md` a ověřit každou relevantní položku proti registraci v klientském zdrojovém kódu.
- [ ] Prohledat `client/src`, `client/deps`, `armsrc`, `include`, `tools`, `lua`, skripty a testy.
- [ ] Identifikovat všechny útokové, kontrolní, generátorové, fuzzovací a analytické funkce.
- [ ] U každé položky zaznamenat klientské, knihovní a firmware soubory.
- [ ] Označit funkce pouze klientské, pouze firmware, kombinované a offline.
- [ ] Vytvořit úplný index s odkazy na konkrétní commit a rozsahy řádků.

### Fáze 2 — MIFARE Classic jako první studijní skupina
- [ ] Zpracovat jednotlivé příkazy samostatně, nikoli pouze obecný přehled.
- [ ] Projít orchestrace, kontrolní funkce, jednotlivé implementační moduly a jejich testy.
- [ ] Vysvětlit rozdíly mezi funkcemi a jejich závislosti.
- [ ] Sledovat celý datový tok klient ↔ packet ↔ firmware.
- [ ] Ověřit přesnou přítomnost funkcí v připnutém embedded klientovi a v Android buildu.
- [ ] Zapsat chyby, nejasnosti, chybějící testy a výkonová měření.

### Fáze 3 — Ostatní protokolové rodiny
- [x] Pokračovat podle inventury z fáze 1; pokryto šest HF a devět LF rodin.
- [x] Upřednostnit funkce relevantní pro Proxmark5 a dostupné transporty.
- [x] Pro každou rodinu vytvořit soupis příkazů, souborů, firmware/packet cesty, nálezů a testů.
- [x] Nepředpokládat shodné chování mezi různými generacemi čipů nebo protokolovými variantami.

**Výsledek:** statický audit všech vymezených rodin je uzavřen v `PROXMARK5_PHASE3_PROTOCOL_FAMILIES_AUDIT.md` na upstream master `2b427737ac593a1d6946e5ee5f44782d64b27d66`. Syntetické C testy a PM5/BWM ověření jsou otevřené validační úkoly, nikoli důvod znovu otevírat statickou inventuru.

### Fáze 4 — Generátory a fuzzovací infrastruktura
- [x] Projít všech šest původních strategií Research Engine a porovnat je se současným syntetickým simulátorem.
- [x] Projít významné generátory, slovníky, testovací vektory a podpůrné subsystémy upstream klienta.
- [x] Zaznamenat limity, determinismus, deduplikaci, validaci vstupů, evidenci a paměťové riziko.
- [x] Oddělit syntetické fixtures, slovníky, obecné generátory a protokolově ověřená data.
- [x] Ověřit názvy strategií a deklarované schopnosti proti implementaci.
- [x] Navrhnout regresní testy, měření a bezpečný rozsah fuzz harnessů.

**Výsledek:** statický audit je uzavřen v `PROXMARK5_PHASE4_GENERATORS_AND_FUZZ_AUDIT.md`. Původní C# nálezy GEN-001 až GEN-013 a cílové zbytkové nálezy SIM-001 až SIM-004 jsou evidovány. Dynamické upstream C testy, fuzz běhy, Android benchmark a PM5/BWM ověření zůstávají otevřené validační úkoly.

### Fáze 5 — Integrace do ProxmarkStudio

- [x] Staticky ověřit aplikační cestu přes `src/services/pm3.ts` k nativnímu Tauri pluginu (`connect`, `disconnect`, `execute`, `execute_stream`, `status`, `version`, `input`).
- [x] Zkontrolovat serializaci příkazů, foreground kontrolu, čekání na idle a bezpečné výchozí odpojení v `src/services/commandQueue.ts`.
- [x] Zkontrolovat tenký Research Engine adapter bez druhého aplikačního command allowlistu.
- [x] Dohledat přesný zdroj, verzi a SHA-256 `tauri-plugin-proxmark3 0.2.9`; embedded Iceman commit je `86a854f88975fe39fcbea6e852518edbb53e2d74`.
- [x] Auditovat Rust/C shim nativního pluginu, včetně open/close, execute, streaming a input.
- [x] Auditovat Android USB CDC a Bluetooth SPP implementaci v Kotlin pluginu.
- [x] Auditovat BLE/BWM cestu přes `tauri-plugin-blec 0.18.0` a loopback TCP bridge.
- [x] Staticky zkontrolovat Wi-Fi/TCP transport v upstream POSIX/Windows klientovi.
- [x] Porovnat embedded revizi a katalog: 1 141 unikátních položek JSON se přesně shoduje s 1 141 položkami upstream `doc/commands.md` na commitu 86a854. Runtime dump všech příkazů zůstává dynamický test.
- [x] Porovnat terminál, katalog, rychlá tlačítka a makra; nenašel se druhý globální execution allowlist.
- [x] Prověřit mock/hardware rozlišení, výstupy, trace parser, makro historii a work-order evidence.
- [ ] Runtime dump skutečných příkazů embedded klienta a porovnání s katalogem.
- [ ] Ověřit USB partial writes, reconnect, timeouty, backpressure a disconnect na reálném transportu.
- [ ] Provést Android/BWM a fyzický PM5 smoke test, až bude zařízení dostupné.

**Výsledek:** statický audit fáze 5 je dokončen a zapsán v `PROXMARK5_PHASE5_NATIVE_INTEGRATION_AUDIT.md`. INT-008 má implementovanou zdrojovou opravu a pět regresních Rust testů; výsledek nového CI se ještě ověří. INT-009 až INT-023 zůstávají otevřené. Fyzické RF ověření zůstává otevřené.

### Fáze 6 — Opravy a ověřování
- [ ] Opravy dělat po malých logických celcích.
- [ ] Před změnou vytvořit reprodukční test nebo důkaz problému.
- [ ] Po změně spustit příslušné testy a relevantní CI.
- [ ] Před každým commitem ověřit aktuální HEAD a počkat na dokončení relevantních CI běhů.
- [ ] Nepřidávat prázdné/no-op commity ani commit, který zneplatní probíhající testy.
- [ ] Každou opravu propojit s nálezem a dokumentací.


### Prioritní backlog z fáze 5 před hardwarovým ověřením

- [x] **P0 / INT-008 — zdrojová oprava a regresní testy implementovány; CI pending:** sjednocen výchozí pin s embedded pluginem 0.2.9 / commit 86a854; resolver má testy pro `no_git`, matching short hash, cizí short hash a verzi bez hashe. Do potvrzení relevantního CI neflashovat firmware vybraný touto resolver cestou.
- [ ] **P1 / INT-009 až INT-016:** opravit USB partial writes, propagaci transportních chyb, ACL foreground služby, limity backpressure front, Android reader lifecycle a ztrátu bridge/TCP spojení.
- [ ] **P2 / INT-017 až INT-023:** opravit native session race, limity stream výstupu, metadata a heuristickou evidenci, BLE queued-write timeout a dokumentaci null portu.
- [ ] Po bezpečnostně kritických opravách pokračovat detailním rozborem šesti původních strategií Research Engine: `BitFlip`, `NibbleByteMutation`, `IncrementalDecremental`, `PatternBased`, `ChecksumBrute`, `ManufacturerPrefix`.


## 6. Výkon a pojem „efektivnost“

Efektivnost budeme hodnotit ve třech oddělených rovinách:

1. **Výpočetní efektivnost:** rychlost, RAM, CPU, alokace, datové struktury, paralelismus a režie.
2. **Provozní efektivnost:** stabilita spojení, správné streamování, fronta příkazů, timeouty, možnost přerušení a srozumitelné chyby.
3. **Výsledková správnost:** zda implementace vrací korektní, úplné a reprodukovatelné výsledky v rámci definovaných testovacích vektorů.

Samotné zvýšení rychlosti nebo počtu pokusů není důkazem vyšší správnosti. Výkonnostní optimalizace musí zachovat ověřené výsledky a projít regresními testy.

## 7. Bezpečné a technické hranice auditu

Studium může podrobně mapovat zdrojový kód, architekturu, protokolové předpoklady, chyby, chybové stavy, testovatelnost, přenositelnost, paměťovou a výpočetní náročnost a integraci s aplikací.

Projekt má podporovat také autorizované bezpečnostní hodnocení vlastních čipů, čteček a přístupových systémů zákazníků. Rozsah proto není předem omezen pouze na pasivní čtení nebo syntetické testy; podle doloženého zadání může zahrnovat i testování autentizace a ověřování bezpečnostních slabin. Před praktickým testem se eviduje vlastník/oprávnění, cílové zařízení, povolené operace, časový a technický rozsah, testovací materiál a způsob obnovy systému. Výsledky musí rozlišovat syntetický test, laboratorní test a skutečné ověření na zařízení.

Nástroje mají pravdivě popisovat a auditovat schopnosti upstream klienta a firmwaru; nesmí svévolně skrývat funkce ani přidávat nesouvisející aplikační příkazové blacklisty. Bezpečnostní omezení se uplatňují podle konkrétního kontextu, oprávnění a dopadu operace. Neznámé oprávnění nebo neurčený rozsah nejsou automaticky důkazem autorizace.

## 8. Vztah k existujícím dokumentům

Tento plán je nadřazený studijní plán pro útoky, generátory a jejich audit.

- `docs/MIFARE_CLASSIC_CRYPTO1_SECURITY_OVERVIEW.md` zůstává pouze stručným kontextovým přehledem. Crypto1 není samostatná priorita a obsah přehledu nenahrazuje analýzu jednotlivých zdrojových funkcí.
- `docs/RFID_RESEARCH_ENGINE_INVENTORY_AND_REPAIR_PLAN.md` je zdrojovým inventářem původního Research Engine a jeho šesti generátorů. Je nutné sladit jeho historické formulace s aktuálním stavem a tímto plánem.
- `docs/RFID_RESEARCH_ENGINE_PHASE_5_PLAN.md` popisuje architekturu Research Engine; není inventářem všech nativních funkcí Proxmark3.
- `docs/OPERATOR_CONTROL_AND_APPLICATION_RESTRICTIONS_PLAN.md` popisuje operátorské rozhraní a nativní klientskou cestu. Jeho zásada, že aplikace nemá vytvářet skryté aplikační příkazové blacklisty, se nesmí zaměňovat s výsledkem technického auditu jednotlivých příkazů.
- `docs/UPSTREAM_PARITY_AND_EXPANSION_PLAN.md` popisuje porovnání aplikace s upstream ProxmarkStudio, nikoli úplný audit Iceman klienta a firmwaru.

Při rozporu je nutné rozlišit historický stav, aktuální implementaci a schválený záměr. Rozpor se nesmí tiše přepsat bez záznamu.

## 9. Pravidla dokumentace a průběžného postupu

- Každá analyzovaná funkce musí mít přesný upstream commit a odkazy na soubory/řádky.
- Řádkové rozsahy se při změně upstreamu znovu ověří; čísla řádků bez SHA nejsou trvalý důkaz.
- Jeden dokument bude obsahovat index funkcí a stav auditu; detailní analýzy budou v samostatných souborech podle skupin.
- Každá potvrzená chyba dostane stabilní ID a bude propojena s testem, opravou a CI.
- Změny v aplikaci musí zachovat původní upstream funkce a nepřepisovat jejich význam bez důkazu.
- Před zahájením další skupiny se uzavře nebo výslovně odloží předchozí skupina.
- Stav plánu se aktualizuje po každé dokončené etapě; konverzace není jediným úložištěm rozhodnutí.

## 10. První konkrétní úkol

**Fáze 0 + Fáze 1:** ověřit pinned commit nativního klienta v `tauri-plugin-proxmark3`, zjistit skutečný obsah klienta pro Android a následně vytvořit úplnou inventuru útokových, kontrolních a generátorových funkcí napříč klientem a firmwarem. Teprve podle této inventury se definitivně určí pořadí dalších skupin.



## 11. Stav po inventuře dne 2026-12-22

První inventura byla zapsána do [`PROXMARK5_PHASE1_SOURCE_INVENTORY.md`](PROXMARK5_PHASE1_SOURCE_INVENTORY.md), commit `aa773779ec3591947d5686c8512d059678bc09a9`.

Historický záznam původního problému INT-008: fallback `e28401f24736427abc4f6e32f008136ef4fb236f` odpovídal plugin release v0.2.8, zatímco embedded plugin crate v0.2.9 obsahuje Iceman commit `86a854f88975fe39fcbea6e852518edbb53e2d74`. Runtime `Iceman/master/release (no_git)` neobsahoval parsovatelný hash a původní resolver proto používal starý fallback. **Oprava INT-008 je nyní implementována:** build fallback je sjednocen na 86a854; `resources.rs` používá testovatelný společný resolver a `firmware.rs` jej nadále sdílí přes `current_client_commit()`. Přidány regresní testy; CI nového commitu čeká na výsledek. Podrobnosti jsou v `PROXMARK5_PHASE5_NATIVE_INTEGRATION_AUDIT.md`.

### Fáze 1 — stav

- [x] Ověřit klientský commit a zaznamenat upstream baseline.
- [x] Projít katalog `doc/commands.md` a vybrat útokové, kontrolní, recovery, generátorové a související operace napříč HF/LF.
- [x] Zmapovat hlavní MIFARE Classic klientské soubory, CommandTable, firmware dispatch a packet definitions.
- [x] Zmapovat sdílený generátorový framework a hlavní generátorové moduly.
- [ ] Dokončit CommandTable → implementation → firmware/packet mapování pro všechny další protokolové rodiny.
- [ ] Zmapovat každou Lua knihovnu, slovník a resource na příkazy, které ji potřebují.
- [ ] Nezávisle ověřit runtime commit z nainstalovaného Android APK.
- [ ] Vytvořit úplný strojově čitelný master index všech funkcí.

**Fáze 1 je tedy částečně dokončena, nikoli uzavřena jako 100 %.** Detailní audit chyb a optimalizací patří až do následujících etap a nebude předstírán na základě pouhého katalogu.


## 12. Uzavření fáze 1 — 2026-12-22

Statická inventura je dokončena a zapsána do [`PROXMARK5_PHASE1_SOURCE_INVENTORY.md`](PROXMARK5_PHASE1_SOURCE_INVENTORY.md), commit `330bf88c059fb9b4e42829bbc686e3c75416c4b7`.

Dokument nyní obsahuje:
- katalog příkazů a mapu HF/LF útokových, kontrolních, recovery a tear-off funkcí;
- klientské implementační soubory, CommandTable body a vybrané firmware/packet cesty;
- sdílené generátory, ID48, loclass a Hardnested moduly;
- Lua/Python resources, relevantní slovníky, samostatné host tools a standalone firmware zdroje;
- počty šesti kategorií resources na upstream commitu e284…;
- rozdíly mezi embedded plugin build konfigurací a úplným upstream source tree.

### Důležitá provenance poznámka

Uživatelská aplikace hlásí klientský commit e28401f24736 / resources release v0.2.8. Aktuální zdrojový strom aplikace však stahuje plugin crate v0.2.9, jehož release metadata uvádějí upstream commit 86a854f88975…. Resource resolver čte runtime `client::version()` a fallback e284… používá až tehdy, když hash z runtime version stringu nedokáže vyčíst. Konkrétní instalované APK proto vyžaduje samostatné runtime ověření; žádný z těchto commitů nesmíme zaměňovat.

### Fáze 1 — stav

<badge color="success">Statická inventura uzavřena</badge>

Otevřený integrační kontrolní bod: ověřit runtime `version` v instalovaném APK a porovnat jej s markerem `.pm3-resources.json`. To není překážka uzavření statické inventury, ale je to povinný vstup před tvrzením, že konkrétní Android APK obsahuje přesně daný upstream klient a odpovídající resources.

Další práce přechází do fáze 2: detailní audit jednotlivých implementačních skupin. Crypto1 nebude samostatná priorita a macOS buildy nejsou cílovou platformou tohoto studia.


## 13. Historický záznam — zahájení fáze 2 a první nálezy (2026-12-22; stav před uzavřením)

První statický podaudit je zapsán v [PROXMARK5_PHASE2_MIFARE_CLASSIC_AUDIT.md](PROXMARK5_PHASE2_MIFARE_CLASSIC_AUDIT.md).

- Auditní upstream master: f4a0d8619ed56a45048911d098b1e86c0ab91813.
- Poslední označený release tag: v4.23346, commit dc0110c29d320e04b37ea436ee2924901407ae72.
- Nejnovější publikovaný Tauri plugin crate: v0.2.9, klient 86a854f88975fe39fcbea6e852518edbb53e2d74.
- Dříve hlášená instalace: e284… / resources v0.2.8. Rozdíl e284… → 86a… je 751 upstream commitů; 86a… → f4a0… dalších 216.
- Resources instalace sama nemění nativní C klient; aktualizace klienta vyžaduje novou verzi pluginu a sestavené aplikace. Klient a firmware se nesmějí míchat mezi revizemi.

### První statický výsledek

- [x] Zmapována MIFARE Classic cesta parser → host → packet → firmware.
- [x] Ověřeny délkové kontroly request/response a statické velikosti packetů.
- [x] Proveden první audit common/bruteforce.c/.h a common/generator.c.
- [x] Zapsán nález MFC-001 (cleanup kandidátních bufferů v mf_dark_side).
- [x] Zapsány nálezy BF-001 až BF-005 a GEN-001 až GEN-002.
- [ ] Doplnit testy a prověřit další host-side kontrolní cesty.
- [ ] Provést hardware/BWM testy po návratu zařízení.

Tento odstavec zachycuje pouze tehdejší stav při zahájení prvního podauditu. Byl následně nahrazen uzavřením statické části fáze 2 v sekci 14; nejde o aktuální status.


## 14. Fáze 2 — uzavření statické části (2026-12-22)

Statická a zdrojová část fáze 2 je uzavřena v rozsahu, který lze ověřit bez fyzického Proxmark5. Kompletní aktualizovaný audit je v [PROXMARK5_PHASE2_MIFARE_CLASSIC_AUDIT.md](PROXMARK5_PHASE2_MIFARE_CLASSIC_AUDIT.md).

- Závěrečná upstream baseline: 2b427737ac593a1d6946e5ee5f44782d64b27d66.
- Embedded plugin 0.2.9 v aktuálním zdrojovém stromu odpovídá klientu 86a854f88975fe39fcbea6e852518edbb53e2d74; rozdíl vůči upstreamu je 219 commitů.
- Host-side mifarehost.c a common/bruteforce.c/.h jsou mezi těmito revizemi totožné; zapsané nálezy se tedy týkají i tohoto pluginu.
- Doplněny nálezy MFC-002 až MFC-005 a BF-006: únik paměti při předčasném ukončení staticnested, chybné vyhodnocení statusu v MIFARE fast check, nekontrolované délky read-block a emulator-memory odpovědí a falešný nulový výstup při prázdné znakové sadě (nikoli modulo-by-zero).
- Připraveny syntetické regresní scénáře pro statusy, délky, abort, timeout, cleanup a hranice generator API.
- Stávající CI ProxmarkStudio ověřuje aplikační TS/JS vrstvu, nikoli uvedené upstream C funkce; proto se za C regresní testy nevydává.

### Zbývající blokace

- [ ] Spustit C testy nad checkoutem upstreamu s ASan/LSan; test target není součástí současného CI ProxmarkStudio.
- [ ] Ověřit runtime version a capability konkrétního APK.
- [ ] Provést PM5/BWM smoke testy, až bude fyzické zařízení k dispozici.

**Status:** statický audit fáze 2 dokončen; její fyzické a C-runtime ověření zůstává otevřené. Fáze 3 byla následně obnovena a její statická část je nyní dokončena.

## 15. Fáze 3 — statický audit ostatních protokolových rodin dokončen

Kompletní statický audit je v [PROXMARK5_PHASE3_PROTOCOL_FAMILIES_AUDIT.md](PROXMARK5_PHASE3_PROTOCOL_FAMILIES_AUDIT.md).

- Auditní upstream master: `2b427737ac593a1d6946e5ee5f44782d64b27d66`.
- Pokryto HF: iCLASS/Picopass, ISO14443-B/SRI, ISO15693, MIFARE Ultralight/NTAG, MIFARE Plus a DESFire.
- Pokryto LF: AWID, EM410x, HID, Indala, EM4x05/EM4x69, EM4x50, EM4x70, T55xx a Hitag.
- Doplněno mapování klient → firmware dispatch → packet kontrakt a capability model.
- Zapsány nálezy HF15-001, ISO15-001, LF-001, HF14B-001, LF-002 a HITAG-001.
- Připravena syntetická regresní matice.
- [x] Statická inventura a audit všech vymezených rodin.
- [ ] C regresní testy a sanitizery.
- [ ] Runtime version/capability ověření konkrétního APK a firmware.
- [ ] PM5/BWM hardwarové smoke testy.

**Status:** statická fáze 3 dokončena. Dynamické a hardwarové ověření se přesouvá do fáze 6 a do samostatného integračního checklistu; není prezentováno jako hotové.

## 16. Hlavní plán — aktuální přehled všech fází

| Fáze | Název | Stav | Výstup / další podmínka |
|---|---|---|---|
| 0 | Stabilizace zdrojů a provenance | **Staticky uzavřena** | zdrojové revize a rozdíly pluginu; runtime APK verze ještě ověřit |
| 1 | Kompletní inventura nativních funkcí | **Staticky uzavřena** | inventura HF/LF, firmware, packetů, resources a build omezení |
| 2 | MIFARE Classic a sdílené generátory | **Staticky uzavřena** | MFC/BF/GEN nálezy a testovací scénáře; C a HW ověření otevřeno |
| 3 | Ostatní HF/LF protokolové rodiny | **Staticky uzavřena** | šest HF + devět LF rodin, šest nálezů a regresní matice |
| 4 | Generátory a fuzzovací infrastruktura | **Statický audit dokončen** | šest původních strategií, upstream generátory, limity, testovací matice; opravy a fuzz běhy navazují |
| 5 | Integrace do ProxmarkStudio | **Statický audit dokončen** | nativní plugin a transporty zmapovány; runtime a HW ověření otevřeno |
| 6 | Opravy a ověřování | **Probíhá** | INT-008 zdrojově opraven a pokryt regresními testy; CI čeká na výsledek; INT-009 až INT-023 v backlogu |

### 16.1 Pořadí další práce

1. **Fáze 4:** statický audit šesti strategií a upstream generátorů je hotový; následuje detailní implementační rozbor a opravy šesti strategií.
2. **Fáze 5:** statický audit nativního pluginu a transportů je hotový; runtime dump příkazů a fyzické PM5/BWM testy zůstávají otevřené.
3. **Fáze 6:** pokračovat po malých opravách: po potvrzení INT-008 v CI řešit INT-009 až INT-016, následně INT-017 až INT-023; potom detailně projít `BitFlip`, `NibbleByteMutation`, `IncrementalDecremental`, `PatternBased`, `ChecksumBrute` a `ManufacturerPrefix`.
4. Po každé etapě aktualizovat tento plán, příslušný detailní audit a master index; před každým commitem ověřit HEAD, PR a relevantní CI.

### 16.2 Trvalá pravidla projektu

- Před každým commitem ověřit aktuální branch HEAD, PR #4 a relevantní CI; nepřidávat commit přes probíhající relevantní testy.
- macOS buildy nejsou podmínkou projektu a nesmí se spouštět pouze pro formální pokrytí.
- Crypto1 není samostatná priorita.
- Každý nález musí mít zdrojový důkaz, přesnou upstream revizi, závažnost, jistotu, návrh opravy a test.
- Statický důkaz, syntetický test, CI a fyzický hardware test jsou čtyři odlišné úrovně ověření.
- Výkonnostní tvrzení musí být měřená; odhady musí být výslovně označené.
- Neoptimalizovat postupy pro neoprávněné získávání klíčů ani obcházení autentizace; technický audit robustnosti, parserů, transportu a diagnostiky pokračuje v plném rozsahu.



## 17. Aktuální stav po uzavření fáze 5 a zahájení fáze 6A — 2026-12-22

Tato sekce je aktuálním stavem plánu a má přednost před historickými statusy v sekcích 13–16.

### Fáze 5 — uzavřena

Fáze 5 byla formálně uzavřena v `docs/PROXMARK5_PHASE5_NATIVE_INTEGRATION_AUDIT.md`, sekce 12, commit `d38b0c9f04ebf310ea49c49fd0bb29e91e4292f5`.

Ověřené relevantní CI pro kódový HEAD `6cb6c04293305e3b3240797d1abbbff8af71dd74`:
- Android universal, Linux x64 a Windows x64: **success**.
- Command Center / engine: **success**.
- RFID protocol primitives / golden vectors: **success**.
- Operator command and upstream parity regressions: **success**.
- macOS ARM64 také prošel; iOS unsigned byl zrušen a není podmínkou projektu.

Commit `d38b0c9` doplnil dokumentační uzavření. Pro tento dokumentační commit nebyly vytvořeny nové workflow běhy; žádný zdrojový kód se v něm neměnil. PR #4 zůstává otevřený jako Draft. Fyzické PM5/BWM, BLE/SPP a RF ověření jsou evidována jako samostatná hardwarová omezení a fázi 5 znovu neotevírají.

### Fáze 6A — detailní audit šesti původních C# strategií

Byl identifikován skutečný C# projekt `sirvan0010-alt/proxmark`. Větev `feature/rfid-generator-phase6a-audit` vychází z `main` HEAD `15f8ef07aa90f8b612373632a2011356aca78065`. Statický audit je uložen v:

`https://github.com/sirvan0010-alt/proxmark/blob/feature/rfid-generator-phase6a-audit/docs/RFID_UID_GENERATOR_PHASE6A_AUDIT.md`

Šest strategií je implementováno jako metody v jednom souboru `src/PM5Control.Core/WirelessSecurityLab/Rfid/UidGenerator.cs`, nikoli jako šest samostatných tříd. Audit zapsal CSGEN-001 až CSGEN-011; žádný algoritmus nebyl v rámci 6A změněn.

Hlavní potvrzené body:
- `maxCandidates` omezuje pouze vrácený výstup, nikoli generování ani paměť; tříbajtový vstup vytváří ve větvi ManufacturerPrefix 65 536 kandidátů.
- PatternBased vynechává poslední validní vzestupnou posloupnost.
- NibbleByteMutation vytváří dvě no-op mutace na každý vstupní bajt.
- ChecksumBrute prohledává všechny hodnoty posledního bajtu; samo o sobě nepotvrzuje platnost checksumu.
- ManufacturerPrefix zachovává první bajt, neověřuje výrobce a pro delší UID používá nereprodukovatelný náhodný výběr.
- Deduplikace ztrácí informaci o více strategiích, které vytvořily stejný UID.
- Pro šest strategií zatím nejsou přítomny samostatné regresní testy.

### Fáze 6B — další implementační krok

Než se změní algoritmy, je nutné:
1. Opravit stávající blokující chybu kompilace testů v `tests/PM5Control.Core.Tests/Pm5StatusDecoderTests.cs`: chybí importy `System.Buffers.Binary` a `System.Text`. CI runy `46541363240` a `46541363319` selhaly právě na těchto chybách; nejde o UID generátor.
2. Přidat samostatné jednotkové testy pro všech šest strategií podle CSGEN-001 až CSGEN-011.
3. Teprve na základě testů implementovat opravy resource capu, off-by-one, no-op alokací, reprodukovatelnosti a provenance.
4. U ChecksumBrute zachovat stávající význam enumerace možného posledního bajtu, pokud testy a dokumentovaný záměr nepotvrdí jiný kontrakt. Nikdy neoznačovat kandidáta za checksum-validní bez profilu a validace.
5. Až po správnosti a omezení zdrojů provést měření výkonu.

Před každým commitem v C# repozitáři ověřit jeho aktuální HEAD a relevantní CI. Změny mají být v oddělené větvi/PR; nerozšiřovat znovu fázi 5 a nemíchat její hardwarová omezení s offline algoritmickými testy.


## 18. Fáze 6 — průběžný stav implementace a CI opravy (2026-12-23)

### Dokončené dílčí výstupy

- **C# UID generátory (repozitář `sirvan0010-alt/proxmark`):** implementační opravy šesti strategií, deterministické a omezené generování, testy a dokumentace jsou na větvi `feature/rfid-generator-phase6a-audit`. Aktuální HEAD `9634ed3adc8ef71dc55c5d65c38bc1d5f18c0133`; CI run `51189583254` je úspěšný. Jde o dokončení C# UID-generator workstreamu, nikoli celé fáze 6.
- **Android transport (tento repozitář):** opraveny závody při USB/SPP reader generation, atomická kontrola generace před emitováním dat/odpojení, single-flight USB permission flow a explicitní odmítnutí čekajícího invoke při zavření. Přidány statické regresní invarianty v `scripts/transport-phase6.test.mjs`.
- **CI parity baseline:** poslední neúspěšné běhy odhalily zastaralý otisk `package.json` po přidání `test:transport-phase6`. Nejde o selhání transportního testu. Otisk se nyní aktualizuje spolu s vysvětlením změny.

### Ověření a omezení

- Na HEAD `b910909b3ef811fdd5cca2f44a07eba4040ec4a5` proběhlo 130 testů Command Center bez chyby. Samostatný krok `test:transport-phase6` byl v tomto běhu přeskočen, protože předchozí parity krok selhal.
- Android universal, Linux x64 a Windows x64 buildy prošly.
- Operator parity job selhal na chybném počtu změněných originálních souborů (`29 !== 31`). Skutečný počet byl znovu vypočten z 299 položek baseline a opraven na 29; musí jej potvrdit nové CI.
- Zdrojem Kotlin transportu je stále statická kontrola a CI build. Bez fyzického PM5/BWM nelze tvrdit, že jsou ověřeny reálné USB reconnect, BLE/SPP přenosy, RF transakce ani bateriová telemetrie.
- Fáze 6 zůstává **otevřená**. INT-009 až INT-023 se budou řešit po jednotlivých důkazně podložených sadách; tato aktualizace je neoznačuje za hotové.


## 19. Fáze 6 — oprava parity evidence a pořadí transportních testů (2026-12-23)

- CI run `51272684988` dokončil protokolové golden vectors úspěšně; operator parity selhal pouze na assertion `29 !== 31`. Počet změněných originálních souborů byl nezávisle přepočten porovnáním `upstreamBlobSha` a `currentBlobSha` u všech 299 položek manifestu. Výsledek je 29.
- CI run `51272685008` skončil chybou; 130 Command Center testů prošlo, ale parity krok selhal před spuštěním transportního kroku. Proto nelze tento běh uvádět jako úspěšné ověření transportních invariantů.
- Baseline byla opravena na 29. Krok `Test Phase 6 Android transport invariants` byl přesunut před `Test macro engine`, aby se jeho šest statických invariantů spustilo nezávisle na výsledku parity testu.
- Jde o statické zdrojové invarianty, nikoli o simulaci USB/BLE/SPP zařízení nebo validaci skutečných protokolových transakcí.
- CI run `51276096418` potvrdil, že po opravě počtu 29 parity stále selhala na zastaralém SHA `.github/workflows/build.yml` (`05a96a8a…` místo aktuálního `d640e091…`).
- CI run `51276096448` spustil transportní invarianty před Command Center: 5/6 prošlo. USB reader test selhal kvůli chybě ve výřezu testovaného zdrojového bloku — řez končil na prvním `synchronized(sessionLock)` uvnitř správně implementovaného readeru, a proto test neviděl `emitData`. Není to důkaz chyby Kotlin transportu. Oprava rozšíří výřez na konec `openUsbInternal` a současně aktualizuje baseline SHA workflow.
- Následující podmínka: nové CI na aktualizovaném HEAD musí potvrdit parity, transportní invarianty a relevantní platform buildy. Teprve poté se budou uzavírat další INT nálezy.


## 20. Fáze 6 — hloubkový rozbor souběhu, lifecycle a výstupu nativního pluginu (2026-12-23)

Byl dokončen statický rozbor pluginu tauri-plugin-proxmark3 v0.2.9, včetně C bridge, Rust bridge, Tauri commands a relevantních upstream funkcí RRG klienta. Detailní důkazy, pracovní ID nálezů CONC/LIFE/OUT/IN, návrhy oprav a regresní matice jsou v [PROXMARK3_NATIVE_PLUGIN_LIFECYCLE_AUDIT.md](PROXMARK3_NATIVE_PLUGIN_LIFECYCLE_AUDIT.md).

Hlavní závěry:
- execute() a execute_stream() čtou stav session před získáním globálního mutexu; set_home() mění procesové prostředí mimo lock.
- pm3x_open() ignoruje návrat OpenProxmark(); upstream OpenProxmark() nekontroluje pthread_create() a má rizikovou cleanup větev při selhání alokace po spuštění threadu.
- pm3x_is_open() označuje logickou session, ne živé transportní spojení.
- C capture přes tmpfile() a Rust collected jsou neomezené; invalid UTF-8 může navíc ponechat neomezeně rostoucí pending.
- Input pipe může blokovat a její data/FD nemají explicitní session-scoped lifecycle.
- Upstream obsahuje pm3_console_stream()/SetOutputCallback(); použitelnost musí být potvrzena proti přesnému pinned submodule SHA pluginu v0.2.9.

**Status:** statický rozbor dokončen; opravy zatím nejsou implementovány. Další krok je ověřit pinned submodule commit, následně řešit P0 lifecycle a synchronizaci, potom bounded output/input a regresní testy. Platformní CI má zahrnout Android arm64, Windows x64 GNU/MinGW a Linux x64. Fyzické PM5/BWM testy zůstávají oddělenou validační podmínkou.


## 21. Fáze 6 — potvrzení callback/printf a jednotné pořadí další práce (2026-12-23)

### Callback a přímý výstup — technické rozhodnutí

Přesný plugin v0.2.9 používá RRG submodule commit `86a854f88975fe39fcbea6e852518edbb53e2d74`. V této revizi jsou dostupné `SetOutputCallback()` a `pm3_console_stream()`.

Callback předává text generovaný upstream logovací cestou. Je volán pod `g_print_lock`, nesmí volat PM3 API ani blokovat a nesmí dovolit panic přes C ABI. Nezachytí automaticky přímé `printf()` / `fprintf(stdout,...)` výpisy ani `fprintf(stderr,...)`.

Přímé `printf()` zapisuje na stdout; proto je současná stdout pipe cesta umí zachytit, pokud je fd 1 přesměrován. `fprintf(stderr,...)` jde na stderr a vyžaduje samostatné řešení. Některé help výpisy používají přímý stdout, takže samotný callback by mohl část výstupu ztratit.

Hybrid callback + stdout pipe proto budeme pouze prototypovat a měřit. Cílem je ověřit úplnost výstupu, duplicity, pořadí, souběh, bounded buffering, stderr a výkon. Není předem považován za rychlejší ani čistší. Pokud nepřinese prokazatelný přínos, ponecháme pipe a opravíme její bezpečnostní nedostatky. Podrobnosti jsou v [PROXMARK3_NATIVE_PLUGIN_LIFECYCLE_AUDIT.md, sekce 13](PROXMARK3_NATIVE_PLUGIN_LIFECYCLE_AUDIT.md).

### Jednotné závazné pořadí práce

1. **Dokončit relevantní CI a opravit případné skutečné chyby.** Před každou změnou ověřit branch HEAD, PR #4 a relevantní běhy.
2. **Aktualizovat audit a provenance.** Přesný plugin tag/commit a pinned submodule SHA; popis callbacku, printf/fprintf, rozdílu stdout/stderr a důvodu prototypu.
3. **Opravit P0 lifecycle a synchronizaci.** Návrat OpenProxmark(), pthread_create(), cleanup, jeden synchronizovaný session state a idempotence/port mismatch.
4. **Přidat fault-injection a regresní testy.** Testovat selhání open/thread/alokace, opakované relace, závody a cleanup.
5. **Vyřešit bounded output, UTF-8 a callback.** Omezit všechny buffery, explicitně označovat truncation/drop, opravit dekódování a porovnat hybrid s baseline.
6. **Opravit interaktivní vstup a diagnostiku spojení.** Prompt-scoped input, neblokující/časově omezený zápis, session generation a odlišení logical open od transport health.
7. **Ověřit cílové platformy.** Android arm64, Windows x64 GNU/MinGW a Linux x64; macOS/iOS nejsou podmínkou. Fyzické PM5/BWM testy se vykazují odděleně.
8. **Integrovat a vyhodnotit.** Zapsat výsledky, omezení a regresní důkazy; až poté pokračovat k dalším otevřeným bodům fáze 6.

Toto pořadí sjednocuje dříve uvedené seznamy 1–8. „Nálezy potvrzeny“ nebo „testovací matice připravena“ neznamená, že je příslušná oprava implementována či otestována.

### CI baseline před tímto dokumentačním commitem

Pro aplikační HEAD `872909dcf2806a9aa5f88daea3f464244fcb0a8d` byly relevantní výsledky:
- Android universal: success.
- Windows x64 GNU/MinGW: success.
- Linux x64: success.
- Command Center / engine tests včetně Phase 6 transport invariants: success.
- RFID protocol primitives: success.

iOS unsigned a macOS ARM64 zůstaly queued a nejsou podmínkou podle projektových pravidel. Fyzické PM5/BWM testy nebyly provedeny. Tento záznam potvrzuje CI pro předchozí HEAD, nikoli pro nový dokumentační commit.


## 22. Fáze 6C — implementace P0 patch overlay nativního pluginu (2026-12-23)

### CI baseline před změnou

Pro HEAD `334fbd11125d1bdf5d7d2819ef0d8d533e954540` byly potvrzeny:
- Android universal: success.
- Windows x64 GNU/MinGW: success.
- Linux x64: success.
- Command Center / engine tests: success.
- RFID protocol primitives a operator parity: success.
- iOS unsigned a macOS ARM64 byly cancelled; nejsou podmínkou projektu.

### Implementační sada

Byl připraven verzovaný overlay pro přesný plugin crate `v0.2.9`, ověřovaný archive SHA-256 a Git blob SHA-1 třech patchovaných zdrojů. Setup skripty pro Unix a Windows vždy vycházejí z čistého ověřeného archivu. Patcher selže při odchylce zdrojové revize a ověřuje opakované použití overlay.

P0 změny v overlay:
1. `pm3x_open()` nyní kontroluje bool návrat `OpenProxmark()`.
2. Upstream `OpenProxmark()` a `OpenProxmarkSilent()` mají alokovat device state před startem worker threadu, kontrolovat `pthread_create()` a při chybě vrátit stav, zavřít UART a uvolnit nově alokovaný objekt.
3. Rust `execute()` a `execute_stream()` mají kontrolu session, případné offline otevření a vlastní příkaz provést pod stejným `PM3_LOCK`; změna HOME je rovněž serializována.
4. C bridge má odmítnout požadavek na jiný port, pokud je již otevřená relace na jiném portu; offline relace nemá předstírat otevření fyzického portu.
5. Přidány transformační testy patcheru a jeho fail-closed chování; workflow test spouští před dalšími testy.

### Stav ověření

Tato implementační sada je commitována jako další HEAD až po ověření CI baseline. **Výsledek CI pro nový HEAD je zatím pending**. Úspěšné buildy předchozího HEAD se nesmí vydávat za ověření nového overlay. Fault-injection testy přímo nad C/POSIX API, runtime stress a fyzické PM5/BWM testy zůstávají otevřené.


## 23. Fáze 6C — první CI zpětná vazba k overlay (2026-12-23)

CI pro commit `dfb0077a23d1b67073caccf4e0d48b929c2e294d` odhalilo dvě chyby validační vrstvy:

1. Čtyři z pěti testů patcheru prošly. Rust transformační test nedodal koncový newline za syntetickým řádkem `pm3x_execute_stream(`; skutečný pinned zdroj tento newline má. Testovací fixture byla opravena, nikoli produkční patch.
2. Upstream parity test správně odmítl změněné `scripts/setup-plugin.ps1` a `scripts/setup-plugin.sh`, protože jejich nové blob SHA nebyly zahrnuty do baseline. Baseline se doplňuje na 31 změněných původních souborů; kontrola parity zůstává zapnutá.

Samostatný RFID workflow potvrdil 130/130 Command Center testů a protocol golden vectors prošly. V hlavním Build workflow setup overlay uspěl na Androidu i Windows; následné buildy pro Android universal, Windows x64 a Linux x64 všechny skončily úspěšně. Command Center job však skončil před navazujícími testy kvůli transformačnímu testu patcheru: fixture postrádala koncový newline po řádku `pm3x_execute_stream(`. Pinned upstream zdroj tento newline obsahuje; oprava je pouze v testovací fixture (přidání prázdné položky před `join("\\n")`), nikoli změna produkčního patcheru. Druhý RFID workflow potvrdil 130/130 testů, ale parity kontrola správně odmítla dvě nové blob SHA setup skriptů; baseline je aktualizována na 31 změněných souborů a parity kontrola zůstává zapnutá. macOS ARM64 v době kontroly ještě běžel a iOS unsigned byl queued; nejsou podmínkou projektu.

Opravená fixture, parity baseline a tato evidence jsou připraveny v navazující opravné sadě. Žádný fault-injection test nad skutečnými C/POSIX selháními ani runtime stress tímto CI prokázán není.


## 24. Fáze 6C — CI opravné sady a reconnect worker audit (2026-12-23)

### Ověření commit `638d9600395ffe66ddd8f8a07d53cb747f2cc830`

- Command Center / engine tests: success.
- Pinned plugin overlay transformation tests in commit `638d960`: 5/5 passed. Rozšíření overlay o reconnect worker API je připraveno v navazující, dosud necommitnuté sadě a čeká na CI gate.
- Phase 6 Android transport invariants, macro engine, trace import/export, RFID protocol primitives, run manifest/schema/golden fixture/profile/source-registry tests: success.
- Samostatný RFID protocol primitives workflow: success.
- Android universal: success; Windows x64 GNU/MinGW: success; Linux x64: success; macOS ARM64: success (informativní, mimo povinné cíle). iOS unsigned zůstalo queued a není podmínkou projektu.
- PR #4 zůstává open/Draft.

### Další potvrzený zdrojový nález

Při opětovné kontrole pinned `client/src/comms.c` bylo potvrzeno, že overlay opravuje dva `pthread_create()` v `OpenProxmark()` a `OpenProxmarkSilent()`, ale třetí v `StartReconnectProxmark()` zůstává bez kontroly návratu. Caller `check_comm()` v `client/src/proxmark3.c` spouští reconnect po `CloseProxmark()`; při selhání vytvoření workeru zůstává session offline a automatická větev se sama znovu nespustí. `reconnect_thread` navíc nemá v pinned stromu nalezený join/detach path, což při opakovaných reconnect cyklech vytváří riziko úniku joinable thread resources.

Nález je zaznamenán jako **Medium / Confirmed** v lifecycle auditu, nikoli jako rozšíření seznamu INT-001 až INT-024. Připravený overlay nyní koordinovaně mění `comms.c`, `comms.h` a caller v `proxmark3.c`: API vrací `bool`, reconnect worker je detached a selhání atributů nebo `pthread_create()` se předává calleru jako explicitní chyba. Patcher ověřuje přesné blob SHA všech tří zdrojů. Nové Node testy ověřují transformační kontrakt; skutečné fault-injection pthread API, opakované reconnect cykly a závod s ručním `hw connect` zůstávají otevřené.

### Callback audit — rozhodnutí beze změny

Pinned `SetOutputCallback()`/`pm3_console_stream()` existují, ale callback se volá pod `g_print_lock`, `PRINTANDLOG_GRAB` jej může potlačit a přímé `printf()/fprintf()` výpisy mimo logovací cestu nezachytí. Callback-only tedy není úplnou náhradou stdout capture. Hybrid zůstává pouze měřitelným experimentem; musí prokázat úplnost, pořadí, bezpečný bounded buffering a absenci deadlocků, jinak zůstane současná pipe architektura s opravami limitů.