# RFID C# research core — AI proposals, audits and implementation plan

> Archived from the complete user-provided chat transcript `udelej v jednom kroku Další konkrét.txt` (3,707 lines; 2026-12-26). This is a review archive, not a production patch. Source code is preserved only where it supports offline analysis, data integrity, evidence handling, or synthetic testing. No code in this document is claimed to compile or pass tests unless explicitly stated.

## 1. Provenance and status

- Baseline C# repository and commit cited in the transcript: `sirvan0010-alt/proxmark`, `15f8ef07aa90f8b612373632a2011356aca78065`.
- The transcript attributes the large six-module audit to **Google AI (Gemini)**; Qwen supplied a separate Patch Set A proposal and later review material.
- Qwen's verbatim proposal, the later corrected Patch A draft, Gemini's audit findings, subsequent reviews, and the proposed master plan are kept as distinct sources/iterations below.
- The transcript explicitly states that no build, xUnit run, benchmark, or hardware test was performed on the proposed C# code. These are drafts, not verified patches.

## 2. Gemini audit — six original C# modules

Z připnutého commitu \`15f8ef07aa90f8b612373632a2011356aca78065\` repozitáře \`sirvan0010-alt/proxmark\` jsem přes GitHub API ověřil, že commit existuje (datován 2026-11-30), a načetl jsem přes raw.githubusercontent.com všechny níže uvedené soubory v celém rozsahu. Z připnutého commitu jsem skutečně načetl ==šest modulů a šest pomocných souborů==.\
\
\*\*Šest analyzovaných modulů\*\*\
\
\| Modul | Načtené řádky | Role |\
\|---|---:|---|\
\| [FuzzingStrategy.cs]\(https\://github.com/sirvan0010-alt/proxmark/blob/15f8ef07aa90f8b612373632a2011356aca78065/src/PM5Control.Core/WirelessSecurityLab/Rfid/FuzzingStrategy.cs) | 1–17 | \`[Flags]\` enum strategií |\
\| [UidGenerator.cs]\(https\://github.com/sirvan0010-alt/proxmark/blob/15f8ef07aa90f8b612373632a2011356aca78065/src/PM5Control.Core/WirelessSecurityLab/Rfid/UidGenerator.cs) | 1–161 | generování kandidátních UID |\
\| [UidPatternAnalyzer.cs]\(https\://github.com/sirvan0010-alt/proxmark/blob/15f8ef07aa90f8b612373632a2011356aca78065/src/PM5Control.Core/WirelessSecurityLab/Rfid/UidPatternAnalyzer.cs) | 1–126 | prefix, entropie, sekvence, checksum |\
\| [ChecksumAnalyzer.cs]\(https\://github.com/sirvan0010-alt/proxmark/blob/15f8ef07aa90f8b612373632a2011356aca78065/src/PM5Control.Core/WirelessSecurityLab/Rfid/ChecksumAnalyzer.cs) | 1–49 | detekce a výpočet XOR/LRC |\
\| [ManufacturerPrefixAnalyzer.cs]\(https\://github.com/sirvan0010-alt/proxmark/blob/15f8ef07aa90f8b612373632a2011356aca78065/src/PM5Control.Core/WirelessSecurityLab/Rfid/ManufacturerPrefixAnalyzer.cs) | 1–44 | mapování prefixu a generování s prefixem |\
\| [CandidateScorer.cs]\(https\://github.com/sirvan0010-alt/proxmark/blob/15f8ef07aa90f8b612373632a2011356aca78065/src/PM5Control.Core/WirelessSecurityLab/Rfid/CandidateScorer.cs) | 1–54 | skórování kandidátů vůči \`PatternReport\` |\
\
\*\*Pomocné soubory, které jsem rovněž načetl\*\*\
\
\- [UidCandidate.cs]\(https\://github.com/sirvan0010-alt/proxmark/blob/15f8ef07aa90f8b612373632a2011356aca78065/src/PM5Control.Core/WirelessSecurityLab/Rfid/UidCandidate.cs) (1–37)\
\- [PatternReport.cs]\(https\://github.com/sirvan0010-alt/proxmark/blob/15f8ef07aa90f8b612373632a2011356aca78065/src/PM5Control.Core/WirelessSecurityLab/Rfid/PatternReport.cs) (1–24)\
\- [EvidenceLog.cs]\(https\://github.com/sirvan0010-alt/proxmark/blob/15f8ef07aa90f8b612373632a2011356aca78065/src/PM5Control.Core/WirelessSecurityLab/Rfid/EvidenceLog.cs) (1–78)\
\- [README.md modulu Rfid]\(https\://github.com/sirvan0010-alt/proxmark/blob/15f8ef07aa90f8b612373632a2011356aca78065/src/PM5Control.Core/WirelessSecurityLab/Rfid/README.md)\
\- [WirelessSecurityLabTests.cs]\(https\://github.com/sirvan0010-alt/proxmark/blob/15f8ef07aa90f8b612373632a2011356aca78065/tests/PM5Control.Core.Tests/WirelessSecurityLabTests.cs) (1–50)\
\- [WirelessSecurityLabPolicy.cs]\(https\://github.com/sirvan0010-alt/proxmark/blob/15f8ef07aa90f8b612373632a2011356aca78065/src/PM5Control.Core/Bwm/WirelessSecurityLabPolicy.cs) (1–30)\
\- \`PM5Control.Core.csproj\` a \`PM5Control.Core.Tests.csproj\` (cíl \`net10.0\`, nullable povoleno)\
\
Načtený testovací soubor \`WirelessSecurityLabTests.cs\` obsahuje pouze tři testy pro \`RogueApAnalyzer\`; žádný z šesti RFID modulů v něm testován není. Samotné šestimodulové jádro neobsahuje žádné volání hardwaru ani transportu, takže níže uvedené nálezy jsou nálezy algoritmické logiky, nikoli integrační vrstvy. Volající kód mimo načtené soubory jsem nezkoumal.\
\
\*\*Druhý repozitář:\*\* ==Druhý repozitář nebyl dodán==. V zadání je jediný odkaz na \`sirvan0010-alt/proxmark\` a žádný druhý repozitář ani jeho připnutý commit. Prošel jsem veřejné repozitáře účtu; \`ProxmarkStudio\` je Vue/Tauri aplikace bez těchto souborů, \`https-github.com-RfidResearchGroup-proxmark3\` je prázdný a ostatní repozitáře odpovídající RFID implementaci neobsahují. Srovnání s druhým repozitářem proto neprovádím a nic za ně nedoplňuji.\
\
\---\
\
\## 2. Samostatná analýza šesti modulů\
\
\### 2.1 FuzzingStrategy.cs\
\
\*\*A. Funkční analýza.\*\* Jde pouze o \`[Flags]\` enum se šesti hodnotami (\`BitFlip\` až \`ManufacturerPrefix\`) a složenou hodnotou \`All\`. Implementace odpovídá záměru. Neznámé bity (např. \`(FuzzingStrategy)999\`) se tiše ignorují.\
\
\*\*B. Výkon.\*\* O(1), bez alokací. \`HasFlag\` v \`UidGenerator\` lze nahradit bitovým testem \`(strategies & flag) != 0\`, jde však jen o drobnost.\
\
\*\*C. Kvalita.\*\* Úspěšnost = přesná shoda sady příznaků. Riziko je pouze v tom, že hodnoty strategií jsou svázány s pořadím větví v \`UidGenerator\` a s řetězci \`Source\` (\`"BitFlip"\`, \`"Nibble"\`, …), které jsou v generátoru jako volné literály.\
\
\*\*D. Robustnost.\*\* Deterministický, bez alokací, bez hraničních problémů. Chybí validace neznámých bitů, což je ale u \`[Flags]\` běžné chování.\
\
\*\*E. Architektura.\*\* Vhodné ponechat jako samostatný enum. Doporučuji jeden centrální mapovací bod příznak → název zdroje, aby nevznikaly nesynchronní řetězce.\
\
\---\
\
\### 2.2 UidGenerator.cs\
\
\*\*A. Funkční analýza.\*\*\
\
\- \`GenerateCandidates\` (řádky 14–43) skládá výsledky zvolených strategií do \`HashSet\<UidCandidate>\` s porovnáváním podle bajtů UID a nakonec vrací \`results.Take(maxCandidates)\`.\
\- \`GenerateBitFlips\` (45–56) korektně vytváří všechny jednobitové mutace.\
\- \`GenerateNibbleMutations\` (58–73) vytváří pro každý bajt 16 variant horní nibble a 16 variant dolní nibble. \*\*Zdrojový problém:\*\* pro každý bajt vzniká dvakrát původní UID (jednou při zachování původní horní nibble, jednou při zachování původní dolní nibble), tedy 2L zbytečných duplicitních objektů. \`HashSet\` je sice odstraní, ale až po alokaci.\
\- \`TryAddOffset\` (86–96) je pro kladné i záporné offsety matematicky správně, včetně šíření přenosu. Při podeflow/přetečení UID kandidáta zahodí (\`return carry == 0\`). Je to rozumné chování, ale není nikde zdokumentované; radius je pevně 10.\
\- \`GeneratePatternBased\` (98–114) má \*\*prokázanou chybu hranice cyklu\*\* na řádku 108: \`start <= 255 - uid.Length\`. Poslední platné okno délky L začíná na \`256 - L\`, tedy například pro L = 4 se vynechá poslední sekvence \`FC FD FE FF\`; pro L = 1 se nevygeneruje hodnota \`FF\`. Správně má být \`start <= 256 - uid.Length\`.\
\- \`GenerateChecksumBrute\` (116–127) neměří žádný checksum – jen nahrazuje poslední bajt všemi 256 hodnotami. Název je tedy zavádějící, i když chování může být zamýšlené jako „vyčerpání posledního bajtu“.\
\- \`GenerateManufacturerPrefix\` (129–159) se chová rozdílně podle délky: pro délku 1–3 vyčerpá všechny možné zbytky (pro L = 3 tedy 65 536 kandidátů), pro délku ≥ 4 vygeneruje jen 100 \*\*náhodných\*\* kandidátů přes \`RandomNumberGenerator.Fill\` (řádky 150–157). Tím je \*\*prokázaně porušena reprodukovatelnost\*\* pro běžné 4bajtové a delší UID. Navíc se náhodní kandidáti mohou opakovat.\
\- Při kombinaci \`NibbleByteMutation\` a dalších strategií se původní UID objeví ve výstupu jako kandidát se zdrojem \`"Nibble"\`, i když uživatel žádal jen mutace. Při deduplikaci platí „první vložený vyhrává“, takže výsledný \`Source\` závisí na pořadí strategií a na tom, která strategie UID vygenerovala první.\
\- \`maxCandidates\` se neuplatňuje na objem práce, pouze na výstup. To je \*\*prokázaný výkonnostní problém\*\*: například pro 4bajtové UID a všechny strategie se nejprve vygeneruje a do \`HashSet\` vloží přibližně 66 000 kandidátů (z toho 65 536 z prefixové strategie), a teprve potom se vybere prvních 1000. Záporné nebo nulové \`maxCandidates\` vrátí prázdný výsledek bez chyby.\
\
\*\*B. Výkonnost.\*\* Pro UID délky L a všechny strategie:\
\
\| Strategie | Počet generovaných objektů | Časová a alokační poznámka |\
\|---|---:|---|\
\| BitFlip | 8L | každý kandidát kopíruje pole délky L → O(8L²) bajtů |\
\| NibbleByteMutation | 32L | O(32L²) bajtů, z toho 2L duplicit |\
\| IncrementalDecremental | 20 | klonování O(L) na kandidáta |\
\| PatternBased | 2 + (257−L) pro L≤4, jinak 2 | malé |\
\| ChecksumBrute | 256 | O(256L) |\
\| ManufacturerPrefix | 1/256/65 536 pro L=1/2/3, jinak 100 | u L=3 dominantní |\
\
Pro standardní 4bajtové UID je teoretický počet vygenerovaných kandidátů při všech strategiích přibližně 66 226, přičemž výchozí \`maxCandidates\` je 1000. Paměťová náročnost je dána všemi unikátními kandidáty v \`HashSet\` před \`Take\`, tedy výrazně vyšší než u výstupu. Pro extrémní délku UID (např. desítky tisíc bajtů) roste spotřeba kvadraticky kvůli klonování celého pole pro každou bitovou a nibble mutaci.\
\
\*\*C. Kvalita výsledků.\*\* Vhodné metriky: počet vygenerovaných kandidátů podle strategie, počet unikátních UID, počet duplicit, pokrytí očekávaných množin (všechny jednobitové mutace, všech 256 hodnot posledního bajtu, všechny sekvence pro L ≤ 4) a stabilita výstupu při opakování. Falešně pozitivní výsledek zde znamená kandidáta, který vůbec neodpovídá zvolené strategii (např. chybějící sekvence nebo náhodný kandidát u deterministické strategie).\
\
\*\*D. Robustnost.\*\* Null \`baseUid\` je ošetřen výjimkou, prázdné pole vrací prázdný výsledek. Chybí validace \`maxCandidates\` a neznámých příznaků. Hlavní rizika jsou nedeterminismus u délky ≥ 4, kvadratická alokace u extrémních délek a chybějící poslední sekvence. Opakované vstupy jsou deduplikovány, ale až po vzniku duplicitních objektů.\
\
\*\*E. Architektura.\*\* Generátor je jeden soubor s šesti privátními metodami a pevným pořadím strategií. Pro budoucí rozšíření by prospělo oddělit strategii od orchestrační smyčky, zavést jednotný rozpočet (\`maxCandidates\`) a společný zdrojový odkaz na název strategie.\
\
\---\
\
\### 2.3 UidPatternAnalyzer.cs\
\
\*\*A. Funkční analýza.\*\*\
\
\- \`Analyze\` (9–40) převede vstup na seznam, pro prázdný vstup vrátí výchozí \`PatternReport\`, jinak počítá prefix, entropii, sekvenci a checksum.\
\- \`PrefixConfidence\` (20–27) je \*\*logicky prázdná hodnota\*\*: \`CommonPrefix\` pochází z \`FindCommonPrefix\`, která ho definuje jako prefix společný všem UID. Výsledná podmínka \`matching / list.Count\` tedy vždy vyjde 1,0, pokud prefix existuje. Nejde o míru spolehlivosti, ale o tautologii. Navíc pro jediné UID nebo samé duplicity vrátí celé UID jako prefix.\
\- \`FindCommonPrefix\` (42–57) je jinak korektní a při prázdném prvním UID vrací \`null\`.\
\- \`CalculateByteEntropy\` (59–78) počítá Shannonovu entropii zvlášť pro každou pozici do minimální délky UID. Vzorec je správný, ale pro každou pozici alokuje \`List\<byte>\`, \`GroupBy\` a \`ToDictionary\`.\
\- \`DetectSequential\` (80–98) převádí prvních nejvýše 8 bajtů na \`long\`, setřídí hodnoty a hledá konstantní rozdíl. \*\*Prokázané problémy:\*\*\
&#x20; \- při dvou různých vzorcích je výsledek vždy \`true\`, protože cyklus pro ověření rozdílu vůbec neproběhne;\
&#x20; \- duplicitní hodnoty výsledek rozbijí (např. \`[0,0,1,2]\` dá rozdíl 0 a vrátí \`false\`);\
&#x20; \- UID delší než 8 bajtů se posuzují jen podle prvních 8 bajtů;\
&#x20; \- u 8bajtových UID se znaménkovým \`long\` může dojít k chybnému setřídění nebo přetečení rozdílu;\
&#x20; \- detekuje se jakýkoli konstantní krok, nejen krok ±1.\
\- \`DetectChecksum\` (100–124) ověřuje pouze XOR a LRC posledního bajtu na všech UID současně. Pořadí priorit je XOR před LRC, takže UID splňující obě varianty (například dvoubajtové \`00 00\` nebo \`80 80\`) se vždy označí jako \`Xor\`, i když může jít o \`Lrc\`. Pro jediný vzorek vrací \`None\`, přestože \`ChecksumAnalyzer.DetectChecksumType\` by jej vyhodnotil. \`Bcc\` a \`Crc\` se nikdy nedetekují.\
\- \`ChecksumPosition\` (36–38) přetypovává \`list[0].Length - 1\` na \`byte\`; pro UID delší než 256 bajtů hodnota přeteče (např. délka 257 vrátí pozici 0).\
\
\*\*B. Výkonnost.\*\* Čas O(n·L) pro entropii, prefix a checksum, O(n log n) pro sekvenci. Paměť mimo vstup je O(L) pro report, ale entropie vytváří velké množství krátkodobých alokací úměrných n·L. Vhodná optimalizace je jedno průchodové histogramové počítání (256 přihrádek na pozici nebo sdílený buffer) a včasné ukončení kontroly checksumů.\
\
\*\*C. Kvalita výsledků.\*\* Úspěšnost je třeba měřit na syntetických scénářích s očekávaným výstupem: společný prefix, konstantní pozice, skutečná aritmetická posloupnost včetně duplicit, náhodné vzorky bez vzoru, jednoznačný a nejednoznačný checksum, různé délky UID. Falešně pozitivní výsledky lze odhalit na náhodných datasetech více velikostí; u sekvencí je třeba zohlednit, že dvouprvkový vzorek nestačí.\
\
\*\*D. Robustnost.\*\* \`knownUids == null\` vrací prázdný report, což je bezpečné. Pokud však seznam obsahuje \`null\` prvek, dojde k \`NullReferenceException\`. Prázdné nebo nestejně dlouhé UID jsou částečně ošetřeny (minimální délka, podmínka stejné délky u checksumu), ale například \`ChecksumPosition\` u extrémní délky přetéká. Algoritmus je deterministický.\
\
\*\*E. Architektura.\*\* Analyzátor by měl být hlavním vlastníkem detekční logiky a měl by používat společné matematické jádro s \`ChecksumAnalyzer\`. \`PatternReport\` je vhodné obohatit o počet vzorků, minimální délku a případnou nejistotu detekce.\
\
\---\
\
\### 2.4 ChecksumAnalyzer.cs\
\
\*\*A. Funkční analýza.\*\* \`DetectChecksumType\` (8–21) nejprve počítá XOR všech bajtů kromě posledního a porovná jej s posledním bajtem; poté počítá součet a porovná \`(byte)(-sum)\` s posledním bajtem. Obě matematické definice jsou správné. \`RecalculateChecksum\` (23–47) správně sestaví výsledek délky vstup + 1 a kopíruje data. Pro \`None\`, \`Bcc\` a \`Crc\` vrací \`null\`.\
\
\*\*Prokázané problémy:\*\* stejná nejednoznačnost XOR/LRC jako v \`UidPatternAnalyzer\`; pořadí priorit je pevné a výsledek nenese informaci, že jsou splněny obě varianty. Metoda \`DetectChecksumType\` vyžaduje délku alespoň 2, což je u samotného UID rozumné, ale je v rozporu s chováním \`UidPatternAnalyzer\` pro jediný vzorek.\
\
\*\*B. Výkonnost.\*\* O(L) čas, O(1) paměť. Detekce prochází data dvakrát (zvlášť XOR a součet); lze je spočítat v jednom průchodu. \`RecalculateChecksum\` je O(L) s jednou alokací výstupu. Při extrémní délce může \`int sum\` přetéct, ale protože projekt nemá zapnuté kontrolované přetečení, nízký bajt výsledku zůstává správný modulo 256; přesto je vhodné použít \`unchecked\` nebo akumulovat rovnou modulo 256.\
\
\*\*C. Kvalita.\*\* Měřit přesnost klasifikace na jednoznačných, nejednoznačných a negativních vzorcích a ověřit, že rekonstrukce přes \`RecalculateChecksum\` dává zpět původní UID.\
\
\*\*D. Robustnost.\*\* \`null\`, prázdné pole a délka 1 jsou ošetřeny vrácením \`None\`/\`null\`. Deterministické. Hraniční je jen přetečení u velmi dlouhých vstupů.\
\
\*\*E. Architektura.\*\* Modul je vhodné zachovat, ale jeho výpočetní jádro sdílet s \`UidPatternAnalyzer\` a nabídnout rozšířený výsledek s příznakem nejednoznačnosti.\
\
\---\
\
\### 2.5 ManufacturerPrefixAnalyzer.cs\
\
\*\*A. Funkční analýza.\*\* \`DetectManufacturer\` (20–24) mapuje první bajt UID na název výrobce podle slovníku sedmi prefixů. \`GenerateWithPrefix\` (26–42) vytváří pole dané délky s pevným prvním bajtem a náhodně vyplněným zbytkem.\
\
\*\*Problémy a rizika:\*\*\
\
\- \`DetectManufacturer\` nekontroluje délku ani typ UID; jakékoli neprázdné bajtové pole s prvním bajtem ze slovníku označí za výrobce. Pro nestandardní nebo ne-UID vstupy může vzniknout falešně pozitivní identifikace.\
\- \`GenerateWithPrefix\` je pro délku > 1 \*\*nedeterministická\*\* (\`RandomNumberGenerator.Fill\`, řádek 37) a bez možnosti zadat seed. Opakované volání se stejnými parametry tedy nedá stejný výsledek.\
\- Duplicity nejsou odstraněny. Pro délku 2 a \`maxCount = 100\` jsou kolize pravidelné; pro \`maxCount > 256\` jsou duplicity zaručené.\
\- Pro délku 1 vzniká \`maxCount\` identických kopií stejného pole.\
\- Pro extrémní délku se alokuje pole délky \`length\` v každé iteraci; není žádný limit na \`length\`.\
\
\*\*B. Výkonnost.\*\* Čas O(maxCount · length), paměť O(maxCount · length) kvůli novému poli pro každý výsledek. Pole \`rest\` lze alokovat jednou mimo smyčku; \`full\` musí být nové. Pro délku 1 lze vrátit opakovaně stejný obsah, ale stále je třeba řešit, zda mají být kopie, nebo jediný prvek.\
\
\*\*C. Kvalita.\*\* Měřit počet unikátních výsledků, počet duplicit, pokrytí prvního bajtu a stabilitu opakovaného volání. Falešně pozitivní je výrobce určený z názvu prvního bajtu u vstupu, který ve skutečnosti UID není.\
\
\*\*D. Robustnost.\*\* \`null\` v \`DetectManufacturer\` je ošetřen; \`length < 1\` v generátoru vrací prázdnou sekvenci; záporné \`maxCount\` také. Chybí validace extrémní délky. Deterministická je pouze varianta s délkou 1.\
\
\*\*E. Architektura.\*\* Stejnou funkcionalitu „zachovat prefix a vygenerovat zbytek“ obsahuje i \`UidGenerator.GenerateManufacturerPrefix\`, ale s jinou strategií (vyčerpání vs. náhoda). Je vhodné jednu logiku odstranit nebo parametrizovat režim a seed.\
\
\---\
\
\### 2.6 CandidateScorer.cs\
\
\*\*A. Funkční analýza.\*\* \`ScoreCandidates\` (11–52) pro každý kandidát spočítá tři složky: podíl shody s \`CommonPrefix\` (max 0,4), bonus za nižší entropii kandidáta než průměrnou entropii reportu (max 0,3) a bonus 0,3 za shodu detekovaného checksumu. Skóre ořízne na [0,1], zaokrouhlí na 3 desetinná místa a výsledek seřadí sestupně. Číselně je maximum přesně 1,0.\
\
\*\*Problémy:\*\*\
\
\- Průměrná entropie reportu se počítá \*\*uvnitř smyčky pro každého kandidáta\*\* (řádek 31), přestože je pro všechny kandidáty stejná. To je zbytečná práce O(počet kandidátů · počet pozic).\
\- Prázdný kandidát (\`Uid.Length == 0\`) získá při neprázdné entropii reportu plných 0,3 bodu za entropii, protože jeho entropie je 0 a podmínka \`0 < avgEntropy\` platí. Prázdný kandidát tak může porazit relevantnější kandidáty.\
\- Srovnává se vnitřní entropie bajtů jednoho kandidáta s průměrnou \*\*poziční\*\* entropií celé známé množiny. To jsou dvě různé veličiny: poziční entropie říká, jak moc se daná pozice mění mezi vzorky, kdežto vnitřní entropie kandidáta říká, jak rozmanité jsou bajty uvnitř jednoho UID. Zvýhodnění „málo rozmanitých“ kandidátů proto není statisticky odůvodněné a může být zdrojem falešně vysokých skóre.\
\- Při nejednoznačném XOR/LRC vrátí \`DetectChecksumType\` vždy \`Xor\`; kandidát, který splňuje \`Lrc\`, pak nemusí dostat bod, i když report správně detekoval \`Lrc\`.\
\- Metoda mění vlastnost \`Score\` na vstupních objektech. Volající, který stejný seznam použije vícekrát nebo paralelně, pozoruje vedlejší účinek.\
\- Kandidát nebo \`Uid\` s hodnotou \`null\` způsobí \`NullReferenceException\`; \`PatternReport\` s \`ByteEntropy == null\` rovněž.\
\
\*\*B. Výkonnost.\*\* O(C·L + C log C) čas a O(C) paměť pro výstupní seznam. Uvnitř smyčky vzniká pro každého kandidáta \`GroupBy\` a \`ToDictionary\`. Po předpočítání průměrné entropie a nahrazení LINQ histogramem lze výrazně snížit počet alokací.\
\
\*\*C. Kvalita.\*\* Vhodné metriky jsou Precision@k a Spearmanova korelace mezi skóre a synteticky definovanou relevancí, dále podíl prázdných nebo duplicitních kandidátů ve výsledku a stabilita pořadí. Je třeba ověřit, že prázdný kandidát nedostává body a že změna vah nemění pořadí tam, kde mají být shody.\
\
\*\*D. Robustnost.\*\* Null kontrola na úrovni kolekce a reportu je přítomna, kontrola prvků chybí. Determinismus je zachován pro stejné pořadí vstupu; řazení je stabilní. Opakované skórování stejných objektů přepíše předchozí skóre, což je deterministické, ale může být nečekané.\
\
\*\*E. Architektura.\*\* \`CandidateScorer\` je jediný modul, který přímo vytvářet \`ChecksumAnalyzer\` v konstruktoru; pro testování by bylo vhodné závislost injektovat nebo použít statické bezstavové jádro. Váhy 0,4 / 0,3 / 0,3 je vhodné vytáhnout do konfigurace.\
\
\---\
\
\## 3. Společná analýza všech šesti souborů\
\
\*\*Překrývání funkcionality\*\*\
\
1\. \*\*Checksum logika je implementována dvakrát\*\* – v \`UidPatternAnalyzer.DetectChecksum\` (100–124) a v \`ChecksumAnalyzer.DetectChecksumType\` (8–21). Obě verze se liší požadavkem na počet vzorků a návratovým typem, ale matematicky jde o stejný XOR/LRC výpočet. Hrozí jejich rozejití se.\
2\. \*\*Generování s výrobním prefixem je implementováno dvakrát\*\* – \`UidGenerator.GenerateManufacturerPrefix\` (129–159) a \`ManufacturerPrefixAnalyzer.GenerateWithPrefix\` (26–42). Liší se determinismem, vyčerpáním prostoru i duplicitami.\
3\. \*\*Prefixová mapa\*\* je pouze v \`ManufacturerPrefixAnalyzer\`; \`UidGenerator\` používá jen první bajt bez znalosti mapy.\
\
\*\*Nekonzistentní validace\*\*\
\
\| Modul | Null vstup | Prázdný vstup | Neplatný parametr |\
\|---|---|---|---|\
\| \`UidGenerator\` | výjimka | prázdný výsledek | \`maxCandidates\` bez validace |\
\| \`UidPatternAnalyzer\` | prázdný report | prázdný report | \`null\` prvek způsobí výjimku |\
\| \`ChecksumAnalyzer\` | \`None\` / \`null\` | \`None\` / \`null\` | délka 1 v rekonstrukci vrací \`null\` |\
\| \`ManufacturerPrefixAnalyzer\` | \`null\` | prázdná sekvence | délka a počet bez horní meze |\
\| \`CandidateScorer\` | výjimka | prázdný seznam | \`null\` kandidát způsobí výjimku |\
\
Sjednocení by mělo zavést jednotný způsob ošetření \`null\`, prázdných polí a neplatných parametrů a jednotnou politiku výjimek.\
\
\*\*Možnosti společného optimalizovaného jádra\*\*\
\
\- \`ChecksumMath\` – jedna bezalokační metoda nad \`ReadOnlySpan\<byte>\`, která vrátí příznaky \`Xor\`, \`Lrc\`, \`Ambiguous\` a vypočtenou hodnotu.\
\- \`UidEntropy\` – histogramové počítání entropie bez LINQ alokací.\
\- \`UidGenerationBudget\` – společný rozpočet, který zastaví generování ve chvíli, kdy počet unikátních kandidátů dosáhne \`maxCandidates\`.\
\- \`PrefixCatalog\` – jedna tabulka prefixů a jeden způsob generování zbytku s volitelným seedem.\
\- Rozšíření \`PatternReport\` o počet vzorků, minimální délku, příznak nejednoznačnosti checksumu a důvod detekce.\
\
\*\*Doporučení k rozdělení modulů:\*\* šest veřejných modulů lze ponechat, protože jejich rozhraní odpovídají doménovým pojmům a README. Nemá smysl je slučovat do jednoho velkého souboru. Doporučuji však zavést soukromé interní jádro pro checksum, entropii a prefixovou katalogizaci, které budou tyto moduly sdílet. Tím se odstraní duplicity a zachová se zpětná kompatibilita veřejných tříd.\
\
\---\
\
\## 4. Alternativní návrhy pro významné problémy\
\
\### 4.1 Příliš pozdní uplatnění \`maxCandidates\` v UidGeneratoru\
\
\| Varianta | Přínos | Náklady a rizika | Kompatibilita | Ověření |\
\|---|---|---|---|---|\
\| Minimální bezpečná oprava: po každém \`results.Add(c)\` zkontrolovat \`if (results.Count >= maxCandidates) yield break\` a generovat jen do naplnění rozpočtu | Pro 4bajtové UID se vynechá prakticky celá generace 65 536 prefixových kandidátů; výstup zůstane stejný | Malá úprava kódu; riziko pouze v pořadí, pokud by se změnila iterace \`HashSet\` | Zachová veřejné rozhraní i prvních \`maxCandidates\` výsledků | Test, že výstupní sekvence je pro malé hodnoty \`maxCandidates\` stejná jako před úpravou, a test krajních hodnot 0, 1, 1000 |\
\| Výkonnostní varianta: průběžný generátor s explicitním rozpočtem a předem známou kapacitou \`HashSet\` | Stabilní paměť O(maxCandidates·L), méně alokací | Větší zásah do struktury; nutnost zachovat pořadí strategií | Lze zachovat původní metodu jako obal | Stejné testy výstupu plus měření alokací a doby běhu |\
\| Zásadně odlišný přístup: indexované generování kandidáta podle pořadového čísla bez držení celé množiny | Paměť O(maxCandidates·L), možnost paralelizace a přesného omezení práce | Složitější mapování indexu na strategii; duplicity mezi strategiemi je stále třeba řešit | Vyžaduje nové rozhraní; původní metoda může zůstat jako kompatibilní obal | Test pokrytí prvních N indexů a srovnání množiny s původní implementací |\
\
\### 4.2 Chybějící poslední sekvence v GeneratePatternBased\
\
Minimální oprava je změna podmínky na \`start <= 256 - uid.Length\`. Přínosem je úplné pokrytí syntetických sekvencí, náklady jsou nulové. Riziko spočívá v tom, že se změní počet i obsah výstupu pro strategii \`PatternBased\`; jde však o opravu prokázané chyby. Ověřit je třeba poslední sekvenci pro délky 1 až 4 a porovnání s naivním referenčním generátorem.\
\
\### 4.3 Nedeterminismus generování prefixu\
\
Minimální oprava: přidat volitelný parametr seedu a použít deterministický generátor pseudonáhodných čísel; výchozí hodnota musí být pevná, aby se stejné volání opakovalo. Výkonnostní variantou je generátor bez vzorkování s opakováním (např. pevná permutace nebo čítačový režim), který zaručí unikátnost. Zásadně odlišný přístup je vracet místo „náhodných 100“ prvních 100 hodnot v deterministickém pořadí nebo používat reprodukovatelnou hashovací funkci s čítačem. Riziko všech tří variant je změna dosavadních náhodných výstupů; kompatibilita může být zachována přetížením metody bez seedu, které se bude chovat nově, a novou metodou se seedem. Ověření: stejný seed → stejný výstup, různý seed → různý výstup, žádné duplicity.\
\
\### 4.4 Sjednocení checksum jádra a řešení nejednoznačnosti\
\
Minimální oprava抽取 společný výpočet XOR a LRC do jedné funkce a zachovat původní pořadí priorit. Výkonnostní varianta počítá oba checksumy v jednom průchodu a vrací příznak \`Ambiguous\`. Zásadně odlišný přístup je vrátit místo jedné hodnoty \`ChecksumType\` výsledek s pravděpodobností nebo množinou kandidátních typů. Rizika: změna veřejného API u kandidátní množiny; původní metoda může zůstat jako obal. Testy musí zahrnovat \`00 00\`, \`80 80\`, delší UID splňující obě podmínky, jednoznačný XOR, jednoznačný LRC a negativní vzorky.\
\
\### 4.5 Zpřesnění analýzy sekvencí a prefixu\
\
Minimální oprava: minimální počet vzorků pro sekvenci zvýšit na 3, duplicity před analýzou odstranit nebo je explicitně zpracovat, pro UID delší než 8 bajtů použít celé pole a pro 8bajtové hodnoty \`ulong\`. \`PrefixConfidence\` nahradit smysluplnou metrikou, například podílem vzorků podporujících zvolený prefix nebo pravděpodobnostní mírou. Rizika: změna výsledků u dvouprvkových a duplicitních vstupů; testy musí obsahovat všechny tyto hraniční případy.\
\
\### 4.6 Oprava a optimalizace CandidateScoreru\
\
Minimální oprava: předpočítat průměrnou entropii mimo smyčku, ošetřit prázdné UID a \`null\` prvky. Výkonnostní varianta nahradit \`GroupBy\` histogramem a předpočítat délku prefixu. Zásadně odlišný přístup je oddělit skórování do pojmenovaných komponent s konfigurovatelnými vahami a dodat kalibraci na syntetických datech. Rizika: změna pořadí kandidátů; testy musí ověřit, že se pořadí změnilo jen u případů, které byly skutečně chybné.\
\
\---\
\
\## 5. Benchmarkovací plán\
\
Žádný benchmark nebyl spuštěn; ==žádný benchmark nebyl spuštěn==. Následující plán je návrh pro prostředí s .NET 10, protože projekt cílí na \`net10.0\`. Všechny vstupy mají být syntetické a generované pevným seedem.\
\
\*\*Společná pravidla měření\*\*\
\
\- Release build, zahřívací běh, více opakování, reportovat medián a 95. percentil.\
\- Čas měřit pomocí BenchmarkDotNet, případně \`Stopwatch\`; alokace pomocí \`GC.GetAllocatedBytesForCurrentThread\` nebo \`MemoryDiagnoser\`.\
\- Oddělit dobu vytvoření výsledku od doby jeho enumerace.\
\- Pro každý běh zaznamenat počet vytvořených výsledků, počet unikátních výsledků, počet duplicit, dobu, alokovanou paměť a hash výstupu.\
\- Stabilita: stejný vstup a seed spustit alespoň 10× a porovnat SHA-256 setříděného výstupu.\
\- Pokrytí: předem definovaná matice syntetických scénářů a podíl scénářů, kde výsledek obsahuje očekávané prvky.\
\
\*\*Benchmarky po modulech\*\*\
\
\| Modul | Vstupy | Měřené veličiny |\
\|---|---|---|\
\| \`UidGenerator\` | Délky UID 1, 2, 3, 4, 7, 10, 16 bajtů; každá strategie samostatně i všechny dohromady; \`maxCandidates\` 0, 10, 100, 1000, 10 000 | Doba, alokace, počet vygenerovaných a unikátních kandidátů, duplicity, pokrytí očekávaných množin, determinismus u strategií bez RNG |\
\| \`UidPatternAnalyzer\` | Počty vzorků 1, 2, 10, 100, 1000, 100 000; délky 1, 4, 7, 8, 10, 17, 257; konstantní prefix, náhodné hodnoty, duplicity, sekvence, jednoznačný a nejednoznačný checksum, smíšené délky | Doba, alokace, přesnost klasifikace, falešně pozitivní míra na náhodných datech, správnost \`ChecksumPosition\` |\
\| \`ChecksumAnalyzer\` | Délky 1 až 1 000 000 bajtů; XOR, LRC, nejednoznačné a negativní vzorky | Doba, alokace, správnost klasifikace, shoda s referenční implementací |\
\| \`ManufacturerPrefixAnalyzer\` | Délky 1, 2, 4, 7, 16, 1024; \`maxCount\` 0, 1, 100, 1000; známé a neznámé prefixy | Doba, alokace, počet unikátních výsledků, duplicity, citlivost na seed |\
\| \`CandidateScorer\` | 100, 1 000, 100 000 kandidátů; reporty s prefixem, bez prefixu, s entropií 0 a s různými checksumy | Doba, alokace, pořadí vybraných kandidátů, podíl prázdných a duplicitních výsledků, stabilita pořadí |\
\| \`FuzzingStrategy\` | Všechny kombinace příznaků a neznámé bity | Rychlá strukturální kontrola, že každý známý příznak odpovídá právě jedné strategii |\
\
\*\*Metriky úspěšnosti a falešně pozitivních výsledků\*\*\
\
\- Pro generátor: pokrytí = počet nalezených očekávaných UID / počet očekávaných UID; duplicity = celkový počet vygenerovaných − počet unikátních.\
\- Pro analyzátor: přesnost a úplnost jednotlivých detekcí na označených syntetických datasetech; falešně pozitivní míra = podíl čistě náhodných datasetů, na kterých byla detekce aktivována.\
\- Pro skórování: Precision@k vůči synteticky definované sadě „správných“ kandidátů a kontrola, že změna implementace nezmění pořadí u případů, které měly zůstat stejné.\
\- Aby nedošlo ke zkreslení benchmarků, je nutné pevně oddělit přípravu dat od měřeného úseku, používat stejné počáteční podmínky a neporovnávat výsledky získané různými seedovanými RNG.\
\
\---\
\
\## 6. Shrnutí nejdůležitějších nálezů\
\
1\. \*\*Prokázaná chyba:\*\* \`UidGenerator.GeneratePatternBased\` vynechává poslední sekvenci délky L ≤ 4 (řádek 108).\
2\. \*\*Prokázaný problém determinismu:\*\* generování prefixu pro UID délky ≥ 4 a \`ManufacturerPrefixAnalyzer.GenerateWithPrefix\` používají nedeterministické RNG.\
3\. \*\*Prokázaný výkonnostní problém:\*\* \`maxCandidates\` se aplikuje až po vygenerování všech kandidátů; u 4bajtového UID a všech strategií jde teoreticky o přibližně 66 000 objektů místo potřebných nejvýše 1000.\
4\. \*\*Prokázaná logická chyba:\*\* \`PrefixConfidence\` je vždy 1,0, pokud prefix existuje.\


## 3. Qwen Patch Set A — preserved proposal and review status

The first Qwen proposal appears in the source transcript at lines 13–366. Its immutable candidate/comparer proposal, sequence-analysis proposal, evidence snapshot proposal, and scorer optimization were reviewed in later iterations. The protocol-specific ISO14443-A BCC validation code from that first proposal is intentionally not reproduced here; see the omitted-material register in section 8.

### Qwen's initial proposal — A1 (`UidCandidate` and comparers)

#### 1. `UidCandidate.cs` (Oprava A1)
*Zachován jako `sealed record`. Defenzivní kopie v `init`. `UidSpan` pro efektivní interní porovnávání.︈ Dva oddělené comparery.︌*

```csharp
using System;
using System.Collections.Generic;

