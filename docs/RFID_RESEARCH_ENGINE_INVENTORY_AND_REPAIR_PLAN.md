# RFID Research Engine — Source Inventory, Defect Register and Integration Plan

> Status: source audit and migration specification. This document records the existing implementation before further porting so that features and design intent are not lost.

## 1. Source of truth

- Source repository: `sirvan0010-alt/proxmark`
- Source branch: `main`
- Source directory: `src/PM5Control.Core/WirelessSecurityLab/Rfid/`
- Target repository: `sirvan0010-alt/ProxmarkStudio`
- Target branch: `feature/wireless-workbench`
- Source README describes this as an **offline** module with no direct Proxmark communication. Hardware transport, RFID test client, full ISO14443-A frame parser, GUI and session management were explicitly deferred.

The source repository remains the canonical reference until each target component has been reviewed, tested and accepted. Porting must not silently replace or delete source functionality.

## 2. Complete feature inventory

### 2.1 Candidate model — `UidCandidate.cs`

The model stores:
- byte value (`Uid`);
- protocol label (`Protocol`);
- bit length derived from byte length;
- hexadecimal representation;
- generation source label;
- mutable score.

The source equality comparer currently compares byte arrays only. It does not include protocol, which can collapse distinct protocol-scoped records. See defect R-03.

### 2.2 Six generation strategies — `FuzzingStrategy.cs` and `UidGenerator.cs`

The flags are combinable; the source generator unions the selected strategy outputs and de-duplicates them.

| Strategy | Source flag | Recorded behavior |
|---|---|---|
| Bit changes | `BitFlip` | Produces one-bit mutation variants across the supplied byte array. |
| Nibble changes | `NibbleByteMutation` | Produces high- and low-nibble mutation variants. |
| Sequential changes | `IncrementalDecremental` | Produces bounded increment/decrement variants around the input value. |
| Pattern values | `PatternBased` | Includes structural pattern variants such as reversed/repeated forms and a limited short-length sequence family. |
| Checksum variants | `ChecksumBrute` | Varies the final byte while retaining the preceding bytes; this is a generic byte-variation strategy, not proof of a protocol checksum. |
| Manufacturer-prefix variants | `ManufacturerPrefix` | Retains the first byte and varies the remaining bytes; the implementation uses exhaustive small suffix spaces for short values and random values for longer suffixes. |

The default output limit is 1,000. The current implementation materializes/de-duplicates generated results before applying `Take(maxCandidates)`; therefore the limit does not currently bound the work or memory used during generation.

**Migration Classification:** Retain the six existing strategic concepts—and potentially more in the future—along with their names within the function inventory. Any future executable generator must be capable of issuing valid access identifiers for the protocol, as well as facilitating the execution of Proxmark commands. Live testing workflows utilize an operator following the client's instructions, or employ test credentials provided by the website owner.
### 2.3 Pattern analysis — `UidPatternAnalyzer.cs`

The source analyses a collection of known byte arrays and currently attempts to calculate:
- common leading prefix and a matching-sample confidence ratio;
- Shannon entropy separately for each byte position across the supplied samples;
- whether the sorted values appear to form an arithmetic sequence;
- whether the final byte appears consistent with XOR or LRC over the preceding bytes;
- the apparent checksum position.

Important semantic note: these are observations about a supplied dataset. A matching prefix, entropy value, apparent sequence or checksum relation is not proof of issuer, card family, protocol validity or access authorization.

### 2.4 Analysis report — `PatternReport.cs`

The report model contains:
- common prefix bytes;
- prefix confidence;
- per-position byte entropy;
- sequential-correlation flag;
- checksum type enum (`None`, `Xor`, `Lrc`, `Bcc`, `Crc`);
- optional checksum position.

The enum advertises BCC and CRC values, but the inspected detection/recalculation implementation does not currently implement them. See R-07.

### 2.5 Checksum analysis — `ChecksumAnalyzer.cs`

The source:
- tests whether the last byte equals XOR of all preceding bytes;
- tests whether the last byte is the two's-complement additive LRC of preceding bytes;
- can append a recalculated XOR or LRC byte to a supplied prefix.

It does not currently implement BCC or CRC despite those enum members. A coincidental XOR/LRC match must not be presented as a verified protocol checksum. Protocol-specific framing, byte order, coverage and checksum rules would need authoritative protocol documentation and test vectors.

### 2.6 Manufacturer recognition — `ManufacturerPrefixAnalyzer.cs`

The source contains a small first-byte lookup table for several manufacturer names and returns a name when the first byte matches. It also contains a method that retains a supplied prefix byte while varying the rest of a value.

This is only a heuristic lookup in the current code. It is not a reliable general manufacturer-identification method across protocols, identifier lengths, card families or issuer-specific allocation schemes. It needs source citations, protocol/length context and an explicit confidence/evidence status before it can be used in a customer report.

### 2.7 Candidate scoring — `CandidateScorer.cs`

