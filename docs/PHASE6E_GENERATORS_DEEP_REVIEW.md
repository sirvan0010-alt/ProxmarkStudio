# Fáze 6E — hloubková revize generátorů, analyzátorů a fuzzingu

**Stav:** IN PROGRESS — první zdrojová revize zahájena.  
**Cílový repozitář:** `sirvan0010-alt/ProxmarkStudio`, větev `feature/wireless-workbench`.  
**Výchozí HEAD aplikace:** `cbeeef78f381e449dd124089f5b648df18830f76`.  
**Původní C# zdroj:** `sirvan0010-alt/proxmark` @ `15f8ef07aa90f8b612373632a2011356aca78065`.  
**Cílový simulátor:** `src/services/syntheticResearchEngine.ts` @ blob `181ac4597d10253c76444ebd9f95500a99e2070e`.  
**Historický statický audit:** `PROXMARK5_PHASE4_GENERATORS_AND_FUZZ_AUDIT.md`.

## 1. Cíl a bezpečnostní hranice

Fáze 6E navazuje na již provedenou statickou inventuru fáze 4. Neopakuje ji mechanicky: ověřuje původní závěry proti připnutému zdrojovému kódu, hledá další chyby, porovnává původní C# implementaci s aktuálním syntetickým simulátorem a připravuje testy a bezpečné opravy.

**Rozsah této revize je offline a syntetický.** Nezavádět generování kandidátů do živé RF cesty, automatické autentizační pokusy, emulaci cizích identifikátorů ani obcházení přístupových kontrol. Syntetické fixture nesmějí být zaměnitelné za skutečné UID nebo důkaz protokolové validity.

Původní C# zdroj je samostatný repozitář. Jeho úpravy se nesmějí automaticky provádět v rámci PR #4 cílové aplikace. Nejprve se vyhodnotí, které vlastnosti mají být zachovány jako historický/offline modul a které opravy patří do simulátoru ProxmarkStudio.

## 2. Přesně připnuté zdroje

Původní C# soubory:

| Soubor | Blob SHA |
|---|---|
| `FuzzingStrategy.cs` | `b3b6e9c61733f9393e2d4d17135a4f7d2d8ca2da` |
| `UidGenerator.cs` | `08ea31a59826dfcd2c749bd2535b86d2c0d23dbe` |
| `UidCandidate.cs` | `a58acb70fa54bfbf94c308bebd70fedbff9ff4e0` |
| `UidPatternAnalyzer.cs` | `9b378cb209239bf83c8fd020a071aa82bbb6f7e8` |
| `ChecksumAnalyzer.cs` | `707e28d88a544a6e3d2332604115aa69af9c655e` |
| `ManufacturerPrefixAnalyzer.cs` | `1376afe8b97863480e926826b0514b42de88831a` |
| `CandidateScorer.cs` | `4ef3142aefd10cde0f93a49686d9aee0c0f88b79` |
| `EvidenceLog.cs` | `c12e28db502c70837a83814b1022c471bf125e90` |
| `WirelessSecurityLabTests.cs` | `7da51236ae02197735eb4c0aed42aaf47eb1c5ba` |

Cílový simulátor je TypeScript modul s namespace `PM3-SIMFIX-V1`. Není to přímý port původního C# generátoru a nemá komunikovat s hardwarem.

## 3. První zdrojové nálezy — původní C#

Nálezy níže jsou první revizní závěry z připnutého zdrojového kódu. Jejich priorita a navržené opravy ještě projdou nezávislou adversariální kontrolou.

