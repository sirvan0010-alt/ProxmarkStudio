# Fáze 1 — inventura útokových, kontrolních a generátorových funkcí Proxmark3/Iceman

**Stav:** statická zdrojová inventura fáze 1 dokončena pro příkazový katalog, HF/LF útokové a kontrolní funkce, generátory, Lua/Python resources, standalone firmware režimy a embedded klientskou build konfiguraci. Runtime provenance konkrétního instalovaného APK zůstává samostatným integračním ověřením.  
**Datum kontroly:** 2026-12-22  
**Aplikace:** ProxmarkStudio, větev `feature/wireless-workbench`  
**PR:** #4 (Draft, otevřený)  
**Aktuální větev při uzavření inventury:** `feature/wireless-workbench` (HEAD před dokumentačním commitem viz historie GitHubu)  
**Klient hlášený uživatelskou obrazovkou:** `Iceman/master/release (git)`, commit `e28401f24736`  
**Plugin crate v aktuálním zdrojovém stromu:** `0.2.9`; jeho release metadata uvádějí upstream commit `86a854f88975fe39fcbea6e852518edbb53e2d74`  
**Resources release hlášený uživatelem:** `v0.2.8`  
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

- Aplikace v aktuální větvi odkazuje v `src-tauri/Cargo.toml` na lokální crate `tauri-plugin-proxmark3-0.2.9`; oba setup skripty stahují release crate 0.2.9.
- Release metadata pluginu `v0.2.8` potvrzují upstream commit `e28401f24736427abc4f6e32f008136ef4fb236f` a klientskou verzi `Iceman/HEAD/v4.23346-1120-ge28401f24`.
- Release metadata pluginu `v0.2.9` potvrzují upstream commit `86a854f88975fe39fcbea6e852518edbb53e2d74` a klientskou verzi `Iceman/HEAD/v4.23346-1871-g86a854f88`.
- Crate 0.2.9 tedy obsahuje jiný zdrojový baseline než resources release 0.2.8.
- `src-tauri/build.rs` nastavuje `PM3_CLIENT_COMMIT` na e284… jako fallback pro aplikační resource resolver; tato proměnná sama o sobě nepřepíná submodule zdrojového kódu uvnitř již staženého plugin crate.
- `src-tauri/src/resources.rs` volá `tauri_plugin_proxmark3::client::version()`, z řetězce se pokouší vyčíst suffix `g<hash>` a použije nalezený hash; teprve pokud se hash nepodaří parsovat, použije `PM3_CLIENT_COMMIT` fallback.
- Proto při korektním runtime version stringu z pluginu 0.2.9 by resource resolver měl hledat resources pro 86a…, nikoli pro e284…. Uživatelsky hlášené e284… může znamenat starší nainstalovaný APK/plugin 0.2.8 nebo fallback při nerozpoznaném version stringu. Bez čerstvého runtime výstupu z instalovaného APK nelze mezi těmito variantami rozhodnout.

**Závěr:** zdrojový strom aktuální větve a uživatelem hlášená instalace nejsou zatím prokazatelně stejný build. Pro inventuru používáme dvě explicitní revize: e284… jako baseline podle uživatelské obrazovky a 86a… jako baseline plugin crate 0.2.9 ve zdrojovém stromu. Žádná z nich se nesmí bez runtime ověření vydávat za jedinou potvrzenou revizi skutečně instalovaného APK.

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

Tento odstavec zachycuje průběžný stav první iterace. Následně byl rozšířen a aktualizován v oddílu 12, který doplňuje konkrétní moduly a ověřené body CommandTable. Firmware/packet vazby jsou detailně doloženy u hlavní MIFARE Classic skupiny; u ostatních rodin je inventura zaměřena na klientský modul a registraci a úplná protokolová cesta je úkolem navazujícího auditu.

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


## 12. Kompletní mapa dalších HF/LF funkcí v katalogu

Katalog `doc/commands.md` na commitu e284… obsahuje tyto další útokové, recovery, kontrolní a tear-off položky. Řádky jsou z katalogu; source line ranges jsou z příslušných modulů na stejném commitu.

