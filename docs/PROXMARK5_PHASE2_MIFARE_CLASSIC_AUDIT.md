# Fáze 2 — první statický audit MIFARE Classic a generátorů

**Stav:** statická a zdrojová část auditu je uzavřena v rozsahu ověřitelném bez fyzického zařízení. Syntetické C testy a PM5/BWM hardware ověření zůstávají výslovně neprovedené.  
**Datum:** 2026-12-22  
**Auditní upstream baseline:** RfidResearchGroup/proxmark3, master, commit [2b427737ac593a1d6946e5ee5f44782d64b27d66](https://github.com/RfidResearchGroup/proxmark3/commit/2b427737ac593a1d6946e5ee5f44782d64b27d66). Předchozí podaudit byl zahájen na f4a0…; závěrečná kontrola používá novější master. Jde o aktuální snapshot master, nikoli o poslední označený release tag. Poslední tag v4.23346 je commit dc0110c29d320e04b37ea436ee2924901407ae72.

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


## 8. Závěrečná revize proti aktuálnímu upstreamu — 2026-12-22

### 8.1 Verze a shoda s aplikací

- Aktuální upstream master při závěrečné kontrole: **2b427737ac593a1d6946e5ee5f44782d64b27d66** (commit vytvořen 2026-12-22 14:37:34 UTC).
- Zdroj ProxmarkStudio na větvi feature/wireless-workbench používá lokální crate tauri-plugin-proxmark3 0.2.9. Jeho embedded klientská revize je **86a854f88975fe39fcbea6e852518edbb53e2d74**.
- Rozdíl 86a… → 2b427… je 219 commitů.
- Důležitá shoda: soubory client/src/mifare/mifarehost.c, common/bruteforce.c a common/bruteforce.h mají na obou revizích totožné blob SHA. Nálezy z těchto souborů tedy platí jak pro plugin 0.2.9 / klienta 86a…, tak pro aktuální upstream 2b427….
- common/generator.c se změnil: 86a… má 867 řádků a 11 self-test vektorů; 2b427… má 1027 řádků a 15 vektorů. Přibyly algoritmy HI! a Microel. Samotná chyba návratové hodnoty generator_selftest() zůstává.
- Firmware dispatch MIFARE stále kontroluje délky hlavních request struktur. To je pozitivní kontrola, ale nezastupuje validaci odpovědí na host straně.
- Přesný runtime commit instalovaného APK nebyl znovu ověřen příkazem version. Závěry o pluginu se vztahují ke zdrojové větvi aplikace, ne k potvrzenému obsahu APK v telefonu.

### 8.2 Doplňující potvrzené nálezy

#### MFC-002 — únik kandidátního seznamu v mf_static_nested při předčasném ukončení

- **Závažnost:** Medium
- **Jistota:** Confirmed staticky
- **Soubor:** client/src/mifare/mifarehost.c, blob a15a6c87daf4f84bade010aacbff6c679ac38f3c.
- **Řádky:** alokace seznamu přes nested_recover_keys() na 729–730; abort 792–797; chyba SPIFFS uploadu 816–820; timeout/abort/card exchange 844–847; normální uvolnění až 864–865.
- **Důkaz:** po vytvoření statelists[0].head.slhead některé chybové návraty uvolní pouze mem a vrátí se z funkce. Kandidátní seznam se uvolní jen na běžné závěrečné cestě nebo při úspěchu.
- **Dopad:** únik host RAM při abortu, selhání uploadu nebo přerušení kontroly.
- **Doporučení:** sjednotit cleanup přes jedinou výstupní cestu; uvolňovat obě hlavy seznamů i pracovní buffer přesně jednou.
- **Test:** mockované abort, timeout, chyba uploadu a chyba kontroly po úspěšné alokaci; ASan/LSan.

#### MFC-003 — chyba zařízení může být interpretována jako nalezený klíč

- **Závažnost:** High
- **Jistota:** Confirmed staticky
- **Host:** client/src/mifare/mifarehost.c, blob a15a6c87daf4f84bade010aacbff6c679ac38f3c, řádky 315–337 a 345–370.
- **Firmware:** armsrc/mifarecmd.c, blob 4949fa8e723fecb2259765e328848d8e240aad11, zejména 2396–2413 a 2165–2169.
- **Packet status:** include/pm3_cmd.h definuje status jako int8_t.
- **Důkaz:** host převádí resp.status na uint8_t a v režimu jednoho sektoru považuje jakoukoliv nenulovou hodnotu za úspěch. Firmware však může vrátit například PM3_EMALLOC s prázdným payloadem. Záporný status se po převodu na uint8_t změní na nenulovou hodnotu; host pak může číst šest bajtů z odpovědi bez payloadu a vrátit PM3_SUCCESS.
- **Další nesoulad:** ve výsledkové větvi pro více sektorů host čte bajty 480–489 a kopíruje sektorovou strukturu, aniž by předtím ověřil, že resp.length má očekávaných 490 bajtů.
- **Doporučení:** nejprve rozlišit status 0 / status 1 / chybové statusy; teprve poté podle režimu validovat přesnou minimální délku odpovědi. Chybový status nesmí být interpretován jako počet nalezených položek.
- **Test:** status 0, status 1 s 6 bajty, PM3_EMALLOC s nulovou délkou, PM3_EINVARG s nulovou délkou; ve výsledkové větvi testovat délky 0, 489 a 490 bajtů. Očekávání: žádný falešný úspěch ani čtení mimo deklarovaný payload.

#### MFC-004 — read block kopíruje data před kontrolou statusu a délky

- **Závažnost:** Medium
- **Jistota:** Confirmed staticky
- **Host:** client/src/mifare/mifarehost.c, řádky 900–921, zejména 910–915.
- **Firmware:** armsrc/appmain.c, řádky 2848–2856; armsrc/mifarecmd.c, řádky 168–207.
- **Důkaz:** host kopíruje 16 bajtů z resp.data ještě před kontrolou resp.status a nekontroluje resp.length. Firmware vytváří outbuf bez inicializace a při chybě čtení může funkce mifare_cmd_readblocks() skončit před jeho naplněním; appmain přesto odešle celých 16 bajtů.
- **Dopad:** neplatná data se zapíší do výstupního bufferu volajícího a při chybě může být do odpovědi přenesen obsah neinicializované lokální paměti.
- **Doporučení:** inicializovat firmware outbuf; na host straně nejprve ověřit status a délku přesně 16 bajtů, až potom kopírovat data.
- **Test:** chybový status s payloadem 0/15/16 bajtů a úspěšný status s délkou 0/15/16; při chybě musí výstupní buffer zůstat nedotčený nebo být deterministicky vynulován.

#### MFC-005 — emulator memory read neověřuje délku odpovědi

- **Závažnost:** Medium
- **Jistota:** Confirmed staticky
- **Soubor:** client/src/mifare/mifarehost.c, řádky 970–996, blob a15a6c87daf4f84bade010aacbff6c679ac38f3c.
- **Důkaz:** mf_eml_get_mem_xt() po PM3_SUCCESS kopíruje požadovaný počet bajtů size z resp.data, ale neověří, zda resp.length skutečně obsahuje alespoň size bajtů. Vedlejší mf_read_sector() přitom délku odpovědi kontroluje.
- **Dopad:** zkrácená nebo poškozená odpověď může způsobit kopírování neplatných/starých dat do výstupního bufferu.
- **Doporučení:** před memcpy vyžadovat resp.length == size (nebo explicitně dokumentované minimum, pokud protokol dovoluje metadata).
- **Test:** úspěšné odpovědi s délkou size, size-1 a 0; kopírování pouze u validní délky.

#### BF-006 — prázdná znaková sada je přijata jako validní a může vydat nulovou hodnotu

- **Závažnost:** Low–Medium
- **Jistota:** Confirmed na úrovni API
- **Soubor:** common/bruteforce.c, blob b271d0002297bc82a89b2af6473b0beb2dc3377f.
- **Řádky:** bf_generator_set_charset() 45–60; _bf_generate_mode_charset() 156–178; bf_array_increment() 84–103.
- **Důkaz:** bf_generator_set_charset() přijme masku 0 nebo pouze neznámé bity a vrátí úspěch, přestože charset_length zůstane 0. _bf_generate_mode_charset() následně sestaví current_key z nulově inicializovaného pole charset a první nulovou hodnotu vrátí jako platný výstup; další volání generaci ukončí. Nejde o modulo-by-zero: kvůli celočíselným konverzím v C se větev bf_array_increment() ukončí před operací modulo. Aktuální callsite v armsrc/em4x50.c návratový kód setteru nekontroluje.
- **Dopad:** neplatná konfigurace se tváří jako úspěšná a vytvoří falešný nulový kandidát místo jasné chyby konfigurace.
- **Doporučení:** odmítnout prázdnou/neznámou masku a nulovou délku sady; volající musí kontrolovat návratový kód. Při chybě nesmí být kontext částečně změněn.
- **Test:** masky 0, pouze neznámé bity, digits, uppercase, kombinace obou; očekávat chybu pro prázdnou/neznámou masku a žádný vygenerovaný kandidát.

### 8.3 Upřesnění starších nálezů

- **MFC-001:** únik v mf_dark_side() je potvrzen i v aktuálním upstreamu. Přímé návraty při abortu, mrtvém komunikačním vlákně, chybné délce odpovědi a chybovém statusu obcházejí závěrečné free().
- **BF-001:** kapacitní kontrola setteru znakové sady chybí. Opakované volání může zvýšit charset_length nad velikost pole; současný hlavní callsite volá setter jednou, takže jde o potvrzenou slabinu API, nikoli potvrzený běžný reprodukční scénář.
- **BF-002:** prázdná sada je přijata jako úspěšná konfigurace; při následné generaci může vydat jedinou nulovou hodnotu a skončit (viz BF-006).
- **BF-003:** 48bit režim rozsahu má stále 32bit low/high meze. Jde o nesoulad deklarovaného API a rozsahu, ne o prokázanou chybu aktuálního 32bit callsite.
- **BF-004:** chybějící písmeno V v uppercase tabulce zůstává hypotézou. Bez potvrzení záměru se nemění.
- **BF-005:** smart režim nevaliduje key_length při inicializaci; riziko neplatných délek je API mezera. Aktuální nalezený firmware callsite používá délku 4.
- **GEN-001:** generator_selftest() vypisuje výsledek vektorů, ale vždy vrací PM3_SUCCESS. V aktuálním master je 15 vektorů; v embedded klientovi 86a… je jich 11. Přímý volající ani automatické spuštění tohoto C self-testu v nalezených CI testech nebyly nalezeny.
- **GEN-002:** pevné vektory nepokrývají hranice API, neplatné délky, nulové ukazatele ani chybové návraty.

## 9. Regresní testovací matice — připravena, ale C testy nebyly spuštěny

| Oblast | Syntetické scénáře | Očekávaný výsledek |
|---|---|---|
| Charset API | maska 0, neznámé bity, digits, uppercase, obě sady, opakované volání | odmítnutí prázdné/neznámé masky; žádný zápis mimo pole; deterministická délka |
| Generator API | délky 0, 4, 6 a nepodporované délky; range low/high hraniční hodnoty | chyba pro nepodporované kombinace; žádné nedefinované chování |
| Self-test | jeden úmyslně neplatný testovací vektor v testovacím buildu | neúspěšný návratový kód; výsledek odpovídá počtu vektorů |
| MIFARE fast response | status 0, status 1 + 6 B, PM3_EMALLOC + 0 B, PM3_EINVARG + 0 B; payload 0/489/490 B | chybový status nikdy neznamená nalezený klíč; délka se ověří před čtením |
| Read block | status error/success a délky 0/15/16 B | data se kopírují pouze po validním statusu a délce |
| Emulator memory | požadovaná délka, kratší payload, nulový payload | kopírování pouze při přesné protokolové délce |
| Cleanup | abort, timeout, mrtvé komunikační vlákno a chyba uploadu po alokaci seznamu | žádný únik host RAM; ASan/LSan bez nálezu |
| Transport | minimální podporovaná velikost packetu a nulová/neznámá capability | žádný nulový chunk ani nekonečný cyklus |

**Proč nejsou C testy označené jako provedené:** ProxmarkStudio repozitář neobsahuje zdrojové soubory upstream C jako součást svého běžného testovacího targetu. Jeho CI běhy RFID protocol primitives a operator/upstream parity testují aplikační TS/JS vrstvu; samy o sobě neprovádějí C funkce common/bruteforce.c, common/generator.c ani client/src/mifare/mifarehost.c. Nebudu tyto testy vydávat za důkaz správnosti upstream C.

## 10. Výsledek fáze 2 a zbývající blokace

- [x] MIFARE Classic parser → host → packet → firmware mapa.
- [x] Sdílené generátory a jejich API staticky zkontrolovány.
- [x] Porovnána revize embedded pluginu 86a… s aktuálním upstreamem 2b427….
- [x] Doloženo, které nálezy platí i pro klienta embedded v pluginu 0.2.9.
- [x] Zapsány chyby správy paměti, kontroly odpovědí, statusů a validace generator API.
- [x] Připravena konkrétní syntetická regresní matice bez použití reálných karet nebo přístupových údajů.
- [ ] Spustit C regresní testy nad checkoutem upstreamu s ASan/LSan; tento test target není součástí aktuálního CI ProxmarkStudio.
- [ ] Ověřit runtime version a capabilities v konkrétním APK.
- [ ] Provést PM5/BWM smoke testy po návratu fyzického zařízení.

**Závěr:** statická a zdrojová část fáze 2 je dokončena v rozsahu, který lze spolehlivě ověřit bez Proxmark5. Fyzické chování ani C regresní testy nejsou potvrzené. Žádné úpravy upstream C nebyly provedeny; nálezy a bezpečné návrhy oprav jsou zdokumentované. Fáze 3 se do uzavření dostupné fáze 2 pozastavuje.
