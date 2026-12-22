# Fáze 1 — inventura útokových, kontrolních a generátorových funkcí Proxmark3/Iceman

**Stav:** inventura dokončena pro katalog příkazů a hlavní MIFARE Classic implementaci; úplné mapování všech protokolových modulů je rozpracováno a nesmí být zaměňováno za hotový audit.  
**Datum kontroly:** 2026-12-22  
**Aplikace:** ProxmarkStudio, větev `feature/wireless-workbench`  
**PR:** #4 (Draft, otevřený)  
**HEAD při zápisu:** `348d14cf8e2787132a61718544a772a4108f003c`  
**Klient hlášený aplikací:** `Iceman/master/release (git)`, commit `e28401f24736427abc4f6e32f008136ef4fb236f`  
**Odpovídající resources release podle obrazovky aplikace:** `v0.2.8`  
**Poznámka:** číslo release prostředků není totéž co verze Rust/Tauri pluginu.

## 1. Ověřená identita klienta a balíčků

### 1.1 ProxmarkStudio

Zkontrolované soubory:

| Soubor | Ověřený údaj |
|---|---|
| `src-tauri/build.rs` | Výchozí `PM3_CLIENT_COMMIT=e28401f24736427abc4f6e32f008136ef4fb236f`; blob `e96e7b91dcb306f5bb914aae2f5971bfe0acc310` |
| `src-tauri/Cargo.toml` | Závislost na lokálně rozbaleném `tauri-plugin-proxmark3-0.2.9`; blob `da04dac4269edc9fe011cb272b24eb0922f693ba` |
| `scripts/setup-plugin.sh` | Stahuje plugin crate `0.2.9`, ověřuje SHA-256 `458d3a9fa93b87a35ddaedbdafce75af26f271963dce542bfcfe1ee9fbad50d8`; blob `d448b3158c0559d38b699726cfbf599956d84834` |
| `README.md` | Popisuje embedded klienta, resource resolver podle přesného klientského commitu a staticky linkovaný `libpm3`; blob `37605a67138ea2142b3c37b31e6f578e294aefb3` |

### 1.2 Význam verzí 0.2.8 a 0.2.9

Zjištění:

- Aplikace má v Cargo manifestu plugin `0.2.9` a instalační skript stahuje crate `0.2.9`.
- Uživatelská obrazovka klientských prostředků hlásí odpovídající resources release `v0.2.8`.
- `src-tauri/build.rs` zároveň používá přesný fallback commit `e28401f24736427abc4f6e32f008136ef4fb236f`.
- Plugin README popisuje klienta jako upstream Proxmark3 submodule, staticky sestavený přes `client/experimental_lib`; release resources jsou samostatné assety a jejich výběr se řídí klientským commitem.

**Závěr:** nejde automaticky o rozpor. Plugin crate 0.2.9, klientský commit e284… a resources release v0.2.8 jsou tři odlišné identifikátory. Z obrazovky aplikace a zdrojového fallbacku máme potvrzenou identitu klienta, ale pro audit binárního APK je ještě potřeba porovnat skutečný výstup `pm3 version` a metadata nainstalovaného resource markeru `.pm3-resources.json`. To je kontrolní bod, nikoliv důvod klienta nyní přestavovat.

### 1.3 Co znamená „Prostředky nejsou nainstalovány“

Tento stav se týká podpůrných dat vestavěného klienta: slovníků, Lua knihoven, skriptů a dalších souborů v uživatelském resource adresáři. **Není to důkaz, že nativní příkazy klienta chybí.** Příkazy jsou součástí staticky sestaveného klienta; externí resources mohou být přítomny nebo chybět nezávisle.

Důsledek pro další audit:
- oddělit dostupnost nativního příkazu od dostupnosti jeho slovníku, Lua skriptu nebo datového souboru;
- u každé funkce evidovat závislost na externím resource;
- neoznačit příkaz jako nefunkční pouze proto, že jeho resource balíček není nainstalován.

## 2. Základní zdrojová revize