namespace PM5Control.Core.WirelessSecurityLab.Rfid
{
    public sealed record UidCandidate
    {
        private byte[] _uid = Array.Empty<byte>();

        // Veřejný getter vrací kopii pro bezpečnost.
        public byte[] Uid
        {
            get => (byte[])_uid.Clone();
            // Init setter provádí defenzivní kopii vstupu.
            init => _uid = value is null
                ? throw new ArgumentNullException(nameof(value))
                : (byte[])value.Clone();
        }

        // Interní, bezalokační přístup pro porovnávání uvnitř knihovny.
        internal ReadOnlySpan<byte> UidSpan => _uid;

        public string Protocol { get; init; } = "Unknown";
        public int BitLength => _uid.Length * 8;
        public string Hex => Convert.ToHexString(_uid);
        public string Source { get; init; } = "Generated";
        
        // Score není součástí identity, je měnitelné.
        public double Score { get; set; }
    }

    /// <summary>
    /// Porovnává kandidáty podle UID, protokolu a zdroje.
    /// Používat pro explicitní kontrolu identity záznamu.
    /// </summary>
    public sealed class UidEqualityComparer : IEqualityComparer<UidCandidate>
    {
        public bool Equals(UidCandidate? x, UidCandidate? y)
        {
            if (ReferenceEquals(x, y)) return true;
            if (x is null || y is null) return false;

            return x.UidSpan.SequenceEqual(y.UidSpan)
                && StringComparer.Ordinal.Equals(x.Protocol, y.Protocol)
                && StringComparer.Ordinal.Equals(x.Source, y.Source);
        }

