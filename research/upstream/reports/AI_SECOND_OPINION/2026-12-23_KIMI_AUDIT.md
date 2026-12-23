# Kimi — nezávislý technický audit šesti algoritmických modulů RFID Research Engine

- Autor: Kimi
- Datum předání do konverzace: 2026-12-23
- Typ: nezávislý technický audit
- Stav ověření: tvrzení Kimi; dosud neprovedena nezávislá kontrola ChatGPT
- Metoda načtení deklarovaná Kimi: veřejné CDN zrcadlo cdn.jsdelivr.net/gh/<repo>@<commit>, protože GitHub REST API bylo z jeho prostředí nedostupné.

## 0. Potvrzení načtených zdrojů

Kimi uvedl, že načetl přesně tyto soubory z připnutých commitů a nepoužil odhady:

**Původní implementace** — sirvan0010-alt/proxmark @ 15f8ef07aa90f8b612373632a2011356aca78065, src/PM5Control.Core/WirelessSecurityLab/Rfid/:
1. UidGenerator.cs
2. UidPatternAnalyzer.cs
3. ChecksumAnalyzer.cs
4. ManufacturerPrefixAnalyzer.cs
5. CandidateScorer.cs
6. EvidenceLog.cs

Podpůrné typy: UidCandidate.cs (včetně UidEqualityComparer), FuzzingStrategy.cs, PatternReport.cs (včetně enumu ChecksumType), README.md složky. Z testů pouze tests/PM5Control.Core.Tests/WirelessSecurityLabTests.cs; podle Kimi netestuje žádný ze šesti modulů a pokrývá pouze RogueApAnalyzer.

**Integrační vrstva** — sirvan0010-alt/ProxmarkStudio @ cee64cbe2e2480c18746438a83636ec78f166133, branch feature/wireless-workbench:
7. src/services/syntheticResearchEngine.ts
8. docs/RFID_RESEARCH_ENGINE_PORT.md
9. tests/golden/fixtures/README.md a popisy šesti golden fixture souborů.

**Upstream reference** — RfidResearchGroup/proxmark3 @ 86a854f88975fe39fcbea6e852518edbb53e2d74:
README a common/crc16.c. Upstream je podle Kimi kontextový zdroj pro checksumy; šest modulů je původní kód, nikoli port z upstreamu.

Kimi uvedl, že nenačetl kompletní frontend strom src/ ProxmarkStudia, ale všechny přímo relevantní soubory ano. Deklaroval, že GitHub REST API nebylo dostupné a použil jsDelivr CDN přesně připnutých commitů včetně SHA hashů souborů z listingů.

## 1. Shrnutí celkového stavu

Kimi popisuje šest modulů jako offline laboratorní pipeline: generování kandidátů → analýza vzorů → detekce/checksumy → heuristika výrobce → skórování → evidence. Architekturu hodnotí jako čistě separovanou a offline. P0 kritickou chybu nenašel; podle jeho zjištění žádný modul nekomunikuje s hardwarem a žádný neslouží k autentizaci.

Hlavní problémy podle Kimi:
- pozdní limit generátoru a nevalidovaný vstup;
- statisticky neplatné porovnání entropií ve skórování;
- nedeterminismus generátoru;
- evidence uchovávající surové hodnoty bez hranic;
- nefunkční/dead metric PrefixConfidence.

Kimi dále tvrdí, že TS port většinu těchto vad opravil, ale zavedl vlastní rozdíly: per-strategy kvóta může snižovat počet výstupů, seed ignoruje protocolScope, dokument uvádí maximum 500 výstupů a kód povoluje 100 000, a port není věrný v množině pattern strategií.

## 2. Samostatný audit jednotlivých souborů

### 2.1 UidGenerator.cs

GenerateCandidates podle Kimi spouští vybrané strategie, vkládá výsledky do HashSet<UidCandidate> s deduplikací přes UidEqualityComparer a až následně aplikuje Take(maxCandidates).

