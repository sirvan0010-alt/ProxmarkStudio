# RFID Identity / Research Engine — audit C# implementací a AI návrhu (2027-01-01)

## Rozsah a přesné zdroje

Tento audit navazuje na bod 5.2 Master Project Planu ProxmarkStudio. Ověřil jsem jak původní AI návrh dodaný uživatelem, tak skutečné C# implementace v historickém repozitáři `sirvan0010-alt/proxmark`. Předchozí kontrola hledala pouze navržené TypeScript názvy v ProxmarkStudio; to nebyla úplná kontrola skutečného C# zdrojového kódu.

**Skutečné C# zdroje:**
- PR #17 `sirvan0010-alt/proxmark`, větev `feature/rfid-generator-phase6a-audit`, HEAD `9634ed3adc8ef71dc55c5d65c38bc1d5f18c0133`.
- PR #18 `sirvan0010-alt/proxmark`, větev `feature/rfid-validation-manufacturer-registry`, HEAD `c4b7cc044525c58f774c7e56d00e306682aac038`.
- PR #17 CI run `51189583254`: Build and Test SUCCESS.
- PR #18 CI run `53065962524`: Agent Upstream Evidence Gate, Evidence / Claim Audit, Ubuntu, Windows a Integration / Release Readiness Gate — vše SUCCESS.

**Aktivní aplikace:**
- ProxmarkStudio `sirvan0010-alt/ProxmarkStudio`, větev `feature/wireless-workbench`, auditovaný HEAD `2add43202660000f56da522d1614a7c51a4916f4`.
- CI run `53173862633`: required checks, Android/universal, Windows x64, Linux x64, Rust, TypeScript, BLE/transport a RFID protocol tests — vše SUCCESS.

CI v historickém C# repozitáři potvrzuje sestavení a automatické testy daného C# HEAD. Nepotvrzuje správnost všech protokolových tvrzení, převod do TypeScriptu, fyzické RF chování ani kompatibilitu s ProxmarkStudio. PR #17/#18 zůstávají v historickém repozitáři a nejsou náhradou za implementaci v aktivní aplikaci.

## Závěr

C# práce obsahuje užitečné, skutečně implementované základy: immutable identity/data snapshoty s kopírováním bajtů, modelové profily s evidencí zdrojů, validační façade, ISO14443-A cascade/BCC validaci, analýzu vzorků, oddělený registr výrobců a offline generátor raw kandidátů. Není správné ji označit za pouhý textový návrh.

Současně není vhodné tyto třídy mechanicky portovat. C# projekt je samostatná starší aplikace a jeho datové typy, lifecycle a evidence nejsou API ProxmarkStudio. Převzít lze ověřené koncepty a algoritmy po přizpůsobení stávajícím TypeScript službám.

## Nálezy

### ARCH-01 — oddělení identity, pozorování, syntetických kandidátů a příkazového plánu
**Závažnost: High · Jistota: Confirmed**

C# model odděluje `ChipIdentity`, `ChipData`, `CardSnapshot` a `CaptureProvenance`. `ChipIdentity` a `ChipData` kopírují byte arrays při vstupu i výstupu; `UidCandidate` také poskytuje defensive copies. To je dobrý vzor pro TypeScript, ale není to hotový kontrakt ProxmarkStudio.

**Doporučení:** v bodě 5.3.1 vytvořit explicitní typy pro pozorované, operátorem zadané, syntetické a odvozené hodnoty. Nezaměňovat je jedním obecným objektem. Zachovat původní raw data beze změny.

### DATA-01 — provenance je užitečná, ale nedostatečná
**Závažnost: Medium · Jistota: Confirmed**

`CaptureProvenance` v C# obsahuje jen Source, Reader a CapturedAt. Chybí samostatné údaje o zařízení, firmware, klientovi, transportu, verzi profilu, bit/byte order a vazba raw → normalized → derived. EvidenceStatus profilu a HTTPS reference jsou dobrý základ, ale samotná URL není úplná provenance důkazu.

**Doporučení:** rozšířit aplikační model o čas, zařízení/firmware/klienta, transport, verzi profilu, reprezentaci a normalizaci, confidence class a zdrojové reference. Neodvozovat chybějící údaje.

