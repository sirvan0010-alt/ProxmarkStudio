# Fáze 3 – analýza a porovnání zdrojových souborů Iceman

> Stav dokumentu: pracovní plán + předběžná analýza první dvojice. Nejde o dokončený audit ani o schválení převzetí kódu.

## Cíl

Pro každý relevantní soubor Iceman vysvětlit:
- k čemu soubor slouží a v jaké vrstvě systému pracuje;
- co dělají jeho hlavní funkce, jaké mají vstupy a výstupy;
- význam zkratek, příkazů a protokolových pojmů;
- konkrétní rozdíly proti odpovídajícím souborům/funkcím ProxmarkStudio;
- rozdíly ve validaci, chybových stavech, hraničních hodnotách a efektivitě;
- doložené nedostatky, přínosy, rizika a omezení;
- doporučení: adopt / improve / keep-our-implementation / new-feature / reject / pending-evidence.

Každé tvrzení musí mít dohledatelný zdroj, přesnou funkci nebo řádky, verzi zdrojového kódu a úroveň důkazu. Výsledky standardu, dokumentace výrobce, upstream implementace, nezávislé testy a syntetické vektory se nesmějí směšovat.

## Referenční verze

- Iceman: [RfidResearchGroup/proxmark3](https://github.com/RfidResearchGroup/proxmark3)
- Pinned commit: `27c2551e011d62f3060a9f1fec1384ffde35aaae`
- ProxmarkStudio PR #4: [Wireless Workbench](https://github.com/sirvan0010-alt/ProxmarkStudio/pull/4)
- Analyzovaná větev PR #4: `feature/wireless-workbench`, při zahájení této dokumentace HEAD `8f75fe9ba649c1fb527159ecaf2eb74ad3fe9c64`.
- Dokumentační větev: `research/phase-3-iceman-file-analysis`, založena z `main` SHA `690dae2adc2742665436486a52092771b6698605`.

## Pravidla

1. Iceman je referenční implementace, nikoli normativní standard.
2. Nepřebírat kód automaticky ani jen proto, že upstream jej používá.
3. Nejdříve porovnat architekturu; firmware pro fyzickou RF komunikaci není přímým protějškem analytického dekodéru v aplikaci.
4. U každého přebíraného souboru zkontrolovat copyright, licenční hlavičku, výjimky a závislosti. Neznámá/neprověřená licence blokuje adopci.
5. U hardwarově závislých tvrzení určit přesný čip, variantu a revizi desky; použít oficiální datasheet, errata a aplikační poznámky výrobce.
6. Syntetický testovací vektor není důkazem shody s normou. Každý vektor musí mít klasifikovaný původ.
7. Upstream změny nikdy automaticky nemění aplikační kód.
8. Každý nález evidovat se source ID, pinned SHA, SHA-256 souboru, funkcí/řádky, důkazem, test ID a rozhodnutím.

## Pořadí analýzy

1. ISO14443-B: `armsrc/iso14443b.c` proti `src/services/iso14443bFrameDecoder.ts`.
2. Type B příkazová vrstva: `client/src/cmdhf14b.c` proti odpovídajícím command/trace službám aplikace.
3. ISO-DEP / ISO14443-4: `isoDepFrameDecoder.ts` proti relevantnímu upstream zpracování.
4. ISO14443-A: `armsrc/iso14443a.c`, `client/src/cmdhf14a.c`.
5. ISO15693: `armsrc/iso15693.c`, `client/src/cmdhf15.c`.
6. FeliCa: `armsrc/felica.c`, `client/src/cmdhffelica.c`.
7. CRC, CRC16, parita a protokolové hlavičky: `common/crc.c`, `common/crc16.c`, `include/protocols.h`.
8. RF, časování, FPGA, transport a emulace – podle inventáře a ověřené revize hardwaru.

---

# 1. ISO14443-B – první analyzovaná dvojice

## 1.1 Iceman: `armsrc/iso14443b.c`

**Účel souboru:** firmware část Proxmark3 pro práci s bezkontaktními kartami ISO/IEC 14443 Type B. Na rozdíl od aplikačního dekodéru pracuje v nízkoúrovňové vrstvě zařízení a obsahuje skutečné RF/protokolové operace.

### Důležitá funkce: `iso14443b_select_card()`

Odkaz na pinned zdroj a konkrétní oblast: [iso14443b.c – iso14443b_select_card()](https://github.com/RfidResearchGroup/proxmark3/blob/27c2551e011d62f3060a9f1fec1384ffde35aaae/armsrc/iso14443b.c#L2346-L2450).

Předběžně zjištěná posloupnost:
1. odešle WUPB/REQB operaci pro nalezení/probuzení karty;
2. přijme odpověď ATQB;
3. ověří minimální délku a CRC_B;
4. uloží PUPI a parametry karty;
5. sestaví příkaz ATTRIB;
6. odešle ATTRIB a ověří odpověď včetně délky a CRC_B;
7. z odpovědi/ATQB nastaví parametry další komunikace a resetuje stav ISO-DEP bloku.

**Poznámka k přesnosti:** komentář ve zdrojovém kódu zmiňuje TODO týkající se CRC, ale v dané cestě jsou kontroly CRC viditelné. Komentář proto může být zastaralý nebo se týkat jiné části kontroly. Bez dalšího ověření jej neoznačovat za potvrzenou chybu.

### Další funkce

- `iso14b_set_maxframesize()` (přibližně řádky 538–545): nastavuje maximální velikost rámce; větší hodnoty se podle předběžného čtení omezují na `MAX_FRAME_SIZE`.
- `iso14b_set_fwt()`: nastavuje timeout čekání na odpověď z parametru FWI; předběžně jde o výpočet v ETU podle mocniny dvou.

### Kandidátní bod k prověření – FSDI ve simulátoru

Oblast přibližně řádků 1185–1205: při neplatném FSDI se podle předběžného čtení může použít náhradní hodnota odpovídající 256 B. Je nutné ověřit přesný kontext, normativní požadavek a dopad. Zatím jde o **kandidáta k analýze**, ne o potvrzenou chybu.

Odkaz: [iso14443b.c – simulator FSDI handling](https://github.com/RfidResearchGroup/proxmark3/blob/27c2551e011d62f3060a9f1fec1384ffde35aaae/armsrc/iso14443b.c#L1185-L1205).

### Kandidátní bod k prověření – WTX

Oblast přibližně řádků 1851–1863: ověřit, zda firmware explicitně odmítá neplatný WTXM a rezervované horní bity. ISO/IEC 14443-4 uvádí platný rozsah WTXM 1–59. Je nutné přesně porovnat bitové maskování, chybové větve a chování při hodnotách mimo rozsah. Zatím **pending-evidence**, nikoli potvrzená závada.

Odkaz: [iso14443b.c – WTX handling](https://github.com/RfidResearchGroup/proxmark3/blob/27c2551e011d62f3060a9f1fec1384ffde35aaae/armsrc/iso14443b.c#L1804-L1878).

## 1.2 Naše strana: `src/services/iso14443bFrameDecoder.ts`

**Účel:** analytický dekodér a validátor rámců Type B, zejména ATQB a ATTRIB. Neprovádí sám o sobě fyzickou RF aktivaci karty.

**Architektonický rozdíl:** `iso14443b_select_card()` v Iceman provádí aktivní komunikaci s kartou ve firmware. Náš `iso14443bFrameDecoder.ts` analyzuje data, která již aplikace obdržela. Nejde tedy o funkčně totožné soubory a není správné mechanicky portovat aktivní selekční rutinu do dekodéru. Pokud bude v aplikaci požadována aktivace karty, musí být navržena jako samostatná transportní/activation vrstva.

Předběžně je v našem dekodéru přítomno:
- dekódování ATQB;
- validace polí a rozlišení některých rezervovaných/neplatných hodnot;
- dekódování ATTRIB a parametrů komunikace.

Přesné porovnání řádek po řádku, všech funkcí, hranic a chybových návratů zůstává úkolem analýzy; toto shrnutí není úplný audit souboru.

## 1.3 Slovníček Type B

- **REQB:** příkaz čtečky pro vyhledání karet Type B.
- **WUPB:** varianta/provozní použití požadavku pro probuzení karty, která může být v režimu HALT.
- **ATQB:** odpověď karty Type B obsahující PUPI a komunikační parametry.
- **PUPI:** pseudo-unikátní identifikátor karty Type B používaný při aktivaci a adresování.
- **ATTRIB:** příkaz čtečky po ATQB. Vybere/aktivuje konkrétní kartu a vyjednává parametry komunikace. Není to obecný pojem „atribut“.
- **Param1–Param4:** pole příkazu ATTRIB, která nesou parametry aktivace/komunikace.
- **FSDI:** kód velikosti rámce, který může čtečka přijímat.
- **FWI:** Frame Waiting time Integer – exponent určující čekací dobu.
- **FWT:** Frame Waiting Time – vypočtený čas, po který čtečka čeká na odpověď.
- **CID:** Card Identifier – identifikátor používaný v rámci komunikace s kartou.
- **CRC_B:** kontrolní součet rámců Type B.
- **ISO-DEP:** bloková transportní vrstva ISO/IEC 14443-4, která navazuje na aktivaci karty.

Zjednodušená posloupnost: **REQB/WUPB → ATQB → ATTRIB → odpověď → ISO-DEP komunikace**.

## 1.4 Další ověřovací otázky

- Porovnat přesné bitové rozložení ATQB a ATTRIB; nezaměňovat jejich pole.
- U ATTRIB Param2 ověřit mapování PCD maximální velikosti rámce. Předběžně: kódy 0–8 odpovídají 16, 24, 32, 40, 48, 64, 96, 128 a 256 B; 9–F jsou RFU. Ověřit proti konkrétnímu vydání normy.
- Ověřit FWI/FWT, mezní hodnoty, rezervované hodnoty a chování při neplatném vstupu.
- Prověřit CRC_B, délky, PUPI, CID a Param1–Param4.
- Ověřit, zda naše aplikace potřebuje jen dekódování, nebo také stavový model celé aktivace.

---

# 2. ISO-DEP – stavový pohled

ISO-DEP nesmí být hodnocen jen podle toho, zda dekóduje jeden izolovaný rámec. Analýza musí pokrýt stavový kontext:
- číslo bloku a přepínání blokových čísel;
- chaining (rozdělení delší zprávy do více bloků);
- retransmise a duplicitní bloky;
- CID a NAD;
- WTX a prodloužení čekací doby;
- DESELECT a ukončení komunikace;
- CRC a přerušené/neúplné sekvence.

Naše `isoDepFrameDecoder.ts` předběžně dekóduje I/R/S bloky a zpracovává WTX, CID, NAD a DESELECT. Nutné je projít všechny funkce a testy a srovnat je s přesnou upstream cestou. Zvláštní pozornost věnovat WTXM 1–59, rezervovaným bitům, chybovým stavům a timeoutům.

---

# 3. Výrobní a normativní ověřování

U každé hardwarově závislé věci nejprve určit přesný čip, objednací variantu a revizi desky. Teprve poté používat oficiální datasheet, errata, aplikační poznámky a příslušné standardy/amendmenty. Neodvozovat osazení podle podobného modelu.

Předběžné body k ověření:
- PM5 hlavní deska: dokumentace uvádí Artery AT32F435 a FPGA GOWIN; přesné označení čipu a revizi ověřit podle desky/BOM.
- V podkladech se objevuje rozdíl v označení FPGA: `GW1N-UV4QN48C6/I5` proti `GW1NR-LV2MG49GC6/i5` v `common_arm/Makefile.hal`. Neoznačovat za chybu, dokud nebude ověřena revize desky, schéma/BOM a oficiální dokumentace GOWIN.
- BWM: podklady zmiňují Espressif ESP8684/ESP32-C2, TI BQ27427 a Awinic AW32001ECSR. Přesné osazení musí potvrdit revize/BOM; samotný název v dokumentaci nestačí.

---

# 4. Další soubory v inventáři

| Upstream soubor | Oblast / účel (pracovní klasifikace) |
|---|---|
| `client/src/cmdhf14b.c` | Uživatelské příkazy a obsluha Type B na straně klienta |
| `armsrc/iso14443a.c` | Firmware protokolu ISO14443-A |
| `client/src/cmdhf14a.c` | Klientské příkazy pro Type A |
| `armsrc/iso15693.c` | Firmware ISO15693 |
| `client/src/cmdhf15.c` | Klientské příkazy pro ISO15693 |
| `armsrc/felica.c` | Firmware FeliCa |
| `client/src/cmdhffelica.c` | Klientské příkazy pro FeliCa |
| `common/crc.c` | Sdílené CRC implementace |
| `common/crc16.c` | CRC16 pomocné implementace |
| `include/protocols.h` | Sdílené protokolové definice/konstanty |

Tato tabulka je pouze orientační inventář; skutečná odpovědnost a volání každého souboru se musí ověřit ze zdroje.

## 5. Stav

- [x] Rozsah fáze 3 a kritéria analýzy definována.
- [x] První dvojice Type B identifikována a architektonický rozdíl vysvětlen.
- [x] Předběžné kandidátní body zapsány s označením nejistoty.
- [ ] Kompletní funkční inventář `armsrc/iso14443b.c`.
- [ ] Kompletní řádkové porovnání s `iso14443bFrameDecoder.ts`.
- [ ] Detailní porovnání `cmdhf14b.c` a klientské vrstvy aplikace.
- [ ] Detailní ISO-DEP audit a nezávislé golden vectors.
- [ ] Analýza zbývajících protokolů a společných CRC/paritních funkcí.
- [ ] Výrobní dokumentace potvrzená podle přesných revizí hardware.
- [ ] Licenční kontrola každého kandidáta na adopci.

**Závěr:** dokumentace je pracovní základ. Žádné převzetí upstream kódu ani normativní tvrzení o shodě není tímto dokumentem schváleno.