Upstream: [RfidResearchGroup/proxmark3](https://github.com/RfidResearchGroup/proxmark3/tree/e28401f24736427abc4f6e32f008136ef4fb236f)

Kontrolovaný commit: `e28401f24736427abc4f6e32f008136ef4fb236f`.

| Soubor | Blob SHA | Řádků | Role |
|---|---|---:|---|
| `doc/commands.md` | `ce72708816cda51bffa55be629e1e64008485eae` | 1906 | Generovaný katalog příkazů; výchozí index |
| `client/src/cmdhfmf.c` | `2961935e22266746478cb28c1af84ed86bd3ed1c` | 13402 | MIFARE Classic příkazy, orchestrace a registrace |
| `client/src/cmdhfmfsen.c` | `b7ab2f038c16d24544f0fc73049a242a09430da8` | 3633 | FM11RF08S / static encrypted nonce větev |
| `client/src/cmdhfmfhard.c` | `3348e2461219e67a47d4637dfb64e2a8c394711f` | 2853 | Hardnested klientská výpočetní a řídicí část |
| `client/src/mifare/mifarehost.c` | `1b5c0cfb01fd9f17eed95f9772812f687e3f8f68` | 1807 | Host-side MIFARE operace a zpracování odpovědí |
| `common/generator.c` | `eacfcfe05a240bd91f50ca1c7197fb7bf010c335` | 867 | Sdílené generátory / KDF / testy |
| `common/generator.h` | `0cd10b8ce621653b95f3e2bd86f13bdbe8ccdc4e` | 91 | Deklarace generátorů |
| `common/bruteforce.c` | `b271d0002297bc82a89b2af6473b0beb2dc3377f` | 274 | Obecný generátor kandidátů a režimy |
| `common/bruteforce.h` | `cab98c8c7351cb2c0cb999935edf686ebcf59360` | 105 | Typy, kontext a API generátoru |
| `include/pm3_cmd.h` | `0a7e11ca0d72182a8904cc7610b03cd84030b002` | 1678 | Paketové ID a datové struktury |
| `armsrc/mifarecmd.c` | `7f963bfd1e742d3355043aecfeaf77b806fbfa97` | 4484 | Firmware-side MIFARE handlery |
| `armsrc/appmain.c` | `a7fab01cba47033dbb636de2e710eaafcff7b28f` | 5111 | Firmware command dispatch |
| `client/deps/hardnested/hardnested_bf_core.c` | `22a476999134df5310e518212dd1949b2bbc45cd` | 701 | Hardnested výpočetní jádro |
| `client/deps/hardnested/hardnested_bruteforce.c` | `e30627bac7afd8ab1c038884e8747205afc04c78` | 522 | Hardnested výpočetní závislost |

Řádková čísla v tomto dokumentu platí pouze pro uvedený commit. Při změně upstream SHA je nutné je znovu získat.

## 3. MIFARE Classic — ověřený katalog a zdrojové body

### 3.1 Katalogové řádky

V `doc/commands.md`:

| Řádek | Příkaz | Katalogový význam / klasifikace |
|---:|---|---|
| 657 | `hf mf darkside` | útok |
| 658 | `hf mf nested` | útok |
| 659 | `hf mf hardnested` | útok; katalog jej označuje jako offline-capable |
| 660 | `hf mf staticnested` | útok |
| 661 | `hf mf sen` | specializovaná recovery funkce |
| 662 | `hf mf brute` | generátorově orientovaná brute-force funkce |
| 663 | `hf mf autopwn` | automatizační/orchestrační funkce |
| 664 | `hf mf nack` | diagnostický test |
| 665 | `hf mf chk` | kontrola kandidátních klíčů |
| 666 | `hf mf fchk` | rychlá kontrola klíčů |
| 669 | `hf mf keygen` | generování tabulky odvozených klíčů |
| 674 | `hf mf isen` | informační/diagnostická funkce pro static encrypted nonce |

Důležitá interpretace: `autopwn` je orchestrátor, ne jeden samostatný algoritmus. `chk` a `fchk` jsou kontrolní nástroje. Katalogové označení `offline=Y` neznamená, že celý pracovní postup dané funkce nikdy nepotřebuje hardware; znamená pouze, že příkaz má offline použitelnou cestu.

### 3.2 Implementace a registrace

V `client/src/cmdhfmf.c`:

| Řádky / symbol | Význam |
|---|---|
| 22, 30, 53, 57 | závislosti na bruteforce, hardnested SIMD, generátorech a SEN modulu |
| 1308 | vstupní funkce Darkside |
| 2184 | vstupní funkce Nested |
| 2600 | vstupní funkce Static Nested |
| 2872 | vstupní funkce Hardnested |
| 3127 | vstupní funkce Autopwn |
| 4410 | rychlá kontrola klíčů |
| 4692 | Smart Brute |
| 4776–4829 | použití generátorového kontextu v příkazu Smart Brute |
| 4955 | běžná kontrola klíčů |
| 12920 | ISEN |
| 13194 | KeyGen |
| 13302 | začátek CommandTable |
| 13306–13319 | registrace Darkside, Nested, Hardnested, Static Nested, SEN, Brute, Autopwn, NACK, CHK, FCHK a KeyGen |
| 13325 | registrace ISEN |

### 3.3 Host-side a firmware cesta

- `client/src/mifare/mifarehost.c`: Darkside začíná přibližně na řádku 71; Nested na 566; Static Nested na 715; NACK diagnostika na 1454. Soubor obsahuje host-side komunikaci, čekání na odpovědi a vyhodnocování stavů.
- `include/pm3_cmd.h`: paketové identifikátory `CMD_HF_MIFARE_NESTED` na 1315, `CMD_HF_MIFARE_STATIC_NESTED` na 1318, `CMD_HF_MIFARE_NACK_DETECT` na 1358. Soubor obsahuje i příznaky a datové struktury související s těmito operacemi.
- `armsrc/appmain.c`: dispatch Nested 2791–2801, Static Nested 2804–2814, NACK 3097–3098; další MIFARE operace mají dispatch v témže souboru.
- `armsrc/mifarecmd.c`: firmware implementace Nested přibližně 1571–1827, Static Nested 1833–1984; další sběrná a diagnostická logika je v dalších částech souboru.
- `client/src/cmdhfmfhard.c` a `client/deps/hardnested/*`: host-side výpočetní část Hardnested. Tyto soubory patří do samostatné detailní etapy auditu; jejich přítomnost sama o sobě neprokazuje, že Android používá NPU/GPU.

## 4. Generátory — ověřená inventura

### 4.1 Obecný kandidátní generátor

`common/bruteforce.h`:
- 27 a dále: režim rozsahu;
- 42–44: návratové stavy END / NEXT / ERROR;
- 52–79: typy, režim a stavový kontext;
- 82–102: veřejné API a tři smart generator funkce;
- 102: pole `smart_generators`.

`common/bruteforce.c`:
- 31–37: registr smart generátorů;
- 39–61: inicializace a nastavení znakové sady;
- 63–115: hlavní dispatch generování;
- 117–126: převod kontextu na 32/48bit hodnotu a cleanup;
- 134–179: range a charset režim;
- 181–205: smart režim a zpracování stavů;
- 207–272: tři smart generátory (byte repeat, MSB byte only, nibble sequence).

### 4.2 Sdílené generátory a odvozené klíče

`common/generator.c`:
- 61–98: společné transformace a začátek UID-derived generátorů;
- 99–218: skupina Ultralight EV1 PWD generátorů;
- 219–268: PACK generátory;
- 269–292: výchozí PWD/PACK a OTP generování;
- 294–690: rodiny MIFARE Classic KDF / klíčových generátorů (Ving, Yale, Saflok, MIZIP, DI, Sky, Bambu, Snapmaker, Vanderbilt);
- 691–699: T55xx white password generator;
- 700–730: Gallagher KDF input;
- 731–745: 4-byte NUID pomocná funkce;
- 746–764: Touch generátor;
- 765–867: self-testy generátorů.

`common/generator.h` obsahuje veřejné deklarace, včetně generátorů PWD/PACK a MIFARE key derivation.

### 4.3 Generátory v dalších protokolech

Katalog a vyhledávání zdrojového stromu ukazují, že generátorové funkce nejsou omezené na MIFARE Classic:
- `common/iclass_legrec.h`: iCLASS legacy key-block generator;
- `client/deps/id48/src/id48_generator.c`: ID48 generator;
- `armsrc/em4x50.c`: firmware-side password brute-force používající obecný generator context;
- `client/src/parsers/parsetrea.c`: použití generátoru pro TREA;
- `tools/ePassport/tools_gen_countries.py`: build-time datový generátor, nikoliv generátor přístupových klíčů;
- `client/src/qrcode/qrcode.h`: QR code generator library, nesmí být chybně zařazena mezi RFID key generators.

Tato část je inventář symbolů a kandidátních modulů. Detailní audit jejich algoritmické správnosti, rozsahů a testů patří do navazujících etap.

## 5. Další útokové, kontrolní a recovery příkazy podle katalogu

Katalog `doc/commands.md` obsahuje další rodiny. Následující tabulka je úplný výběr řádků nalezených v 1906řádkovém katalogu podle výrazů attack, brute, crack, recover, keygen, tear-off, chk/fchk a clone. Neznamená to, že všechny tyto příkazy jsou stejného typu nebo že všechny byly již mapovány na implementační symbol.

| Řádek | Příkaz | Rodina / poznámka |
|---:|---|---|
| 239 | `hf 14b tearoff` | HF ISO14443-B tear-off |
| 280 | `hf 15 findafi` | ISO15693 AFI brute-force |
| 542 | `hf iclass tear` | iCLASS tear-off |
| 543 | `hf iclass liberate` | detekce/lokalizace klonovaných karet |
| 544 | `hf iclass chk` | kontrola klíčů |
| 545 | `hf iclass loclass` | offline/reader brute-force větev |
| 547 | `hf iclass legrec` | recovery |
| 548 | `hf iclass legbrute` | brute-force |
| 550 | `hf iclass blacktears` | automatizovaný tear-off |
| 557 | `hf iclass configcard` | generátor konfigurační karty |
| 657–674 | `hf mf ...` | MIFARE Classic skupina viz oddíl 3 |
| 743 | `hf mfp chk` | MIFARE Plus kontrola |
| 771 | `hf mfu keygen` | Ultralight diversified key generator |
| 773–774 | `hf mfu otptear`, `countertear` | tear-off testy |
| 775 | `hf mfu chk` | Ultralight C/AES dictionary check |
| 777 | `hf mfu desbrute` | Ultralight-C brute-force |
| 811 | `hf mfdes chk` | DESFire kontrola klíčů |
| 826–827 | `hf mfdes bruteaid`, `brutedamslot` | DESFire recovery/brute-force |
| 838 | `hf mfdes bruteisofid` | DESFire recovery/brute-force |
| 1130 | `lf awid brute` | LF AWID reader brute-force |
| 1182 | `lf em 410x brute` | LF reader test/brute-force |
| 1184–1185 | `lf em 410x spoof`, `clone` | replay/clone sousední operace |
| 1196–1197 | `lf em 4x05 brute`, `chk` | heslo brute-force a kontrola |
| 1203–1204 | `lf em 4x05 sniff`, `unlock` | offline trace recovery / tear-off |
| 1217–1218 | `lf em 4x50 brute`, `chk` | heslo brute-force a kontrola |
| 1242 | `lf em 4x70 brute` | partial-key brute-force |
| 1250–1251 | `lf em 4x70 recover`, `autorecover` | recovery |
| 1304 | `lf hid brute` | LF HID reader brute-force |
| 1329–1330 | `lf hitag crack2`, `chk` | stream recovery a kontrola |
| 1399 | `lf indala brute` | LF Indala reader brute-force |
| 1610–1614 | `lf t55xx bruteforce`, `chk`, `recoverpw`, `sniff` | T55xx password/recovery/trace |
| 1840 | `smart brute` | generický SFI brute-force |

Další sousední příkazy typu `clone`, `spoof`, `write`, `unlock`, `tearoff` budou v detailní inventuře vedeny zvlášť jako emulace, zápisové nebo destruktivní operace, ne automaticky jako algoritmické útoky.

### 5.1 Stav mapování dalších rodin

Pro HF iCLASS, DESFire, MIFARE Plus/Ultralight, ISO14443-B, ISO15693 a jednotlivé LF protokoly je katalogová inventura provedena. Ještě není dokončeno ověření každého řádku proti přesné registraci v příslušném `CommandTable`, volané funkci, firmware handleru a packet ID. To je výslovně otevřená část fáze 1; nesmí se vykázat jako hotová jen podle názvů souborů.

## 6. Architektonický model a hranice klient/firmware

Ověřený obecný model:

1. Frontend ProxmarkStudio předává textový příkaz přes Tauri plugin.
2. Plugin staticky linkuje upstream `libpm3` z `client/experimental_lib`.
3. Klientský kód parsuje příkaz a volá příslušnou implementaci.
4. Podle funkce může probíhat lokální výpočet, práce s lokálním souborem, komunikace přes paketový protokol nebo kombinace.
5. Firmware Proxmark5 zpracuje příslušné command ID v `armsrc/appmain.c` a navazujících modulech.
6. Odpověď se vrací klientovi a přes plugin streamem do UI.

Ne všechny příkazy vyžadují firmware/hardware. Některé jsou čistě offline; jiné mají offline výpočetní fázi, ale potřebují předem získaná data; další jsou plně interaktivní. U každé položky se to musí označit samostatně.

## 7. Předběžné nálezy z fáze 1 (nikoli ještě potvrzené vady)

| ID | Závažnost | Jistota | Nález |
|---|---|---|---|
| INV-001 | Medium | Confirmed | V aplikaci je stav „resources nejsou nainstalovány“. Je třeba ověřit, které funkce potřebují externí slovníky/Lua skripty; nativní command registry tím není automaticky dotčen. |
| INV-002 | Medium | Confirmed | Plugin crate je 0.2.9, zatímco UI uvádí resources release v0.2.8. Jde o odlišné artefakty; nutné ověřit marker a klientský commit, ne předpokládat chybu. |
| INV-003 | Medium | Confirmed | `src-tauri/build.rs` používá e284… jako fallback `PM3_CLIENT_COMMIT`; ověřit, že binární `pm3 version` v instalovaném APK hlásí stejný commit. |
| INV-004 | Low | Confirmed | Generovaný katalog `doc/commands.md` je pouze index. Pro audit je nutné ověřit CommandTable a firmware dispatch; samotný katalog nedokládá dostupnost v konkrétní platformní binárce. |
| INV-005 | Medium | Confirmed | Generátory jsou rozptýlené mezi `common/generator.c`, `common/bruteforce.c`, firmware a protokolové moduly; jeden textový search „generator“ vrací i nesouvisející QR/Lua/build generátory. Je nutná klasifikace podle účelu. |
| INV-006 | High | Hypothesis | Přesný obsah klienta sestaveného v Android APK a jeho shoda s uživatelsky zobrazeným commit SHA zatím nebyly nezávisle ověřeny extrakcí binárky nebo runtime `version`. |

## 8. Co je a není dokončeno

**Dokončeno v této fázi:**
- identita klienta e284… a zdrojový baseline;
- ověření rozdílu mezi plugin crate 0.2.9 a resources release v0.2.8;
- inventura relevantních řádků katalogu napříč HF/LF;
- úplnější zdrojová mapa MIFARE Classic;
- zdrojová mapa sdílených generátorů a bruteforce frameworku;
- hlavní klientské, firmware a packet soubory pro MIFARE Classic;
- rozlišení příkazů útokových, kontrolních, generačních a diagnostických.

**Zbývá uzavřít, než lze celou fázi 1 označit za 100% hotovou:**
- u všech dalších rodin ověřit CommandTable registrace a konkrétní implementační funkce;
- přiřadit firmware dispatch a packet ID pro všechny hybridní funkce;
- projít Lua, dictionaries, scripts a další resources a přiřadit je k příkazům;
- ověřit skutečný runtime commit v instalovaném Android APK;
- vytvořit strojově čitelný master index všech nalezených funkcí.

## 9. Navazující pořadí

1. Dokončit mapování registrací a implementačních souborů dalších HF/LF rodin.
2. Uzavřít resources manifest: které slovníky, Lua knihovny a skripty jsou chybějící a které příkazy je potřebují.
3. Poté zahájit detailní audit po skupinách. Začít MIFARE Classic command orchestration a robustností klient/firmware rozhraní; samostatná hluboká kapitola Crypto1 není priorita.
4. Testovat na vlastním Proxmark5/BWM a vlastních laboratorních testovacích kartách; výkon měřit, ne odhadovat.

## 10. Odkazy na přesnou revizi

- [Command catalogue](https://github.com/RfidResearchGroup/proxmark3/blob/e28401f24736427abc4f6e32f008136ef4fb236f/doc/commands.md)
- [MIFARE Classic command implementation](https://github.com/RfidResearchGroup/proxmark3/blob/e28401f24736427abc4f6e32f008136ef4fb236f/client/src/cmdhfmf.c)
- [MIFARE host implementation](https://github.com/RfidResearchGroup/proxmark3/blob/e28401f24736427abc4f6e32f008136ef4fb236f/client/src/mifare/mifarehost.c)
- [SEN implementation](https://github.com/RfidResearchGroup/proxmark3/blob/e28401f24736427abc4f6e32f008136ef4fb236f/client/src/cmdhfmfsen.c)
- [Hardnested orchestration](https://github.com/RfidResearchGroup/proxmark3/blob/e28401f24736427abc4f6e32f008136ef4fb236f/client/src/cmdhfmfhard.c)
- [Generic generators](https://github.com/RfidResearchGroup/proxmark3/blob/e28401f24736427abc4f6e32f008136ef4fb236f/common/generator.c)
- [Bruteforce generator](https://github.com/RfidResearchGroup/proxmark3/blob/e28401f24736427abc4f6e32f008136ef4fb236f/common/bruteforce.c)
- [Firmware MIFARE handlers](https://github.com/RfidResearchGroup/proxmark3/blob/e28401f24736427abc4f6e32f008136ef4fb236f/armsrc/mifarecmd.c)
- [Firmware dispatch](https://github.com/RfidResearchGroup/proxmark3/blob/e28401f24736427abc4f6e32f008136ef4fb236f/armsrc/appmain.c)
- [Packet definitions](https://github.com/RfidResearchGroup/proxmark3/blob/e28401f24736427abc4f6e32f008136ef4fb236f/include/pm3_cmd.h)


## 11. Další ověřené implementační moduly HF/LF

Tyto soubory byly následně staženy přímo z výchozího upstream commitu e284…; uvedené řádky jsou proto platné pro stejnou revizi jako hlavní MIFARE mapa.

| Soubor | Blob SHA | Řádků | Ověřené body registrace / implementace |
|---|---|---:|---|
| `client/src/cmdhf15.c` | `1bfa41de6ba9cdddf6cd825206dd734282d70e2e` | 5660 | `findafi` CommandTable 5641; AFI implementace začíná okolo 2222 |
| `client/src/cmdhficlass.c` | `d59780b63a53783e409053d17db60f12e51488b1` | 8733 | recovery implementace 6816+, CommandTable 8488, relevantní registrace 8503–8513 |
| `client/src/cmdhf14b.c` | `027b521cd2cbf216742c1a4ccc83ed74d127416a` | 3759 | ST25TB tear-off implementace 3443–3545, CommandTable 3637, registrace 3654 |
| `client/src/cmdlfhitag.c` | `4355c6bb7a00af7593afd3ef2b29eb51c0de6544` | 3023 | Crack2 implementace 2711–2772, CommandTable 2981, registrace 3005–3006 |
| `client/src/cmdlfem4x05.c` | `c0fd7f69931beef49406191a942dcda56926c5f9` | 2653 | CommandTable 2623, registrace brute/chk/sniff/unlock 2628–2636 |
| `client/src/cmdlft55xx.c` | `5ae1580bcd853542301d9904b4bd40db55cc9a18` | 6261 | brute implementace 5009+, recoverpw 5137+, CommandTable 6199, registrace 6222–6226 |
| `client/src/cmdlfawid.c` | `767fd2455d9089aa44bbfbdd898b91fac28e7fac` | 747 | AWID brute implementace 570+, CommandTable 663, registrace 665 |
| `client/src/cmdlfhid.c` | `0f42690ba45220d2668ba468ea34bc05768e943e` | 742 | HID brute implementace 539+, CommandTable 721, registrace 727 |
| `client/src/cmdlfem4x50.c` | `4caf85852220bd86c9b8958e13f099474af66c24` | 1385 | brute/chk implementace 479–580, CommandTable 1351, registrace 1354–1355 |
| `client/src/cmdlfem4x70.c` | `a1b0c5b323e9d6298714218c6eed2e2b36e55e38` | 1515 | recovery implementace 1272–1371, CommandTable 1471, registrace 1473 a 1481–1482 |

### Interpretace

- iCLASS má vlastní rozsáhlý klientský modul. Jeho CommandTable obsahuje kontrolní, reader-attack, recovery a tear-off položky; je nutné je rozdělit podle účelu, nikoli všechny nazývat „útok“.
- LF funkce jsou rozdělené do jednotlivých protokolových modulů, ne do jednoho společného `cmdlf.c`.
- Některé příkazy jsou hybridní: klient připraví požadavek a firmware provede časově citlivou RF/LF operaci. U jiných probíhá část zpracování offline.
- Zatím nejsou připojeny odpovídající všechny firmware dispatch soubory a packet ID pro tyto moduly. To zůstává otevřenou částí fáze 1.

### Zdroje, které zůstávají k dohledání

- MIFARE Plus kontrola `hf mfp chk`;
- MIFARE Ultralight `keygen/chk/desbrute` a související firmware/externí CUDA nástroje;
- DESFire `bruteaid/brutedamslot/bruteisofid`;
- další LF recovery/clone/spoof příkazy v modulech mimo výše uvedený seznam;
- všechny skripty, slovníky, Lua knihovny a resources manifest.

U DESFire a MIFARE Ultralight se zatím nepodařilo potvrdit odpovídající konkrétní modul pouze podle předpokládaného názvu souboru; nesmí se proto uvádět neověřená cesta jako fakt.