        public int GetHashCode(UidCandidate obj)
        {
            ArgumentNullException.ThrowIfNull(obj);
            unchecked
            {
                int hash = 17;
                foreach (byte b in obj.UidSpan) hash = hash * 31 + b;
                hash = hash * 31 + (obj.Protocol is null ? 0 : StringComparer.Ordinal.GetHashCode(obj.Protocol));
                hash = hash * 31 + (obj.Source is null ? 0 : StringComparer.Ordinal.GetHashCode(obj.Source));
                return hash;
            }
        }
    }

    /// <summary>
    /// Porovnává kandidáty pouze podle bajtů UID.
    /// Používat v UidGenerator pro slučování strategií bez exploze počtu kandidátů.
    /// </summary>
    public sealed class UidBytesOnlyEqualityComparer : IEqualityComparer<UidCandidate>
    {
        public bool Equals(UidCandidate? x, UidCandidate? y)
        {
            if (ReferenceEquals(x, y)) return true;
            if (x is null || y is null) return false;
            return x.UidSpan.SequenceEqual(y.UidSpan);
        }

        public int GetHashCode(UidCandidate obj)
        {
            ArgumentNullException.ThrowIfNull(obj);
            unchecked
            {
                int hash = 17;
                foreach (byte b in obj.UidSpan) hash = hash * 31 + b;
                return hash;
            }
        }
    }
}
```
**Dopad na `UidGenerator`:** Je nutné explicitně zajistit,︃ aby `HashSet` v generátoru používal `new UidBytesOnlyEqualityComparer()`, aby se zachovalo původní chování slučování identických UID z různých strategií.︊

### Qwen's initial proposal — A2 (sequence correlation)

#### 2. `UidPatternAnalyzer.cs` (Oprava A2)
*Odstraněn `long` převod. Přidány ochrany proti null,⁠ prázdným polím a různým délkám.﻿ Výsledek interpretován jako korelace.‎*

```csharp
// Uvnitř UidPatternAnalyzer.cs