| ID | Oblast | Předběžný nález | Dopad / potřebné ověření |
|---|---|---|---|
| GEN-001 | Resource bounds | `GenerateCandidates` vytvoří a deduplikuje celý `HashSet` ještě před aplikací `Take(maxCandidates)`. | Výstupní limit neomezuje předchozí CPU/RAM. Dodat testy, které ověří skutečný limit práce, ne pouze počet vrácených položek. |
| GEN-002 | Limit a validace vstupů | `maxCandidates` není validován; nulový i záporný limit se přes LINQ `Take` chová jako prázdný výsledek, nikoli jako explicitní chyba. Není stanoven maximální vstupní rozměr. | Opravit starší nepřesnou formulaci ve fázi 4: záporný limit sám o sobě neznamená výjimku. Stanovit kontrakt pro 0, záporné, extrémní a příliš velké vstupy. |
| GEN-003 | Identita kandidáta | `UidEqualityComparer` porovnává pouze bajty, ignoruje `Protocol` a další identitu. | Stejné bajty v různých protokolových kontextech se mohou sloučit. Testovat rovnost a hash. |
| GEN-004 | Typová/protokolová správnost | Všechny strategie natvrdo zapisují `Protocol = "ISO14443-A"`, bez validace délky, cascade/anticollision pravidel nebo skutečného profilu. | Výstup je obecná mutace bajtů, nikoli ověřený ISO14443-A UID generátor. |
| GEN-005 | Reprodukovatelnost | `ManufacturerPrefix` používá `RandomNumberGenerator.Fill` pro delší suffixy bez injektovatelného seedu. | Výstup nelze reprodukovat pouze z deklarovaného vstupu a strategie. Pro syntetické testy musí být randomness oddělená a deterministicky injektovatelná. |
| GEN-006 | Smíšené délky | Prefix a entropie používají nejkratší délku vzorků; koncové bajty delších vzorků se tiše vynechají. | Explicitně odmítat smíšené délky nebo analyzovat oddělené skupiny. |
| GEN-007 | Sekvenční analýza | Hodnoty se převádějí pouze z prvních nejvýše osmi bajtů do podepsaného `long`. | Delší hodnoty se zkracují; u 8 bajtů může signed overflow změnit pořadí a rozdíly. Použít explicitní šířku/unsigned nebo bezpečnou reprezentaci. |
| GEN-008 | Statistické skóre | Scorer porovnává průměr entropie pozic v datasetu s entropií bajtů uvnitř jednoho kandidáta. | Jde o různé statistické prostory; tato složka skóre nemá doloženou interpretaci. Odstranit nebo matematicky nově definovat. |
| GEN-009 | Checksum semantics | `ChecksumBrute` pouze iteruje všech 256 hodnot posledního bajtu; samostatný analyzer hledá obecnou XOR/LRC shodu. | Název strategie je zavádějící a shoda není protokolový důkaz. Zachovat pouze jako označenou syntetickou mutaci, pokud vůbec. |
| GEN-010 | Manufacturer inference | První bajt se mapuje na výrobce bez technologie, délky, UID formátu a autoritativního registru. | Výsledek musí být `unknown`, dokud není k dispozici ověřený kontext a zdroj. |
| GEN-011 | Evidence privacy | `EvidenceLog` ukládá kandidáta včetně raw UID a do detailu analýzy zapisuje raw prefix. | Citlivé identifikátory mohou zůstat v historii. Evidence má být metadata-only, pokud uživatel výslovně neukládá vlastní laboratorní fixture. |
| GEN-012 | Evidence bounds | `EvidenceLog` nemá limit počtu záznamů ani velikosti detailu. | Dlouhodobý růst paměti. Zavést pevné limity a explicitní chybu bez tichého mazání. |
| GEN-013 | Test coverage | Připnutý `WirelessSecurityLabTests.cs` obsahuje testy rogue-AP analyzátoru, nikoli regresní testy RFID generátorů/analyzátorů. | Původní RFID logika nemá v tomto testovacím souboru přímé regresní krytí. |
| GEN-014 | Candidate mutability | `UidCandidate.Uid` je mutable `byte[]`; custom comparer používá obsah bajtů pro hash. Kandidát lze změnit po vložení do `HashSet`. | Změna pole může porušit invariantu hash kolekce. Ověřit kopírování/immutability a defensive copies. |
| GEN-015 | Prefix confidence | Prefix je vytvořen jako společný prefix všech vzorků; následný výpočet matching/count je proto u neprázdného prefixu tautologicky 1.0. | Pole nevyjadřuje nezávislou míru jistoty. Předefinovat nebo odstranit. |
| GEN-016 | Null/malformed samples | `Analyze` materializuje vstup, ale nevaliduje null položky a některé prázdné/míšené tvary před výpočtem. | Malformované vzorky mohou způsobit výjimky nebo nejednoznačné výsledky. Definovat vstupní kontrakt a testy. |

