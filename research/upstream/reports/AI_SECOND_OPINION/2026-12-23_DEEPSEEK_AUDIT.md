# DeepSeek — nezávislý technický audit

- Autor: DeepSeek
- Datum předání do konverzace: 2026-12-23
- Typ: nezávislý technický audit
- Stav ověření: tvrzení DeepSeek; dosud neprovedena nezávislá kontrola ChatGPT
- Zdroje a revize: ProxmarkStudio @ cee64cbe2e2480c18746438a83636ec78f166133; proxmark @ 15f8ef07aa90f8b612373632a2011356aca78065; upstream RRG @ 86a854f88975fe39fcbea6e852518edbb53e2d74.

## 0. Potvrzení skutečně načtených zdrojových souborů

Podařilo se načíst (obsah ověřen):

Repozitář | Soubor | Poznámka
---|---|---
sirvan0010-alt/ProxmarkStudio @ cee64cbe | src/services/syntheticResearchEngine.ts | Přímý blob odkaz selhal; načteno přes raw.githubusercontent.com (216 řádků).
sirvan0010-alt/ProxmarkStudio | src/services/em410xFrameScanner.ts | 30 řádků.
sirvan0010-alt/ProxmarkStudio | src/services/em410xFrameValidator.ts | 44 řádků.
sirvan0010-alt/ProxmarkStudio | src/services/em410xIdentifierDecoder.ts | 28 řádků.
sirvan0010-alt/ProxmarkStudio | src/services/felicaFrameDecoder.ts | 42 řádků.
sirvan0010-alt/ProxmarkStudio | src/services/iso14443AtsDecoder.ts | 68 řádků.
sirvan0010-alt/proxmark @ 15f8ef07 | src/PM5Control.Core/WirelessSecurityLab/Rfid/UidGenerator.cs | 67 řádků.
sirvan0010-alt/proxmark @ 15f8ef07 | .../Rfid/UidPatternAnalyzer.cs | 42 řádků.
sirvan0010-alt/proxmark @ 15f8ef07 | .../Rfid/ChecksumAnalyzer.cs | 19 řádků.
sirvan0010-alt/proxmark @ 15f8ef07 | .../Rfid/ManufacturerPrefixAnalyzer.cs | 17 řádků.
sirvan0010-alt/proxmark @ 15f8ef07 | .../Rfid/CandidateScorer.cs | 24 řádků.
sirvan0010-alt/proxmark @ 15f8ef07 | .../Rfid/EvidenceLog.cs | 25 řádků.
RfidResearchGroup/proxmark3 @ 86a854f8 | Repo struktura (README, dokumentace) | Pouze kontextový upstream; žádný přímý ekvivalent k šesti TS/C# modulům v tomto commitu načten.

Nepodařilo se načíst: Přímý GitHub blob odkaz na syntheticResearchEngine.ts vrátil chybu; obsah byl získán z raw URL na stejném commitu. Žádný soubor nebyl nahrazen odhadem.

Mapování: Šest C# modulů v proxmark (UidGenerator, UidPatternAnalyzer, ChecksumAnalyzer, ManufacturerPrefixAnalyzer, CandidateScorer, EvidenceLog) je v ProxmarkStudio integrováno do jediného TypeScript modulu syntheticResearchEngine.ts. Zbývajících pět TS modulů (em410x*, felicaFrameDecoder, iso14443AtsDecoder) nemá v uvedeném commitu proxmark přímý protějšek – jde o novou protokolově specifickou vrstvu.

## 1. Shrnutí celkového stavu

Celkově: Architektura je účelově oddělená a bezpečnostně uvážlivá (žádné živé operace, explicitní opt-in pro odhalení identifikátoru, bounded limity). Původní C# implementace má dva zásadní nedostatky: (a) nedeterminismus v UidGenerator.GenerateManufacturerPrefix kvůli RandomNumberGenerator.Fill, (b) plnou materializaci kandidátů před oříznutím na maxCandidates, což vytváří zbytečný paměťový tlak. TypeScript port tyto problémy řeší deterministickým PRNG a průběžnými limity (MAX_FIXTURES, perStrategyLimit).

Nejzávažnější nález: em410xFrameScanner.ts alokuje nové pole bits.slice(offset, offset + 64) pro každý kandidátní offset v každém běhu jedniček, což při dlouhém běhu (např. 100 000+ bitů) vede k masivním alokacím a riziku RangeError: Maximum call stack size exceeded při results.push(...validCandidates). To je P1 – výkonnostní a robustnostní problém.

Silná stránka: em410xIdentifierDecoder.ts vyžaduje explicitní revealIdentifier: true a em410xFrameValidator.ts záměrně nevrací payload – secure by default.

## 2. Samostatný audit každého ze šesti souborů

### 2.1 syntheticResearchEngine.ts (TS, ProxmarkStudio)