Popis strategií:
- bit-flip: 8·L emisí;
- nibble mutace: 32·L, včetně nezměněné hodnoty pro nibble = původní;
- sekvence ±10 přes TryAddOffset;
- patterny: reverse, opakování prvního bytu, vzestupné posloupnosti pouze pro L≤4;
- checksum brute: 256 hodnot posledního bajtu;
- manufacturer prefix: pro krátké suffixy exhaustivně, pro delší suffixy náhodné varianty.

Kimi uvádí, že TryAddOffset je korektní i pro záporné offsety a že neúspěšné mutace jsou zahozeny. Uvádí počty emisí před Take: L=2 → 869, L=3 → 66 188, L=4 → 791, L=7 → 658, L=10 → 778. Pro L=3 tedy vzniká přes 66 tisíc alokací polí a HashSet záznamů bez ohledu na výstupní limit.

Robustnost: baseUid null vyvolá výjimku; prázdné pole vrací prázdný výsledek. maxCandidates není validováno: 0 vede k prázdnému výsledku až po plné práci; záporné číslo vyvolá ArgumentOutOfRangeException až po vygenerování; horní hranice chybí.

Nálezy: pozdní materializace (P1), nevalidovaný limit (P1), identita v nibble strategii (P3), nekonzistentní pokrytí patternů pro L≤4 vs L>4 (P2).

### 2.2 UidPatternAnalyzer.cs

Analyze počítá společný prefix, per-position Shannon entropii, aritmetickou posloupnost a XOR/LRC checksum posledního bytu.

Kimi označuje PrefixConfidence za dead metric: FindCommonPrefix vrací prefix společný všem vzorkům, takže matching == list.Count vždy; confidence je proto konstanta 1.0 nebo 0.0.

DetectSequential převádí maximálně prvních 8 bytů na long big-endian. Delší hodnoty se zkracují; dva vzorky stačí k detekci posloupnosti; duplicitní hodnoty mohou způsobit diff == 0 a false. DetectChecksum vyžaduje stejné délky a alespoň dva vzorky; XOR test má přednost před LRC. Null elementy mohou způsobit NullReferenceException. Chování prázdného elementu závisí na jeho pozici.

Nálezy: dead metric (P2), truncace na 8 bytů (P2), chybějící validace elementů (P2), nezdokumentovaná priorita XOR>LRC (P3).

### 2.3 ChecksumAnalyzer.cs

DetectChecksumType zkouší XOR přes všechny byty kromě posledního a potom LRC jako dvojkový doplněk součtu. RecalculateChecksum přepočítá XOR/LRC a připojí je. Enum ChecksumType obsahuje Bcc a Crc, ale RecalculateChecksum pro ně vrací null.

Kimi uvádí, že upstream common/crc16.c obsahuje parametrizovanou rodinu CRC-16 (CRC-A, X-25, XMODEM). Zároveň upozorňuje, že XOR shoda na jednom vzorku může nastat náhodně s pravděpodobností 1/256 a DetectChecksumType nemá koncept confidence.

Nálezy: mrtvé enum hodnoty Bcc/Crc (P2), absence confidence u jedno-vzorkové detekce (P2). Samotný XOR/LRC výpočet hodnotí jako správný.

### 2.4 ManufacturerPrefixAnalyzer.cs

Obsahuje statickou tabulku sedmi prefixů (0x04 NXP, 0x08 Infineon, 0x28 TI, 0x30 ST, 0x39 EM Micro, 0x40 Atmel, 0x50 MIFARE/NXP) a GenerateWithPrefix doplňuje zbytek pomocí RNG.

Kimi namítá, že lookup prvního bytu není podmíněn protokolem ani délkou. U 7-bytových ISO14443-A UID se výrobce podle jeho výkladu identifikuje v prvních třech bytech; 0x50 jako MIFARE/NXP je zavádějící, protože MIFARE je značka a 0x50 není standardní RID. TS port tabulku zrušil a používá unknown.