| Katalog | Příkaz / rodina | Implementační soubor a ověřené body |
|---:|---|---|
| 239 | `hf 14b tearoff` | `client/src/cmdhf14b.c`: implementace 3429–3545; registrace 3654 |
| 280 | `hf 15 findafi` | `client/src/cmdhf15.c`: implementace kolem 2222; registrace 5641 |
| 542–561 | iCLASS tear/liberate/chk/loclass/legrec/legbrute/blacktears/configcard/decrypt | `client/src/cmdhficlass.c`: recovery část 6816+, liberate 8281+, CommandTable 8488, registrace 8503–8522 |
| 743 | `hf mfp chk` | `client/src/cmdhfmfp.c`: kontrolní implementace 1526–1776; registrace 3064 |
| 771–777 | `hf mfu keygen/otptear/countertear/chk/desbrute` | `client/src/cmdhfmfu.c`: counter tear-off 7450+; CommandTable 9510; registrace 9514–9521 |
| 811, 826–838 | DESFire chk/bruteaid/brutedamslot/bruteisofid | `client/src/cmdhfmfdes.c`: DAM-slot funkce 3822+; CommandTable 11796; registrace 11801, 11817–11818, 11831 |
| 1130 | `lf awid brute` | `client/src/cmdlfawid.c`: implementace 570+; registrace 663–666 |
| 1182–1185 | EM410x brute/spoof/clone | `client/src/cmdlfem410x.c`: implementace 496+, 607+, 630+; registrace 901–904 |
| 1196–1204 | EM4x05 brute/chk/sniff/unlock | `client/src/cmdlfem4x05.c`: CommandTable 2623; registrace 2628–2636 |
| 1217–1218 | EM4x50 brute/chk | `client/src/cmdlfem4x50.c`: implementace 400–580; CommandTable 1351; registrace 1354–1355 |
| 1242, 1245, 1250–1251 | EM4x70 brute/unlock/recover/autorecover | `client/src/cmdlfem4x70.c`: recovery 1272–1371; CommandTable 1471; registrace 1473, 1476, 1481–1482 |
| 1304 | `lf hid brute` | `client/src/cmdlfhid.c`: implementace 539+; CommandTable 721; registrace 727 |
| 1329–1330 | Hitag crack2/chk | `client/src/cmdlfhitag.c`: crack2 2711–2772; CommandTable 2981; registrace 3005–3006 |
| 1399 | `lf indala brute` | `client/src/cmdlfindala.c`: implementace 1075+; CommandTable 1228; registrace 1230 |
| 1610–1614 | T55xx bruteforce/chk/recoverpw/sniff | `client/src/cmdlft55xx.c`: bruteforce 5006+; recoverpw 5137+; CommandTable 6199; registrace 6222–6226 |
| 1840 | `smart brute` | `client/src/cmdsmartcard.c`: SFI funkce 1058–1218; registrace 1588 |

Katalog dále obsahuje příkazy `clone`, `spoof`, `dump`, `restore`, `unlock` a další. Tyto operace jsou evidovány jako související zápisové, emulační, sběrné nebo destruktivní funkce, nikoli automaticky jako algoritmické útoky. Jejich přesné soubory jsou v příslušných protokolových modulech `client/src/cmdhf*.c` a `client/src/cmdlf*.c`.

## 13. Skripty a samostatné firmware režimy

### 13.1 Lua skripty

| Soubor | Blob SHA | Řádků | Rozsah / účel |
|---|---|---:|---|
| `client/luascripts/hf_mf_uidbruteforce.lua` | `88dca427335845ebdd8beb20b51f4db42ffaa05a` | 133 | UID testovací/enumerační skript; komentáře 1–23 |
| `client/luascripts/hf_ntag_bruteforce.lua` | `29c8a892c9289960d54616010a0163b83023466b` | 441 | NTAG password test/recovery skript; popis a parametry 70–114 |
| `client/luascripts/lf_em_tearoff.lua` | `c26979d9a30351953745f55494aaf873d5716b3d` | 177 | EM4x05 tear-off test; hlavní logika 101–162 |
| `client/luascripts/lf_em_tearoff_protect.lua` | `ce4c172851ff866d8a6fa89113507ac8603f6121` | 331 | EM4x05 ochranný/tear-off test; hlavní logika 142–241 |
| `client/luascripts/multi_bruteforce.lua` | `ab11c11c98c1f551df4054f683960863661fa6d4` | 306 | víceprotokolová simulační/brute-force orchestrace; popis 23–38 |