private static bool DetectSequential(List<byte[]> uids)
{
    if (uids is null || uids.Count < 3) return false;
    if (uids.Any(u => u is null)) return false;

    int expectedLength = uids[0].Length;
    if (expectedLength == 0) return false; // Prázdné UID nemá sekvenci
    if (uids.Any(u => u.Length != expectedLength)) return false;

    var uniqueUids = uids.Distinct(ByteArrayEqualityComparer.Instance).ToList();
    if (uniqueUids.Count < 3) return false;

    var sorted = uniqueUids.OrderBy(u => u, ByteArrayComparer.Instance).ToList();
    byte[] expectedDiff = SubtractBytes(sorted[1], sorted[0]);

    if (IsAllZeros(expectedDiff)) return false;

    for (int i = 2; i < sorted.Count; i++)
    {
        byte[] currentDiff = SubtractBytes(sorted[i], sorted[i - 1]);
        if (!currentDiff.AsSpan().SequenceEqual(expectedDiff)) return false;
    }

    return true; // Detekována korelace, ne důkaz sekvenčního číslování
}

private static byte[] SubtractBytes(byte[] a, byte[] b)
{
    if (a.Length != b.Length) throw new ArgumentException("Byte arrays must have equal lengths.");
    byte[] result = new byte[a.Length];
    int borrow = 0;

    for (int i = a.Length - 1; i >= 0; i--)
    {
        int diff = a[i] - b[i] - borrow;
        if (diff < 0) { diff += 256; borrow = 1; }
        else { borrow = 0; }
        result[i] = (byte)diff;
    }

    if (borrow != 0) throw new InvalidOperationException("Subtraction underflow: inputs were not ordered.");
    return result;
}