### Poznámky k šesti strategiím

| Strategie | Skutečná činnost v připnutém C# kódu | Co název nesmí slibovat |
|---|---|---|
| `BitFlip` | Jednobitové mutace vstupního pole. | Neověřuje platnost výsledku. |
| `NibbleByteMutation` | Změny horního a dolního nibble každého bajtu. | Není to protokolový generátor. |
| `IncrementalDecremental` | Omezené ± offsety přes bajty v big-endian pořadí. | Nezná přidělovací pravidla UID. |
| `PatternBased` | Obrácení pořadí, opakování prvního bajtu a krátké číselné vzory pro délky do 4. | Vzory nejsou standardní UID profily. |
| `ChecksumBrute` | Vygeneruje varianty s každou možnou hodnotou posledního bajtu. | Neprovádí výpočet ani ověření konkrétního checksumu. |
| `ManufacturerPrefix` | Zachová první bajt; pro suffix délky 1–2 vyčerpá prostor, pro delší suffix generuje náhodné varianty. | Zachování prvního bajtu neprokazuje výrobce ani přidělení. |

## 4. První revize cílového syntetického simulátoru

### Zachované vlastnosti

- Namespace `PM3-SIMFIX-V1` odděluje fixture od skutečných RF identifikátorů.
- Generování přijímá scénář a seed, nikoli raw UID.
- Výstup má pevnou osmibajtovou syntetickou reprezentaci.
- Generování je deterministické pro stejný scénář, seed a strategii.
- Limit kandidátů se kontroluje před generováním a hard cap je 100 000.
- Výrobce je explicitně `unknown`, pokud chybí ověřený registr.
- XOR/LRC jsou označeny jako heuristika; BCC/CRC nejsou předstírány.
- Evidence neukládá tokeny ani raw fixture bajty; `list()` vrací kopie záznamů.

### Otevřené nálezy simulátoru

| ID | Oblast | Předběžný nález | Další krok |
|---|---|---|---|
| SIM-001 | Evidence note | `SyntheticEvidenceLog.add` neomezuje délku `note`. | Zavést délkový limit a při překročení zápis odmítnout bez změny předchozí evidence. |
| SIM-002 | Runtime validation | `tokenBytes` ověřuje namespace/token, ale analýza plně nekontroluje všechna pole objektu; zejména `strategy` není validována jako člen povoleného enumu. | Testovat podvržené/deserializované objekty, neplatný scope/protocolScope a neplatnou strategii. |
| SIM-003 | Cancellation/performance | Hard cap 100 000 omezuje počet, ale není zde cancellation/time-budget kontrakt. | Nejdříve benchmarkovat worst case na Androidu; cancellation přidat jen pokud měření ukáže potřebu. |
| SIM-004 | Provenance po deduplikaci | Při překryvu strategií zůstává u unikátní fixture jen jedna `strategy` hodnota. | Rozhodnout, zda je potřeba uchovávat množinu původních strategií bez duplikace tokenů. |
| SIM-005 | Seed scope | `seedBytes` odvozuje bajty ze `scope` a `seedMaterial`, nikoli z `protocolScope`; odlišné protokolové scope proto mohou mít shodný byte seed, ale odlišnou identitu tokenu. | Potvrdit, zda je to záměrné sdílení základního scénáře, nebo chyba reproducibility contractu. |

## 5. Ověřovací plán 6E

1. **Zdrojová revize:** potvrdit každý GEN/SIM nález proti přesnému řádku a doplnit závažnost a jistotu.
2. **Nezávislá AI revize:** druhý model dostane stejné připnuté zdroje a hledá chyby v nálezech, včetně nesouhlasu s našimi závěry.
3. **Adversariální revize:** třetí průchod hledá proti-příklady, integer overflow, mutability, malformed/null inputs, resource exhaustion a nejednoznačné statistické interpretace.
4. **Testy:** připravit deterministické unit/property tests pouze pro offline syntetické hodnoty a analyzátory; testovat hranice délky, nulové a záporné limity, deduplikaci, overflow, null/malformed vzorky, reprodukovatelnost a zachování evidence.
5. **Výkon:** měřit CPU, peak memory, počet alokací a odezvu na Androidu/desktopu. Bez měření neuvádět odhad jako benchmark.
6. **Opravy:** měnit pouze potvrzené vady v cílovém simulátoru; každá oprava musí mít regresní test a doložený důvod.
7. **Uzavření 6E:** až po nezávislé revizi, testech, dokumentaci, relevantním CI a explicitním seznamu zbytkových omezení.