### PROFILE-01 — profilové pokrytí UID a paměti
**Závažnost: Medium · Jistota: Confirmed**

`RfidModelProfileCatalog` explicitně eviduje model, protokol, délky UID, paměťovou jednotku/kapacitu a stav zdroje. Classic 1K/4K profily však deklarují UID délky 4 a 7; 10-byte UID není v těchto profilech pokryto. Validátor Classic dat kontroluje délku Block0, BCC pro čtyřbajtovou UID reprezentaci, zarovnání a horní mez paměti, nikoli úplnou geometrii sektorů/trailerů ani úplnost dumpu.

**Doporučení:** nepřidávat 10-byte podporu odhadem. Ověřit konkrétní model/protokolové profily a rozšířit je jen s důkazem. Rozlišovat partial observation od complete dump.

### STAT-01 — pattern analysis a interpretace prefix confidence
**Závažnost: Medium · Jistota: Confirmed**

C# `UidPatternAnalyzer` již kopíruje vstupní vzorky, zachovává jejich pořadí, vyžaduje alespoň dva vzorky pro obecný XOR/LRC match a alespoň tři stejné délky pro sekvenční korelaci. To opravuje některé nedostatky původního textového návrhu.

Hodnota `PrefixConfidence` je ale pouze poměr délky společného prefixu k nejkratšímu vzorku. Není to statistická confidence ani pravděpodobnost. Vstupní enumerable, počet vzorků a celkový počet bajtů nejsou omezeny a analýza nemá cancellation/time budget.

**Doporučení:** v TypeScriptu pojmenovat metriku `prefixCoverage` (nebo jasně dokumentovat její čistě geometrický význam), zachovat pořadí, vyžadovat dostatek vzorků pro hypotézy a zavést pevné limity počtu vzorků, délky, celkových bajtů, času a AbortSignal.

### CHECK-01 — obecný XOR/LRC není důkaz protokolového checksumu
**Závažnost: Medium · Jistota: Confirmed**

`ChecksumAnalyzer` rozpoznává obecné vztahy XOR/LRC na posledním bajtu. To samo o sobě neurčuje, že pole je checksum ani že patří konkrétnímu RFID profilu. ISO14443-A BCC kontrola je samostatná a pracuje s cascade-level anticollision bloky; tuto hranici je nutné zachovat. Enum obsahuje i BCC/CRC, ale obecná metoda `Detect` je neimplementuje jako obecné CRC/BCC detektory.

**Doporučení:** znovu použít existující `protocolPrimitives.ts` v ProxmarkStudio a profilově specifické validátory. Heuristický nález vždy označit jako hypotézu; neprezentovat jej jako potvrzenou checksum strukturu.

### CAND-01 — offline raw UID kandidáti jsou omezeni, ale nejsou plně resource-bounded
**Závažnost: High · Jistota: Confirmed**

C# `UidGenerator` označuje výstup `RAW/UNVALIDATED`, negeneruje RF operace a má limit 10 000 unikátních výsledků a 64 bajtů vstupu. Má deterministický sampling delších prefix-preserving výstupů, deduplikaci a agregaci zdrojových strategií. To jsou pozitivní změny proti původnímu návrhu.

Zbývá však absence cancellation, wall-clock limitu a celkového byte/allocation budgetu. Limit unikátních výsledků není úplný limit CPU/RAM. Některé strategie mohou zkoušet více kandidátů, než kolik se nakonec uloží. Kandidátní hodnoty jsou stále identity-like varianty, nikoli validované karty.

**Doporučení:** nepřenášet generátor jako obecný credential enumerator. Zachovat oddělení od pozorovaných identit a emulace. Případná implementace v ProxmarkStudio vyžaduje výslovně schválený offline-only lab scope, pouze syntetické nebo operátorem výslovně určené vlastní testovací vstupy, pevné limity počtu/času/paměti a cancellation. Žádné live-reader probing ani automatické použití v emulaci.

### SCORE-01 — skóre je heuristika a kontrakt je slabě svázán s profilem
**Závažnost: Medium · Jistota: Confirmed**