private static bool IsAllZeros(byte[] bytes) => bytes.All(b => b == 0);

private sealed class ByteArrayComparer : IComparer<byte[]>
{
    public static readonly ByteArrayComparer Instance = new();
    public int Compare(byte[]? x, byte[]? y)
    {
        if (ReferenceEquals(x, y)) return 0;
        if (x is null) return -1;
        if (y is null) return 1;
        int len = Math.Min(x.Length, y.Length);
        for (int i = 0; i < len; i++)
        {
            int cmp = x[i].CompareTo(y[i]);
            if (cmp != 0) return cmp;
        }
        return x.Length.CompareTo(y.Length);
    }
}

private sealed class ByteArrayEqualityComparer : IEqualityComparer<byte[]>
{
    public static readonly ByteArrayEqualityComparer Instance = new();
    public bool Equals(byte[]? x, byte[]? y)
    {
        if (ReferenceEquals(x, y)) return true;
        if (x is null || y is null) return false;
        return x.AsSpan().SequenceEqual(y);
    }
    public int GetHashCode(byte[] obj)
    {
        ArgumentNullException.ThrowIfNull(obj);
        unchecked
        {
            int hash = 17;
            foreach (byte b in obj) hash = hash * 31 + b;
            return hash;
        }
    }
}
```

### Qwen's initial proposal — A4 (evidence snapshot)

#### 4. `EvidenceLog.cs` (Oprava A4)
*Idiomatické .NET 10 použití `with` expression pro vytvoření hlubokého snapshotu záznamu.⁪*

```csharp
// ... (metody LogGeneration, LogAnalysis, LogExplicitEmulation zůstávají dle vašeho návrhu s CloneCandidate)

