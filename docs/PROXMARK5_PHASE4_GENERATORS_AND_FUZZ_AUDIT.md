# Fáze 4 — audit generátorů a fuzzovací infrastruktury

**Datum auditu:** 2026-12-22  
**Cílový repozitář:** `sirvan0010-alt/ProxmarkStudio`  
**Auditovaný HEAD aplikace:** `9750b83c01caa92cb21fa55bcabcb2a36dcac94c`  
**Upstream Iceman:** `RfidResearchGroup/proxmark3`, commit `2b427737ac593a1d6946e5ee5f44782d64b27d66`  
**Původní Research Engine:** `sirvan0010-alt/proxmark`, commit `15f8ef07aa90f8b612373632a2011356aca78065`

## 1. Rozsah a závěr

Fáze 4 je **staticky uzavřena**: byly odděleně zkontrolovány původní šestistrategický C# generátor, jeho analyzátory/evidence, současný syntetický simulátor v ProxmarkStudio a významné upstream generátorové, slovníkové a testovací subsystémy Iceman.

Nejde o tvrzení, že byly opraveny původní C# zdroje, že byly spuštěny všechny upstream C testy, nebo že byl proveden RF/hardwarový test. Původní C# implementace je v samostatném repozitáři a v cílové aplikaci je nepovažujeme za aktivní nativní generátor. Současný ProxmarkStudio používá oddělený syntetický simulátor s namespace `PM3-SIMFIX-V1`; jeho výstupy nejsou RF identifikátory a nesmějí být posílány do Proxmark klienta.

**Důležité rozlišení:** šest strategií z původního C# projektu a šest pojmenovaných strategií v simulátoru jsou koncepčně příbuzné, ale nejsou totožná implementace ani důkaz protokolové validity.

## 2. Původní šestistrategický generátor

Zdroje jsou připnuty na výše uvedený SHA původního repozitáře. Přesné odkazy:

- [FuzzingStrategy.cs](https://github.com/sirvan0010-alt/proxmark/blob/15f8ef07aa90f8b612373632a2011356aca78065/src/PM5Control.Core/WirelessSecurityLab/Rfid/FuzzingStrategy.cs)
- [UidGenerator.cs](https://github.com/sirvan0010-alt/proxmark/blob/15f8ef07aa90f8b612373632a2011356aca78065/src/PM5Control.Core/WirelessSecurityLab/Rfid/UidGenerator.cs)
- [UidCandidate.cs](https://github.com/sirvan0010-alt/proxmark/blob/15f8ef07aa90f8b612373632a2011356aca78065/src/PM5Control.Core/WirelessSecurityLab/Rfid/UidCandidate.cs)
- [UidPatternAnalyzer.cs](https://github.com/sirvan0010-alt/proxmark/blob/15f8ef07aa90f8b612373632a2011356aca78065/src/PM5Control.Core/WirelessSecurityLab/Rfid/UidPatternAnalyzer.cs)
- [CandidateScorer.cs](https://github.com/sirvan0010-alt/proxmark/blob/15f8ef07aa90f8b612373632a2011356aca78065/src/PM5Control.Core/WirelessSecurityLab/Rfid/CandidateScorer.cs)
- [ChecksumAnalyzer.cs](https://github.com/sirvan0010-alt/proxmark/blob/15f8ef07aa90f8b612373632a2011356aca78065/src/PM5Control.Core/WirelessSecurityLab/Rfid/ChecksumAnalyzer.cs)
- [ManufacturerPrefixAnalyzer.cs](https://github.com/sirvan0010-alt/proxmark/blob/15f8ef07aa90f8b612373632a2011356aca78065/src/PM5Control.Core/WirelessSecurityLab/Rfid/ManufacturerPrefixAnalyzer.cs)
- [EvidenceLog.cs](https://github.com/sirvan0010-alt/proxmark/blob/15f8ef07aa90f8b612373632a2011356aca78065/src/PM5Control.Core/WirelessSecurityLab/Rfid/EvidenceLog.cs)

### 2.1 Katalog strategií

| Strategie | Implementace | Technická charakteristika | Auditní závěr |
|---|---|---|---|
| `BitFlip` | `UidGenerator.cs:45–56` | Vytváří kopie vstupu s jednotlivou změnou bitu. | Jednoduchá mutace; bez protokolového validátoru. |
| `NibbleByteMutation` | `UidGenerator.cs:58–73` | Mění horní a dolní nibble každého bajtu. | Část výstupů se může shodovat se vstupem; deduplikace je nutná. |
| `IncrementalDecremental` | `UidGenerator.cs:75–96` | Přičítá/odečítá omezené offsety s přenosem přes bajty. | Šířka a endianita jsou implicitní; chybí protokolový kontext. |
| `PatternBased` | `UidGenerator.cs:98–114` | Zrcadlení, opakování prvního bajtu a krátké sekvenční vzory. | Jde o obecné vzory, nikoli o validní UID generátor. |
| `ChecksumBrute` | `UidGenerator.cs:116–127` | Mění poslední bajt v rozsahu bajtové hodnoty. | Název je zavádějící: neověřuje typ, polohu ani pravidla kontrolního součtu. |
| `ManufacturerPrefix` | `UidGenerator.cs:129–161` | Zachovává první bajt a vytváří varianty zbytku. | Zachování prvního bajtu nedokazuje výrobce ani přidělovací pravidla. |

### 2.2 Potvrzené nálezy původního generátoru

| ID | Závažnost / jistota | Místo | Nález a důsledek |
|---|---|---|---|
| GEN-001 | Medium / Confirmed | `UidGenerator.cs:14–42` | `maxCandidates` se aplikuje až přes závěrečné `Take`, po vytvoření celé množiny a deduplikaci. Limit tedy omezuje vrácený výstup, ne práci ani paměť před jeho vrácením. |
| GEN-002 | Medium / Confirmed | `UidGenerator.cs:14–42` | Nejsou validovány záporné, nulové ani extrémní hodnoty `maxCandidates`; záporná hodnota může způsobit výjimku až při enumeraci. |
| GEN-003 | Medium / Confirmed | `UidCandidate.cs:16–36` | Rovnost a hash porovnávají pouze bajty UID, nikoli `Protocol`. Stejné bajty v různých protokolových kontextech by se slily do jedné položky. |
| GEN-004 | Medium / Confirmed | `UidGenerator.cs:45–161` | Všechny strategie zapisují `Protocol = "ISO14443-A"` bez ohledu na délku a skutečný původ vstupu. Výstup není validován proti anticollision/UID pravidlům ani proti konkrétní rodině čipů. |
| GEN-005 | Low / Confirmed | `UidGenerator.cs:129–161` | Pro delší suffix používá systémový RNG; opakovaný běh není reprodukovatelný a nelze jej deterministicky znovu vytvořit jen ze vstupu. |
| GEN-006 | Medium / Confirmed | `UidPatternAnalyzer.cs:7–78` | Analýza společného prefixu a entropie používá nejkratší délku; při smíšených délkách se tiše ignorují koncové bajty delších vzorků. |
| GEN-007 | Medium / Confirmed | `UidPatternAnalyzer.cs:80–98` | Sekvenční analýza zkracuje každou hodnotu na nejvýše osm bajtů a porovnává je jako big-endian čísla. Delší hodnoty se mohou falešně slít. |
| GEN-008 | Medium / Confirmed | `CandidateScorer.cs:11–51` | Skóre porovnává průměr entropie pozic v datasetu s entropií bajtů uvnitř jednotlivého kandidáta. Jde o různé statistické prostory; tato složka skóre není matematicky podložena. |
| GEN-009 | Medium / Confirmed | `ChecksumAnalyzer.cs:8–49`, `UidPatternAnalyzer.cs:100–125` | XOR/LRC shoda je vyhodnocena obecně bez protokolové specifikace. Náhodná shoda se může prezentovat jako checksum, přestože není doložena pozice, pokrytí ani konkrétní varianta. |
| GEN-010 | Medium / Confirmed | `ManufacturerPrefixAnalyzer.cs:8–24` | Výrobce je odvozován jen z prvního bajtu bez kontroly technologie, délky, UID formátu a autoritativního registru. Výsledek nelze považovat za spolehlivou identifikaci výrobce. |
| GEN-011 | High / Confirmed | `EvidenceLog.cs:11–56` | Evidence ukládá objekt kandidáta včetně surových bajtů a do detailu analýzy zapisuje surový prefix. Historie tak může uchovat citlivé identifikátory. |
| GEN-012 | Medium / Confirmed | `EvidenceLog.cs:11–79` | Evidence nemá limit počtu záznamů ani velikosti textového detailu. Dlouhodobé použití může neomezeně růst v paměti. |
| GEN-013 | Low / Confirmed | `tests/PM5Control.Core.Tests/WirelessSecurityLabTests.cs` | Testovací soubor v této revizi obsahuje testy bezdrátového AP analyzátoru, nikoli regresní testy výše uvedených RFID generátorů a analyzátorů. |

**Doporučené zacházení:** původní generátor nepřenášet do živé RF cesty. Pokud bude někdy zachován pro čistě syntetické fixture, musí dostat předběžné validace vstupů a limitů, deterministický seed, typově oddělené syntetické hodnoty, protokolově scoped identitu, explicitní statistické definice a omezenou/redigovanou evidenci. Tyto opravy nejsou v tomto commitu implementovány v původním C# repozitáři.

## 3. Současný syntetický engine v ProxmarkStudio

Primární implementace: [syntheticResearchEngine.ts](../src/services/syntheticResearchEngine.ts). Testy: [command-center.test.mjs](../scripts/command-center.test.mjs) a [rfid-golden-fixtures.test.mjs](../scripts/rfid-golden-fixtures.test.mjs).

### 3.1 Co skutečně dělá

- Má vlastní namespace `PM3-SIMFIX-V1` a pevnou osmibajtovou syntetickou reprezentaci.
- `createSyntheticSeed` normalizuje scénář a protokolový simulační scope.
- Generování je deterministické pro stejný scénář, seed material a strategii.
- Výstupní limit je kontrolován během generování; aktuální hard cap je 100 000 fixture.
- Deduplikace používá přesnou množinu tokenů; nejde o Bloom-only rozhodování.
- Analýza vrací agregované metriky a checksum pouze jako heuristický hint.
- Výrobce zůstává `unknown`, protože chybí ověřený protokolový registr.
- Evidence neukládá samotné fixture tokeny ani jejich bajty.

### 3.2 Rozdíly a omezení

| Oblast | Současné chování | Hodnocení |
|---|---|---|
| Bit/nibble změny | Mutace pouze syntetického osmibajtového základu. | Vhodné pro simulátor, ne pro RF kandidáty. |
| Sekvenční změny | BigInt aritmetika s pevnou šířkou a kontrolou přetečení. | Přesnější než původní zkracování na osm bajtů; stále pouze simulace. |
| Pattern values | Pevná sada syntetických vzorů. | Nejde o protokolový generátor. |
| Checksum variants | Mění poslední bajt. | Název zůstává pouze koncepční; nejde o checksum brute/validátor. |
| Manufacturer prefix | Zachová první bajt syntetického základu a používá deterministický PRNG pro zbytek. | Neidentifikuje ani negeneruje platné výrobní identifikátory. |
| Deduplikace | Token zahrnuje namespace, scénář, protokolový scope a bajty; strategie není součástí identity. | Překryv strategií se sloučí; provenance strategie je proto reprezentována první úspěšnou emisí, ne úplným seznamem zdrojů. |
| Skórování | Frekvence bajtu v dané pozici napříč stejným datasetem. | Heuristické pořadí syntetických fixture, nikoli pravděpodobnost platnosti nebo úspěchu. |

### 3.3 Nálezy a zbytková rizika cílového simulátoru

| ID | Závažnost / jistota | Místo | Nález |
|---|---|---|---|
| SIM-001 | Medium / Confirmed | `SyntheticEvidenceLog.add` | Počet záznamů je omezen, ale délka `note` není. Libovolně dlouhý text může obejít zamýšlený paměťový limit. Test navíc výslovně potvrzuje, že se volný text automaticky nerediguje; poznámka může obsahovat reálný identifikátor. |
| SIM-002 | Low / Confirmed | `generateSyntheticFixtures` / `tokenBytes` | Veřejné TypeScript typy předpokládají správně utvořený objekt; runtime validace seed/token je přísnější než validace všech polí fixture. Strategie fixture se při analýze neověřuje jako člen povoleného enumu. Doplnit negativní testy pro podvržené/deserializované objekty. |
| SIM-003 | Enhancement / Confirmed | `generateSyntheticFixtures`, `analyzeSyntheticFixtures`, `scoreSyntheticFixtures` | Hard cap 100 000 je konečný, ale bez časového rozpočtu nebo cancellation API. Pro mobilní UI je vhodné měřit nejhorší případy a případně zavést přerušitelné dávkování; zatím není doložena reálná výkonová závada. |
| SIM-004 | Enhancement / Confirmed | Deduplikační cesta | Při překryvu strategií se uloží jediná fixture a jedna `strategy` provenance. Pokud bude potřeba auditovat příspěvky všech strategií, bude vhodné agregovat provenance bez duplikace hodnot. |

Položky SIM-001 až SIM-004 jsou nálezy pro následnou cílenou opravu, nikoli důvod považovat syntetický engine za RF generátor. SIM-001 je nejdůležitější zbytkový problém evidence.

## 4. Upstream Iceman — generátorové a související subsystémy

Kontrola stromu je připnuta na `2b427737ac593a1d6946e5ee5f44782d64b27d66`. Následující soupis rozlišuje generátor od slovníku, testovacího vektoru a podpůrné výpočetní infrastruktury.

| Oblast | Zdrojové cesty | Klasifikace a závěr |
|---|---|---|
| Sdílené generátory | `common/generator.c`, `common/generator.h` | Rozsáhlá sada protokolově/produktově specifických generátorových API; zahrnuje HF/LF a více rodin. Není to obecný fuzz framework. Hlavička deklaruje `generator_selftest`; přítomnost selftest funkce sama nedokazuje úplné pokrytí všech API. |
| ID48 | `client/deps/id48/src/id48_generator.c` | Specializovaný generátor v samostatné závislosti; má vlastní testy a pevné testovací vektory. |
| ID48 testy | `client/deps/id48/tests/generator`, `tests/recovery`, `tests/espresso` | Samostatné C testovací targety; ověřují známé vektory, nikoli univerzální fuzzování všech protokolů. |
| Amiitool | `client/deps/amiitool/keygen.c`, `keygen.h` | Samostatný pomocný key-generation modul. Je třeba jej evidovat odděleně od obecných generátorů a neodvozovat z názvu testovací/fuzzovací schopnosti. |
| Slovníky | `client/dictionaries/**` | Verzionované statické vstupní datasety pro různé technologie. Slovník není generátor; jeho původ, licenční/provenance metadata, formát, duplicity a integrita se mají auditovat samostatně. |
| Odvozené slovníky | `tools/mfc/pm3_gen_dictionary.py` | Pomocný skript extrahuje hodnoty z dumpů přes klienta a ukládá je do slovníku. Jde o datový pipeline, ne o bezpečný syntetický fixture generator. Vyžaduje kontrolu vstupních cest, parsování výstupu, chyb a ochrany citlivých dat. |
| Lua automatizace | `client/luascripts/hf_mf_uidbruteforce.lua`, `hf_ntag_bruteforce.lua`, `multi_bruteforce.lua` | Skripty automatizují opakované simulační/testovací operace a vstupní rozsahy. Jsou evidovány jako automatizační/iterativní workflow, nikoli jako obecný fuzz framework. Neprováděla se optimalizace jejich účinnosti. |
| Hardnested | `client/deps/hardnested/**`, `client/resources/hardnested_tables/**` | Specializovaný výpočetní subsystém a podpůrné tabulky; nejde o univerzální generátor fixture. Jeho algoritmické zrychlování není cílem fáze 4. |
| Samostatné LF nástroje | `armsrc/Standalone/lf_*brute.c` | Samostatné firmware aplikace, ne automaticky dostupné jako standardní klientské generátory. Jejich build/deploy cesta se musí posuzovat zvlášť. |
| Testy a fixtures | `client/luascripts/tests/**`, `tools/**test*`, `fpga/tests/**`, Docker `run_tests.sh` | Existují dílčí testy protokolových funkcí, parserů, FPGA a platforem; nejde o jednotnou fuzzovací infrastrukturu. |

### 4.1 Fuzzovací infrastruktura

V rekurzivním stromu připnuté upstream revize nebyla nalezena samostatná obecná integrace AFL, libFuzzer nebo Honggfuzz ani jednotný harness, který by fuzzoval klientské parséry/packet handlery napříč protokoly. To není důkaz, že žádný externí výzkumný harness nikdy neexistoval; je to závěr o kontrolovaném stromu a revizi.

Existující testování je rozdělené:
- C selftesty a testovací targety u vybraných závislostí;
- známé testovací vektory (například ID48);
- Lua skripty v `client/luascripts/tests`;
- Python/C testy v `tools`;
- platformní testovací skripty v `docker/**/run_tests.sh`;
- FPGA simulace a golden data v `fpga/tests`.

**Doporučení pro další fázi:** zavést nejprve bezpečné, čistě lokální fuzz harnessy pro parsery, dekodéry, délkové validátory, serializaci/deserializaci a packet kontrakty s syntetickými daty. Nezačínat fuzzováním živých RF operací, autentizačních pokusů ani funkcí pro získávání tajných klíčů. Každý harness musí mít deterministický seed, limit času/paměti, reprodukovatelný corpus, sanitizer konfiguraci a regresní fixture pro každý nalezený crash.

## 5. Efektivnost — co lze a nelze tvrdit

- Původní C# generátor má prokazatelnou paměťovou režii: vytváří a deduplikuje celou množinu před aplikací `Take(maxCandidates)`. Naměřený čas/RAM není k dispozici.
- C# generátor používá opakované kopírování polí a `HashSet`; bez benchmarku nelze tvrdit, že konkrétní strategie je nejpomalejší.
- Současný TypeScript simulátor má limit 100 000, deduplikaci přes `Set` a deterministické generování. Nebyl proveden benchmark na Androidu ani na cílovém Proxmark5/BWM.
- Upstream Iceman generátory jsou specializované moduly. Bez samostatného testu každé API a cílové platformy se nesmí zobecnit výkon nebo bezpečnost.
- Hardnested tabulky a specializované výpočetní subsystémy se nesmějí označovat jako fuzzing.

## 6. Testovací matice pro pokračování

| ID | Test | Očekávaný výsledek |
|---|---|---|
| T4-01 | Původní generátor: limit 0, záporný, 1, běžný a extrémní | Předvídatelná validace limitu; žádné generování nad limit. |
| T4-02 | Deduplikace stejných bajtů ve dvou protokolových scope | Hodnoty se nesloučí, pokud se liší identita protokolu. |
| T4-03 | Smíšené délky, prázdné/null vzorky, hodnoty nad 8 bajtů | Explicitní odmítnutí nebo oddělená analýza; žádné tiché zkracování. |
| T4-04 | Entropie a skóre na ručně spočítaných fixture | Jedna definovaná statistická veličina a doložitelný výpočet. |
| T4-05 | XOR/LRC náhodné shody a protokolové golden vectors | Heuristika se nesmí prezentovat jako potvrzený checksum bez profilu. |
| T4-06 | Neznámý manufacturer prefix a různé UID délky/technologie | Výsledek unknown, pokud chybí validovaný registr. |
| T4-07 | Evidence s dlouhou poznámkou a citlivým vzorkem | Délkový limit a redakční politika; žádné surové identifikátory v historii/exportu. |
| T4-08 | Seed opakování a změna verze/strategie | Reprodukovatelný výstup nebo explicitní změna reproducibility scope. |
| T4-09 | Deserializované/podvržené synthetic fixture objekty | Stabilní validační chyba, ne nekontrolovaný TypeError. |
| T4-10 | Fuzz parserů a packet dekodérů se syntetickým corpus | Žádný crash, OOB přístup, nekonečná smyčka ani neomezená alokace. |
| T4-11 | Přerušení/timeout/odpojení během dávkového zpracování | Čistý cancellation stav, bez automatického opakování nejistých operací. |
| T4-12 | Android worst-case simulátor benchmark | Naměřený čas, peak heap a odezva UI; limit se nastaví podle měření. |

## 7. Stav a rozhodnutí

### Uzavřeno staticky
- [x] Rozlišení původních šesti strategií od současných syntetických strategií.
- [x] Zdrojový audit všech šesti původních strategií.
- [x] Audit analyzátoru, scoreru, checksum/manufacturer heuristik a evidence.
- [x] Inventura významných upstream generátorových, slovníkových a podpůrných subsystémů.
- [x] Kontrola přítomných testovacích cest a fuzz infrastruktury.
- [x] Záznam nálezů a testovací matice.

### Zůstává otevřeno
- [ ] Opravit původní C# generátor v jeho zdrojovém repozitáři nebo formálně rozhodnout o jeho archivaci; není součástí tohoto cílového commitu.
- [ ] SIM-001: omezit velikost evidence poznámek a rozhodnout redakční politiku.
- [ ] SIM-002: doplnit runtime validaci všech polí syntetických fixture a negativní testy.
- [ ] SIM-003: změřit worst-case výkon na Androidu a podle výsledku zavést cancellation/batching.
- [ ] SIM-004: zvážit vícezdrojovou provenance při deduplikaci strategií.
- [ ] Spustit samostatné upstream C testy tam, kde to build prostředí umožňuje.
- [ ] Fuzzovat parsery a packet hranice v samostatné navazující testovací etapě.
- [ ] Provedení PM5/BWM testů zůstává samostatnou HW validační bránou.

**Závěr:** Fáze 4 je dokončena jako statická inventura a audit. Není uzavřena jako implementační oprava všech původních zdrojů ani jako dynamická fuzz/HW validace. Další logický krok je fáze 5 – kontrola integrace, parity a provozních hranic v ProxmarkStudio; SIM-001/002 se mají zařadit do navazující opravné dávky.