### 13.2 Python skripty

| Soubor | Blob SHA | Řádků | Účel / oblast |
|---|---|---:|---|
| `client/pyscripts/fm11rf08s_full.py` | `8d1765b8427e24d4de9aa8863ef67c858b34da07` | 1082 | FM11RF08S full-card workflow |
| `client/pyscripts/fm11rf08s_recovery.py` | `150b20676c6fa9e58cfc4b8ed5e63b0fde3be45a` | 742 | FM11RF08S recovery workflow |
| `client/pyscripts/mfulaes_mask_recovery.py` | `0bb4811c47517662f93d055ba80c02f62eb95108` | 296 | Ultralight AES mask recovery |
| `client/pyscripts/mfulc_counterfeit_recovery.py` | `874aab2b4f7e5a3614988c90beb128b4227dcf3d` | 693 | Ultralight-C kompatibilní karty / recovery |
| `client/pyscripts/ntag22x_suncmac_recovery.py` | `d165dc5ece7bc53ea86e82657710b07501b47315` | 553 | NTAG 22x SUNCMAC recovery |
| `client/pyscripts/ntag22x_libsuncmac.py` | — | — | podpůrná knihovna SUNCMAC; přesný blob a řádky zůstávají v master indexu k doplnění |

### 13.3 Standalone firmware režimy

Tyto zdroje nejsou běžnými příkazy embedded klienta; jde o samostatné firmware aplikace:

| Soubor | Blob SHA | Řádků | Klasifikace |
|---|---|---:|---|
| `armsrc/Standalone/lf_proxbrute.c` | `740297d539e25404d151b81928271bca89c6c7f6` | 127 | HID ProxII standalone režim |
| `armsrc/Standalone/lf_prox2brute.c` | `21d7fb59eaa03b5c84afa44b98323663e425f6bf` | 109 | HID ProxII standalone režim |
| `armsrc/Standalone/lf_hidbrute.c` | `57973d61a47494f62bbdf2183d6f6fd9ca6ee9ed` | 333 | HID Corporate 1000 standalone režim |
| `armsrc/Standalone/lf_hidfcbrute.c` | `b6d453544d91e32949ea5880547f6a1d86011ba3` | 184 | HID facility-code standalone režim |
| `armsrc/Standalone/hf_st25_tearoff.c` | `88935276ce5bb7ba4691720ea6fece0123c9c814` | 1175 | ST25TB standalone tear-off režim |

Plugin release uvádí standardní firmware obrazy včetně `PM5.elf` a `PM5_BWM.elf`; standalone režim je v release workflow ve výchozím nastavení vypnutý (`STANDALONE=`). Proto samotná existence souborů `armsrc/Standalone/*` neznamená, že jsou tyto režimy v konkrétním nainstalovaném PM5 firmware aktivní.

## 14. Generátorové a externí výpočetní moduly

| Soubor / oblast | Ověřené body | Poznámka |
|---|---|---|
| `common/generator.c` / `.h` | 61–764 implementační skupiny; 765–867 self-testy | Sdílené UID/KDF/diversification generátory pro více rodin |
| `common/bruteforce.c` / `.h` | 31–272; hlavička 27–102 | Obecný kandidátní generátor, režimy a stavový kontext |
| `client/deps/id48/src/id48_generator.c` | 820–898 | ID48 generátor, využitý v EM4x70 workflow |
| `client/src/loclass/hash1_brute.c` | 74–82 | iCLASS/loclass pomocný výpočetní modul |
| `client/deps/hardnested/*` | viz oddíl 2 | Hardnested host-side výpočetní knihovna |
| `client/deps/amiitool/keygen.c`, `.h` | strom potvrzuje přítomnost | samostatná keygen závislost; detailní audit až v navazující etapě |
| `tools/mfd_aes_brute/*` | strom potvrzuje Makefile a C zdroje | samostatný host nástroj, není automaticky součástí embedded klienta |
| `tools/mfulc_des_brute/*` | strom potvrzuje Makefile a C zdroj | samostatný host nástroj |
| `tools/mfulc_des_brute_cuda/*` | `main.cu`, `desbrute.cu`, `desbrute.h`, Makefile | CUDA host nástroj, nikoli automaticky součást Android klienta |

