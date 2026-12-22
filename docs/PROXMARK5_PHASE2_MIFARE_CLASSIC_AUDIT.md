# Fáze 2 — první statický audit MIFARE Classic a generátorů

**Stav:** první statická podfáze dokončena; fáze 2 jako celek pokračuje.  
**Datum:** 2026-12-22  
**Auditní upstream baseline:** RfidResearchGroup/proxmark3, master, commit [f4a0d8619ed56a45048911d098b1e86c0ab91813](https://github.com/RfidResearchGroup/proxmark3/commit/f4a0d8619ed56a45048911d098b1e86c0ab91813). Jde o aktuální snapshot master, nikoli o poslední označený release tag. Poslední tag v4.23346 je commit dc0110c29d320e04b37ea436ee2924901407ae72.

## 1. Verze a instalace — důležitý rozdíl

| Stav | Commit | Význam |
|---|---|---|
| Uživatelem dříve hlášená instalace | e28401f24736427abc4f6e32f008136ef4fb236f | Runtime klient, resources v0.2.8 |
| Nejnovější publikovaný plugin crate | v0.2.9, 86a854f88975fe39fcbea6e852518edbb53e2d74 | Plugin, klient, firmware a resources z jedné revize |
| Aktuální upstream master | f4a0d8619ed56a45048911d098b1e86c0ab91813 | Auditní snapshot; ještě není zabudovaný v pluginu 0.2.9 |

Porovnání commitů: e284… → 86a… = 751 commitů; 86a… → f4a0… = dalších 216. Dříve hlášená instalace je tedy přibližně 967 upstream commitů za auditním snapshotem.

Zdrojový strom ProxmarkStudio používá v src-tauri/Cargo.toml plugin crate 0.2.9. Jeho release metadata uvádějí klienta 86a…. src-tauri/build.rs nastavuje PM3_CLIENT_COMMIT=e284… jako fallback pro resource resolver; skutečný commit se získává z tauri_plugin_proxmark3::client::version() v src-tauri/src/resources.rs.

**Zásadní závěr:** instalace resources v aplikaci aktualizuje datové soubory (slovníky, Lua/Python skripty a další resources), nikoli nativní C klient zabudovaný v plugin crate. Aktualizace klienta na f4a0… vyžaduje novou verzi plugin crate a nové sestavení aplikace. Klient a firmware se musí držet stejné zdrojové revize; nekombinovat e284 klienta s 86a/f4a0 firmwarem.

Zdroje: [plugin v0.2.9](https://github.com/xianglin1998/tauri-plugin-proxmark3/releases/tag/v0.2.9), [upstream v4.23346](https://github.com/RfidResearchGroup/proxmark3/releases/tag/v4.23346), [master commit f4a0…](https://github.com/RfidResearchGroup/proxmark3/commit/f4a0d8619ed56a45048911d098b1e86c0ab91813).

## 2. MIFARE Classic — mapa volání

Řádky platí pro auditní commit f4a0….

| Vrstva | Soubor / symbol | Řádky | Účel |
|---|---|---:|---|
| Příkazový parser | client/src/cmdhfmf.c — CmdHF14AMfDarkside | 1311+ | Příkaz a validace argumentů |
| Příkazový parser | CmdHF14AMfNested / CmdHF14AMfNestedStatic | 2187+ / 2603+ | Wrappery příslušných cest |
| Orchestrace | CmdHF14AMfAutoPWN | 3147+ | Koordinace kontrolních kroků |
| Kontrola | CmdHF14AMfChk_fast / CmdHF14AMfChk | 4449+ / 4930+ | Rychlá a standardní kontrolní cesta |
| Generátor | CmdHF14AMfKeyGen | 13181+ | KDF tabulka |
| Registrace | CommandTable | 13289+ | Veřejné příkazy |
| Host | client/src/mifare/mifarehost.c — mf_dark_side | 49–205 | Odpovědi, zpracování a správa kandidátních bufferů |
| Host | mf_nested / mf_static_nested | 552–686 / 687+ | Packet round-trip a zpracování odpovědí |
| Firmware dispatch | armsrc/appmain.c | 2839+, 2976+, 2985+, 2994+ | Kontrola délek requestů a dispatch |
| Firmware | armsrc/mifarecmd.c — MifareNested / MifareStaticNested | 1451+ / 1701+ | Device-side handlery |
| Packet kontrakty | include/pm3_cmd.h | 1027–1170 | Sdílené struktury a statické kontroly velikostí |

### Pozitivní nález — packet validace

Aktuální master kontroluje délky příchozích requestů ve firmware dispatchi, délky odpovědí v host klientovi před přetypováním a velikosti vybraných MIFARE Classic struktur pomocí PM3_STATIC_ASSERT. Tuto ochranu zachovat i při změnách transportu BLE/BWM/Wi-Fi.

## 3. Nálezy — MIFARE host

### MFC-001 — kandidátní buffery nejsou uvolněny na všech chybových návratech

- **Závažnost:** Medium; **jistota:** Confirmed statickou analýzou.
- **Soubor:** client/src/mifare/mifarehost.c; řádky 84, 90, 96–97, 127, 160–161, 198–204.
- **Popis:** mf_dark_side() může při opakované smyčce uložit alokovaný buffer do last_keylist (160–161 nebo 198–199). Při následném ukončení přes mrtvé komunikační vlákno, abort, chybnou délku odpovědi nebo chybový status vrací funkce přímo z vnitřní smyčky. Tyto návraty nepřejdou přes závěrečné free(last_keylist) a free(keylist) na řádcích 203–204.
- **Dopad:** únik host RAM při přerušení/selhání po předchozím průchodu.
- **Doporučení:** sjednotit ukončení přes cleanup blok/label, jednoznačně definovat vlastnictví obou ukazatelů a uvolnit je před každým návratem. Zachovat návratové kódy a chování při abortu.
- **Test:** abort, ztráta komunikačního vlákna, chybná délka odpovědi a chybový status po průchodu, který vytvořil last_keylist; host test pod ASan/LSan.

Jde o správu paměti, nikoli o změnu algoritmu získávání klíčů.

## 4. Nálezy — common/bruteforce.c a .h

Kontrolované blob SHA: bruteforce.c b271d0002297bc82a89b2af6473b0beb2dc3377f; bruteforce.h cab98c8c7351cb2c0cb999935edf686ebcf59360. Aktuální volání je v armsrc/em4x50.c kolem řádků 648–658.

### BF-001 — setter znakové sady nemá kapacitní kontrolu
- **Medium / Confirmed na úrovni API.** common/bruteforce.c:45–60; pole v bruteforce.h:65–69.
- Funkce připojuje sady přes memcpy a navyšuje charset_length bez kontroly zbývající kapacity. Pole pojme 10 číslic + 25 velkých písmen. Opakované volání se stejnou sadou může zapisovat za konec.
- Aktuálně nalezený firmware callsite volá setter jednou; nejde o tvrzení, že běžná cesta již přetečení reprodukuje.
- Oprava: ověřit masku a kapacitu; jasně určit, zda setter „nastavuje“ nebo „přidává“; při chybě neměnit kontext.

### BF-002 — prázdná sada je přijata jako úspěšná
- **Low / Confirmed.** common/bruteforce.c:45–60, 156–179.
- Maska bez známých bitů včetně nuly vrátí úspěch. Charset generátor pak vydá jeden nulový výstup a skončí. Oprava: odmítnout prázdnou/neznámou masku a přidat hraniční test.

### BF-003 — 48bit range má pouze 32bit meze
- **Medium / Confirmed jako nekonzistence API.** bruteforce.h:71–72; bruteforce.c:134–153.
- Range režim přijímá BF_KEY_SIZE_48, ale range_low/high jsou uint32_t, takže nelze vyjádřit celý 48bit interval. Nalezený aktuální callsite používá 32bit režim; nejde o potvrzenou chybu tohoto callsite.
- Oprava: buď 64bit meze, nebo explicitně odmítnout 48bit range režim a zdokumentovat omezení.

### BF-004 — v uppercase sadě chybí V
- **Low / Hypothesis.** bruteforce.c:25–29.
- Pole obsahuje A–U a W–Z; V chybí. Velikost 25 tomu odpovídá, ale kód neuvádí důvod. Potvrdit záměr; pokud má jít o A–Z, doplnit V a testy.

### BF-005 — smart režim spoléhá na validní délku
- **Low / Probable API gap.** bf_generator_init():39–43; _bf_generate_mode_smart():181–203; smart_generator_msb_byte_only():224–235.
- Inicializace přijímá libovolnou délku. Range/charset režim kontrolují 4/6 bajtů, smart režim nikoli a používá délku v bitovém posunu. Neplatná délka může vést k nedefinovanému chování.
- Oprava: validovat režim a délku při inicializaci nebo vstupu do každého režimu; testovat 0, 4, 6 a nepodporované délky.

## 5. Nálezy — common/generator.c

Blob SHA 8ad170d2339a1f9a9a8f5dbcd79f1b6138caa0c0; 1027 řádků na master.

### GEN-001 — self-test vrací úspěch i při selhání vektoru
- **Medium / Confirmed.** common/generator.c:895–1025.
- Testy navyšují testresult a závěrečný výpis zobrazuje ok/fail podle NUM_OF_TEST, ale funkce vždy vrací PM3_SUCCESS. Volající ani automatizovaný test proto nemohou návratovým kódem potvrdit úspěch.
- Oprava: vracet úspěch jen při splnění všech vektorů; jinak chybový kód. Výpis a návratový kód musí být konzistentní.
- Testovací blok je navíc pod #ifndef ON_DEVICE; embedded build tuto sadu vektorů nespouští.

### GEN-002 — testovací pokrytí je orientováno na pevné vektory
- **Enhancement.** Existuje 15 pevných testovacích případů, ale tento test sám neověřuje hranice API, neplatné délky, nulové ukazatele, chybné parametry KDF tabulky ani konzistenci funkcí one versus all.
- Doplnit lokální unit testy kontraktů, hraničních vstupů a konzistence výstupních bufferů; nepoužívat živé karty ani skutečné přístupové údaje.

## 6. Regresní testy z aktuálního upstreamu

Převést na syntetické regresní testy:
- hranice seznamů kandidátů při více položkách, než se vejde do jednoho kontrolního bloku;
- reakce kontrolních smyček na kartu, která přestane odpovídat;
- abort a timeout dlouhotrvajících příkazů;
- ochrana proti dělení nulou při velmi krátkém časovém úseku;
- nehlásit úspěšné uložení, pokud zápis selhal;
- validace délek request/response na obou stranách.

Testy se zaměří na správnost, paměťovou bezpečnost, přerušení a stav zařízení; nebudou optimalizovat získávání tajných klíčů.

## 7. Stav a další kroky

| Oblast | Stav |
|---|---|
| MIFARE Classic parser → host → packet → firmware | Staticky zmapováno |
| Packet délky a statické velikosti | Pozitivní kontrola nalezena |
| mf_dark_side cleanup | 1 potvrzený nález |
| bruteforce generátor | 4 API nálezy + 1 hypotéza |
| KDF generátor/self-test | 1 potvrzený nález + 1 testovací mezera |
| RF/BWM/PM5 | Neprovedeno — zařízení není k dispozici |
| Build upstream master f4a0… | Neprovedeno v tomto projektu |
| Shoda instalovaného APK | Vyžaduje runtime version v aplikaci |

### Další pořadí
1. Doplnit testy pro GEN-001 a BF-001 až BF-005.
2. Zkontrolovat host-side správu paměti a chybové návraty dalších MIFARE Classic cest.
3. Projít wrappery autopwn, chk/fchk, nested/staticnested a firmware handlery z hlediska validace, stavů, abortu a ukládání výsledků.
4. Porovnat upstream f4a0… s embedded 86a… po souborech a commitech.
5. Hardnested ponechat v rozsahu robustnosti, paměti, portability a testů; Crypto1 matematiku nevyčleňovat jako samostatnou prioritu.
6. Hardware smoke testy a měření BWM/PM5 až po návratu zařízení.

**Fáze 2 zůstává rozpracovaná.** Jde o statický zdrojový audit, nikoli potvrzení chování na fyzickém Proxmark5.
