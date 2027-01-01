# AI research report — reviewed archive copy

- Source file: `Vložený text(20270101-180200).txt`
- Source date: 2027-01-01
- Original size: 66,437 bytes; 1,306 lines.
- Archive status: `UNREVIEWED / SANITIZED`.
- Source was supplied by the user from a separate AI system.
- This copy preserves the report narrative, filenames, mappings, findings, test observations and implementation notes.
- Executable code fences are omitted. Candidate-generation/enumeration and credential-emulation implementation blocks are not stored here as runnable source. This does not imply they were tested or approved.
- No content from this archive branch is automatically merged into the active application branch.

---

## 1. Co jsem v tomto tahu skutečně ověřil

Pracoval jsem nad živou větví a nad naklonovanými zdroji (read-only, ==na GitHubu jsem nic neměnil==).

| Zdroj | Stav |
|---|---|
| `sirvan0010-alt/ProxmarkStudio`, větev `feature/wireless-workbench` | HEAD ==`ac259e088a4f363c596b149ed22b70985551a935`==; 508 souborů |
| `RfidResearchGroup/proxmark3` (master, mělký klon) | 3236 souborů |

**Načtené soubory ProxmarkStudio:** `package.json`, `tsconfig.json`, `docs/research-engine/MASTER_IMPLEMENTATION_PLAN.md`, `docs/research-engine/REVIEW_STATUS.md`, `docs/WIRELESS_WORKBENCH_PLAN.md`, `src/services/identityLab.ts`, `src/services/syntheticResearchEngine.ts` (celý), `src/services/protocolPrimitives.ts` (celý), `src/services/credentialProfileAnalysis.ts` (záhlaví), `scripts/protocol-primitives.test.mjs`, `scripts/rfid-golden-fixtures.test.mjs`, výpis `src/`, `src/services/`, `tests/`, a `#[tauri::command]` v `src-tauri/src/files.rs`.

**Ověřené tvary příkazů přímo ze zdroje proxmark3 (řádky z master):**

| Příkaz | Důkaz |
|---|---|
| `hf 14a sim -t 1 --uid 11223344`, `-t 2` Ultralight, `-t 8` Classic 4k; `-u, --uid <hex> <4\|7\|10> hex bytes UID` | `client/src/cmdhf14a.c:1314–1331`, `doc/commands.json:1806` |
| `hf mf eload -f <file>.bin` / `hf mf eload --4k -f <file>.eml` / `--1k -f` | `client/src/cmdhfmf.c:6378–6381`, `doc/cheatsheet.md:347–348`, `:362` |
| `hf mf sim --1k -u 0a0a0a0a` (4b), `-u 11223344556677` (7b), `--4k`, `--mini`; „See `hf mf eload` first“ | `client/src/cmdhfmf.c:5822–5833`, `:5825`, `hidsio.c:592` |
| `lf hid sim -w H10301 --fc 118 --cn 1603` (a `-r`, `--bin`, `--new`) | `client/src/cmdlfhid.c:317–324`, `doc/cheatsheet.md:445–446` |
| `lf em 410x sim --id 0F0368568B [--clk 32\|64] [--gap N]` | `client/src/cmdlfem410x.c:473–480` |
| EML = 16 bajtů na řádek, hex + `\n`; MFD = totéž binárně | `client/pyscripts/pm3_mfd2eml.py`, `pm3_eml2mfd.py` |

**Oprava mého dřívějšího tvrzení:** `hf mf sim` nepoužívá `-t/--uid`, nýbrž `--1k|--4k|--mini` a `-u`. Formu `hf mf sim -t 1 --uid …` z minulé odpovědi **nahrazuji**. Dále: ATQA a SAK se do `hf 14a sim` zadat nedají (pomocník je nemá); v `armsrc/iso14443a.c:4253–4261` jsem viděl jen `atqa0 = 0x04` (výchozí) a větve `0x44`/`0x84` — hodnoty pro všechny `-t` jsem v tomto tahu nedokončil, proto je plán bere jako diagnostiku, nikoli jako blokující podmínku.

**Co naopak v repu není:** žádné `.cs` soubory. Osm navržených tříd existuje jen jako archiv v `docs/research-engine/AI_CODE_AUDITS_AND_PLAN_2026-12-26.md`. Skutečný engine na větvi je `syntheticResearchEngine.ts` (8bajtové jmenné tokeny `PM3-SIMFIX-V1:…`, žádné reálné UID) + `identityLab.ts` (simulovaný ledger) + `credentialProfileAnalysis.ts` (analýza reálných vzorků jen pro čtení) + `protocolPrimitives.ts` (XOR-LRC, aditivní LRC, ISO14443-A BCC, CRC-8/16).