public IReadOnlyList<EvidenceEntry> GetEvidence()
{
    lock (_lock)
    {
        var snapshot = _entries.Select(CloneEntry).ToArray();
        return Array.AsReadOnly(snapshot);
    }
}

private static EvidenceEntry CloneEntry(EvidenceEntry source)
{
    // Vytvoří novou instanci recordu s naklonovaným kandidátem
    return source with
    {
        Candidate = source.Candidate is null ? null : CloneCandidate(source.Candidate)
    };
}
```

### Qwen's initial proposal — A5 (scorer optimization)

#### 5. `CandidateScorer.cs` (Oprava A5)
*Pouze oprava chyb (prázdné UID, opakovaný výpočet průměru).‬ Žádná změna matematické sémantiky skórování.﻿*

```csharp
// ... (začátek metody ScoreCandidates)
double avgEntropy = report.ByteEntropy.Count > 0 ? report.ByteEntropy.Values.Average() : 0.0;
bool hasEntropyData = report.ByteEntropy.Count > 0;

foreach (var cand in list)
{
    ArgumentNullException.ThrowIfNull(cand);
    double score = 0.0;
    byte[] uid = cand.Uid; // Jedna bezpečná kopie pro celý výpočet

    // ... (prefix logika)

    if (hasEntropyData && uid.Length > 0) // GUARD: Prázdné UID nedostane bonus
    {
        int[] frequencies = new int[256];
        foreach (byte b in uid) frequencies[b]++;

        double candEntropy = 0.0;
        foreach (int count in frequencies)
        {
            if (count == 0) continue;
            double p = (double)count / uid.Length;
            candEntropy -= p * Math.Log2(p);
        }

        if (candEntropy < avgEntropy)
        {
            score += 0.3 * (1 - candEntropy / (avgEntropy + 0.01));
        }
    }
    // ... (zbytek logiky zůstává)
}
```


## 4. Corrected Patch A draft — data integrity, analysis and evidence

The following complete draft is transcribed from the later proposed files in the conversation (source lines 2057–2620). It includes `UidCandidate`, comparers, `UidPatternAnalyzer`, `EvidenceLog`, and the synthetic/test-oriented `RfidCore`. It does not include the separate UID generator, identity factory, or Proxmark command builder.

## 1. `UidCandidate.cs` (A1)

```csharp
using System;