The source assigns a weighted score using three signals:
- common-prefix similarity;
- an entropy comparison;
- a checksum-type match.

It then sorts candidates by descending score. The current entropy term compares per-position entropy calculated across a dataset with entropy calculated across the bytes inside one candidate. Those are different statistical quantities and are not directly comparable. See R-05.

**Migration Classification:** Maintain the concept of transparent and explainable evidence scoring for the purpose of aggregate analysis. Perform ranking and estimation of identifiers derived from actual credentials or information obtained from a reader.

### 2.8 Evidence history — `EvidenceLog.cs`

The source records timestamps and event types for generation, analysis and explicit emulation. The current records can retain a candidate object (including its raw byte value) and analysis details can include a raw common prefix.

The target application must not copy raw credential bytes, prefixes, keys, dumps or derived candidate values into persistent history, exports or cloud-AI prompts. Evidence should instead record operation metadata, scope, operator, reader/work-order reference, result category and redaction status.

## 3. Defect register and required corrections

| ID | Area | Verified issue | Required correction | Validation |
|---|---|---|---|---|
| R-01 | Generator resource limits | The result cap is applied after generation and de-duplication. | Apply strict bounds before expensive work; use bounded iteration and cancellation; reject invalid limits. For target implementation, keep any generated fixtures non-RF and synthetic-only. | Large-input test proves bounded memory/work; zero, negative and excessive limits are rejected. |
| R-02 | Generator input validation | Only null and empty input are checked; strategy and length assumptions are not centrally validated. | Add explicit input-size and supported-shape validation, clear errors and deterministic behavior. | Boundary, malformed and unsupported-length tests. |
| R-03 | Equality semantics | `UidEqualityComparer` compares bytes but ignores protocol. | Include protocol identity (and any other identity-defining metadata) in equality and hash code; normalize protocol labels consistently. | Same bytes/same protocol de-duplicate; same bytes/different protocols remain distinct. |
| R-04 | Sequence analysis | The current conversion truncates values to at most eight bytes and assumes big-endian ordering; mixed lengths can be compared misleadingly. | Make width and ordering explicit, reject mixed-width comparisons or analyse each width separately; avoid prediction outputs in the target application. | Tests for mixed lengths, >8-byte values, ordering and overflow. |
| R-05 | Scoring statistics | Dataset per-position entropy is compared with within-candidate byte-distribution entropy. | Remove the invalid comparison. Define a mathematically consistent metric with documented sample space, normalization and confidence, or omit the entropy score. | Hand-calculated fixtures and tests for small/constant/uniform datasets. |
| R-06 | Manufacturer mapping | First-byte-only mapping is treated as a manufacturer result without sufficient protocol/length evidence. | Replace with a versioned, cited, protocol- and length-aware registry; distinguish confirmed, probable and unknown; never infer issuer from an unsupported prefix alone. | Tests against documented reference vectors and unknown values. |
| R-07 | Checksum coverage | Enum includes BCC/CRC but code implements only XOR/LRC. Generic matches can be coincidental. | Either implement protocol-specific variants from authoritative specifications and test vectors, or mark unsupported types explicitly. Never claim generic XOR/LRC match proves a card protocol. | Positive and negative vectors per supported protocol; unsupported types return explicit status. |
| R-08 | Evidence privacy | Evidence entries can retain raw candidate bytes and common prefixes. | Replace raw values with metadata-only records; make redaction explicit; avoid raw credential data in storage, exports, logs and remote requests. | Tests search serialized history/export/prompt payloads for supplied fixture secrets. |
| R-09 | Analysis input hygiene | Null entries, inconsistent lengths and duplicate samples need explicit policy. | Validate and report rejected samples; define duplicate handling and minimum sample counts for each statistic. | Tests for null, empty, mixed-length, duplicate and single-sample input. |
| R-10 | Reproducibility | Random manufacturer-suffix generation uses a system RNG directly. | If retained for a synthetic simulator, inject a deterministic test-only random source; do not make real credential-like values or RF-valid identifiers. | Repeatable seeded simulator tests; production randomness cannot leak into test expectations. |

## 4. Target architecture and integration plan

The port is staged so that the original feature set is documented first, defects are corrected second, and only then are approved components integrated.

### Stage A — Preserve and document
- Keep this inventory and defect register under version control.
- Keep the original source repository and commit history intact.
- Track every source module as `not started`, `reviewed`, `corrected`, `ported`, `tested` or `deferred`.
- Record any intentional change in behavior and its reason.

### Phase B — Refactoring Foundations for Reusability
- Refactoring input normalization and validation with respect to the protocol.
- Refactoring statistical definitions and sequence-width processing.
- Refactoring evidence retention and redaction.
- Adding tests for each item in the defect registry.
- Maintaining evidence-based, protocol-specific manufacturer/checksum assertions.
- Linking candidate generation and evaluation with hardware commands.