Modul implementuje deterministický generátor syntetických fixture (generateSyntheticFixtures), analytik (analyzeSyntheticFixtures), skórování (scoreSyntheticFixtures) a bounded evidence log (SyntheticEvidenceLog). Namespace PM3-SIMFIX-V1 a validace vyžaduje přesný tvar NAMESPACE:scope:protocolScope:hex s 8 bajty (16 hex znaků).

Výkonnost: generateSyntheticFixtures je O(maxCandidates × strategie) s průběžným seen Set a perStrategyLimit. analyzeSyntheticFixtures je O(n × 8) pro extrakci bajtů + O(n log n) pro sort celých čísel. scoreSyntheticFixtures je O(n × 8) pro frekvenční mapy + O(n log n) pro sort. Žádné zbytečné duplicity nebyly nalezeny.

Kvalita výsledků: positionEntropyBits používá entropy() vracející bity (0–8 pro bajt), což je správná jednotka. sequentialPatternDetected vyžaduje unique >= 3, což je konzervativní. checksumConfidence: 'heuristic' je čestné označení.

Robustnost: Vstup je validován: assertSyntheticSeed, assertSyntheticFixture, Number.isInteger(maxCandidates), MAX_FIXTURES = 100_000, MAX_EVIDENCE = 100_000. Determinismus je zajištěn FNV-1a + xorshift bez Math.random().

Architektura: Monolitický soubor integruje generování, analýzu, skórování a log; P3 technický dluh, nikoli chyba.

Hlavní nález: scoreSyntheticFixtures používá jako likelihood průměr relativních frekvencí bajtů na pozicích. To je heuristika, nikoli kalibrovaná pravděpodobnost, a je třeba to dokumentovat (P3, vysoká jistota).

### 2.2 em410xFrameScanner.ts

Skenuje bitový proud, hledá běhy >= 9 jedniček (sync), validuje 64bitová okna a preferuje paritně validní kandidáty. DeepSeek považuje algoritmus za správný: 9bitový header, 10 řádků 4 data + 1 parita, 4 sloupcové parity, 1 stop bit = 64 bitů.

Výkonnost – kritický problém: Pro každý offset v běhu se volá bits.slice(offset, offset + 64), což alokuje nové pole délky 64. Při běhu 100 000 jedniček vznikne přibližně 100 000 alokací. Následně results.push(...validCandidates) může při velkém počtu položek způsobit RangeError kvůli limitu argumentů.

Kvalita: Pokud existuje paritně validní okno, nevalidní se zahodí; více validních překryvných oken může vrátit duplicity s různými startBitOffset.

Robustnost: Validuje Array.isArray, length <= 6 400 000 a každý bit 0/1; limit 100 000 kandidátů.

Nálezy B1 a B2: potenciální P1 výkonnostní a robustnostní problém.

### 2.3 em410xFrameValidator.ts

Validuje 64bitový rámec: header (9×1), řádkové parity (10 řádků), sloupcové parity (4 bity) a stop bit (0). Podporuje standard-even a psk-variant. O(64), čistá funkce, kontroluje délku přesně 64, každý bit 0/1 a povolené varianty. DeepSeek hodnotí modul jako vhodně oddělený a testovatelný.

### 2.4 em410xIdentifierDecoder.ts

Po validaci extrahuje 40bitový payload z 10 řádků a převádí na uppercase hex. Neprovádí spekulativní rozdělení facility/card number. Vyžaduje options.revealIdentifier === true. Nález B5: duplicitní volání validateEm410xFrame, pokud již validoval scanner; P2, střední jistota.

### 2.5 felicaFrameDecoder.ts

Dekóduje FeliCa rámec: sync B2 4D, LEN, commandCode, payload, CRC-XMODEM (little-endian). Parsuje Polling Response (command 0x01) a extrahuje IDm, PMm a volitelná data. CRC se počítá přes bytes.slice(2, -2), nikoli sync bajty. Validuje minimální délku, bajty, sync, LEN a profil CRC. Nález B6: resolveProtocolProfile je volán při každém dekódování bez cache; P2, potenciální optimalizace.

### 2.6 iso14443AtsDecoder.ts

Parsuje ATS podle ISO/IEC 14443-4:2018: TL, T0, TA(1), TB(1), TC(1), historické bajty a kompatibilitní mapování. Validuje bajty, TL === bytes.length a offset <= tl. Nález B8: otázka, zda TL musí být vždy rovno celkové délce; podle standardu ano, ale doporučeno ověřit reálné ATS/upstream.

## 3. Společný architektonický audit

- em410xFrameScanner a em410xIdentifierDecoder oba volají validateEm410xFrame – duplicitní validace.
- C# UidGenerator validuje baseUid pouze na null a Length == 0, ne maximální délku; TS má přísnější limity.
- C# GenerateCandidates přijímá byte[] a vrací IEnumerable<UidCandidate>; TS přijímá SyntheticSeed a vrací SyntheticFixture[] – nejde o stejné typy, TS je abstraktnější.
- TS a C# proto nejsou zaměnitelné pro stejné vstupy; rozdíl je třeba dokumentovat.
- felicaFrameDecoder a iso14443AtsDecoder mají podobnou validaci bajtových polí; lze zvážit sdílenou utilitu isByteArray.

