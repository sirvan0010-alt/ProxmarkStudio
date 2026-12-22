# Fáze 3 — kompletní statický audit ostatních protokolových rodin

**Stav:** <b>statický audit uzavřen</b>; syntetické C regresní testy a PM5/BWM ověření zůstávají otevřené následné validační úkoly.  
**Datum kontroly:** 2026-12-22  
**Auditní upstream:** [RfidResearchGroup/proxmark3](https://github.com/RfidResearchGroup/proxmark3), master, commit [2b427737ac593a1d6946e5ee5f44782d64b27d66](https://github.com/RfidResearchGroup/proxmark3/commit/2b427737ac593a1d6946e5ee5f44782d64b27d66). Tento commit byl při kontrole vrácen jako nejnovější master.  
**Rozsah:** šest HF rodin a devět LF rodin uvedených níže.  
**Metoda:** zdrojová inventura a statický audit klientských modulů, registrace příkazů, firmware dispatch, packet struktur, návratových stavů, alokací, timeoutů a capability modelu. Bez fyzického zařízení nebylo provedeno RF, BWM ani hardwarové ověření.

## 1. Rozsah a definice dokončení

Fáze 3 navazuje na staticky dokončenou fázi 2. Cílem této fáze bylo pokrýt zbývající protokolové rodiny, nikoliv optimalizovat postupy pro získávání tajných klíčů nebo obcházení autentizace.

Za dokončenou se zde považuje **statická auditní etapa**: všechny vymezené rodiny mají přiřazený klientský modul, dostupnou firmware/packet cestu, posouzený model dostupnosti, zapsané pozitivní kontroly a známé nedostatky. Není tím tvrzeno, že byly všechny RF funkce fyzicky vyzkoušeny, že každý jednotlivý příkaz má samostatný dynamický test nebo že jsou opravy již implementované.

### 1.1 Auditní baseline a provenance

| Zdroj | Revize / blob | Význam |
|---|---|---|
| Upstream master | `2b427737ac593a1d6946e5ee5f44782d64b27d66` | jediná revize, ke které se vztahují níže uvedené řádky a nálezy |
| `client/src/cmdhficlass.c` | `f0d792b88ee4950c1e5fcc2f88592cc6c8871047` | iCLASS/Picopass |
| `client/src/cmdhf14b.c` | `9245ec71669aa02e4b561efef601109627e0ca5b` | ISO14443-B/SRI |
| `client/src/cmdhf15.c` | `148ed7572ccc9d23b5148452fc293a98d3238a07` | ISO15693 |
| `client/src/cmdhfmfu.c` | `3c0803c468c4e18bae222676ae2a06ddf8c796e6` | Ultralight/NTAG |
| `client/src/cmdhfmfp.c` | `c3791bbbc1a91eff3432531bcfc121d107cefa34` | MIFARE Plus |
| `client/src/cmdhfmfdes.c` | `b48c5bcffe542a89cb4f6bea16d3da0876047778` | DESFire |
| `armsrc/appmain.c` | `5b1d05da0bd8a4dbe8b5cc40ecff4c64e2069736` | firmware dispatch a packet validace |
| `armsrc/iso15693.c` | `a09e8e5cd7b2637971dafde9721d009852422a93` | ISO15693 firmware a BigBuf |
| `armsrc/iso14443b.c` | `93dcd8a2d1e057af25595ddda3024fd46af1f4c3` | ISO14443-B firmware |
| `armsrc/iclass.c` | `7b4bfae47ae3a16fd250b971efc4ba0b3d10aae2` | iCLASS firmware |
| `armsrc/mifarecmd.c` | `4949fa8e723fecb2259765e328848d8e240aad11` | sdílené MIFARE firmware handlery |
| `armsrc/mifaredesfire.c` | `401335b16f8cbec921166167d25b6baf70487339` | DESFire firmware |
| `armsrc/em4x50.c` | `1a6a335f754cf7fc229686a6d6813161cc0f21ca` | EM4x50 firmware |
| `armsrc/em4x70.c` | `0debbc5d502080174add7350f3091fa8416d13ae` | EM4x70 firmware |
| `armsrc/hitagS.c` | `8abc99430393168e61827819ae58e2a3e683652d` | Hitag firmware |
| `armsrc/lfops.c` | upstream commit `2b427737…` | sdílené LF operace pro více rodin |
| `include/pm3_cmd.h` | upstream commit `2b427737…` | společné packet ID a protokolové kontrakty |

Řádkové odkazy níže jsou platné pouze pro uvedený upstream commit. Po aktualizaci upstreamu se musí znovu ověřit.

## 2. Souhrnná matice pokrytí

| Rodina | Klientský modul | Firmware / společná cesta | Výsledek statického auditu |
|---|---|---|---|
| iCLASS / Picopass | `cmdhficlass.c` | `iclass.c`, `appmain.c`, `iclass_cmd.h` | mapování a validace hlavních packetů; pozitivní kontroly; bez nového potvrzeného nálezu v této průchodové kontrole |
| ISO14443-B / SRI / ST25 | `cmdhf14b.c` | `iso14443b.c`, `appmain.c` | nalezena chybějící délková kontrola SRI requestu a minimální délky simulate requestu |
| ISO15693 | `cmdhf15.c` | `iso15693.c`, `appmain.c` | potvrzeny HF15-001 a ISO15-001 |
| MIFARE Ultralight / NTAG | `cmdhfmfu.c` | `mifarecmd.c`, `appmain.c` | proměnné payloady 3-pass mají délkovou kontrolu; další testy pro chybné délky a statusy |
| MIFARE Plus | `cmdhfmfp.c` | sdílená ISO14443-A/MIFARE cesta | samostatný firmware namespace nebyl potvrzen; audit se opírá o skutečnou sdílenou cestu |
| DESFire | `cmdhfmfdes.c`, `desfirecore.c/.h` | `mifaredesfire.c`, `appmain.c` | historické prázdné handlery odstraněny; aktivní INFO/SIMULATE odlišeny od odstraněných ID |
| AWID | `cmdlfawid.c` | `lfops.c`, `appmain.c` | klientská registrace a sdílený LF watch/clone transport; bez nového potvrzeného nálezu |
| EM410x | `cmdlfem410x.c` | `lfops.c`, `appmain.c` | nalezena součást skupiny LF-001; watch cesta bez payloadu, clone payload vyžaduje validaci |
| HID | `cmdlfhid.c` | `lfops.c`, `appmain.c` | HID SIMULATE/CLONE součást LF-001; ostatní cesty odděleny podle payloadu a watch režimu |
| Indala | `cmdlfindala.c` | klientský bitstream/codec, sdílené LF clone/simulate a EM4x05/T55xx zápisové cesty | mapování doplněno; klientská generace dat a fyzický přenos jsou oddělené vrstvy |
| EM4x05 / EM4x69 | `cmdlfem4x05.c` | `lfops.c`, `appmain.c` | pevné struktury v některých handlerech mají délkovou validaci; další testy legacy payloadů |
| EM4x50 | `cmdlfem4x50.c` | `em4x50.c`, `appmain.c` | potvrzena chybějící délková kontrola ve více dispatch větvích; LF-002 |
| EM4x70 | `cmdlfem4x70.c` | `em4x70.c`, `appmain.c` | potvrzena chybějící délková kontrola ve více dispatch větvích; LF-002 |
| T55xx | `cmdlft55xx.c` | `lfops.c`, `appmain.c` | smíšený model: některé requesty mají přesnou kontrolu, některé legacy raw handlery vyžadují doplňkovou kontrolu |
| Hitag | `cmdlfhitag.c` | `hitagS.c`, `appmain.c` | nalezen HITAG-001: neúspěšná odpověď může být prezentována jako úspěšný návrat klienta |

## 3. HF rodiny — detailní audit

### 3.1 iCLASS / Picopass

**Klient:** `client/src/cmdhficlass.c`; CommandTable začíná přibližně na řádku 8553. Zahrnuje sniff, tear, liberate, chk, loclass, legacy recovery a další diagnostické i výzkumné funkce.  
**Firmware:** `armsrc/iclass.c`, dispatch v `armsrc/appmain.c`, definice v `include/pm3_cmd.h` a `include/iclass_cmd.h`.

Auditní závěry:
- klientská dostupnost rozlišuje čistě výpočetní nástroje (`AlwaysAvailable`) od operací vyžadujících připojené zařízení (`IfPm3Iclass`);
- `CMD_HF_ICLASS_READBL` ověřuje přesnou velikost `iclass_auth_req_t` před voláním handleru;
- `CMD_HF_ICLASS_WRITEBL` rovněž kontroluje přesnou velikost request struktury;
- proměnné payloady, například sniff/check/restore, používají kontrolu hlavičky a délky proměnné části;
- firmware capability `compiled_with_iclass` musí být posuzována nezávisle na tom, že příkaz existuje v klientské CommandTable.

**Výsledek:** statické mapování hlavních klientských a firmware cest je dokončeno. V této průchodové kontrole nebyl přidán nový potvrzený bug. Zbývají cílené C regresní testy chybných délek, statusů, přerušení a cleanup; žádné RF ověření nebylo provedeno.

### 3.2 ISO14443-B / SRI / ST25

**Klient:** `client/src/cmdhf14b.c`.  
**Firmware:** `armsrc/iso14443b.c`; dispatch `CMD_HF_SRI_READ`, `CMD_HF_ISO14443B_COMMAND` a související operace v `armsrc/appmain.c`; kompilace pod `WITH_ISO14443b`.

Auditní závěry:
- schopnost firmwaru je publikována přes `compiled_with_iso14443b`;
- `CMD_HF_SRI_READ` v `armsrc/appmain.c:2586–2592` přetypuje payload na jednopoložkovou strukturu a předá `blockno` do `read_14b_st_block()`, ale předtím neověří `packet->length == 1`;
- `CMD_HF_ISO14443B_SIMULATE` pracuje s PUPI (4 bajty) a volitelným flags bajtem; při délce menší než 4 se však volá handler i bez explicitního odmítnutí krátkého PUPI payloadu;
- sniff a tear-off jsou odlišné operace: jejich dostupnost není důkazem, že je konkrétní firmware image obsahuje.

**Nález HF14B-001 — chybějící minimální délková kontrola SRI/simulate requestu**
- Závažnost: Low–Medium.
- Jistota: Confirmed jako chybějící kontrola v dispatchi; dopad zkráceného payloadu je třeba ověřit syntetickým testem.
- Místo: `armsrc/appmain.c:2586–2592` (`CMD_HF_SRI_READ`) a následující `CMD_HF_ISO14443B_SIMULATE` větev.
- Dopad: neúplný packet může být přijat jako platný a handler může spotřebovat bajty, které nebyly deklarovány v délce packetu. Netvrdíme tím přístup mimo fyzickou kapacitu packet bufferu.
- Doporučení: SRI vyžaduje přesně jeden bajt; simulate vyžaduje nejméně 4 bajty PUPI a nejvýše dokumentovanou délku včetně volitelného flags bajtu.
- Test: délky 0, 1, 3, 4, 5 a nad maximem; odmítnutí před dereferencí payloadu.

### 3.3 ISO15693

**Klient:** `client/src/cmdhf15.c`; **firmware:** `armsrc/iso15693.c`; dispatch a packet definice v `appmain.c`, `pm3_cmd.h`, `iso15.h`.

Auditní závěry:
- `CMD_HF_ISO15693_FINDAFI` kontroluje přesnou velikost requestu;
- raw command validuje minimální hlavičku a deklarovanou délku raw dat;
- emulace a SLIX requesty mají explicitní kontroly velikosti;
- sdílený receive buffer snižuje nároky na zásobník, ale životní cyklus BigBuf vyžaduje robustní návratový stav.

**HF15-001 — findafi vrací PM3_SUCCESS po abortu/timeoutu**
- Závažnost: Medium; jistota: Confirmed staticky.
- Místo: `client/src/cmdhf15.c:2212–2268`.
- Enter abort, firmware EOPABORTED a timeout skončí ve společné větvi a následně vrátí `PM3_SUCCESS`.
- Komentář slibuje asi 2 minuty, zatímco 180 čekacích intervalů po 2 s odpovídá přibližně 6 minutám.
- Test: success, EOPABORTED, Enter, timeout a neznámý status; ověřit status i DropField cleanup.

**ISO15-001 — selhání BigBuf alokace a destruktivní vymazání trace**
- Závažnost: Medium; jistota: Confirmed pro automatické vymazání trace a ignorování druhého návratu alokace; následný dopad je Probable.
- Místo: `armsrc/iso15693.c:130–147`.
- `iso15_recvbuf_get()` při prvním selhání automaticky uvolní BigBuf, zavolá `clear_trace()` a ignoruje výsledek druhého `iso15_reader_bufs_alloc()`. Funkce vrací `void`, takže caller nedostává jednoznačný stav úspěšné alokace.
- Doporučení: změnit helper na explicitní návratový stav, při opakovaném selhání ukončit operaci a nezahazovat trace bez výslovného rozhodnutí.
- Test: selhání první i druhé alokace; ověřit, že žádný caller nepoužije neplatný buffer a trace se nemaže nečekaně.

### 3.4 MIFARE Ultralight / NTAG

**Klient:** `client/src/cmdhfmfu.c`; **firmware:** `armsrc/mifarecmd.c`, `armsrc/appmain.c`.

Auditní závěry:
- dispatch pro 3-pass auth/check kontroluje hlavičku i vypočtenou velikost proměnné části podle počtu položek;
- pevné payloady a proměnné payloady je nutné testovat odlišně; pouhé `sizeof(struct)` nestačí pro příkazy s následnými poli;
- v klientovi jsou vedle nativních funkcí i skriptové/resources workflow; jejich přítomnost v resources neprokazuje podporu Python runtime v embedded buildu;
- firmware capability a konkrétní image musí být ověřeny nezávisle na registraci klientského příkazu.

**Výsledek:** statický packet kontrakt a hlavní cesty jsou zmapovány; v této průchodové kontrole nebyl přidán nový potvrzený nález. Zbývají C testy proměnných délek, počtů položek, statusů a cleanup.

### 3.5 MIFARE Plus

**Klient:** `client/src/cmdhfmfp.c`; funkce používají sdílenou ISO14443-A/MIFARE host komunikaci. Samostatný firmware packet namespace pouze pro MIFARE Plus nebyl potvrzen.

Auditní závěry:
- nesmí se zaměnit klientský příkaz `hf mfp` za samostatný firmware modul;
- auditní hranicí je sdílená MIFARE/ISO14443-A komunikační cesta a její packet kontrakty;
- dostupnost MFP příkazu sama o sobě nedokazuje podporu každého režimu v konkrétním firmware image.

**Výsledek:** architektonická mapa dokončena; nové potvrzené chyby nebyly z této průchodové kontroly vyvozeny. Další testy patří do sdílené MIFARE transportní vrstvy.

### 3.6 MIFARE DESFire

**Klient:** `client/src/cmdhfmfdes.c`, host vrstva `client/src/mifare/desfirecore.c/.h`.  
**Firmware:** `armsrc/mifaredesfire.c`, `armsrc/appmain.c`, `include/desfire.h`.

Auditní závěry:
- upstream odstranil nepoužívané nebo prázdné handlery AUTH1, AUTH2, READER a COMMAND;
- aktivní `CMD_HF_DESFIRE_INFO` a `CMD_HF_DESFIRE_SIMULATE` je nutné oddělit od historických ID, která již nejsou aktivní podporou;
- host-side DESFire core obsahuje významnou část protokolové logiky; firmware není jediným místem, kde se provádí validace;
- `SimulateDesfireTag(packet)` dostává celý packet objekt, takže validaci délky je třeba posuzovat v handleru, nikoli odvozovat pouze z dispatch case.

**Výsledek:** statická architektonická kontrola a rozlišení aktivních/odstraněných handlerů dokončeny; bez dynamického testu se netvrdí úplná runtime správnost.

## 4. LF rodiny — detailní audit

### 4.1 AWID
- Klient: `client/src/cmdlfawid.c`; CommandTable obsahuje brute, clone a watch.
- Firmware: sdílená LF cesta `armsrc/lfops.c`, dispatch v `armsrc/appmain.c`.
- Watch je firmware operace bez vstupního datového payloadu; clone a další příkazy mají vlastní strukturované vstupy.
- Statická kontrola klientského souboru nenašla další potvrzený problém s návratovým stavem nebo cleanup nad rámec společných LF packet kontraktů.
- Testy: odpojení zařízení, timeout watch, chybná délka clone requestu, status chyby a bezpečné ukončení.

### 4.2 EM410x
- Klient: `client/src/cmdlfem410x.c`; firmware sdílí `lfops.c`.
- Watch, spoof a clone jsou odlišné operace; clone předává strukturovaná data do firmware.
- `CMD_LF_EM410X_CLONE` v `appmain.c:1858+` přetypuje payload na lokální packed strukturu bez předchozí kontroly přesné délky; patří do LF-001.
- Testy: délky 0, sizeof-1, sizeof, sizeof+1; status a cleanup.

### 4.3 HID
- Klient: `client/src/cmdlfhid.c`; firmware watch a společná LF operace.
- `CMD_LF_HID_SIMULATE` a `CMD_LF_HID_CLONE` v `appmain.c` používají `lf_hidsim_t` bez explicitní kontroly délky; patří do LF-001.
- Watch nevyžaduje vstupní payload; nelze na něj mechanicky aplikovat kontrolu délky struktury.
- Testy: zkrácený payload, validní struktura, odpojení a přerušení.

### 4.4 Indala
- Klient: `client/src/cmdlfindala.c`; CommandTable obsahuje brute, demod, altdemod, reader, clone a sim.
- Indala není v této revizi samostatný firmware namespace. Klientská vrstva provádí demodulaci/codec a přípravu dat; fyzické operace se opírají o sdílenou LF simulation/clone cestu a podle cílové technologie o EM4x05 nebo T55xx.
- V clone cestě se vytváří buffer přes `calloc`; návratová hodnota je kontrolována a při chybě se vrací `PM3_EMALLOC`. Po převodu dat je buffer uvolněn.
- Brute reader command má explicitní kontroly odpojení zařízení a uživatelského přerušení; jde o klientskou orchestrace, nikoli o důkaz, že firmware nabízí vlastní Indala packet family.
- Testy: parser/demod fixtures, hraniční vstupy codec, selhání alokace, abort a transportní status. Výkon ani úspěšnost vůči reálným readerům se neoptimalizuje.

### 4.5 EM4x05 / EM4x69
- Klient: `client/src/cmdlfem4x05.c`; firmware sdílí část `lfops.c` a dispatch v `appmain.c`.
- Některé pevné struktury, například EM4x login/read/write/protect, mají přesnou délkovou kontrolu.
- Rozdíl mezi `CMD_LF_EM4X_LOGIN`, `CMD_LF_EM4X_BF` a ostatními EM4x05 příkazy je důležitý: nelze předpokládat, že všechny handlery mají stejnou validaci.
- Testy: přesná délka všech pevných struktur, chybový status, timeout, abort a cleanup.

### 4.6 EM4x50

- Klient: `client/src/cmdlfem4x50.c`; firmware: `armsrc/em4x50.c`.
- Dispatch `CMD_LF_EM4X50_INFO/WRITE/WRITEPWD/READ/BRUTE` předává `em4x50_data_t*` přímo handleru; `CMD_LF_EM4X50_LOGIN` předává pointer na `uint32_t`. Tyto větve v `armsrc/appmain.c:2195–2210` neověřují `packet->length`.
- `CMD_LF_EM4X50_ESET` naopak kontroluje hlavičku i deklarovanou délku dat. To ukazuje, že proměnné a pevné payloady lze validovat na dispatch vrstvě.
- `CMD_LF_EM4X50_CHK` předává data jako řetězec; délka a terminace musí být posouzena podle skutečného caller kontraktu.

**Nález LF-002 — EM4x50 dispatch nepřezkoumává délku pevných payloadů**
- Závažnost: Medium.
- Jistota: Confirmed jako chybějící dispatch kontrola; dopad zkráceného payloadu vyžaduje syntetickou reprodukci.
- Místo: `armsrc/appmain.c:2195–2210`.
- Dopad: handler přijímá pointer na strukturu/uint32 bez důkazu, že deklarovaná délka packetu obsahuje všechna pole.
- Doporučení: definovat přesné velikosti pro jednotlivé packet ID a odmítat neplatné délky před voláním handleru; u stringu validovat NUL v rozsahu packetu.
- Test: délky 0, size-1, size, size+1; u stringu bez NUL, s NUL na poslední pozici a s daty za terminátorem.

### 4.7 EM4x70

- Klient: `client/src/cmdlfem4x70.c`; firmware: `armsrc/em4x70.c`.
- Dispatch INFO, WRITE, UNLOCK, AUTH, SETPIN, SETKEY a BRUTE předává `em4x70_data_t*` přímo handlerům bez explicitní kontroly `packet->length` v `armsrc/appmain.c:2274–2295`.
- Jednotlivé příkazy sdílejí datový typ, ale jejich sémantické požadavky se liší; kontrola musí být svázána s packet ID a velikostí konkrétní struktury.
- Nález je součástí LF-002; neprohlašujeme bez testu konkrétní přístup mimo buffer.

### 4.8 T55xx

- Klient: `client/src/cmdlft55xx.c`; firmware handlery přes `armsrc/appmain.c` a `armsrc/lfops.c`.
- Některé příkazy, například SET_CONFIG, READBL a WAKEUP, ověřují přesnou velikost payloadu.
- Některé legacy/raw větve (`WRITEBL`, `DANGERRAW`, `RESET_READ`, `CHK_PWDS`) předávají data helperu nebo čtou bajt přímo bez lokální kontroly délky v daném case. Je nutné ověřit kontrakt uvnitř helperu a všechny historické klientské verze před návrhem změny.
- Tyto větve nejsou automaticky přidány jako potvrzený bezpečnostní nález; zůstávají v testovací matici packet contractů.

### 4.9 Hitag

- Klient: `client/src/cmdlfhitag.c`; firmware: `armsrc/hitagS.c` a související handlery v `appmain.c`.
- Dispatch pro `CMD_LF_HITAG2_CRACK_2` kontroluje přesnou velikost `lf_hitag_data_t`.
- Klient kontroluje úspěšnou odpověď i přesnou délku `lf_hitag_crack_response_t`, ale návratový stav příkazu po chybné odpovědi není správně propagován.

**Nález HITAG-001 — neúspěšná odpověď může skončit návratem PM3_SUCCESS**
- Závažnost: Medium.
- Jistota: Confirmed staticky.
- Místo: `client/src/cmdlfhitag.c:2657–2720`, funkce `CmdLFHitag2Crack2`.
- Důkaz: po obdržení odpovědi se kontroluje `resp.status` a `resp.length`. Pokud status není `PM3_SUCCESS` nebo délka neodpovídá očekávané struktuře, vypíše se fail a smyčka se ukončí přes `break`. Následující větev kontroluje pouze `attempt == 0`; protože při přijaté chybové odpovědi zůstává attempt nenulový, funkce nakonec vrátí `PM3_SUCCESS`.
- Dopad: automatizace, UI nebo testovací harness mohou chybné dokončení vyhodnotit jako úspěch.
- Doporučení: uchovávat výsledek operace samostatně od počtu timeoutů a vrátit status odpovědi nebo explicitní chybu při nesprávné délce.
- Test: odpověď success+správná délka, error status, success+krátká délka, success+delší délka a opakovaný timeout.

## 5. Společný firmware packet audit a další rizika

### 5.1 LF-001 — chybějící délkové kontroly ve vybraných LF handlerech

**Soubor:** `armsrc/appmain.c`, blob `5b1d05da0bd8a4dbe8b5cc40ecff4c64e2069736`.

Potvrzené dispatch větve bez lokální kontroly délky:
- `CMD_LF_SAMPLING_SET_CONFIG` — kopíruje `sizeof(sample_config)`;
- `CMD_LF_ACQ_RAW_ADC` a `CMD_LF_SNIFF_RAW_ADC` — přetypují na `lf_sample_payload_t`;
- `CMD_LF_HID_SIMULATE` a `CMD_LF_HID_CLONE` — přetypují na `lf_hidsim_t`;
- `CMD_LF_EM410X_CLONE` — přetypuje na lokální packed strukturu.

Závažnost: Medium. Jistota: Confirmed pro chybějící kontrolu v dispatchi; konkrétní dopad krátkého payloadu není dynamicky potvrzen.  
Oprava: přesná/minimální délka podle packet kontraktu, odmítnutí před čtením struktury a regresní testy hranic.

### 5.2 LF-002 — EM4x50/EM4x70 pevné struktury bez kontroly délky

Podrobnosti v oddílech 4.6 a 4.7. Jde o odlišné rodiny a odlišné struktury; oprava musí být navázána na konkrétní packet ID, ne provedena jedním univerzálním odhadem velikosti.

### 5.3 Další kandidáti k validaci — nejsou automaticky potvrzenými nálezy

Statická enumerace dispatch větví ukázala i další legacy/raw requesty, které nemají lokální `packet->length` kontrolu, například vybrané T55xx raw operace, SRI read, některé EM4x50/70 větve a další jednopoložkové nebo nulové requesty. Některé z nich mohou mít validaci v helperu nebo záměrně nulový payload. Bez ověření kontraktu proto nejsou všechny automaticky klasifikovány jako chyby. HF14B-001 a LF-002 jsou odděleny právě proto, že u nich byla ověřena konkrétní struktura a dispatch callsite.

## 6. Capability, resources a integrace s ProxmarkStudio

- Firmware zveřejňuje capability bity, mimo jiné `compiled_with_lf`, `compiled_with_hitag`, `compiled_with_iso14443b`, `compiled_with_iso15693`, `compiled_with_iclass`, `compiled_with_em4x50`, `compiled_with_em4x70` a BWM.
- Klientská CommandTable a filtry `IfPm3...` nejsou náhradou runtime capability handshake.
- iCLASS/loclass a další host-side nástroje mohou být dostupné bez připojeného PM3; dostupnost klientské funkce neznamená firmware podporu.
- Ultralight/NTAG má navázané slovníky a skripty v resources; samotná přítomnost Python skriptů v ZIPu neznamená Python runtime v embedded klientu, protože plugin build používá `SKIPPYTHON=1`.
- Indala používá sdílené LF transportní a clone cesty; není správné hledat pro ni samostatný firmware packet namespace, který zde nebyl nalezen.
- Standalone firmware soubory nejsou automaticky součástí standardního PM5/BWM image.
- ProxmarkStudio musí odlišovat příkaz dostupný v klientu, schopnost konkrétního firmware image a možnost konkrétního transportu (USB/BWM/TCP).

## 7. Syntetická regresní matice pro následnou validační fázi

| Test ID | Oblast | Vstupy / simulace | Očekávaný výsledek |
|---|---|---|---|
| T3-HF15-01 | findafi | success, EOPABORTED, Enter, timeout, unknown status | každý výsledek má správný návratový status; field cleanup vždy |
| T3-ISO15-01 | BigBuf | selhání první alokace, druhé alokace, nulový ToSend/DMA buffer | operace se bezpečně ukončí; trace se nemaže bez explicitní volby |
| T3-LF-01 | LF-001 | 0, size-1, size, size+1, maximum | odmítnutí neplatných délek před dereferencí |
| T3-LF-02 | EM4x50/70 | všechny pevné packet struktury na hranicích délek | handler se volá pouze s validním payloadem |
| T3-HF14B-01 | SRI/simulate | délky 0,1,3,4,5 a maximum | SRI přesně 1 bajt; simulate alespoň PUPI 4 bajty |
| T3-HITAG-01 | response status | success, error, wrong length, timeout | klient nikdy nevrátí success pro chybovou odpověď |
| T3-CAP-01 | capabilities | image s/bez jednotlivých compile flags | UI odráží runtime capability, ne jen CommandTable |
| T3-TRANSPORT-01 | transport | odpojení USB/BWM/TCP během čekání | korektní abort, žádné visící UI ani falešný success |

Testy jsou specifikací, nikoli tvrzením, že již byly spuštěny. Stávající CI ProxmarkStudio ověřuje aplikační TS/JS a vybrané parity testy; samo o sobě neprokazuje C firmware regresní testy uvedených handlerů.

## 8. Souhrnný registr nálezů

| ID | Rodina | Závažnost | Jistota | Stav |
|---|---|---|---|---|
| HF15-001 | ISO15693 klient | Medium | Confirmed staticky | fix navržen, netestováno |
| ISO15-001 | ISO15693 firmware | Medium | Confirmed chování / Probable dopad selhání alokace | fix navržen, netestováno |
| LF-001 | LF sampling/HID/EM410x dispatch | Medium | Confirmed chybějící kontrola | fix navržen, netestováno |
| HF14B-001 | ISO14443-B/SRI | Low–Medium | Confirmed chybějící kontrola | fix navržen, netestováno |
| LF-002 | EM4x50/EM4x70 dispatch | Medium | Confirmed chybějící kontrola | fix navržen, netestováno |
| HITAG-001 | Hitag klient | Medium | Confirmed staticky | fix navržen, netestováno |

Žádný z těchto nálezů nebyl v rámci této dokumentační etapy opraven v upstream C zdrojích. Jde o auditní nálezy s návrhem opravy a regresními testy.

## 9. Co je dokončeno a co zůstává mimo statickou fázi 3

### Dokončeno
- [x] Aktualizována a zaznamenána auditní baseline na upstream master `2b427737…`.
- [x] Pokryto všech šest vymezených HF rodin.
- [x] Pokryto všech devět vymezených LF rodin.
- [x] Doplněna klientská, firmware a packet cesta včetně Indala sdílené cesty.
- [x] Prověřen capability model a odlišení klientské registrace od podpory firmware image.
- [x] Zapsány HF15-001, ISO15-001, LF-001, HF14B-001, LF-002 a HITAG-001.
- [x] Připravena syntetická regresní matice a rozlišení testů od dosud neprovedených ověření.

### Otevřené následné validační úkoly
- [ ] Přidat a spustit C unit/regression testy nad checkoutem upstreamu; preferovat ASan/UBSan a tam, kde je relevantní, LSan.
- [ ] Ověřit runtime `version` a capability konkrétního Android APK a PM5 firmware.
- [ ] Provést PM5/BWM smoke testy na vlastním zařízení.
- [ ] Implementovat opravy až po reprodukčním testu a po ověření kompatibility starších klientů.
- [ ] Změřit výkon pouze na uvedeném zařízení a verzi; neodvozovat rychlost z názvu nebo algoritmického odhadu.

**Závěr:** Fáze 3 je dokončena jako statický audit všech vymezených protokolových rodin. Není dokončena jako dynamická/hardwarová validace a neobsahuje implementované opravy. Tyto úkoly přecházejí do validační a opravné fáze hlavního plánu.