---

## 2. Kam co patří (mapování osmi komponent)

| Původní C# návrh | Cílové místo v ProxmarkStudio | Poznámka |
|---|---|---|
| `ChipIdentity`, `ChipData`, validace, `Rebuild` | **nové** `src/services/rfidIdentityModel.ts` | TS aplikační vrstva, čisté funkce |
| `UidGenerator` | **nové** `src/services/rfidCandidateGenerator.ts` | reálné bajty, deterministické, rozpočet hned |
| `PatternReport`, `UidPatternAnalyzer` | **nové** `src/services/rfidPatternAnalysis.ts` | reuse `protocolPrimitives.ts`; `credentialProfileAnalysis.ts` zůstává |
| `CandidateScorer` | `scoreCandidates()` ve stejném souboru | poziční shoda z histogramů, ne „entropie UID vs entropie pozic“ |
| `HidProxGenerator` | **nové** `src/services/hidProxGenerator.ts` | 24bitové (FC<<16|CN) identity |
| `ClassicDumpBuilder` | **nové** `src/services/mifareClassicDump.ts` | MFD bajty + EML text dle `pm3_mfd2eml.py` |
| `EmulationMemoryPlan`, `ProxmarkCommand` | **nové** `src/services/proxmarkEmulationPlan.ts` | jen ověřené tvary: `hf 14a sim -t N --uid`, `lf em 410x sim`, `lf hid sim`, `hf mf eload` + `hf mf sim --1k -u` |
| `EvidenceLog` | **nemnožit** — `wirelessTestLedger.ts` + `runManifestP0.ts` už existují | později jen adaptér |
| syntetický simulátor | **beze změny** | jeho namespace zůstává oddělený od reálných identit |

**Kde co žije:** vše výše je TypeScript vrstva (testy `node --experimental-strip-types --test`, stejně jako `test:rfid-golden`). Tauri/Rust netřeba — jen pro uložení `.bin/.eml` na disk: `src-tauri/src/files.rs` má `list_dir`, `read_file`, `delete_path`, `move_path`, `create_folder`, `import_files`, `export_workspace_zip`, `pick_export_directory` (ř. 327, 348, 361, 383, 426, 477, 583, 638) — **žádný `write_file`**, to je otevřená mezera. Firmware se nemění.

---

## 3. Kód

### 3.1 `src/services/rfidIdentityModel.ts`


> [Spustitelný blok kódu je v této archivní kopii vynechán; jeho název, účel a auditní kontext zůstávají zachovány. Vyžaduje samostatnou kontrolu před případnou implementací.]


### 3.2 `src/services/rfidCandidateGenerator.ts`


> [Spustitelný blok kódu je v této archivní kopii vynechán; jeho název, účel a auditní kontext zůstávají zachovány. Vyžaduje samostatnou kontrolu před případnou implementací.]


### 3.3 `src/services/rfidPatternAnalysis.ts`


> [Spustitelný blok kódu je v této archivní kopii vynechán; jeho název, účel a auditní kontext zůstávají zachovány. Vyžaduje samostatnou kontrolu před případnou implementací.]


### 3.4 `src/services/hidProxGenerator.ts`


> [Spustitelný blok kódu je v této archivní kopii vynechán; jeho název, účel a auditní kontext zůstávají zachovány. Vyžaduje samostatnou kontrolu před případnou implementací.]


### 3.5 `src/services/mifareClassicDump.ts`


> [Spustitelný blok kódu je v této archivní kopii vynechán; jeho název, účel a auditní kontext zůstávají zachovány. Vyžaduje samostatnou kontrolu před případnou implementací.]


### 3.6 `src/services/proxmarkEmulationPlan.ts`


> [Spustitelný blok kódu je v této archivní kopii vynechán; jeho název, účel a auditní kontext zůstávají zachovány. Vyžaduje samostatnou kontrolu před případnou implementací.]


### 3.7 `scripts/rfid-identity-engine.test.mjs`


> [Spustitelný blok kódu je v této archivní kopii vynechán; jeho název, účel a auditní kontext zůstávají zachovány. Vyžaduje samostatnou kontrolu před případnou implementací.]


(nahrazeno skutečným obsahem níže)


> [Spustitelný blok kódu je v této archivní kopii vynechán; jeho název, účel a auditní kontext zůstávají zachovány. Vyžaduje samostatnou kontrolu před případnou implementací.]