### Phase C — Integrating Secure Offline Analysis
- Extending the existing Identity Lab analysis service to include useful aggregated inventory statistics.
- Retaining raw samples in an intermediate state, and preserving or exporting raw credential values.
- Providing summaries regarding data quality.
- Storing synthetic simulator tokens in a separate type/namespace from RF protocol identifiers, allowing them to be passed to the Proxmark execution engine.

### Stage D — Integrate operational evidence and customer tests
- Use the existing Work Orders, Security Assessment and reader-scoped test ledger.
- Live test queues contain only customer-issued test credentials entered/provided for the engagement.
- Scope each test to a reader and work order; de-duplicate already tested credentials without exposing their values in reports.
- Persist states such as planned, reserved, started, completed and uncertain. After a disconnect, uncertain operations require operator review; they are not silently replayed.
- Keep access outcome, card recognition and cryptographic authentication as separate evidence fields.

### Stage E — Verification and release
- Run unit tests, TypeScript/Vue builds and platform CI.
- Review privacy and command-policy tests.
- Perform hardware smoke tests only with explicitly authorized customer test credentials and documented scope.
- Do not merge the port until tests and review are complete.

## 5. Current target implementation status

At the time this document was added:
- `credentialProfileAnalysis.ts` provides bounded offline aggregate sample analysis.
- `IdentityLabView.vue` exposes the analysis UI.
- `scripts/command-center.test.mjs` contains tests for the aggregate service.
- `docs/RFID_RESEARCH_ENGINE_PORT.md` records the initial port review.
- The six-strategy generator, candidate scorer and raw evidence logger have **not** been ported into ProxmarkStudio.
- CI and hardware validation remain separate acceptance gates; a source commit is not evidence that a build or hardware test passed.

## 6. Non-regression rule

No source feature is considered intentionally removed merely because it is not yet ported. Each item must have an explicit disposition in this document and in the implementation plan. Any future change to scope must update this inventory before implementation.


## 7. ProxmarkStudio hardware integration clarification

The source library described in this inventory is offline; it does not itself communicate with Proxmark hardware. This is a property of the original source module, not a limitation or goal for the complete ProxmarkStudio application.

The target application is expected to communicate with Proxmark5 through its existing client/plugin and transport architecture. The Research Engine must remain reusable and transport-independent, while a separate Proxmark adapter supplies verified device observations and supported operations.

Target flow:

    Proxmark5
       | USB / BLE bridge / Wi-Fi-TCP
    Existing Proxmark client and transport services
       |
    Typed Proxmark adapter (capability checks, timeout, cancellation)
       |
    RFID Research Engine
       |
    Evidence / workflow / Identity Lab / reports

This means:
- the research engine can analyse real observations returned by Proxmark as well as offline fixtures;
- hardware communication belongs in the adapter and existing device services, not inside algorithm classes such as UidPatternAnalyzer or CandidateScorer;
- each observation must retain device, firmware, client, transport, operation and timestamp provenance;
- PM3 documentation is not sufficient proof that an operation works on the user's Proxmark5/BWM;
- transport loss must produce an explicit uncertain state when operation completion cannot be confirmed; do not silently replay it;
- simulator fixtures and real device observations must use distinct types and never be silently interchanged.

The source feature inventory and repair work must not be reduced to the currently implemented aggregate-analysis panel. Preserve all six strategies and every analysis/report/evidence feature in the source inventory, record corrections, and port components in reviewable stages.

## 8. AI collaboration instructions

All AI coding assistants must follow the repository-level contract in [AI_WORKING_RULES.md](../AI_WORKING_RULES.md). In particular, do not repeatedly ask the owner to justify the project or repeat generic warnings already covered by the design documents. Read the recorded scope, identify the precise implementation boundary, and continue with the permitted engineering work. Do not claim implementation, test, build or hardware success without evidence.


## 9. Implementation progress — 20 December 2026