GenerateWithPrefix je nedeterministický, nemá deduplikaci ani horní limit maxCount. length < 1 vede k tichému yield break; length == 1 může opakovaně generovat samotný prefix.

Nálezy: výrobce bez protokolového kontextu/confidence (P1), nedeterminismus a duplicity (P1), tichý yield break (P3).

### 2.5 CandidateScorer.cs

Skóre podle Kimi: prefix shoda 0.4 + entropní term 0.3 + checksum shoda 0.3, clamp [0,1], zaokrouhlení na tři desetinná místa, sestupné řazení.

Kimi potvrzuje jako prokázaný problém porovnávání report.ByteEntropy (entropie jedné pozice napříč vzorky) s candEntropy (entropie histogramu bytů uvnitř jednoho kandidáta). Jde o statisticky nesrovnatelné veličiny; term navíc může zvýhodňovat kandidáty s opakovanými byty. avgEntropy se přepočítává pro každého kandidáta.

Prázdné cand.Uid může získat 0.3 bodu zdarma. Scorer mutuje cand.Score na sdílených record instancích. OrderByDescending v .NET je stabilní.

Nálezy: neplatné porovnání entropií (P1), body zdarma pro prázdný kandidát (P2), opakovaný výpočet Average (P3), vedlejší efekt mutace (P3).

### 2.6 EvidenceLog.cs

EvidenceLog používá lock, ale GetEvidence vrací AsReadOnly() – živý pohled na vnitřní list, nikoli snapshot. Souběžné čtení během Add může vyvolat InvalidOperationException. Log nemá hranice růstu a LogGeneration/LogExplicitEmulation uchovávají surové UID byty.

Nálezy: neomezený růst (P1), retence surových hodnot (P1, privacy), živý view místo snapshotu (P2).

## 3. Integrační vrstva syntheticResearchEngine.ts

Kimi označuje TS port za nový kód s vlastními vadami:

T-1: seedBytes hashuje scope + seedMaterial, ale nikoli protocolScope; scénáře lišící se jen protocolScope mohou mít identické byty.

T-2: perStrategyLimit = ceil(max/enabled) může promrhat kvótu strategie s malým přirozeným prostorem. Kimi tvrdí, že při maxCandidates=200 a 6 strategiích se emituje 160/200, přestože bit-flip a nibble mají nevyužitou rezervu.

T-3: sequentialPatternDetected vyžaduje unique >= 3 a konstantní krok přes všechny hodnoty včetně duplicit; posloupnost 1,2,2,3 podle Kimi vede k false negative.

T-4: RFID_RESEARCH_ENGINE_PORT.md říká hard maximum 500 outputs, kód povoluje MAX_FIXTURES = 100 000.

T-5: checksumHint obsahuje variantu unsupported, která se nikdy negeneruje.

T-6: pattern strategie TS nejsou věrné C# (alternace 0x55/0xAA a 0x00/0xFF vs vzestupné posloupnosti pro L≤4). Dokument říká not a byte-for-byte port, ale inventář slibuje udržení a opravu šesti strategií.

T-7: analyzeSyntheticFixtures/scoreSyntheticFixtures vyžadují alespoň dva vzorky, zatímco C# prázdný vstup vrací prázdný report.

T-8: entropie a frekvence ve skórování počítají všechny vzorky včetně duplicit, zatímco duplicateCount duplicity samostatně hlásí; kontrakt není jasný.

T-9: pozitivní nálezy: deterministický xorshift PRNG, BigInt bez truncace, striktní validace tokenů, bounded evidence, explicitní unknown výrobce a metadata-only log.

Kimi navíc uvádí, že assertSyntheticFixture volá normalizeScope, který na ne-string vstupu hází TypeError místo srozumitelné chyby (P3).

## 4. Společný architektonický audit

