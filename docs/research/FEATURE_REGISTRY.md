# Feature Registry — seed Etapa 0

**Status:** auditní seed / READ-ONLY / bez implementačního schválení
**Baseline ProxmarkStudio:** sirvan0010-alt/ProxmarkStudio, feature/wireless-workbench @ fa664e4c616a20fe235cfd61d53438004e098749
**Baseline Iceman:** RfidResearchGroup/proxmark3 @ 27c2551e011d62f3060a9f1fec1384ffde35aaae
**Baseline Research/Control Center:** sirvan0010-alt/proxmark, main @ 15f8ef07aa90f8b612373632a2011356aca78065
**Branch:** docs/feature-registry-seed

Účel: centrální katalog současných schopností, mezer a kandidátů na rozšíření ProxmarkStudio. Tento dokument není specifikace implementace ani potvrzení normativní shody.

## 1. Pravidla

- Iceman je pouze READ-ONLY reference. Žádné firmware patche, build upraveného firmwaru ani flashování.
- Rozvoj soustředit do ProxmarkStudio: offline dekodéry, analyzátory, simulátory, evidence, testy, dokumentace a bezpečnostní kontroly.
- Tento seed nic neimplementuje a nedává souhlas k implementaci.
- Před přijetím nové položky nejdřív hledat shodu s existujícími ID. ID etap A/B se znovu nezakládají.
- Každý záznam rozlišuje normativní požadavek, pozorování ve zdrojovém kódu, hypotézu a návrh.
- Simulované výsledky se nesmějí vydávat za záznam z fyzického zařízení.
- Používat pouze vlastní nebo výslovně autorizované karty a zařízení.

## 2. Evidence model

Verification: CONFIRMED = ověřeno proti připnutému zdroji/normě s konkrétním důkazem; STRONGLY_SUPPORTED = dobře podložený návrh, ale chybí úplné ověření; HYPOTHESIS = pracovní hypotéza; UNKNOWN = nedostatek podkladů.

Priority P1–P4+ jsou plánovací, nikoli implementační schválení. Každý úplný záznam má obsahovat ID, účel, stav, přesné soubory/funkce/revize, důkazní úroveň, normativní edici a status, otevřené otázky, návrh, rizika, testy, závislosti a rozhodnutí.

## 3. Mapa současného pokrytí ProxmarkStudio

Tato mapa je převzata z předložené inventarizace etapy 0. Je to výchozí auditní mapa, nikoli nezávisle znovu ověřený úplný soupis. Před implementací nebo tvrzením o úplnosti se musí znovu ověřit na připnutém commitu.

### 3.1 Offline dekodéry a primitiva

| Oblast | Uvedené soubory | Výchozí schopnost | Evidovaná mezera |
|---|---|---|---|
| CRC/parity/BCC | protocolPrimitives.ts | CRC parametry, bit/byte CRC, parity, BCC | tabulková optimalizace pouze po benchmarku (P1-CRC) |
| ISO14443-A | iso14443aFrameDecoder.ts | SELECT, zejména plný NVB=0x70, SAK | S1 partial NVB, S2 ATQA, UID assembler/cascade CT |
| ISO14443-A ATS | iso14443AtsDecoder.ts | TL/T0/TA/TB/TC a kompatibilní FSCI/FWI/SFGI | ověřit normativní profily a fallbacky |
| ISO14443-B | iso14443bFrameDecoder.ts | ATQB, ATTRIB request/response | B4 REQB/WUPB, B-02 Extended ATQB |
| ISO-DEP | isoDepFrameDecoder.ts | I/R/S frame decode | B-01 S-block, B-08 session analyzer |
| ISO15693 | iso15693InventoryDecoder.ts | inventory response, flags, DSFID, UID, CRC | širší command set, error frames, multi-slot |
| EM410x LF | em410xFrameScanner/Validator/IdentifierDecoder.ts | scan, validace, ID decode | další LF rodiny |
| Protocol profiles | protocolProfileRegistry.ts | A/B/15693/FeliCa profily a CRC/identifikátory | Type 1–5, další MIFARE/DESFire profily |