Důležité rozlišení: zdrojový strom upstreamu obsahuje i vývojové/externí nástroje, které plugin CMake target `pm3rrg_rdv4_static` nemusí sestavovat. Jejich přítomnost v GitHubu nedokazuje jejich přítomnost v APK ani jejich dostupnost přes ProxmarkStudio.

## 15. Resources — přesný rozsah a vazba na embedded build

Release `v0.2.8` uvádí archiv `proxmark3-client-resources-e28401f247.zip` (9 852 339 bajtů). Release popis potvrzuje šest adresářů pod `share/proxmark3/`:

- `cmdscripts`
- `dictionaries`
- `lualibs`
- `luascripts`
- `pyscripts`
- `resources`

Počet souborů v odpovídajících adresářích upstream source tree na commitu e284…:

| Adresář | Počet souborů |
|---|---:|
| cmdscripts | 5 |
| dictionaries | 45 |
| lualibs | 21 |
| luascripts | 82 |
| pyscripts | 33 |
| resources | 403 |
| **Celkem** | **589** |

Počty jsou vypočtené z Git tree na commitu e284…; nejde o přímý výpis ZIP archivu. Release popis potvrzuje, že archiv obsahuje právě těchto šest kategorií.

### 15.1 Resources související s útokovými/recovery funkcemi

**Slovníky:**
- `mfulaes_hw1.dic`
- `mfulaes_hw2.dic`
- `mfulaes_segment_hw1.dic`
- `mfulaes_segment_hw2.dic`
- `mfulaes_segment_hw3.dic`
- `mfulc_default_keys.dic`
- `mfulc_hw1.dic`
- `mfulc_hw2.dic`
- `mfulc_segment_hw1.dic`
- `mfulc_segment_hw2.dic`
- `mfulc_segment_hw3.dic`

**Lua:** skripty vypsané v oddílu 13.1.

**Python:** skripty vypsané v oddílu 13.2.

### 15.2 Co znamená chybějící resources v aplikaci

- Nativní příkazový parser a CommandTable jsou součástí staticky linkované klientské knihovny.
- Slovníky, Lua skripty a další data jsou externí resources v `.proxmark3`.
- Chybějící resources mohou omezit skripty nebo příkazy, které tyto soubory načítají, ale samy o sobě neodstraňují nativní příkazové implementace.
- V pluginu `v0.2.9` build script předává CMake mimo jiné `SKIPPYTHON=1` a `SKIPBT=1`. Python resources tedy mohou být v release archivu přítomné, ale embedded klient je sestaven s vypnutou Python podporou; nelze slibovat spuštění Python skriptů v Android klientu jen proto, že jsou v archivu.
- `SKIPBT=1` vypíná upstream Bluetooth transport v embedded klientovi; ProxmarkStudio má vlastní transportní cestu, která je oddělená od nativního `bt:` transportu klienta.
- Build script také nastavuje `SKIPREADLINE=1`, `SKIPLINENOISE=1`, `SKIPGD=1`, `SKIPJANSSONSYSTEM=1` a `SKIPWHEREAMISYSTEM=1`.

## 16. Embedded klient — skutečný rozsah build konfigurace

Ověřeno v release pluginu `tauri-plugin-proxmark3 v0.2.9`:

- Zdrojový klient je upstream submodule `proxmark3/client/experimental_lib`.
- CMake target: `pm3rrg_rdv4_static`.
- Plugin staticky linkuje knihovny včetně `hardnested`, `id48`, Lua, mbedTLS a dalších závislostí.
- CMake build flags zahrnují `SKIPBT=1`, `SKIPPYTHON=1`, `SKIPREADLINE=1`, `SKIPLINENOISE=1`, `SKIPGD=1`, `SKIPJANSSONSYSTEM=1`, `SKIPWHEREAMISYSTEM=1`.
- Samostatné programy z `tools/*` a `armsrc/Standalone/*` nejsou automaticky součástí tohoto embedded klientského targetu.

Zdrojové reference:
- [Plugin v0.2.9 build.rs](https://github.com/xianglin1998/tauri-plugin-proxmark3/blob/v0.2.9/build.rs)
- [Plugin v0.2.9 Cargo.toml](https://github.com/xianglin1998/tauri-plugin-proxmark3/blob/v0.2.9/Cargo.toml)
- [Plugin v0.2.9 README](https://github.com/xianglin1998/tauri-plugin-proxmark3/blob/v0.2.9/README.md)
- [Plugin v0.2.8 release metadata](https://github.com/xianglin1998/tauri-plugin-proxmark3/releases/tag/v0.2.8)
- [Plugin v0.2.9 release metadata](https://github.com/xianglin1998/tauri-plugin-proxmark3/releases/tag/v0.2.9)

## 17. Runtime provenance a předběžné integrační nálezy

| ID | Závažnost | Jistota | Nález |
|---|---|---|---|
| INV-007 | High | Confirmed | Zdrojová větev používá plugin crate 0.2.9, jehož release metadata uvádějí klientský commit 86a854f88975…; uživatelova obrazovka hlásí e28401f24736. Tyto dvě provenance se liší. |
| INV-008 | High | Confirmed | `PM3_CLIENT_COMMIT=e284…` v `src-tauri/build.rs` je fallback pro resource resolver, ne přepínač zdrojového submodule uvnitř plugin crate. |
| INV-009 | Medium | Confirmed | `resources.rs::current_client_commit()` nejprve čte runtime `tauri_plugin_proxmark3::client::version()` a parsuje suffix `g<hash>`; při neúspěchu použije fallback e284…. |
| INV-010 | Medium | Confirmed | Plugin build vypíná Python podporu přes `SKIPPYTHON=1`, ačkoliv resources release obsahuje adresář `pyscripts`. |
| INV-011 | Medium | Confirmed | Standalone firmware zdroje existují v upstream stromu, ale plugin release workflow uvádí `STANDALONE=` jako výchozí, tedy standalone firmware není automaticky součástí standardního firmware obrazu. |
| INV-012 | High | Open verification | Konkrétní nainstalovaný APK nebyl extrahován ani spuštěn v tomto auditu; nelze nezávisle potvrdit, zda běžící binárka odpovídá crate 0.2.8 nebo 0.2.9. |

## 18. Uzavření fáze 1

**Fáze 1 — statická inventura zdrojového kódu a resources — je dokončena.** Zahrnuje:

- příkazový katalog 1906 řádků na upstream revizi e284…;
- hlavní MIFARE Classic soubory a firmware/packet cestu;
- další HF/LF útokové, kontrolní, recovery a tear-off moduly;
- sdílené generátory, ID48, loclass a Hardnested závislosti;
- Lua/Python skripty, relevantní slovníky a externí nástroje;
- standalone firmware zdroje a jejich odlišení od embedded klienta;
- resources strukturu a omezení embedded CMake buildu;
- rozdíl mezi klientskými verzemi e284… a 86a… a logiku runtime resolveru.

**Otevřený integrační kontrolní bod mimo statickou fázi 1:** ověřit runtime verzi již nainstalovaného APK pomocí klientského příkazu `version` a porovnat ji s `.pm3-resources.json`. To je test konkrétní binárky/zařízení, nikoliv chybějící část statické inventury zdrojového stromu.

Další fáze začne auditem konkrétních implementací. Každý auditní nález musí mít zdrojový důkaz, přesnou revizi, testovací případ a ověřitelný výsledek. Samotné řádkové mapování není tvrzením o chybě ani o efektivitě.