`CandidateScorer` přiděluje body za shodu prefixu a obecný checksum vztah; maximum je 0,7. Skóre není kalibrovaná pravděpodobnost. Scorer nekontroluje, že candidate protocol/profile odpovídá reportu, a spoléhá na konzistenci předaného `PatternReport`.

**Doporučení:** v ProxmarkStudio nepřenášet jako důvěryhodnou confidence. Pokud bude skórování schváleno, musí mít typovaný profil, validovaný report, vysvětlitelný rozpad a výslovný štítek heuristic score.

### HID-01 — model H10301 není codec
**Závažnost: High · Jistota: Confirmed**

C# identity model umí uložit formát, facility code a card number. Není zde kompletní H10301/Wiegand 26-bit bitstream encoder/decoder s parity a golden vectors. Původní `HidProxGenerator` návrh enumeruje facility/card kombinace; to není náhrada formátového codec.

**Doporučení:** případně implementovat pouze typovaný H10301 parser/validator/encoder/decoder s ověřenými vektory, parity a přesným bit order. Neprovádět facility-code sweep ani generování přístupových credential kombinací.

### DUMP-01 — původní Classic dump builder obsahuje strukturální chyby
**Závažnost: Critical · Jistota: Confirmed ze statické kontroly návrhu**

Původní návrh `ClassicDumpBuilder` zapisuje SAK a ATQA do bajtů 5–7 manufacturer blocku, a tím mění pozorovaná data nesprávným způsobem. SAK/ATQA jsou protokolová anticollision data, nikoli hodnoty, které se mají tímto způsobem vložit do manufacturer blocku. Návrh také implicitně doplňuje prázdné sektory/trailery a vytváří hotový memory image. V testu 4K trailerů je rozpor pro block 143: implementace jej klasifikuje jako trailer, test očekává opak.

**Doporučení:** nepřebírat builder. Nejprve read-only parser/validator a BIN/EML round-trip se zachováním všech bajtů a explicitní completeness mask. Žádné implicitní FF transport keys, nulové doplňování, default SAK/ATQA ani přepis all-zero trailerů. Builder syntetických fixture dat musí být samostatný od captured dump converteru.

### CMD-01 — emulation plan musí být deklarativní, ne příkazový runner
**Závažnost: High · Jistota: Confirmed ze statické kontroly návrhu**

Původní `EmulationMemoryPlan` skládá raw command strings. Návrh sám neprokazuje správnost všech přepínačů, escapování cesty odstraňuje uvozovky místo bezpečného argumentového modelu a neověřuje, že cesta skutečně ukazuje na odpovídající dump. Testy kontrolují řetězce, nikoli sémantiku příkazu.

**Doporučení:** vytvořit pouze typovaný deklarativní plán s verzí pinned klienta, typovanými argumenty, preflightem, validací souboru a explicitním potvrzením. Skutečné provedení výhradně přes stávající nativní klient a command queue; žádné automatické replay.

### EVID-01 — EvidenceLog není vhodný jako paralelní evidence store
**Závažnost: Medium · Jistota: Confirmed**

C# EvidenceLog vrací point-in-time kopii kolekce a candidate payload je defensively copied. Analýzu však ukládá jako volný textový řetězec, takže ztrácí strukturovaná histogram/checksum data; čas je získán přímo přes DateTime.UtcNow bez injektovaného clocku. ProxmarkStudio už má RunManifest P0 a wirelessTestLedger.

**Doporučení:** nevytvářet druhý EvidenceLog. Použít `runManifestP0.ts` pro provenance/integritu a `wirelessTestLedger.ts` pro detailní lokální záznamy; zachovat původní technická data.

### FILE-01 — bezpečné ukládání dumpů není vyřešeno
**Závažnost: High · Jistota: Confirmed**

V ProxmarkStudio existuje interní `write_workspace_file`, ale není registrován jako veřejný Tauri command. Jeho současná implementace používá create/truncate a neověřuje finální target symlink. Nesmí být bez úprav vystaven jako obecné write API.