## 4. Seznam nalezených chyb

ID | Soubor | Popis | Závažnost | Jistota
---|---|---|---|---
B1 | em410xFrameScanner.ts:22–24 | Alokace bits.slice pro každý offset, GC tlak | P1 | vysoká
B2 | em410xFrameScanner.ts:29 | results.push(...validCandidates), riziko RangeError | P1 | vysoká
B3 | UidGenerator.cs:63–66 | RandomNumberGenerator.Fill činí GenerateManufacturerPrefix nedeterministickým | P1 | vysoká
B4 | UidGenerator.cs:11–24 | Plná materializace kandidátů před Take(maxCandidates) | P1 | vysoká
B5 | em410xIdentifierDecoder.ts:18 | Duplicitní validateEm410xFrame | P2 | střední
B6 | felicaFrameDecoder.ts:23 | resolveProtocolProfile bez cache | P2 | střední
B7 | syntheticResearchEngine.ts:182–184 | Score je průměr relativních frekvencí, nikoli kalibrovaná pravděpodobnost | P3 | vysoká
B8 | iso14443AtsDecoder.ts:27 | Otázka trailing bytes vůči TL | P3 | nízká

## 5. Konkrétní optimalizace navržené DeepSeekem

O1 em410xFrameScanner: Nahradit slice „view“ validátorem validateEm410xFrameAt(bits, offset) bez alokace. Navržen benchmark paměti a času na 1M bitech.

O2 em410xFrameScanner: Nahradit results.push(...arr) smyčkou for (const c of arr) results.push(c), aby se odstranilo riziko RangeError.

O3 UidGenerator.cs: Nahradit RandomNumberGenerator.Fill deterministickým PRNG s explicitním seedem; stejný seed má dávat stejný výstup.

O4 UidGenerator.cs: Přidat průběžný limit uvnitř strategií, aby se omezily alokace.

O5 em410xIdentifierDecoder: Přidat volitelný předaný výsledek validace, aby se validace nemusela opakovat.

O6 felicaFrameDecoder: Cache výsledku resolveProtocolProfile na úrovni modulu.

O7 TS moduly: Sdílená utilita isByteArray(value).

## 6. Alternativní algoritmické návrhy

- Pro EM410x scanner: validace bez alokace, která čte přímo z původního pole.
- Pro C# UidGenerator: deterministický generátor s průběžným limitem.
- Pro scoreSyntheticFixtures: DeepSeek doporučuje zachovat stávající heuristiku a pouze dokumentovat, že nejde o pravděpodobnost.

## 7. Benchmarkovací plán

Společné podmínky: stejný hardware/runtime, stejné vstupní fixture sady, 5 opakování, medián a 95. percentil. Metriky: doba zpracování, paměť, počet výsledků, unikátní výsledky, duplicity, pokrytí syntetických scénářů a stabilita seedu. Navržené velikosti EM410x 1k/10k/100k/1M bitů; FeliCa 6/22/64/256 bajtů; ATS 1/2/20/100 bajtů; SyntheticResearch 10/1k/100k kandidátů. Žádné benchmarkové výsledky nebyly naměřeny.

## 8. Návrh regresních testů

DeepSeek navrhl testy validních/nevalidních EM410x rámců, parity, PSK varianty, prázdných a příliš dlouhých vstupů scanneru, chybného FeliCa sync/LEN/CRC, ATS TL a kompatibilitních hodnot, determinismu SyntheticResearch, limitů 100 000 fixture, neplatného tokenu a determinismu C# generátoru po případné opravě.

## 9. Prioritizovaný plán

- P0: žádné.
- P1: B3 determinismus C# generátoru, B1/B2 scanner alokace a spread, B4 průběžný limit.
- P2: B5 duplicitní validace, B6 cache profilu.
- P3: dokumentace skóre, ověření ATS TL, sdílená validace bajtů.

## 10. Otázky a nejasnosti

1. Je TL v ATS vždy rovno celkové délce ATS?
2. Má syntheticResearchEngine nahradit šest C# modulů 1:1, nebo je integrační vrstvou?
3. Je decodeFelicaPollingResponse pouze interní?
4. Existuje v proxmark commitu frame scanner mimo Rfid složku?
5. Je MAX_FIXTURES = 100 000 dostatečný limit?

## Závěr DeepSeek

Současné řešení je bezpečně navržené a TS port zlepšuje determinismus a paměťové limity oproti C#. Největší slabinou je alokační strategie em410xFrameScanner a nedeterminismus C# UidGenerator. Doporučuje nejprve opravit B3 a B1/B2, poté přidat regresní testy a benchmarky. Žádné změny nebyly v repozitářích provedeny.

---

## Archivní poznámka

Tento dokument zachycuje obsah předaný uživatelem v konverzaci. Jde o výstup DeepSeek, nikoli o potvrzené závěry projektu. Nálezy mají stav HYPOTHESIS, dokud nebudou nezávisle ověřeny proti přesným zdrojům a testům.