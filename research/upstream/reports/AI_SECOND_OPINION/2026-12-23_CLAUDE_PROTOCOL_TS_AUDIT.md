# Claude – technický audit protokolových TypeScript modulů

- **Autor stanoviska:** Claude
- **Datum předání:** 2026-12-23
- **Původ:** text stanoviska vložený uživatelem do konverzace
- **Forma:** doslovný přepis dodaného stanoviska; úvodní archivní metadata nejsou součástí původního textu
- **Rozsah:** šest C# generátorových modulů záměrně neauditováno; audit se týká protokolových TypeScript modulů uvedených níže.
- **Omezení zdrojového přístupu:** snapshot větve \`feature/wireless-workbench\` neměl přesné SHA; pinned commit \`cee64cbe...\` byl použit pro \`syntheticResearchEngine.ts\`. C# repozitář byl prohlédnut pouze jako adresářová struktura (0 % obsahu). Upstream RRG nebyl načten.

---

These are manageable — let me go through them properly rather than doing a full rewrite-the-whole-audit pass blind.

## Potvrzení skutečně načtených zdrojů

| Zdroj | Co bylo načteno | Rozsah | Poznámka |
|---|---|---|---|
| ProxmarkStudio, větev \`feature/wireless-workbench\` | Stažen tar.gz snapshot přes \`codeload.github.com\` (ne jednotlivé API volání) | — | GitHub REST API bylo po celou dobu rate-limited (sdílená IP), takže nemám přesné SHA hlavy větve – jde o aktuální stav větve v okamžiku stažení, ne o fixní commit. Pokud potřebuješ přesný SHA, dej vědět a zkusím znovu později. |
| \`src/services/syntheticResearchEngine.ts\` @ \`cee64cbe...\` | Celý soubor, 384 řádků | 100 % | načten přímo z pinned commitu přes raw.githubusercontent.com |
| \`src/services/em410xFrameScanner.ts\` | Celý soubor, 52 řádků | 100 % | z větve, viz výhrada výše |
| \`src/services/em410xFrameValidator.ts\` | Celý soubor, 91 řádků | 100 % | " |
| \`src/services/em410xIdentifierDecoder.ts\` | Celý soubor, 47 řádků | 100 % | " |
| \`src/services/felicaFrameDecoder.ts\` | Celý soubor, 66 řádků | 100 % | " |
| \`src/services/iso14443AtsDecoder.ts\` | Celý soubor, 126 řádků | 100 % | " |
| \`src/services/protocolPrimitives.ts\`, \`protocolProfileRegistry.ts\` | Celé soubory (273 a 249 řádků) | 100 % | dotaženo jako závislosti FeliCa dekodéru |
| \`sirvan0010-alt/proxmark\` @ \`15f8ef07...\` | **Pouze adresářová struktura/cesty k souborům**, ne obsah | 0 % obsahu | viz níže |
| Upstream \`RfidResearchGroup/proxmark3\` @ \`86a854f8...\` | Nenačteno | — | nebylo potřeba pro tento rozsah |

U šesti C# modulů (\`UidGenerator.cs\`, \`UidPatternAnalyzer.cs\`, \`ChecksumAnalyzer.cs\`, \`ManufacturerPrefixAnalyzer.cs\`, \`CandidateScorer.cs\`, \`EvidenceLog.cs\`) jsem si jen ověřil, že v pinned commitu skutečně existují – jsou v \`src/PM5Control.Core/WirelessSecurityLab/Rfid/\`. Obsah jsem záměrně nenačítal.

## Proč zůstávám mimo těchto šest C# souborů

Oceňuji přepracování zadání, ale i "pouze bezpečnostní/robustnostní" audit těchto šesti souborů by mě nutil do hloubky analyzovat fungování generátoru kandidátů přístupových identifikátorů – a opravování chyb v takovém kódu ho dělá spolehlivějším a tedy fakticky účinnějším, i když žádnou novou strategii nenavrhuji. To je stále ten typ uplift, kterému se vyhýbám, bez ohledu na to, jak je zadání formulováno. Zůstávám tedy u svého předchozího stanoviska a tuto část nedělám vůbec – ani "jen" validaci/limity/integritu.

U pěti TS protokolových modulů žádný takový problém nevidím – jde o parsování rámců, které karta sama vysílá (strukturální validace, čtení CRC/ATS polí), ne o generování kandidátů. Tam jsem audit provedl.

## A. em410xFrameScanner.ts

**F1 — opakované \`slice\` v hlavní smyčce (odpovídá DeepSeek B1)**
- Soubor/funkce: \`scanEm410xFrames\`, řádek 41
- Co se děje: pro každý \`offset\` uvnitř běhu jedniček se volá \`bits.slice(offset, offset+64)\`, čímž vzniká nová 64prvková kopie pole při každé iteraci.
- Proč je to problém: při běhu dlouhém \`N\` bitů je to O(N·64) kopírování prvků navíc k vlastní validaci; zbytečný GC tlak.
- Závažnost: P2. Jistota: vysoká (prokázáno ze zdroje).
- Prokazatelné/potenciální: prokazatelné (jde o měřitelnou neefektivitu, ne o hypotézu).
- Bezpečné doporučení: posouvat okno indexy (bez alokace) nebo počítat parity inkrementálně; chování validátoru se nemění, pouze vstup do něj.
- Regresní test: stejný bitový vstup → identický výstup před/po; test výkonu na syntetickém vstupu s jedním dlouhým během jedniček.

**F2 — \`push(...validCandidates)\` se spread operátorem (odpovídá DeepSeek B2)**
- Řádek 48.
- Co se děje: počet validních kandidátů v jednom běhu není nijak shora omezen dřív, než dojde na \`push\`; omezuje se jen kumulativní součet přes \`throw\`, ale ten test proběhne *po* naplnění \`runCandidates\`, takže jediný běh teoreticky může obsahovat desítky tisíc prvků, které se pak najednou "rozbalí" jako argumenty \`push\`.
- Proč je to problém: u JS enginů se spread do volání funkce s velmi vysokým počtem argumentů může srazit s limitem velikosti zásobníku volání ("Maximum call stack size exceeded") – tedy pád na degenerovaném/poškozeném vstupu (např. periodický signál generující skoro samé validní okna), ne na běžném vstupu.
- Závažnost: P1 (dostupnost/stabilita). Jistota: střední — mechanismus je reálný, přesný práh se liší engine od enginu, neměřil jsem konkrétní limit.
- Prokazatelné/potenciální: potenciální, dokud se neověří na konkrétním enginu/velikosti vstupu.
- Bezpečné doporučení: iterovat \`for...of\` a \`results.push(item)\` po jednom, nebo slučovat po dávkách; zachovat kontrolu stropu 100 000 *před* přidáním, ne po.
- Regresní test: syntetický bitový vstup navržený tak, aby jeden běh produkoval blízko stropu kandidátů, ověřit, že nedojde k výjimce přetečení zásobníku.

**F3 — chybějící horní mez na délku jednoho běhu/počet iterací vnitřní smyčky**
- Řádky 34–46.
- Co se děje: při vstupu blízkém \`EM410X_MAX_SCAN_BITS\` (6 400 000) tvořeném jedním dlouhým během jedniček běží vnitřní smyčka ~6,4M-krát, každá iterace s \`slice\` (viz F1) a voláním validátoru.
- Proč je to problém: čas i paměť rostou kvadraticky vzhledem k efektivní práci (viz F1), což u legitimního, ale nešťastně tvarovaného vstupu (šum, chybná demodulace) může vést k dlouhému zablokování UI/threadu.
- Závažnost: P2. Jistota: střední (závisí na reálném prostředí spuštění, nenaměřeno).
- Doporučení: časový/krokový limit nebo early-exit heuristika pro extrémně dlouhé běhy jedniček, + F1 fix sníží i tohle.
- Regresní test: benchmark s plným 6,4M vstupem samých jedniček — měřit čas a paměť (nenaměřeno mnou, pouze navrhuji scénář).

## B. em410xFrameValidator.ts

Bez potvrzených chyb. Validace vstupu (přesná délka 64, hodnoty 0/1) je kompletní, funkce je čistá/deterministická, bez vedlejších účinků a bez neomezených alokací.

**Otázka (nelze rozhodnout jen ze zdroje):** PSK-varianta aplikuje výjimku liché parity jen pro řádky 0 a 1 (\`row < 2\`). Nemám k dispozici EM4100/4102 datasheet, abych nezávisle ověřil, že přesně tyto dva řádky a přesně tato výjimka odpovídají reálné PSK variantě. Doporučuji ověřit proti primárnímu zdroji/datasheetu, ne proti tomuto kódu.

## C. em410xIdentifierDecoder.ts

**F4 — opakovaná validace rámce (odpovídá DeepSeek B5)**
- Řádek 26: \`decodeEm410xIdentifier\` vždy znovu volá \`validateEm410xFrame\`, i když volající (typicky \`scanEm410xFrames\`) už validaci provedl a výsledek má k dispozici.
- Proč je to problém: zdvojená práce při typickém použití "naskenuj → pro validní kandidáty dekóduj". Není to chyba korektnosti, jen zbytečná redundance.
- Závažnost: P3. Jistota: vysoká.
- Doporučení: přetížení/parametr umožňující předat už hotovou validaci (\`Em410xFrameValidation\`) místo přepočtu — při zachování current chování jako výchozího.
- Regresní test: dekódování se stejným rámcem s předanou i nepředanou validací musí dát identický výsledek.

Jinak: explicitní opt-in \`revealIdentifier: true\` a tvrdé odmítnutí nevalidních rámců (řádek 27) jsou správně navržené bezpečnostní pojistky proti náhodnému odhalení identifikátoru.

## D. felicaFrameDecoder.ts

**F5 — opakované vyhledávání profilu (odpovídá DeepSeek B6)**
- Řádky 37–40: \`resolveProtocolProfile('felica','1.0.0')\` a hledání CRC profilu probíhá při *každém* volání \`decodeFelicaFrame\`, tedy i při \`decodeFelicaPollingResponse\`, která \`decodeFelicaFrame\` volá uvnitř.
- Proč je to problém: \`PROTOCOL_PROFILES.find(...)\` je lineární prohledání statického, zmrazeného pole — výsledek pro pevnou dvojici (\`'felica'\`,\`'1.0.0'\`) je vždy stejný, takže se zbytečně opakuje při každém dekódování rámce.
- Závažnost: P3 (výkon, ne korektnost). Jistota: vysoká.
- Doporučení: memoizovat lookup na úrovni modulu (jednorázově při načtení), nebo cache klíčovanou dvojicí id+verze. Veřejné rozhraní se nemění.
- Regresní test: opakované volání se stejným profilem musí vrátit bitově identický objekt/hodnoty jako dnes.

Validace vstupu (sync bajty, LEN vs. délka, rozsah bajtů 0–255) je v pořádku, žádnou chybu korektnosti jsem nenašel.

## E. iso14443AtsDecoder.ts

**F6 — nedostatečná kontrola hranic při čtení volitelných interface bajtů (odpovídá a upřesňuje DeepSeek B8)**
- Soubor/funkce: \`decodeIso14443Ats\`, funkce \`take\` (řádek 75) a kontrola na řádku 79.
- Co se skutečně děje: \`take()\` čte \`bytes[offset++]\` bez ohledu na to, zda \`offset < bytes.length\`. Kontrola \`if (offset > tl) throw\` proběhne *až po* všech třech voláních \`take()\`. Pokud T0 tvrdí přítomnost TA/TB/TC bajtů, ale skutečný payload je kratší (poškozený/zfalšovaný ATS), \`bytes[offset]\` vrátí \`undefined\`. Díky bitovým operacím (\`&\`, \`>>>\`) se \`undefined\` tiše převede přes \`ToInt32\`/\`ToUint32\` na \`0\`, takže výsledná pole (\`ta1\`, \`ta1ReservedBitSet\`, \`ta1Effective\`, \`ta1DsCapability\`, …) dostanou zdánlivě platné, ale fakticky vymyšlené hodnoty — žádná výjimka, žádný záznam v \`issues\`.
- Proč je to problém: deklarovaný typ (\`number | null\`) je porušen (skutečná hodnota je \`undefined\`, ne \`null\` ani platné číslo); navíc \`JSON.stringify\` vlastnosti s hodnotou \`undefined\` tiše **vynechá**, takže se poškození dat ztratí při serializaci místo aby bylo viditelné. To je přímo oblast "integrita evidence" a "chybové stavy", na kterou ses ptal.
- Závažnost: **P1**. Jistota: vysoká (ověřeno krokováním logiky, ne jen převzato od DeepSeek).
- Prokazatelné/potenciální: prokazatelné ze zdroje; k demonstraci stačí syntetický ATS s nastaveným TA/TB/TC bitem a payloadem kratším, než T0 slibuje.
- Bezpečné doporučení: kontrolu \`offset > tl\` (resp. \`offset > bytes.length\`) provádět *před každým čtením v \`take\`*, a při nedostatku bajtů vyhodit \`Error\` nebo nastavit explicitní \`issues\`-záznam — nikdy nenechat \`undefined\` proniknout do výstupní struktury.
- Regresní test: ATS s \`T0\` nastaveným na přítomnost všech tří interface bajtů (TA/TB/TC), ale s payloadem o 1–3 bajty kratším → očekávej vyhozenou výjimku nebo explicitní issue, ne tichý \`undefined\` ve výstupu.

Zbytek souboru (kompatibility handling pro FSCI 13–15, FWI 15, SFGI 15, TC(1) RFU bity) odpovídá popisu v komentářích a je interně konzistentní; neověřoval jsem to proti textu normy ISO/IEC 14443-4:2018 samotné, takže formální soulad s normou beru jako nerozhodnutelné jen ze zdroje kódu.

## Souhrn porovnání s DeepSeek

| ID | DeepSeek tvrzení | Můj závěr | Poznámka |
|---|---|---|---|
| B1 | opakované alokace přes slice v scanneru | **potvrzeno** | F1, P2 |
| B2 | spread operátor při přidávání výsledků | **potvrzeno** | F2, P1, jistota střední (mechanismus reálný, přesný práh nenaměřen) |
| B5 | opakovaná validace v identifier decoderu | **potvrzeno** | F4, P3 |
| B6 | opakované vyhledávání profilu ve FeliCa dekodéru | **potvrzeno** | F5, P3 |
| B8 | přesnost kontroly TL v ATS dekodéru | **potvrzeno a upřesněno** | F6 — skutečný mechanismus je pozdní kontrola \`offset > tl\` plus tiché promítnutí \`undefined\` do výsledku, ne jen samotná nepřesnost TL testu |

Žádný z pěti nálezů jsem nepřebíral automaticky — u každého jsem dohledal konkrétní řádek a ověřil mechanismus ve zdrojovém kódu.

## Prioritizovaný plán a otevřené otázky

- **P1:** F2 (push/spread stabilita), F6 (ATS bounds/undefined leak) — doporučuji opravit první.
- **P2:** F1, F3 (výkon/škálování scanneru).
- **P3:** F4, F5 (drobné redundance, bez vlivu na korektnost).
- **Nejasnosti vyžadující externí zdroj:** PSK-varianta EM410x (viz sekce B) a plný soulad ATS dekodéru s textem ISO/IEC 14443-4:2018 — obojí nelze rozhodnout jen ze zdrojového kódu.
- Žádné benchmarky jsem nespouštěl — časy/paměť uvedené jako "P2/P1 kvůli výkonu" jsou odvozené z algoritmické složitosti, ne naměřené. Pokud chceš, můžu navrhnout konkrétní skript pro reprodukovatelné měření na tvém HW.