Fuzzing se zaměří na lokální parsery, validátory, deserializaci a syntetické vstupy. Nespouštět fuzzing živých RF operací, autentizačních pokusů ani zařízení.

## 6. Nezávislá revize dalšími AI

Externí modely se používají jako nezávislí recenzenti, ne jako autorita. Každý recenzent musí:
- pracovat se stejnými připnutými commity a soubory;
- uvádět přesnou cestu, symbol a důkaz;
- oddělit potvrzenou chybu od hypotézy;
- uvést protipříklad nebo test, který nález prokáže;
- výslovně označit, pokud nemá zdrojový soubor a pouze odhaduje;
- nenavrhovat napojení syntetických kandidátů na živé RF nebo automatické autentizační pokusy.

### Zadání pro nezávislý technický audit

Zkontroluj připnutý C# kód v repozitáři `sirvan0010-alt/proxmark` na commitu `15f8ef07aa90f8b612373632a2011356aca78065`: `FuzzingStrategy.cs`, `UidGenerator.cs`, `UidCandidate.cs`, `UidPatternAnalyzer.cs`, `ChecksumAnalyzer.cs`, `ManufacturerPrefixAnalyzer.cs`, `CandidateScorer.cs`, `EvidenceLog.cs` a `WirelessSecurityLabTests.cs`. Neber tabulku GEN-001 až GEN-016 jako správnou automaticky. Každý bod nezávisle potvrď nebo vyvrať. Hledej zejména resource bounds, skutečné chování LINQ Take pro nulu/záporné hodnoty, integer overflow, endianitu, mutabilitu polí v HashSet, statistickou korektnost entropie/skórování, false-positive checksum/manufacturer inference, null/malformed vstupy, evidenční úniky a chybějící testy. Vrať tabulku: ID, verdict (confirmed/rejected/needs-test), přesný důkaz, severity, reprodukční test, doporučená bezpečná oprava. Rozsah je pouze offline zdrojová revize; nenavrhuj živé RF, brute-force ani autentizační workflow.

### Zadání pro adversariální kontrolu cílového simulátoru

Nezávisle zkontroluj `src/services/syntheticResearchEngine.ts` z ProxmarkStudio na commitu `cbeeef78f381e449dd124089f5b648df18830f76`. Ověř bezpečnostní hranici `PM3-SIMFIX-V1`, runtime validaci podvržených/deserializovaných fixture, determinismus seedů, per-strategy limity, deduplikaci/provenance, checksum heuristiky, scoring, evidence note size a chování při kapacitě. Hledej konkrétní protipříklady a testy. Rozliš skutečnou chybu od záměrného designu. Žádné napojení na hardware nebo živé RFID operace.

## 7. Stav

- [x] Původní C# zdroj načten z přesně připnutého commitu.
- [x] Šest strategií a související analyzátory identifikovány.
- [x] První průchod C# kódem dokončen.
- [x] Cílový TypeScript simulátor porovnán s původním C# návrhem.
- [ ] Nezávislé AI review přijato a porovnáno.
- [ ] Adversariální kontrola dokončena.
- [ ] Rozhodnutí o opravách potvrzených vad.
- [ ] Regresní/property testy doplněny a spuštěny.
- [ ] Benchmark na Androidu a desktopu podle potřeby.
- [ ] Relevantní CI na konečném HEAD úspěšné.
- [ ] Fáze 6E uzavřena.

**Zatím nebyl změněn produkční kód generátoru ani simulátoru.** Tento dokument zaznamenává auditní start a předběžné nálezy, nikoli tvrzení, že byly chyby opraveny.