1. Duplicitní XOR/LRC logika v UidPatternAnalyzer, ChecksumAnalyzer a inline v TS portu.
2. Překrývání generování mezi ManufacturerPrefixAnalyzer.GenerateWithPrefix a UidGenerator.GenerateManufacturerPrefix.
3. Nekonzistentní validace limitů, prázdných UID, null elementů a tichých výstupů.
4. C# a TS se liší v minimálním počtu vzorků, množině patternů, duplicitách posloupnosti a entropii; bez společného kontraktu a golden vektorů se budou rozcházet.
5. Hlavní náklad C# pipeline podle Kimi tvoří alokace kandidátů, nikoli kopírování mezi moduly.
6. Riziko dvojí údržby C# a TS.

Verdikt Kimi: zachovat šest samostatných modulů, ale sjednotit je nad sdíleným jádrem pro checksumy, entropii/posloupnost, validaci a seed kontrakt včetně protocolScope. Nepřepisovat systém.

## 5. Konsolidovaný seznam chyb podle Kimi

ID | Popis | Soubor | Závažnost | Jistota
---|---|---|---|---
B-1 | Take(maxCandidates) až po plné materializaci; pro L=3 až cca 66k alokací | UidGenerator.cs | P1 | vysoká
B-2 | Nevalidovaný maxCandidates (0/negativní/bez horní hranice) | UidGenerator.cs | P1 | vysoká
B-3 | Surové UID byty v evidenci, neomezený růst, živý view | EvidenceLog.cs | P1 | vysoká
B-4 | Porovnání nekompatibilních entropií | CandidateScorer.cs | P1 | vysoká
B-5 | Nedeterministický manufacturer výstup | ManufacturerPrefixAnalyzer.cs, UidGenerator.cs | P1 | vysoká
B-6 | First-byte výrobce bez protokolu/délky/confidence; 0x50 MIFARE/NXP zavádějící | ManufacturerPrefixAnalyzer.cs | P1 | vysoká
B-7 | UidEqualityComparer ignoruje Protocol | UidCandidate.cs | P2 | vysoká
B-8 | PrefixConfidence je konstanta 1.0/0.0 | UidPatternAnalyzer.cs | P2 | vysoká
B-9 | Sekvenční detekce truncuje na 8 bytů | UidPatternAnalyzer.cs | P2 | vysoká
B-10 | Bcc/Crc v enumu bez implementace | PatternReport.cs / ChecksumAnalyzer.cs | P2 | vysoká
B-11 | Null elementy v Analyze → NRE; prázdné kandidáty ve scoreru získají body zdarma | UidPatternAnalyzer.cs / CandidateScorer.cs | P2 | vysoká
B-12 | Duplicitní XOR/LRC logika | C# a TS | P2 | vysoká
B-13 | T-1 až T-6 nálezy integrační vrstvy | syntheticResearchEngine.ts | P1/P2 | podle sekce 3
B-14 | Nibble emituje identitu; pattern pokrytí jen L≤4; drobnosti pořadí | UidGenerator.cs | P3 | vysoká

## 6. Konkrétní optimalizace navržené Kimi

1. Ohraničená generace: validovat maxCandidates (1…100 000), generovat strategie lazy a zastavit po dosažení limitu. Kimi uvádí, že tím lze snížit práci a paměť. Změna pořadí výstupu by vyžadovala zafixovat pořadí strategií.
2. Deterministický manufacturer: seeded PRNG, například SplitMix64, a deduplikace.
3. Sdílené checksum jádro: jedna třída, analyzér a scorer ji volají; Kimi navrhuje doplnit parametrizovanou CRC-16 rodinu podle common/crc16.c (CRC-A, X-25, XMODEM). Upozorňuje, že CRC UID samotného není standardní operace a CRC má být obecná služba pro frame payloady.
4. Oprava scoreru: entropní term nahradit per-position log-likelihood podle frekvencí z reportu; změna pořadí vyžaduje regresní golden testy.
5. Evidence: metadata-only záznamy, pevný limit a snapshot místo live view; pro konkrétní kandidáty navrhuje session referenci s TTL.
6. PrefixConfidence: skutečně spočítat, nebo odebrat z reportu.
7. TS kvóta: předávat nevyužitou kvótu dalším strategiím.
8. TS seed: zahrnout protocolScope do FNV vstupu; znamenalo by to regeneraci golden vektorů.