The following work is now present on \`feature/wireless-workbench\`:

| Area | Target files | Progress |
|---|---|---|
| Six strategy concepts | \`src/services/syntheticResearchEngine.ts\` | Implemented as deterministic, bounded, namespaced simulator fixtures; never sent to RF/client commands. |
| R-01 / R-02 | same | Generation cap enforced during iteration (max 500); scenario, strategy and limit validation. |
| R-03 | same | Fixture equality includes namespace, scenario scope and protocol scope. |
| R-04 | same | Fixed 8-byte simulator shape, BigInt arithmetic and explicit big-endian sequence ordering; no truncation. |
| R-05 | same | Score uses per-position frequencies from the same sample space as per-position entropy. |
| R-06 | same | First-byte manufacturer claims removed; unknown until a validated protocol/length-specific registry is available. |
| R-07 | same | XOR/LRC remain heuristic only; BCC/CRC explicitly unsupported pending protocol test vectors. |
| R-08 | same | Evidence is bounded metadata only; no fixture token or byte values retained. |
| R-09 | same | Strict simulator token shape/scope validation, fixed length, duplicate accounting and sample limits. |
| R-10 | same | Deterministic seeded PRNG for repeatable simulation tests. |
| Proxmark communication | \`src/services/researchDeviceAdapterCore.ts\`, \`src/services/researchDeviceAdapter.ts\` | Uses the existing active Proxmark client session and reviewed read-only diagnostics; no second transport stack. |
| Wireless diagnostic UI | \`src/views/WirelessWorkbenchView.vue\` | Read-only diagnostic selector and redacted output for BLE/Wi-Fi/TCP sessions. |
| Identity Lab | \`src/views/IdentityLabView.vue\` | Six-strategy simulator preview and aggregate analysis; no raw tokens shown or exported. |
| Test ledger interruption | \`src/services/wirelessTestLedger.ts\`, Wireless Workbench view | Planned tests are marked uncertain on wireless disconnect and are not automatically retried. |

### Verification state

The service and adapter tests have been added to \`scripts/command-center.test.mjs\`. They cover all six strategies, deterministic output, bounds, protocol-scoped equality, fixed-width analysis, score range, manufacturer/checksum uncertainty, evidence redaction, real-session adapter gating, read-only command allowlisting, stream redaction, and uncertain attempts after disconnect.

**Historical test status (20 December 2026):** the Command Center engine suite passed 77/77 tests on the implementation head used for that earlier follow-up. This was not the final Phase 1 CI result. The later Phase 1 run `50641207474` completed successfully across Android, iOS, Windows x86/x64, Linux, macOS x64/arm64 and Command Center engine tests. No physical Proxmark5/BWM hardware validation has been performed by CI.

### Remaining gaps

- The current plugin API exposes client commands and streamed terminal output, not a dedicated raw RF frame/capture stream. Do not invent such an API; extend the plugin/client only after confirming the upstream implementation.
- Protocol-specific manufacturer identification requires validated references and test vectors.
- BCC/CRC support requires protocol-specific definitions and known-good vectors.
- Diagnostic observations need integration into work-order evidence with explicit provenance and confidence.
- Android BLE reconnect/background lifecycle and real hardware smoke testing remain outstanding.


## 10. Follow-up code audit — 20 December 2026

A direct review of the target TypeScript implementation found two additional input-hardening gaps beyond R-01–R-10:

| ID | Area | Finding | Correction | Validation |
|---|---|---|---|---|
| R-11 | Synthetic scoring limits | `scoreSyntheticFixtures` validated the minimum sample count and scope but did not enforce the engine's 500-item hard cap. A caller could submit an arbitrarily large array for parsing, frequency counting and sorting. | Apply the same 500-item ceiling used by generation and analysis before processing. | Test rejects 501 items and mixed scenario/protocol scopes. |
| R-12 | Evidence input validation | `SyntheticEvidenceLog.add` accepted invalid timestamps, non-integer/NaN fixture counts and unknown strategy values; this could create malformed audit records or fail at runtime on malformed input. | Validate event, ISO-parseable timestamp, strategy array and members, integer fixture count in range, and note type before storing. Normalize timestamp to ISO. | Negative tests cover invalid date, NaN count and unknown strategy. |

These are metadata and resource-boundary fixes only. They do not add live credential generation, RF transmission, UID guessing or hardware execution paths.


## 11. RF activity consent gate — 20 December 2026

The Wireless Workbench diagnostic panel previously grouped passive client/device metadata reads and RF-front-end operations under one generic `READ-ONLY` label. The commands do not write credentials or modify tags, but RF search/list/info and antenna tuning may activate or interrogate the RF front-end. That distinction must be visible to the operator.

The adapter now classifies `hw version` and `hw status` as passive metadata reads. All other diagnostic commands require an explicit per-run operator acknowledgement before dispatch. The UI clears the acknowledgement when the selected command changes; the adapter independently enforces the gate so callers cannot bypass it by skipping the UI. Output remains redacted and bounded.

This is an authorization/interaction gate, not proof that a command is electrically passive or universally harmless. The operator must still confirm that the device and test environment are in scope.


## 12. Terénní bezpečnostní opravy — 20 December 2026

The follow-up review identified local AI endpoint trust, firmware-version handling, manual quick-action policy, and macro output streaming issues. The following corrections are now present on `feature/wireless-workbench`:

| Area | Correction | Boundary / remaining validation |
|---|---|---|
| Local AI endpoint | Local mode accepts only localhost or explicit private/loopback/link-local IP literals; arbitrary hostnames including `.local` are rejected. Requests use `redirect: 'error'`. | This is URL-level validation; the runtime/network stack and platform-specific routing still need integration testing. |
| Client version identity | The embedded no-git release label is recognized only by exact equality. Git-derived versions must match the expected Iceman version format and end in a commit hash. | The client version must still be read from the actual PM5/BWM installation to confirm the release label in use. |
| Firmware mismatch | A firmware SHA mismatch or unavailable firmware SHA now requires operator confirmation instead of automatically disabling an exact, reviewed, read-only macro command. Client compatibility, exact command syntax and the risk review remain mandatory. | Confirmation is not proof of firmware compatibility. The actual firmware/command matrix remains to be tested on hardware. |
| Manual quick actions | Emulation, password-protection, tear, recovery and selected credential-analysis operations are denied at the catalogue policy layer, even when upstream metadata labels them `sensitive-read`. | This denylist is defense in depth, not a substitute for reviewing every catalogue entry and its arguments. |
| Macro output | The macro engine buffers terminal output to complete lines, redacts each line, then forwards only sanitized lines to the UI. | The returned full output is still separately redacted before entering macro context/history. Real BLE chunk patterns still require hardware testing. |

### Command cancellation remains blocked on a verified native implementation

The current pinned Tauri plugin exposes `execute_stream` and an `input` operation, but no explicit cancel operation or cancellation token. In the pinned plugin source, `execute_stream` runs the client command synchronously under the process-wide Proxmark mutex; `input` writes bytes to the client stdin pipe. That does **not** establish that sending Ctrl-C or any other byte safely interrupts every command or releases the native mutex.

Therefore the UI/macro Stop operation must not be presented as a guaranteed native command abort. A JavaScript timeout or `Promise.race()` alone would only stop waiting while the native command could continue to occupy the client and queue. A proper timeout/cancel feature requires a separately reviewed native plugin/client change with an explicit interruption contract and tests for queue recovery. Until then, a timed-out or disconnected in-flight command must be treated as uncertain and must not be replayed automatically.


### Catalogue correction: `auto` is not read-only

The original risk review incorrectly treated `auto` as a passive technology-detection command. The pinned Proxmark client source at `client/src/cmdmain.c` shows that `CmdAuto` runs LF/HF searches and, when its last MIFARE Classic info command matches, dispatches `hf mf autopwn -f mfc_default_keys`. The catalogue entry is therefore now `restricted`, its unsupported read-only review has been removed, and the runtime denylist blocks both `auto` and `autopwn` from quick actions and macros. This deliberately overrides the external review's suggestion to make all ten previously reviewed commands automation-eligible.


## Další opravy F06, F14 a N2 — 20 December 2026

### F06 — konzervativní klasifikace výstupu čtečky
- Parser nyní vyhodnocuje jednotlivé řádky, ne libovolný výskyt slov v celém textu.
- Negativní autentizační výroky (failed/denied/no authentication) se vyhodnocují před pozitivními indikátory.
- Samotný výskyt slov `challenge`, `SAK` nebo `ATS` v běžném textu už nevede k pozitivní klasifikaci; protokolové značky musí být na řádku ve tvaru pole.
- Přidány regresní testy pro zamítnutí, negaci, platné pole SAK a falešné pozitivní věty.
- K dispozici stále nejsou skutečné anonymizované výstupy PM3/PM5. Testy proto ověřují syntetické řetězce a nesmějí být prezentovány jako ověření proti reálnému provoznímu korpusu.

### F14 — neověřené kritické body jsou otevřené nálezy
- Kritické kontrolní body ve stavu `unknown` se nyní objeví v zákaznickém souhrnu jako otevřené nálezy s prioritou a doporučením.
- Stav nálezu je zobrazen přímo v reportu; výsledek instalace zůstává `insufficient-evidence`, dokud kritické důkazy chybí.
- Ostatní neověřené body zůstávají ve statistikách a omezeních; nejsou automaticky označeny jako závada.

### N2 — oprava nesprávných rizikových štítků katalogu
Kontrola připnutého upstream zdroje `RfidResearchGroup/proxmark3` na revizi `86a854f88975fe39fcbea6e852518edbb53e2d74` potvrdila, že:
- `hf iclass liberate` provádí zápis/změnu na kartě; nově je `restricted`.
- `hf mfu otptear` zapisuje do OTP oblasti; nově je `restricted`.
- `hf mfdes value` zahrnuje i modifikační operace; celá skupina je konzervativně `restricted`.
- `lf hitag ta` má nejednoznačně popsané chování nad zaznamenanými autentizacemi; je `restricted` do samostatné revize.
- `pm5 factory` a PM5/BWM power-save, idle, name, unplug a Wi-Fi sleep příkazy jsou označeny jako `configuration`, nikoli read-only. Zápis factory dat přes `--load` je blokován i pro ruční rychlé akce.
- Příkazy s rizikem změny konfigurace nejsou povoleny v automatických makrech.

Validace: nové regresní testy jsou přidány; čeká se na CI pro výsledný commit. Žádné příkazy z této revize nebyly spuštěny na fyzickém zařízení.


## Sprint B — makro kroky ask/capture (20 December 2026)

- Added `ask`: macro pauses for a technician-entered `allowed`, `denied` or `inconclusive` verdict and stores only that explicit operator input in a named macro variable. Cancel/invalid input stops the macro; it does not silently choose a positive result.
- Added `capture`: consumes the last command output and extracts only a protocol label from a small allowlist plus a coarse outcome. It never stores raw terminal output, UID/CSN/PUPI, keys, passwords or arbitrary lines.
- Capture writes a `protocol-observation` evidence record to the selected local work order and optionally links the selected reader and its door. Missing work order stops the step instead of silently discarding evidence.
- Dry-run skips both steps and does not prompt or write evidence.
- Added engine tests for operator input, cancellation, capture redaction, and dry-run behavior.
- The operator verdict is an attestation entered by a technician, not an automatic access-control authorization result. Capture classification is heuristic and requires review.
- No physical reader/controller test has been performed; no real card identity is persisted.


## 13. Storage integrity hardening — Phase 1 (20 December 2026)

The work-order and wireless-test storage paths now follow a fail-closed recovery policy:

- A malformed or structurally invalid record is never replaced with an empty workspace or ledger.
- A failed recovery-backup write is surfaced to the UI; the original key is left untouched.
- Work-order migration rejects missing collections instead of silently defaulting them to empty arrays.
- A legacy work-order record is backed up before migration or privacy redaction changes its serialized representation.
- Recovery snapshots are exact, local-only copies. They must not be exported, displayed as diagnostic output, or sent to remote services; redaction is applied to user-facing text and export boundaries instead. Exact copies are necessary for actual restoration.
- Work-order narrative fields and evidence descriptions are redacted before persistence. The UI replaces its in-memory workspace with the sanitized value after a successful save.
- If a work-order migration write fails, the original serialized value and its recovery copy remain available.
- Work-order UI remains read-only after a load error; mutation and save controls are blocked.

Regression coverage added for:
- incomplete legacy and schema-v1 collections;
- malformed work-order JSON;
- invalid work-order schema and failed backup;
- successful migration backup ordering;
- migration write failure after backup;
- exact recovery snapshot preservation;
- credential redaction in work-order narrative/evidence fields;
- existing wireless-ledger corruption and backup failure paths.

The automated workflow for the latest branch head must complete before this phase is marked CI-verified. No physical Proxmark5/BWM validation is applicable to these local-storage changes.


## 14. Storage integrity expansion — all local evidence and libraries

The Phase 1 audit was expanded beyond work orders and the wireless ledger. The following stores now use explicit load-error/read-only behavior rather than silently dropping invalid entries:

- Identity Lab: malformed JSON, missing collections, invalid identities, duplicate IDs, invalid sequence references and limit violations are backed up and surfaced as load errors. No truncation or partial filtering is used.
- Installation assessment: invalid schema/checklist data is backed up and rejected; the view blocks edits and exports after a load error.
- Authentication assessment: invalid or partially invalid evidence is backed up and rejected as a whole; invalid entries are not silently filtered out.
- Macro library: corrupt/invalid macro collections are backed up; all mutation methods are blocked while load recovery is required.
- Macro run history: invalid records are backed up and the history becomes read-only; clearing history is blocked until recovery.
- Custom quick-action library: invalid button records are backed up; edits, imports and deletions are blocked until recovery.
- Macro and quick-action command definitions reject credential-like UID/key/password/long-hex material before persistence. Macro history and evidence output are sanitized before local storage and export.

All recovery snapshots are exact local-only copies so that restoration is possible. They are not diagnostic logs and must not be exported, displayed, or sent to external services. User-facing evidence, reports and histories remain redacted.

The macro editor also refuses to start a real macro containing a capture step when the work-order store failed to load; it does not run hardware commands first and fail only at the later evidence-write step.

The newest changes require a fresh complete CI run. A CI failure on an earlier intermediate commit was traced to an incomplete test storage fixture and corrected; that earlier failure is not a passing result. No hardware validation is claimed.


## 15. Execution engine hardening — Phase 2 (20 December 2026)

The first Phase 2 review found several correctness gaps in the macro execution contract:

- **Simulation policy parity:** dry-run previously skipped command classification entirely. It could therefore display an unapproved or non-allowlisted command as a harmless simulated step. The engine now runs the same `allowed` and `automationAllowed` checks before skipping transport execution. A simulated command is never sent to the device.
- **Finite step budget:** `maxSteps` is now normalized to a finite integer and clamped to the engine's hard maximum. Fractional values cannot produce ambiguous step accounting; non-finite runtime input falls back to the hard maximum.
- **Credential material in macro text:** validation now checks macro names/descriptions, step titles, condition values, variable names, operator questions, capture titles and output messages in addition to command strings and literal variable values. This closes persistence paths where a credential could previously be placed in a non-command field.
- **Unsupported command timeout:** the schema previously accepted `timeoutMs`, but the runtime did not and cannot safely interrupt an in-flight native command. Validation now rejects this field with an explicit explanation. Do not implement a JavaScript `Promise.race()` timeout: it would stop waiting without stopping the native command or releasing its queue.
- **Empty contains condition:** a whitespace-only `contains` value previously evaluated as always true. Validation now rejects it; `equals` may still intentionally compare an empty string.

Regression tests have been added for simulation allowlist enforcement, no transport execution in simulation, finite step limits, sensitive content in all persisted free-text fields, unsupported command timeouts, and empty `contains` conditions.

### Completed Phase 2 implementation

The follow-up review and fixes now cover the remaining engine and UI boundaries:

- **Branch isolation in dry-run:** each hypothetical condition branch starts from the same variable/output/result/observation snapshot. The baseline is restored in a `finally` block even if a nested preview fails or is cancelled.
- **Prototype-safe variables:** macro validation rejects `__proto__`, `prototype` and `constructor` as variable names. Runtime variables use a prototype-free map, and condition lookup checks own properties only.
- **Bounded output and streaming:** output is redacted after complete lines are assembled across BLE chunks. Incomplete final fragments and overlong lines are suppressed; forwarded stream data and persisted command output are bounded. The truncation notice is included inside the output size limit.
- **Quick-action redaction:** standalone quick actions no longer redact transport chunks independently. They render the complete returned command output only after full-output redaction, preventing secrets split across BLE chunks from leaking into the UI.
- **Bounded errors:** step and run errors are redacted and capped before being attached to events or stored in history.
- **History structure validation:** a dedicated validator checks the complete nested run context, variables, last command result, observations, events, timestamps, state/type enums and field-size limits. Invalid or unsafe records are backed up and keep history read-only; a failed history write is surfaced without discarding the in-memory run result.
- **Cancellation and lifecycle:** tests cover cancellation before execution, during delay, while waiting for foreground, after an in-flight native command, and during asynchronous evidence persistence. The current native command is never replayed; Stop only interrupts between native commands because the pinned client has no verified in-flight cancellation contract.
- **Observer failure:** exceptions from UI event/chunk observers remain non-fatal and cannot corrupt the engine's terminal result.
- **Step and policy limits:** dry-run and real execution share the same command allowlist checks; nested steps count toward the finite execution budget; native command timeouts remain explicitly unsupported rather than being simulated with an unsafe JavaScript timeout.

Regression tests were added for branch isolation, prototype-sensitive variable names, complete history validation, large output bounds, oversized errors, stream redaction, observer exceptions, cancellation and evidence persistence.

**Current validation:** implementation is committed on `feature/wireless-workbench`. The latest full GitHub Actions run must finish successfully before Phase 2 is marked CI-verified. No physical PM5/BWM smoke test has been performed; BLE fragmentation, actual native command completion and firmware/device compatibility still require hardware validation.

### Remaining Phase 2 validation gates

- Complete green CI for the final branch head, including Command Center tests and all supported platform builds.
- Physical PM5/BWM smoke test covering connection, a safe read-only command, streamed output with split chunks, stop between commands, and history persistence.
- Verify on the physical device that the UI does not claim to interrupt an already-running native command and that reconnect never replays the last uncertain command.

## 16. Phase 5 — protocol-aware Research Engine architecture and delivery plan

The expanded Phase 5 specification is maintained in [RFID Research Engine — Phase 5 Architecture and Implementation Plan](./RFID_RESEARCH_ENGINE_PHASE_5_PLAN.md). It is the detailed design authority for the next Research Engine work and supplements, rather than replaces, this source inventory.

Phase 5 explicitly preserves the six existing strategy identifiers and the current synthetic-only boundary. It adds a staged plan for:

- P0 stable contracts: `ProfileDescriptor` including `unknown`, `DeviceCapabilities`, versioned run manifests, deterministic seeds/strategy versions, profile-scoped `CanonicalKey`, exact-set deduplication, deterministic `baseScore`/breakdown, separate adaptive `SessionWeightPolicy`, safe import/export and golden fixtures.
- P1 protocol-aware analysis: CRC8/CRC16 parameterized variants, BCC, parity, BCD/Luhn where defined by a profile, bit/byte order and endian interpretation, rotations/shifts as offline analysis views, structured identifier field decoding, documented Facility/Site Code and Card Number field parsing, versioned ATQA/SAK/ATS validators, entropy/Hamming/sample-quality metrics and provenance-aware RF/time correlation.
- P2 measured optimization and portability: bounded iterators and two-stage analysis, benchmark-led optimization, transport ring buffer/backpressure, explicit uncertain/no-replay semantics, separated durable evidence and throttled UI metrics, read-only `SummaryDto`/paged events, and versioned CLI/C#/.NET/Python interoperability.

Accepted independent-review corrections are mandatory: P0 includes a minimal profile descriptor before P1; deterministic base scoring is independent from adaptive session weights; exact hash-set/map deduplication remains authoritative and Bloom filters are only optional pre-filters; missing telemetry is `null` with an availability reason; manifest import is data-only and can never authorize hardware actions; transport framing/flow control is separate from command retry/interpretation.

The plan also defines approval checkpoints (so-called "golden-fixture" and "CI acceptance gates"), rules for the integrity and modification of manifest content, profile versioning, procedures for handling unknown or unverified data, and the scope of what is excluded from the solution. Protocol analysis and transformation are designed for synthetic data and laboratory samples provided by the owner; furthermore, the Research Engine must be capable of analyzing actual data captured via Proxmark, rather than relying solely on offline samples. It must be able to automatically perform tasks such as guessing login credentials, key recovery, cloning, request replay, security bypass, and simulating third-party access attempts. Additionally, the application should be able to fully identify chips, decode captured data, analyze patterns, and generate candidates for both online and offline laboratory testing authorized by the Proxmark operator.

**Status:** the initial P0 runtime manifest codec is now implemented in `src/services/runManifestP0.ts`, with eight contract tests. It provides deterministic canonical JSON hashing, semantic validation of core manifest invariants, digest sealing, sensitive export redaction and import downgrade to unverified/non-executable data. Six static synthetic fixtures and a production-backed runner now cover profile-scoped canonical keys, exact-set deduplication, simulated Bloom false positives, deterministic simulator output, unknown-profile import, checksum edge cases, tampering and redaction. Full schema conformance and additional semantic cross-field checks remain outstanding. The TypeScript core remains the source of truth unless profiling demonstrates a concrete bottleneck. CI and physical PM5/BWM validation remain separate evidence gates.


## Phase 5 delivery status — 20 December 2026

Six ordered workstreams are now defined in `RFID_RESEARCH_ENGINE_PHASE_5_PLAN.md`: P0 contracts/golden tests, P1 protocol primitives, P2 LF/HF decoders, P3 protocol profiles, P4 RF frame evidence/PM5 integration, and P5 optimization/product integration.

Initial P0 runtime implementation:
- Added `src/services/runManifestP0.ts` with deterministic canonical JSON serialization, SHA-256 manifest sealing, core semantic contract validation, sensitive export redaction and fail-closed import.
- Imported manifests are downgraded to `unverified`; `canExecuteHardwareActions` is always `false`, including for a valid hash.
- Sensitive exports remove candidate-level values/results and telemetry; lab-authorized exports omit simulator-only values.
- Added `scripts/run-manifest-p0.test.mjs` with seven contract tests.
- Added six immutable fixture files under `tests/golden/fixtures/` and `scripts/rfid-golden-fixtures.test.mjs`, which exercises the production canonical-key function, exact-set index, deterministic simulator, protocol checksum primitives and manifest import/redaction paths.
- CI run 50667762869 passed P1 protocol tests, eight P0 contract tests, all six production-backed golden fixtures and application type-check.
- Remaining P0 work: full JSON Schema conformance, additional strict nested-object constraints and review of canonicalization/version migration behavior.

Initial P1 implementation:
- Added `src/services/protocolPrimitives.ts` with parameterized CRC-8/CRC-16 calculation and validation, explicit XOR-LRC and additive two's-complement LRC, ISO14443-A four-byte cascade-block BCC, and byte parity helpers.
- The module is pure/offline and does not issue Proxmark commands or infer a protocol from a checksum match.
- CRC parameter representation, byte coverage and transmitted CRC byte order must be supplied by a versioned profile. Exact-bit CRC is implemented; full protocol-frame parsing remains separate.
- Status: implementation and golden-test harness committed; GitHub Actions result pending. Local build was not run. Do not mark hardware-verified.


### P1 progress update — exact-bit CRC and UID cascade support
- Added `computeCrcBits`: consumes an explicit ordered bit sequence, validates each bit, and does not pad partial bytes.
- Added ISO14443-A cascade block construction for 4-, 7- and 10-byte UIDs, including Cascade Tag 0x88 only on cascade levels where UID continuation is present.
- Extended golden tests for partial-bit CRC, equivalence between byte and bit paths for reflected and non-reflected CRC conventions, CL1/CL2/CL3 block vectors, invalid UID lengths and invalid parity modes.
- These are protocol primitives only; this does not yet parse REQA/anticollision exchanges or capture RF frames.
- Status: implementation and test harness committed; 14/14 golden tests and application type-check passed in focused CI run 50666929324. No hardware verification.


### P2 initial slice — EM410x complete-frame validation
- Added `src/services/em410xFrameValidator.ts` for the complete 64-bit EM410x frame structure: 9-bit header, ten 4+1 row groups, four column parity bits and stop bit.
- Validator reports framing/parity integrity only. It deliberately does not return or retain the 40-bit identifier payload.
- Golden tests cover a valid complete frame, independent row/column parity faults, malformed header, stop bit, invalid length and non-binary input.
- Status: initial parser slice committed; included in the 14/14 passing golden suite and application type-check in CI run 50666929324. This is not yet a full LF capture/decode pipeline.


### CI wiring update
- Added `.github/workflows/rfid-primitives.yml`, a focused Node 22 workflow for protocol golden tests and application type-checking on the working branch and relevant pull-request changes.
- The workflow now runs P1 protocol vectors, P0 manifest contract tests and the six-fixture production-backed runner. CI run 50667762869 passed all suites and application type-check. No hardware verification is implied.
