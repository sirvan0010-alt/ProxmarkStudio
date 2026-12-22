# Fáze 3 — ostatní protokolové rodiny: první inventura a statický audit

**Stav:** zahájeno; první průřezová inventura a audit vybraných chybových cest. Fáze 3 jako celek není dokončena.  
**Datum:** 2026-12-22  
**Upstream:** RfidResearchGroup/proxmark3, větev master, commit [f4a0d8619ed56a45048911d098b1e86c0ab91813](https://github.com/RfidResearchGroup/proxmark3/commit/f4a0d8619ed56a45048911d098b1e86c0ab91813). GitHub commit search jej při kontrole 2026-12-22 14:05 UTC vrátil jako nejnovější commit master.  
**Rozsah:** HF rodiny iCLASS/Picopass, ISO14443-B/SRI, ISO15693, MIFARE Ultralight, MIFARE Plus, DESFire; LF rodiny AWID, EM410x, HID, Indala, EM4x05, EM4x50, EM4x70, T55xx a Hitag.  
**Metoda:** statické mapování registrace → klientský symbol → firmware/packet cesta, kontrola hranic a návratových stavů. Bez fyzického Proxmark5 nebylo provedeno RF, BWM ani hardwarové ověření.

## 1. Rozhodnutí o návaznosti fází

Fáze 2 se **neoznačuje za dokončenou**. Její první statický podaudit MIFARE Classic a sdílených generátorů je zapsán v `PROXMARK5_PHASE2_MIFARE_CLASSIC_AUDIT.md`. Zbývají další kontrolní cesty, syntetické regresní testy, porovnání embedded klienta s upstreamem a ověření oprav.

Na základě uživatelova pokynu se její nedokončené úkoly odkládají a zahajuje se fáze 3. Fáze 2 zůstává otevřená; nejde o přeskočení ani o potvrzení jejího dokončení.

## 2. HF — inventura rodin

### 2.1 iCLASS / Picopass

- Klient: `client/src/cmdhficlass.c`, 8 806 řádků; blob `f0d792b88ee4950c1e5fcc2f88592cc6c8871047`.
- Registrace: `CommandTable` začíná na 8553; důležité položky:
  - 8564 `sniff`
  - 8568 `tear`
  - 8569 `liberate`
  - 8572 `chk`
  - 8573 `loclass`
  - 8575 `legrec`
  - 8576 `legbrute`
  - 8578 `blacktears`
  - 8587 `configcard`
- Vybrané implementace: `CmdHFiClass_TearBlock` 4041+, `CmdHFiClass_BlackTears` 4628+, `CmdHFiClassCheckKeys` 6012+, `CmdHFiClassLegBrute` 6699+, `CmdHFiClassLegacyRecover` 6836+.
- Firmware: `armsrc/iclass.c`, `armsrc/appmain.c`, `include/pm3_cmd.h`, `include/iclass_cmd.h`. Například `CMD_HF_ICLASS_READBL` má v appmain explicitní kontrolu přesné délky `iclass_auth_req_t` před předáním do `iClass_ReadBlock()`.
- Rozlišení dostupnosti: `loclass`, `legbrute`, `lookup`, `unhash` a některé další výpočetní nástroje jsou registrovány jako `AlwaysAvailable`; neznamená to, že vyžadují připojený Proxmark. Naopak fyzické operace jsou omezeny `IfPm3Iclass`.

### 2.2 ISO14443-B a SRI/ST25

- Klient: `client/src/cmdhf14b.c`, 3 736 řádků; blob `9245ec71669aa02e4b561efef601109627e0ca5b`.
- Registrace: `CommandTable` 3596; `sniff` 3611, `tearoff` 3613.
- Firmware/protokol: `armsrc/iso14443b.c`; dispatch `CMD_HF_SRI_READ` a `CMD_HF_ISO14443B_COMMAND` v `armsrc/appmain.c`; definice v `include/pm3_cmd.h`.
- Podmíněná kompilace: dispatch SRI je pod `WITH_ISO14443b`; schopnost firmwaru je zveřejněna přes `compiled_with_iso14443b`.

### 2.3 ISO15693

- Klient: `client/src/cmdhf15.c`, 5 619 řádků; blob `148ed7572ccc9d23b5148452fc293a98d3238a07`.
- Registrace: `CommandTable` 5566; sniff 5575, findafi 5600.
- Firmware: `armsrc/iso15693.c`, dispatch v `armsrc/appmain.c`, definice `include/pm3_cmd.h` a `include/iso15.h`.
- Sdílené receive buffery jsou půjčované z BigBuf; pomocná funkce `iso15_recvbuf_get()` přepíná FPGA bitstream a může uvolnit trace, pokud není dost prostoru. Podrobnosti viz ISO15-001 níže.

### 2.4 MIFARE Ultralight / NTAG

- Klient: `client/src/cmdhfmfu.c`, 9 675 řádků; blob `3c0803c468c4e18bae222676ae2a06ddf8c796e6`.
- Registrace: `CommandTable` 9624; keygen 9628, otptear 9630, countertear 9631, chk 9633, desbrute 9635.
- Vybrané klientské body: `CmdHF14AMfUAuthChk` 5190+, `CmdHF14AMfUCDesBrute` 5864+, `CmdHF14AMfUKeyGen` 6429+, `CmdHF14AMfuOtpTearoff` 6701+, `CmdHF14AMfuEv1CounterTearoff` 7554+.
- Firmware: `armsrc/mifarecmd.c`, `armsrc/appmain.c`, `include/pm3_cmd.h`; např. MIFARE Ultralight 3-pass auth/check mají délkové kontroly hlavičky a proměnné datové části před voláním handleru.

### 2.5 MIFARE Plus

- Klient: `client/src/cmdhfmfp.c`, 3 098 řádků; blob `c3791bbbc1a91eff3432531bcfc121d107cefa34`.
- Registrace: `CommandTable` 3059; `chk` 3065, `chkey` 3075.
- Vybraná implementace: `CmdHFMFPChk` 1769+.
- Architektonická poznámka: tato skupina využívá obecnou ISO14443-A/MIFARE komunikační cestu. V této inventuře nebyl potvrzen samostatný firmware packet namespace vyhrazený pouze MIFARE Plus. Při detailním auditu je nutné sledovat skutečné volání do sdílené MIFARE vrstvy, nikoli odvozovat oddělený firmware handler z názvu příkazu.

### 2.6 MIFARE DESFire

- Klient: `client/src/cmdhfmfdes.c`, 11 921 řádků; blob `b48c5bcffe542a89cb4f6bea16d3da0876047778`.
- Registrace: `CommandTable` 11843; chk 11848, bruteaid 11864, brutedamslot 11865, bruteisofid 11878.
- Host-side protokolová vrstva: `client/src/mifare/desfirecore.c/.h`.
- Firmware: `armsrc/mifaredesfire.c`, `armsrc/appmain.c`, `include/desfire.h`.
- Důležitá aktuální změna: v master byly odstraněny zastaralé DESFire command handlery AUTH1, AUTH2, READER a COMMAND, protože je klient již neposílal nebo šlo o prázdné stuby. Aktuální `CMD_HF_DESFIRE_INFO` a `CMD_HF_DESFIRE_SIMULATE` zůstávají. Staré ID v `pm3_cmd.h` jsou komentována jako odstraněná; nepovažovat je za aktivní podporu.

## 3. LF — inventura rodin

| Rodina | Klientský soubor a blob SHA | CommandTable / relevantní položky | Firmware / packet cesta |
|---|---|---|---|
| AWID | `client/src/cmdlfawid.c` — `b48e1d664366c34e541b5b654ccb4991533c9359` | 661 brute, 662 clone, 666 watch | `armsrc/lfops.c` (`lf_awid_watch`), `armsrc/appmain.c`, `include/pm3_cmd.h` |
| EM410x | `client/src/cmdlfem410x.c` — `3d729b6bdf4811a4b03ca004f9b7463da8ecafc8` | 913 brute, 914 watch, 915 spoof, 916 clone | `armsrc/lfops.c`, `armsrc/appmain.c`, `include/pm3_cmd.h` |
| HID | `client/src/cmdlfhid.c` — `78dd6e99126c7ffa0f7947af538594dd13eef781` | 721 clone, 723 brute, 724 watch | `armsrc/lfops.c`, `armsrc/appmain.c`, `include/pm3_cmd.h` |
| Indala | `client/src/cmdlfindala.c` — `bf5431966e7f1e6d44774f7ff570bc1eb7f9c9a0` | 1208 brute, 1212 clone | klientská parser/codec logika + sdílená LF firmware cesta; detailní dispatch mapování zůstává otevřené |
| EM4x05 / EM4x69 | `client/src/cmdlfem4x05.c` — `9a351c12911b768a34ffb9f3083704615bf9848d` | 2749 brute, 2750 chk, 2757 sniff, 2758 unlock | `armsrc/lfops.c`, `armsrc/appmain.c`, `include/pm3_cmd.h` |
| EM4x50 | `client/src/cmdlfem4x50.c` — `4caf85852220bd86c9b8958e13f099474af66c24` | 1354 brute, 1355 chk | `armsrc/em4x50.c`, `armsrc/appmain.c`, `include/pm3_cmd.h` |
| EM4x70 | `client/src/cmdlfem4x70.c` — `a1b0c5b323e9d6298714218c6eed2e2b36e55e38` | 1473 brute, 1476 unlock, 1481 recover, 1482 autorecover | `armsrc/em4x70.c`, `armsrc/appmain.c`, `include/pm3_cmd.h` |
| T55xx | `client/src/cmdlft55xx.c` — `969d76151b0460ac015642c38ee10e6388ba473c` | 7230 bruteforce, 7231 chk, 7233 recoverpw, 7234 sniff | `armsrc/lfops.c`, T55xx firmware handlery přes `armsrc/appmain.c`, `include/pm3_cmd.h` |
| Hitag | `client/src/cmdlfhitag.c` — `03f27a94852678bf67392c92d8116a35328fcf13` | 2914 sniff, 2925 crack2, 2926 chk | `armsrc/hitagS.c` / související Hitag firmware, `armsrc/appmain.c`, `include/pm3_cmd.h` |

### Interpretace dostupnosti

- Registrace příkazu v klientovi sama o sobě nedokazuje, že příslušný firmware modul byl sestaven do konkrétního cílového image.
- `armsrc/appmain.c` zveřejňuje capability bity, mimo jiné `compiled_with_lf`, `compiled_with_hitag`, `compiled_with_iso14443b`, `compiled_with_iso15693`, `compiled_with_iclass`, `compiled_with_em4x50`, `compiled_with_em4x70` a BWM.
- Pro Proxmark5/BWM a Android musí být další kontrola založena na runtime capability odpovědi a skutečném firmware image. Názvy `IfPm3Lf`, `IfPm3Hitag` apod. jsou klientská omezení/filtry, nikoli náhrada ověření firmwaru.

## 4. První statické nálezy a rizika

### HF15-001 — ISO15693 findafi vrací úspěch i po abortu nebo timeoutu

- **Závažnost:** Medium
- **Jistota:** Confirmed staticky
- **Soubor:** `client/src/cmdhf15.c`, blob `148ed7572ccc9d23b5148452fc293a98d3238a07`.
- **Řádky:** 2212+ funkce; 2251 čekání po 2 000 ms; 2259 timeout guard; 2266 DropField; 2268 návrat `PM3_SUCCESS`.
- **Důkaz:** po stisku Enter se odešle break a smyčka skončí; při překročení limitu se vypíše varování a smyčka skončí. Obě větve ale pokračují ke společnému `return PM3_SUCCESS`. Kód tedy nerozlišuje úspěšné dokončení, uživatelský abort a timeout.
- **Další nesoulad:** komentář říká „about 2 minutes“, ale limit 180 iterací s čekáním 2 s odpovídá přibližně 360 sekundám, nikoli dvěma minutám.
- **Doporučení:** uchovat stav ukončení a vracet odlišný výsledek pro úspěch, abort, timeout a chybový status zařízení; sladit komentář, limit a skutečný časový rozpočet.
- **Test:** syntetický mock odpovědi: success, no-response timeout, Enter abort, firmware EOPABORTED a neznámý response status. Ověřit návratový kód i DropField cleanup.

### LF-001 — několik LF packet handlerů nemá explicitní kontrolu délky payloadu

- **Závažnost:** Medium
- **Jistota:** Confirmed jako chybějící kontrola v dispatchi; dopad konkrétního zkráceného payloadu vyžaduje test.
- **Soubor:** `armsrc/appmain.c`, blob `5b1d05da0bd8a4dbe8b5cc40ecff4c64e2069736`.
- **Řádky:** `CMD_LF_SAMPLING_SET_CONFIG` 1737+, `CMD_LF_ACQ_RAW_ADC` 1743+, `CMD_LF_SNIFF_RAW_ADC` 1783+, `CMD_LF_HID_SIMULATE` 1799+, `CMD_LF_HID_CLONE` 1840+, `CMD_LF_EM410X_CLONE` 1858+.
- **Důkaz:** uvedené větve přetypují `packet->data.asBytes` nebo kopírují pevnou velikost bez předchozího ověření `packet->length`. Ve stejném dispatchi jiné příkazy (např. T55XX_SET_CONFIG, NEDAP_AUTH, EM4X_LOGIN a EM4X_BF) délku kontrolují.
- **Dopad:** dispatch přijme neúplný payload jako platný a handler může číst pole, která nebyla součástí deklarované délky packetu. Zatím netvrdíme potvrzený přístup mimo fyzickou kapacitu packet bufferu.
- **Doporučení:** přidat přesnou/minimální délkovou kontrolu podle struktury a u proměnně dlouhých dat kontrolu hlavičky i délky payloadu. Ověřit i legacy protokolové výjimky, aby se nerozbila kompatibilita.
- **Test:** syntetické packet fixtures s délkou 0, sizeof(struct)-1, sizeof(struct), sizeof(struct)+1 a maximální povolenou délkou. Očekávaný výsledek: neplatné délky se odmítnou před dereferencí payloadu.

### ISO15-001 — druhý pokus o alokaci BigBuf se nekontroluje a cesta může smazat trace

- **Závažnost:** Medium
- **Jistota:** Confirmed pro chování; následný dopad alokačního selhání je Probable.
- **Soubor:** `armsrc/iso15693.c`, blob ověřený v upstream master.
- **Řádky:** `iso15_reader_bufs_alloc()` 130+, `iso15_recvbuf_get()` 136–147; při prvním selhání 141, výpis 143, `clear_trace()` 145, druhé volání alokace 146.
- **Důkaz:** druhý návratový stav `iso15_reader_bufs_alloc()` se ignoruje. Při nedostatku prostoru se navíc automaticky uvolní BigBuf a zavolá `clear_trace()`; trace je tedy zahozen bez interaktivního potvrzení. Poznámka v kódu předpokládá, že příčinou je plný trace.
- **Dopad:** potenciální pokračování s neplatným/neúplně alokovaným bufferem při druhém selhání a ztráta uživatelského trace při první alokační chybě.
- **Doporučení:** vracet explicitní stav alokace všem callerům; po druhém neúspěchu operaci ukončit chybou; destruktivní uvolnění trace buď nahradit nedestruktivní strategií, nebo vyžadovat explicitní potvrzení/oznámení v host aplikaci.
- **Test:** simulovat nedostatek BigBuf při prvním i druhém pokusu; ověřit, že se žádný caller nedostane k nulovému bufferu a že trace zůstane zachován, pokud nebyla ztráta výslovně povolena.

## 5. Pozitivní a architektonická zjištění

1. **Capability model:** firmware publikuje konkrétní příznaky kompilovaných protokolů a BWM. To je správný základ pro budoucí UI; aplikace nemá odvozovat dostupnost jen z klientského CommandTable.
2. **MIFARE Ultralight 3-pass:** dispatch validuje minimální hlavičku a vypočtenou velikost proměnné části podle počtu položek před zavoláním firmware handleru.
3. **iCLASS block read:** kontroluje přesnou velikost request struktury.
4. **DESFire cleanup:** master odstranil nepoužívané/empty firmware command handlery. Inventura musí rozlišovat historické ID od aktivních packetů.
5. **ISO15693:** sdílený buffer snižuje stack pressure, ale přesouvá důležitou odpovědnost do životního cyklu BigBuf; to vyžaduje explicitní testy selhání alokace.

## 6. Co je v této první části fáze 3 hotovo

- [x] Potvrzena aktuální upstream baseline f4a0… (master, 2026-12-22).
- [x] Zmapovány hlavní HF rodiny: iCLASS, ISO14443-B/SRI, ISO15693, Ultralight, MIFARE Plus a DESFire.
- [x] Zmapováno devět LF rodin a jejich hlavní klientské soubory/registrace.
- [x] Propojeny vybrané klientské soubory s firmware dispatch a packet vrstvou.
- [x] Zapsán HF15-001 — chybné vracení úspěchu po abortu/timeoutu.
- [x] Zapsán LF-001 — chybějící explicitní kontroly délky vybraných LF payloadů.
- [x] Zapsán ISO15-001 — nekontrolovaný opakovaný BigBuf allocation a automatické mazání trace.
- [ ] Detailně auditovat každou uvedenou rodinu podle jednotné karty funkce.
- [ ] Doplnit úplné packet/firmware mapování Indala a dalších LF podtypů.
- [ ] Zkontrolovat resource závislosti a skripty pro každou rodinu.
- [ ] Připravit syntetické regresní testy pro tři nálezy.
- [ ] Ověřit chování na PM5/BWM po návratu zařízení.

**Fáze 3 je zahájena, nikoli dokončena.** Výsledky jsou statické a platí pouze pro uvedený upstream commit. Nejsou tvrzením o chování aktuálně instalovaného APK ani fyzického Proxmark5.

## 7. Bezpečné hranice další práce

Další detailní analýza se soustředí na pravdivé mapování funkcí, parsery, packet kontrakty, buffer bounds, správu paměti, timeouty, abort, stavové kódy, ukládání a testovatelnost. Nebudeme optimalizovat postupy pro získávání tajných klíčů nebo obcházení autentizace. Syntetické testy mají prokazovat správnost a robustnost, nikoli zvyšovat úspěšnost útoků na reálné karty.