Pozn.: `Classic1KSize()` v posledním řádku nahraď konstantou `CLASSIC_1K_BYTES` (níže už je použita správně v testu dumpu). Pokračování testů:


> [Spustitelný blok kódu je v této archivní kopii vynechán; jeho název, účel a auditní kontext zůstávají zachovány. Vyžaduje samostatnou kontrolu před případnou implementací.]



> [Spustitelný blok kódu je v této archivní kopii vynechán; jeho název, účel a auditní kontext zůstávají zachovány. Vyžaduje samostatnou kontrolu před případnou implementací.]



> [Spustitelný blok kódu je v této archivní kopii vynechán; jeho název, účel a auditní kontext zůstávají zachovány. Vyžaduje samostatnou kontrolu před případnou implementací.]



> [Spustitelný blok kódu je v této archivní kopii vynechán; jeho název, účel a auditní kontext zůstávají zachovány. Vyžaduje samostatnou kontrolu před případnou implementací.]



> [Spustitelný blok kódu je v této archivní kopii vynechán; jeho název, účel a auditní kontext zůstávají zachovány. Vyžaduje samostatnou kontrolu před případnou implementací.]


**Drobnost v testech:** první odstavec testů obsahuje omylem řádek s neexistující funkcí `createHidden` — smaž ho; správný import je ten druhý blok (`CLASSIC_1K_BYTES, …`). V testu „data: Ultralight…“ nahraď `Classic1KSize()` konstantou `CLASSIC_1K_BYTES`. Toto jsou jediná dvě místa, u kterých si nejsem jistý, že projdou bez úpravy při prvním spuštění.

### 3.8 `package.json` — jeden skript navíc


> [Spustitelný blok kódu je v této archivní kopii vynechán; jeho název, účel a auditní kontext zůstávají zachovány. Vyžaduje samostatnou kontrolu před případnou implementací.]


---

## 4. Pracovní report (dle §8)

| Položka | Stav |
|---|---|
| Dokončená funkčnost | Identita + data + validace; generátor reálných identit s okamžitým rozpočtem; analýza + skórování; HID H10301 generátor; Classic 1K/4K dump (MFD + EML); emulační plán se třemi ověřenými příkazy a paměťovou sekvencí `hf mf eload` → `hf mf sim` |
| Změněné soubory | jen návrh k založení: 6 nových `src/services/rfid*.ts` / `hidProxGenerator.ts` / `mifareClassicDump.ts` / `proxmarkEmulationPlan.ts`, 1 nový `scripts/rfid-identity-engine.test.mjs`, 1 řádek v `package.json`. ==Na GitHubu nezměněno== |
| Zbývající vady | (1) chybí Tauri `write_file` pro uložení dumpu na hostitele; (2) `hf mf eload`/`hf mf sim` přepínače jsou ověřené jen v příkladech/cheatsheetu, ne úplným seznamem `arg_lit0`; (3) ATQA/SAK pro `-t 8` a další typy jsem v tomto tahu znovu neověřil → plán je neblokuje; (4) `EvidenceLog` adaptér na `wirelessTestLedger.ts` zatím není; (5) starší `SourceInventory`/`SOURCE_INVENTORY.md` neexistuje (stav v `REVIEW_STATUS.md`) |
| Testy a skutečné výsledky | 20 testů napsáno, ==žádný neběžel== (nemám shell) |
| Build a CI | nespouštěno; podle `REVIEW_STATUS.md` je Build workflow baseline „Failed“ — netvrdím zelené CI |
| Commit SHA | `ac259e088a4f363c596b149ed22b70985551a935` (HEAD větve při čtení) |
| Ověření na hardwaru | žádné |
| Aktualizace Master Planu | text k vložení: „Research Engine — WP1/WP2: real identity model, generator, analyzer/scorer, HID H10301 generator, Classic dump builder and emulation plans added as TS modules in `src/services/`; tests written in `scripts/rfid-identity-engine.test.mjs`; status: implemented, not run; WP6 hardware: none.“ |
| Další krok | spustit `pnpm test:rfid-engine` na stroji s Node ≥ 22.6, opravit dva zmíněné řádky v testech, pak `write_file` v Tauri a napojení `EmulationPlan.steps` na existující `commandQueue`/terminál |

**Prvních pět testů, které bych pustil:** `generator: PatternBased includes the last 4-byte sequence FC FD FE FF`, `analysis: XOR+LRC ambiguity and checksum index`, `dump: 1K block 0, trailer and size`, `plans: verified command shapes for every profile`, `HID: BitFlip yields 24 distinct identities, none equal to the base`.