namespace PM5Control.Core.WirelessSecurityLab.Rfid
{
    /// <summary>
    /// Neměnný kandidát UID. Bajty jsou v soukromém poli; veřejný getter vrací kopii,
    /// init setter ukládá kopii. Identita (record Equals/==) = UID + Protocol + Source.
    /// </summary>
    public sealed record UidCandidate
    {
        private byte[] _uid = Array.Empty<byte>();
        private string _protocol = "Unknown";
        private string _source = "Generated";

        public UidCandidate() { }

        internal UidCandidate(ReadOnlySpan<byte> uid, string protocol, string source)
        {
            _uid = RfidCore.Snapshot(uid);
            _protocol = string.IsNullOrEmpty(protocol) ? "Unknown" : protocol;
            _source = string.IsNullOrEmpty(source) ? "Generated" : source;
        }

        public byte[] Uid
        {
            get => RfidCore.Snapshot(_uid);
            init => _uid = RfidCore.Snapshot(value);
        }

        public string Protocol
        {
            get => _protocol;
            init => _protocol = string.IsNullOrEmpty(value) ? "Unknown" : value;
        }

        public string Source
        {
            get => _source;
            init => _source = string.IsNullOrEmpty(value) ? "Generated" : value;
        }

        public int BitLength => _uid.Length * 8;
        public string Hex => Convert.ToHexString(_uid);
        public double Score { get; set; }

        /// <summary>Čtení bez alokace pro interní kód; nikdy nepředávej ven jako pole.</summary>
        internal ReadOnlySpan<byte> UidSpan => _uid;

        /// <summary>
        /// Pouze délková kategorie. Nevyjadřuje Cascade Level ani shodu s protokolem.
        /// </summary>
        public string LengthClass => _uid.Length switch
        {
            4 => "4-byte",
            7 => "7-byte",
            10 => "10-byte",
            _ => "other"
        };

        public virtual bool Equals(UidCandidate? other)
        {
            if (ReferenceEquals(this, other)) return true;
            if (other is null) return false;
            return _uid.AsSpan().SequenceEqual(other._uid)
                && string.Equals(_protocol, other._protocol, StringComparison.Ordinal)
                && string.Equals(_source, other._source, StringComparison.Ordinal);
        }

        public override int GetHashCode()
        {
            var hc = new HashCode();
            hc.AddBytes(_uid);
            hc.Add(_protocol, StringComparer.Ordinal);
            hc.Add(_source, StringComparer.Ordinal);
            return hc.ToHashCode();
        }
    }
}
```

`candidate.Uid[0] = 0xFF;` už se do objektu nedostane — getter vrací klon. `Score` zůstává jediná měnitelná vlastnost a do identity nevstupuje.

---

## 2. `UidComparers.cs` (A2)

```csharp
using System;
using System.Collections.Generic;

namespace PM5Control.Core.WirelessSecurityLab.Rfid
{
    /// <summary>Identita kandidáta = UID + Protocol + Source (ordinal).</summary>
    public sealed class UidEqualityComparer : IEqualityComparer<UidCandidate>
    {
        public static readonly UidEqualityComparer Instance = new();

        public bool Equals(UidCandidate? x, UidCandidate? y)
        {
            if (ReferenceEquals(x, y)) return true;
            if (x is null || y is null) return false;
            return x.UidSpan.SequenceEqual(y.UidSpan)
                && string.Equals(x.Protocol, y.Protocol, StringComparison.Ordinal)
                && string.Equals(x.Source, y.Source, StringComparison.Ordinal);
        }

        public int GetHashCode(UidCandidate obj)
        {
            ArgumentNullException.ThrowIfNull(obj);
            var hc = new HashCode();
            hc.AddBytes(obj.UidSpan);
            hc.Add(obj.Protocol, StringComparer.Ordinal);
            hc.Add(obj.Source, StringComparer.Ordinal);
            return hc.ToHashCode();
        }
    }

    /// <summary>Pouze bajty UID. Určeno pro deduplikaci výstupu generátoru, ne pro identitu záznamu.</summary>
    public sealed class UidBytesOnlyEqualityComparer : IEqualityComparer<UidCandidate>
    {
        public static readonly UidBytesOnlyEqualityComparer Instance = new();

        public bool Equals(UidCandidate? x, UidCandidate? y)
        {
            if (ReferenceEquals(x, y)) return true;
            if (x is null || y is null) return false;
            return x.UidSpan.SequenceEqual(y.UidSpan);
        }

        public int GetHashCode(UidCandidate obj)
        {
            ArgumentNullException.ThrowIfNull(obj);
            return ByteArrayComparer.HashBytes(obj.UidSpan);
        }
    }

    /// <summary>Srovnání byte[] podle obsahu.</summary>
    public sealed class ByteArrayComparer : IEqualityComparer<byte[]>
    {
        public static readonly ByteArrayComparer Instance = new();

        public bool Equals(byte[]? x, byte[]? y)
        {
            if (ReferenceEquals(x, y)) return true;
            if (x is null || y is null) return false;
            return x.AsSpan().SequenceEqual(y);
        }

        public int GetHashCode(byte[] obj)
        {
            ArgumentNullException.ThrowIfNull(obj);
            return HashBytes(obj);
        }

        internal static int HashBytes(ReadOnlySpan<byte> data)
        {
            uint hash = 2166136261;
            for (int i = 0; i < data.Length; i++)
            {
                hash ^= data[i];
                hash *= 16777619;
            }
            return (int)hash;
        }
    }
}
```

**Nutná jednořádková změna v `UidGenerator.cs`, dokud nepřijde Patch B** — generátor dosud slučoval podle bajtů, takže po změně identity comparatoru by se stejné UID z různých strategií objevilo dvakrát:

```csharp
// UidGenerator.cs, řádek uvnitř GenerateCandidates:
var results = new HashSet<UidCandidate>(UidBytesOnlyEqualityComparer.Instance);
```

---

## 3. `UidPatternAnalyzer.cs` (A3)

```csharp
using System;
using System.Collections.Generic;
using System.Numerics;