## 7. Alternativní algoritmické návrhy

Kimi uvádí:
- minimal safe fix: opravy limitů, determinismu, evidence a scoreru;
- streaming pipeline: IEnumerable, CancellationToken, ReadOnlySpan<byte>, pooled klíče, histogramy v jednom průchodu;
- coverage-based generování: iterativní expanze frontieru podle diverzity/entropie – Kimi samo označuje za složitější a nedoporučuje jako první krok;
- checksumy podle explicitního profilového registru, protože checksum je vlastnost protokolu, nikoli dat.

Tyto návrhy jsou archivovány jako tvrzení a návrhy Kimi, nikoli jako schválené úkoly. Algoritmické návrhy rozšiřující generování kandidátů nejsou schváleny k implementaci.

## 8. Benchmarkovací plán

Kimi nenaměřil výsledky. Navrhl harness BenchmarkDotNet nebo Stopwatch pro C# a Node.js CPU profiling/process.memoryUsage pro TS; fixní dataset seedů; 30 opakování; medián + IQR. Metriky: čas, alokovaná paměť, počet výsledků, unikátní výsledky, duplicity, pokrytí syntetických scénářů a determinismus. Scénáře S1–S5 zahrnují generování, analýzu, skórování a evidenci. Všechny výsledky jsou výslovně nenaměřené.

## 9. Návrh regresních testů

Kimi navrhl testy běžných, hraničních, neplatných, prázdných a extrémních vstupů; determinismu; duplicit; golden vektorů; C# vs TS kontraktů; limitů evidence a poznámek; a regresí výkonu. Jde o návrhy testů, nikoli o tvrzení, že byly spuštěny.

## 10. Prioritizovaný plán implementace podle Kimi

Fáze 1: P1 limity, bounded evidence, seed, sjednocení dokumentovaného limitu 500 vs 100k.
Fáze 2: scorer, deterministický PRNG, kvóty, duplicity v sekvenční detekci.
Fáze 3: sdílené checksum jádro, protocol-aware equality, PrefixConfidence, delší sekvence, odstranění duplicitní logiky.
Fáze 4: P3 drobnosti, mrtvý typ unsupported, zdůvodnění pattern divergence.

Kimi navrhuje samostatné PR pro každou fázi a verzování C#/TS kontraktů společně s golden vektory. Tento implementační plán není schváleným plánem projektu.

## 11. Otázky a nejasnosti podle Kimi

1. Má být maxCandidates v TS 500 podle dokumentu, nebo 100 000 podle kódu?
2. Má analýza počítat entropii/frekvence přes všechny vzorky včetně duplicit, nebo přes unikátní množinu?
3. Je záměrné, že TS pattern strategie generují jiné vzory než C#?
4. Má být původní nezměněné UID platným kandidátem?
5. Je nedeterminismus manufacturer strategie v C# přijatelný?
6. Kdo je reálným spotřebitelem C# modulů – produkční kód nebo referenční specifikace?
7. Má být evidence propojena se session/work order systémem?
8. Má se PrefixConfidence opravit, nebo odebrat?

## Závěrečný verdikt Kimi

Kimi hodnotí řešení jako dobrý základ, který není třeba přepisovat. Doporučuje opravit P1 nálezy, sjednotit kontrakty a zachovat samostatné moduly nad sdíleným jádrem. Žádné změny v repozitářích neprovedl a benchmarková čísla nevymýšlel.

---

## Archivní poznámka a omezení

Tento dokument zachycuje obsah auditu Kimi předaný uživatelem. Jde o tvrzení a návrhy Kimi, nikoli o potvrzené závěry projektu. Nálezy mají stav HYPOTHESIS, dokud nebudou nezávisle ověřeny proti přesným zdrojům, testům a dokumentovaným kontraktům. Některé návrhy Kimi rozšiřují generování nebo pokrytí kandidátů; nejsou tímto archivováním schváleny k implementaci.