### 3.2 Research Engine / transport / lab

- Synthetic strategies: syntheticResearchEngine.ts — vstupní inventarizace uvádí šest strategií, fixtures-only; ověřit runtime hranice.
- Run manifest P0: runManifestP0.ts a schemas/run-manifest-p0.schema.json — SHA-256/trust metadata; ověřit celý validační tok.
- Upstream registry: research/upstream/schemas/* a scripts/upstream-source-registry.mjs — vstupní inventarizace uvádí pět upstream schémat a adoption gates; vedle toho root P0 schema.
- Trace evidence: proxmarkTraceEvidence.ts a traceProtocolAnnotations.ts — import/anotace.
- Device adapter: researchDeviceAdapter*.ts — výzkumná cesta k zařízení.
- Transport: commandQueue.ts, ble.ts, androidTransport.ts, serializedBleWriteQueue.ts, wirelessRecovery.ts, wirelessTestLedger.ts, pm3.ts, backend.ts. Přítomnost souborů nedokládá spolehlivost všech timeout/partial I/O/disconnect/reconnect stavů.
- Security/lab: readerAnalyzer.ts, installationAssessment.ts, authenticationAssessment.ts, identityLab.ts, credentialProfileAnalysis.ts a commandCenter/*. Simulace musí být trvale označena SIMULATED; cloud AI musí zachovat redakci citlivých RFID dat.

### 3.3 Iceman — referenční mapa

Vstupní inventarizace uvádí v client/src/cmdhf*.c a armsrc/ širší RF/client pokrytí (např. 14A/14B/15, Topaz, FeliCa, MIFARE, iCLASS, Legic a EMV-related cesty). Nejde o úplný audit souborů ani potvrzení plné podpory každé oblasti. RF TX/RX, timing a firmware zůstávají referencí; do Studio přenášet jen vhodné offline algoritmy/tabulky s testy a licenční kontrolou.

## 4. Již evidované ID etap A/B — pouze odkazy

| ID | Stručný odkaz |
|---|---|
| B-01 | ISO-DEP S-block F0/D0 klasifikace |
| B-02 | Extended ATQB dual-profile / PLI_ATQ |
| B4 | REQB/WUPB decoder |
| S1 | partial NVB |
| S2 | ATQA decoder |
| B-08 | ISO-DEP session analyzer |
| B1–B3, B6, B10… | Iceman Type B observations / KEEP notes |
| P1-CRC | CRC table optimization — benchmark first |
| A1 | full anticollision simulator — scope to define |

Tyto položky se zde znovu nedefinují. Katalog na ně pouze odkazuje.

## 5. Nové kandidáty FEATURE_REGISTRY

Všechny následující záznamy jsou kandidáti, nikoli schválené implementační úkoly.

### 5.1 ISO-DEP session / recovery

| ID | Scope | Typ | Verification | Priorita |
|---|---|---|---|---|
| F-ISODEP-CHAIN | I-block chaining assembler; FSC/FSD, CID/NAD, block number, retransmission | NEW_FEATURE | STRONGLY_SUPPORTED | P2 |
| F-ISODEP-WTX-TIMER | FWT a dočasné WTX timeouty jako session state | NEW_FEATURE | STRONGLY_SUPPORTED | P2 |
| F-ISODEP-ERR-REC | klasifikace přenosové chyby/timeoutu/protocol error; R(ACK)/R(NAK), retry a ukončení | NEW_FEATURE | HYPOTHESIS | P2 |
| F-ISODEP-PRESENCE | offline vyhodnocení metod presence check | NEW_FEATURE | STRONGLY_SUPPORTED | P3 |
| F-ISODEP-ACT-ERR | RATS/ATS activation error paths a stavové přechody | NEW_FEATURE | STRONGLY_SUPPORTED | P2 |

Frame-level dekódování není session state machine. Směr FSC/FSD a FSCI/FSDI musí být modelován podle role PCD/PICC. Pravidla R(ACK)/R(NAK), chaining výjimky, BN, retransmission a DESELECT recovery nejsou tímto seedem normativně uzavřené. WTXM, CID varianty, FWT_TEMP a FWT_MAX musí být ověřeny proti platné edici a amendments.

### 5.2 NFC Forum Type 1 / Topaz / Jewel

| ID | Scope | Typ | Verification | Priorita |
|---|---|---|---|---|
| F-T1-DETECT | Type 1 detection/recognition | NEW_FEATURE | STRONGLY_SUPPORTED | P3 |
| F-T1-FRAME | Topaz/Jewel framing, parity a CRC profile | NEW_FEATURE | HYPOTHESIS | P3 |
| F-T1-CMDS | RID/RALL/READ/WRITE a dynamické příkazy | NEW_FEATURE | STRONGLY_SUPPORTED | P3 |
| F-T1-MEM | static/dynamic memory map, lock/reserved oblasti | NEW_FEATURE | STRONGLY_SUPPORTED | P3 |
| F-T1-NDEF | Type 1 Tag CC/TLV/NDEF offline parser | NEW_FEATURE | STRONGLY_SUPPORTED | P3 |

Type 1 Tag je samostatná větev, nikoli ISO-DEP. Iceman reference uvedené ve vstupu: cmdhftopaz.c a topazsim.c; přesné symboly a command-specific framing ověřit na pinned revizi a v Type 1 Tag specifikaci/datasheetech.

### 5.3 NFC Forum Type 2–5 — katalogové seed položky

| ID | Oblast | Typ | Verification | Priorita |
|---|---|---|---|---|
| F-T2-UL | Type 2 / Ultralight / NTAG memory, commands a NDEF | NEW_FEATURE / UPSTREAM_ADOPTION | UNKNOWN | P3 |
| F-T3-FELICA | Type 3 / FeliCa polling, IDm/PMm a offline frame decode | NEW_FEATURE | UNKNOWN | P3 |
| F-T4-ISODEP | Type 4 / ISO-DEP + APDU interpretation | IMPROVEMENT | STRONGLY_SUPPORTED | P2 |
| F-T5-15693 | Type 5 / ISO15693 command set nad inventory | NEW_FEATURE | STRONGLY_SUPPORTED | P3 |

Type 4 application layer není totéž co ISO-DEP. Existující profile v registry není důkaz kompletního dekodéru.

### 5.4 UID / antikolize nad S1/S2

| ID | Scope | Typ | Verification | Priorita |
|---|---|---|---|---|
| F-UID-ASSEMBLE | cascade levels, CT, BCC a SAK → 4/7/10-byte UID | NEW_FEATURE | STRONGLY_SUPPORTED | P1–P2 |
| F-UID0-TAXONOMY | UID0 random/proprietary/NUID/manufacturer patterns | NEW_FEATURE | HYPOTHESIS | P2 |
| F-ATQA-SAK-CONSIST | ATQA UID-size hint vs. skutečný cascade/SAK | NEW_FEATURE | STRONGLY_SUPPORTED | P2 |

ATQA je hint; konečný závěr má vycházet z kompletní selekce. UID0 taxonomy vyžaduje přesné normativní a vendor zdroje, správný bit/byte order a ověřené masky.

### 5.5 MIFARE / DESFire / EMV — pouze bezpečný offline scope

| ID | Oblast | Verification | Priorita | Bezpečnostní hranice |
|---|---|---|---|---|
| F-MF-CLASSIC | Classic trace/authentication-frame offline analysis | UNKNOWN | P3+ | pouze vlastní/autorizované karty; žádné obcházení přístupu |
| F-MF-UL | Ultralight/NTAG pages, OTP a memory interpretation | UNKNOWN | P3 | destruktivní zápisy default-deny |
| F-DESFIRE | DESFire application/file/APDU offline parser | UNKNOWN | P3 | bez zneužití cizích credentialů |
| F-EMV-CL | EMV contactless PPSE/GPO offline decode | UNKNOWN | P4+ | policy/legal gate, anonymizované či autorizované testovací záznamy |

### 5.6 Transport / diagnostika / partial frames

| ID | Scope | Typ | Verification | Priorita |
|---|---|---|---|---|
| F-BWM-DIAG | BWM framing, timeout, disconnect a reconnect taxonomy | IMPROVEMENT | STRONGLY_SUPPORTED | P2 |
| F-RETRY-CLASSIFY | klasifikace RF vs transport vs protocol error | NEW_FEATURE / ALGORITHM_REPLACEMENT | STRONGLY_SUPPORTED | P2 |
| F-PARTIAL-FRAME | dekódování neúplných/poškozených rámců s confidence a explicitními unknowns | NEW_FEATURE | STRONGLY_SUPPORTED | P2 |

Retry různých vrstev se nesmí slévat do jednoho počitadla. Chybějící bity se nesmějí domýšlet bez explicitního označení.

### 5.7 Research Engine / evidence

| ID | Scope | Typ | Verification | Priorita |
|---|---|---|---|---|
| F-GOLDEN-GEN | reprodukovatelný generátor golden vectors z ověřených norem/fixtures | NEW_FEATURE | STRONGLY_SUPPORTED | P2 |
| F-EXPECT-ACTUAL | diff expected vs actual odpovědí a trace | NEW_FEATURE | STRONGLY_SUPPORTED | P2 |
| F-SIM-WATERMARK | povinné evidenceType: simulated/captured/hw napříč výstupy | SECURITY / IMPROVEMENT | STRONGLY_SUPPORTED | P1 |
| F-AI-EXPLAIN-ONLY | AI navrhuje/vysvětluje, neprovádí neřízený RF TX | SECURITY | STRONGLY_SUPPORTED | P1 |

Každý golden vector potřebuje provenance, normativní/licenční původ a reprodukovatelný test. Simulátor nesmí zaměnit expected output za HW observation.

## 6. Gap analysis — strategický směr

Iceman má širší RF/client plochu. Studio má být doplňková offline výzkumná a evidence vrstva, ne firmware clone. Kandidátní mezery: Type 1–5, full ISO15693, FeliCa frames a offline MIFARE/DESFire/EMV interpretace. Příležitosti Studio: session analyzers, evidence manifests, dual normative profiles, error classification, golden vectors a explicitní provenance SIMULATED/CAPTURED/HW.

| Vrstva | Příležitost Studio | Otevřený problém |
|---|---|---|
| Offline audit | CRC, ATS, ATQB, ISO-DEP frames, trace evidence | úplnost protokolů a session state |
| RF real-time | existující PM3 client/transport | Studio nemá nahrazovat RF firmware stack |
| Evidence/registry | P0 manifest a upstream registry | end-to-end provenance a enforcement |
| Security lab | assessment a identity analysis | simulace vs. fyzické pozorování |

## 7. Upstream comparison — pravidla

| Třída | Iceman příklady | Strategie Studio |
|---|---|---|
| RF TX/RX, timing, hardware state | armsrc/iso14443a.c, armsrc/iso14443b.c | READ-ONLY reference; nepřenášet RF runtime do TypeScriptu |
| Client command UX | client/src/cmdhf*.c | command catalog, macro UX a vysvětlení příkazů |
| Offline decode | trace/listing helpers | vlastní dekodéry s golden fixtures |
| Card simulators | např. Topaz/MIFARE simulátory | offline simulátory s povinným SIMULATED watermarkem |

UPSTREAM_ADOPTION znamená převzetí konkrétního algoritmu/tabulky s přesnou cestou, revizí, licenčním posouzením a testem. ALGORITHM_REPLACEMENT znamená vlastní lepší offline postup s popisem rozdílů a důkazů.

## 8. Roadmap — pouze pořadí výzkumu

| Fáze | Rozsah | Stav |
|---|---|---|
| P1 | B-01, B-02, B4, S1, S2, F-SIM-WATERMARK, F-AI-EXPLAIN-ONLY | specifikace čeká na druhou kontrolu; neimplementovat |
| P1b | F-UID-ASSEMBLE | seed; po ověření S1/S2 |
| P2 | B-08, F-ISODEP-*, F-RETRY-CLASSIFY, F-GOLDEN-GEN, F-EXPECT-ACTUAL | výzkumné kandidáty |
| P3 | F-T1-*, F-T2-*, F-T3-*, F-T5-*, full ISO15693 a FeliCa frames | pozdější |
| P4+ | MIFARE/DESFire/EMV offline | pouze po security/policy gate |

Žádná položka roadmapy není automatickým povolením k implementaci.

## 9. Validation matrix

| Evidence level | Požadovaný důkaz |
|---|---|
| SOURCE | konkrétní norma/edice nebo pinned upstream file + symbol/řádky |
| STATIC | kontrola Studio implementace na připnutém commitu |
| UNIT | golden vectors, boundary cases, invalid/RFU cases |
| CI | konkrétní workflow run a job result |
| PROTOCOL VERIFIED | reprodukovatelný protokolový vektor / validní trace |
| HW OBSERVED | záznam z fyzického zařízení s identifikací hardware/firmware a podmínek |

CI success není sám o sobě důkaz normativní správnosti. HW observation se nesmí tvrdit bez reálného měření.

## 10. Security gates

- Simulace vs. HW: povinný F-SIM-WATERMARK a explicitní provenance.
- Cloud AI/RFID data: redakce, preflight a možnost odmítnout remote upload.
- MIFARE/DESFire/EMV: offline a autorizované testovací záznamy; destruktivní akce default-deny.
- Firmware: změny zakázané; Iceman zůstává READ-ONLY.
- Cizí karty/systémy: pouze výslovně autorizovaný rozsah.
- Neověřené normativní tvrzení nesmí být označeno CONFIRMED ani použito jako implementační požadavek.

## 11. Research decisions

| ID | Rozhodnutí |
|---|---|
| D0.1 | Iceman = reference RF/client; Studio = offline research, evidence a transport UI |
| D0.2 | Type 1 není ISO-DEP; má samostatný feature scope |
| D0.3 | ISO-DEP session analyzer navazuje na B-08 a patří do P2 |
| D0.4 | P1 implementace až po druhé kontrole specifikace B-01/B-02/B4/S1/S2 |
| D0.5 | Feature ID jsou stabilní; nové nálezy se nejprve porovnávají s existujícími |
| D0.6 | Tento seed je auditní katalog; není schválením implementace |
| D0.7 | Dokumentační větev je oddělena od rozpracovaného Draft PR #4 |

## 12. Otevřené otázky

1. Clause-level ověření ISO-DEP chaining, WTX/FWT a error recovery podle přesné platné edice a amendments.
2. Type 1 Tag: framing, CRC profil, command-specific délky, static/dynamic memory map a NDEF.
3. UID0 taxonomy: bit order, ATQA byte order/masky a klasifikační tabulky.
4. Type 2/3/5: rozdělit obecné NFC Forum mapování a konkrétní vendor/chip profily.
5. Security policy pro offline Classic/DESFire/EMV analyzátory.
6. Znovu ověřit úplnost mapy souborů a funkcí na pinned baseline.

## 13. CI snapshot při založení dokumentační větve

Na baseline fa664e4c616a20fe235cfd61d53438004e098749:
- RFID protocol primitives workflow 50846770833: completed / success.
- Build workflow 50846770926: completed / failure; iOS ARM64 job cancelled, ostatní uvedené platformní build joby uspěly.
- Command Center / engine tests v Build workflow: success, včetně upstream source registry testu.

Tento snapshot není tvrzením o CI nové dokumentační větve. Po vytvoření dokumentačního commitu ověřit nové CI běhy a job-level výsledky. Dokud nejsou dokončené, nevytvářet další commit.

## 14. Doporučená další etapa

Nejprve rozpracovat plné registry záznamy F-ISODEP-CHAIN, F-ISODEP-WTX-TIMER a F-ISODEP-ERR-REC s normativními zdroji, přesnými Iceman symboly, stavovým modelem a golden testy. Paralelně lze připravit F-T1-* jako samostatnou větev výzkumu. Implementace zůstává pozastavena do dokončení příslušných auditů.