namespace PM5Control.Core.WirelessSecurityLab.Rfid
{
    public sealed class UidPatternAnalyzer
    {
        public PatternReport Analyze(IEnumerable<byte[]>? knownUids)
        {
            if (knownUids is null) return new PatternReport();

            var uids = new List<byte[]>();
            foreach (var u in knownUids)
                if (u is { Length: > 0 }) uids.Add(u);

            if (uids.Count == 0) return new PatternReport();

            int minLength = MinLength(uids);
            byte[]? commonPrefix = FindCommonPrefix(uids, minLength);
            var entropy = CalculateByteEntropy(uids, minLength);
            bool sequential = DetectSequential(uids);
            ChecksumType checksum = DetectChecksum(uids);

            int distinctCount = CountDistinct(uids);
            double prefixConfidence = ComputePrefixConfidence(distinctCount, commonPrefix?.Length ?? 0);

            int checksumIndex = minLength - 1;
            byte? checksumPosition = checksum != ChecksumType.None && checksumIndex is >= 0 and <= byte.MaxValue
                ? (byte)checksumIndex
                : null;

            return new PatternReport
            {
                CommonPrefix = commonPrefix,
                PrefixConfidence = prefixConfidence,
                ByteEntropy = entropy,
                SequentialCorrelationDetected = sequential,
                DetectedChecksum = checksum,
                ChecksumPosition = checksumPosition
            };
        }

        private static int MinLength(List<byte[]> uids)
        {
            int len = uids[0].Length;
            for (int i = 1; i < uids.Count; i++)
                if (uids[i].Length < len) len = uids[i].Length;
            return len;
        }

        private static int CountDistinct(List<byte[]> uids)
        {
            var set = new HashSet<byte[]>(ByteArrayComparer.Instance);
            foreach (var u in uids) set.Add(u);
            return set.Count;
        }

        /// <summary>
        /// Statistická důvěryhodnost prefixu. Vrací NaN, pokud chybí nezávislý důkaz
        /// (méně než dva různé vzorky). Vychází z počtu RŮZNÝCH vzorků, ne z počtu řádků.
        /// </summary>
        private static double ComputePrefixConfidence(int distinctCount, int prefixLength)
        {
            if (prefixLength <= 0) return 0.0;
            if (distinctCount < 2) return double.NaN;

            // P(pozice je pevná | n shod) = 1 / (1 + 255 * 256^-(n-1)), prior 1/256.
            // Všechny pozice prefixu mají stejné n, průměr přes pozice = tato hodnota.
            double chanceAgreement = Math.Pow(256.0, -(distinctCount - 1));
            return 1.0 / (1.0 + 255.0 * chanceAgreement);
        }

        private static byte[]? FindCommonPrefix(List<byte[]> uids, int minLen)
        {
            if (minLen == 0) return null;

            int common = 0;
            for (int i = 0; i < minLen; i++)
            {
                byte b = uids[0][i];
                bool all = true;
                for (int k = 1; k < uids.Count; k++)
                    if (uids[k][i] != b) { all = false; break; }
                if (!all) break;
                common++;
            }
            return common == 0 ? null : uids[0].AsSpan(0, common).ToArray();
        }

        private static Dictionary<int, double> CalculateByteEntropy(List<byte[]> uids, int minLen)
        {
            var result = new Dictionary<int, double>(minLen);
            if (minLen == 0) return result;

            int n = uids.Count;
            Span<int> freq = stackalloc int[256];
            for (int pos = 0; pos < minLen; pos++)
            {
                freq.Clear();
                for (int i = 0; i < n; i++) freq[uids[i][pos]]++;

                double entropy = 0.0;
                for (int b = 0; b < 256; b++)
                {
                    int c = freq[b];
                    if (c == 0) continue;
                    double p = (double)c / n;
                    entropy -= p * Math.Log2(p);
                }
                result[pos] = entropy;
            }
            return result;
        }

        /// <summary>
        /// Sekvence se vyhodnocuje jen nad stejně dlouhými UID, nejméně třemi různými hodnotami.
        /// Délka ≤ 8 bajtů: ulong; delší: BigInteger. Smíšené délky → false.
        /// </summary>
        private static bool DetectSequential(List<byte[]> uids)
        {
            if (uids.Count < 3) return false;

            int len = uids[0].Length;
            for (int i = 1; i < uids.Count; i++)
                if (uids[i].Length != len) return false;

            var distinct = new HashSet<byte[]>(ByteArrayComparer.Instance);
            foreach (var u in uids) distinct.Add(u);
            if (distinct.Count < 3) return false;

            if (len <= 8)
            {
                var values = new ulong[distinct.Count];
                int n = 0;
                foreach (var u in distinct) values[n++] = ToUInt64(u);
                Array.Sort(values);
                return HasConstantStep(values);
            }

            var big = new BigInteger[distinct.Count];
            int m = 0;
            foreach (var u in distinct) big[m++] = new BigInteger(u, isUnsigned: true, isBigEndian: true);
            Array.Sort(big);
            return HasConstantStep(big);
        }

        private static bool HasConstantStep(ulong[] values)
        {
            ulong step = values[1] - values[0];
            if (step == 0) return false;
            for (int i = 2; i < values.Length; i++)
                if (values[i] - values[i - 1] != step) return false;
            return true;
        }

        private static bool HasConstantStep(BigInteger[] values)
        {
            BigInteger step = values[1] - values[0];
            if (step.IsZero) return false;
            for (int i = 2; i < values.Length; i++)
                if (values[i] - values[i - 1] != step) return false;
            return true;
        }

        private static ulong ToUInt64(byte[] value)
        {
            ulong v = 0;
            for (int i = 0; i < value.Length; i++) v = (v << 8) | value[i];
            return v;
        }

        private static ChecksumType DetectChecksum(List<byte[]> uids)
        {
            if (uids.Count < 2) return ChecksumType.None;
            int len = uids[0].Length;
            if (len < 2) return ChecksumType.None;

            bool allXor = true;
            bool allLrc = true;
            foreach (var u in uids)
            {
                if (u.Length != len) return ChecksumType.None;

                byte xor = 0;
                int sum = 0;
                for (int i = 0; i < len - 1; i++)
                {
                    xor ^= u[i];
                    sum += u[i];
                }

                if (xor != u[len - 1]) allXor = false;
                if ((byte)(-sum) != u[len - 1]) allLrc = false;
                if (!allXor && !allLrc) return ChecksumType.None;
            }

            return allXor ? ChecksumType.Xor : ChecksumType.Lrc;
        }
    }
}
```

`PrefixConfidence` je tady vědomě předzvěst C1: při jediném nebo jediném úspěšném vzorku vrací `NaN` (nedostupné), nikoli falešnou 1,0. `ManufacturerCoverage` a `PrefixByteVariance` zůstávají pro C2.

---

## 4. `EvidenceLog.cs` (A4)

```csharp
using System;
using System.Collections.Generic;
using System.Globalization;

namespace PM5Control.Core.WirelessSecurityLab.Rfid
{
    public sealed class EvidenceLog
    {
        private readonly List<EvidenceEntry> _entries = new();
        private readonly object _lock = new();
        private readonly Func<DateTime> _clock;

        public EvidenceLog() : this(() => DateTime.UtcNow) { }

        public EvidenceLog(Func<DateTime> clock)
        {
            _clock = clock ?? throw new ArgumentNullException(nameof(clock));
        }

        public void LogGeneration(UidCandidate candidate, FuzzingStrategy strategy)
        {
            ArgumentNullException.ThrowIfNull(candidate);
            var entry = new EvidenceEntry
            {
                Timestamp = _clock(),
                Candidate = Snapshot(candidate),
                Strategy = strategy,
                EventType = "Generation"
            };
            lock (_lock) _entries.Add(entry);
        }

        public void LogAnalysis(PatternReport report)
        {
            ArgumentNullException.ThrowIfNull(report);

            string prefixHex = report.CommonPrefix is { Length: > 0 }
                ? Convert.ToHexString(report.CommonPrefix)
                : "(none)";
            string confidence = double.IsNaN(report.PrefixConfidence)
                ? "n/a"
                : report.PrefixConfidence.ToString("F2", CultureInfo.InvariantCulture);

            var entry = new EvidenceEntry
            {
                Timestamp = _clock(),
                EventType = "Analysis",
                Details =
                    $"prefix={prefixHex}, checksum={report.DetectedChecksum}, " +
                    $"sequential={report.SequentialCorrelationDetected}, " +
                    $"prefixConfidence={confidence}"
            };
            lock (_lock) _entries.Add(entry);
        }

        public void LogExplicitEmulation(byte[] uid, string mode)