**Doporučení:** nejprve ověřit, zda je veřejný zápis skutečně potřebný. Pokud ano: no-clobber, symlink-safe target validation, velikostní limity, canonical path a regresní testy. Do té doby žádný nový obecný file-write command.

### REUSE-01 — existující služby ProxmarkStudio mají přednost
**Závažnost: Medium · Jistota: Confirmed**

- `protocolPrimitives.ts`: BCC, LRC, CRC a parity helpery.
- `credentialProfileAnalysis.ts`: prefix/suffix, entropy, frekvence, Hamming a sekvenční statistiky; rozšířit místo vytvoření duplicitního `rfidPatternAnalysis.ts`.
- `identityLab.ts`: lokální simulační workflow a AbortSignal; současné limity jsou `Number.MAX_SAFE_INTEGER` a musí se zpřísnit.
- `syntheticResearchEngine.ts`: šest syntetických strategií; zachovat jako syntetický engine.
- `runManifestP0.ts` a `wirelessTestLedger.ts`: provenance a evidence.
- `commandQueue.ts`: serializace a cancellation.
- `rfidScenarios.ts`: existující scénáře.

**Doporučení:** rozšiřovat a testovat tyto moduly; nevytvářet duplicitní engine, evidence ani transport.

### TEST-01 — testy mají zelené CI v C# větvi, ale nevalidují ProxmarkStudio port
**Závažnost: Medium · Jistota: Confirmed**

PR #17 a PR #18 mají zelené CI na přesných uvedených SHA. To je platný důkaz, že C# projekt na těchto HEAD sestavil a jeho automatické testy prošly. Není to důkaz správnosti každého protokolového předpokladu ani test TypeScript implementace. Původní textový návrh obsahoval vadné testy (mimo jiné chybný 4K trailer očekávaný výsledek, dereference prázdného Block0 a neobhajitelnou inference z jediného vzorku); část těchto zjištění byla později opravena v C# větvi. Nepřenášet staré testy bez kontroly jejich aktuální podoby a nezávislých golden vectors.

## Rozhodovací mapa pro ProxmarkStudio

| C# / návrhová oblast | Rozhodnutí |
|---|---|
| `ChipIdentity`, `ChipData`, `CardSnapshot`, `RfidModelProfile`, `ChipIdentityFactory` | Převzít koncept v 5.3.1; doplnit plnou provenance a napojit na existující registry/manifesty. |
| `UidPatternAnalyzer`, `PatternReport` | Převzít pouze popisné statistiky; rozšířit `credentialProfileAnalysis.ts`, přejmenovat prefix coverage, doplnit limity a cancellation. |
| `ChecksumAnalyzer` | Reuse `protocolPrimitives.ts`; oddělit obecné vztahy od profilově ověřených BCC/CRC. |
| `ManufacturerPrefixAnalyzer` | Převzít registry jako versioned data po ověření proti přesnému upstream commit; lookup není důkaz autenticity čipu. |
| `UidGenerator` / `CandidateScorer` | Nepřenášet automaticky; kandidátní generování vyžaduje samostatné offline-only scope rozhodnutí. Skóre označit pouze jako heuristiku. |
| `HidProxGenerator` | Odmítnout enumeraci; případně samostatný H10301 format codec. |
| `ClassicDumpBuilder` | Odmítnout v současné podobě; nejprve read-only parser/validator a round-trip. |
| `EmulationMemoryPlan` | Přepracovat jako typed/manual plan bez přímého runneru. |
| `EvidenceLog` | Nevytvářet paralelní store; adaptovat existující RunManifest + ledger. |

## Závěrečný stav bodu 5.2

**Audit je dokončen.** Žádný C# soubor nebyl portován do ProxmarkStudio a žádná nová TypeScript implementace z tohoto auditu nevznikla. C# zdrojové větve/PR zůstávají odděleným historickým repozitářem; PR #17 a #18 se tímto auditem neslučují ani nemění.

Další implementační krok Master Planu je **5.3.1 — datový model pozorované RFID identity a validace**. Bod 5.3.2 kandidátní generování zůstává podmíněno explicitním rozhodnutím o offline-only lab rozsahu.
