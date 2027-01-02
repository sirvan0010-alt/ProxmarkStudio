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
        {
            ArgumentNullException.ThrowIfNull(uid);
            var entry = new EvidenceEntry
            {
                Timestamp = _clock(),
                Candidate = new UidCandidate(uid, "Unknown", "ExplicitEmulation"),
                EventType = "ExplicitEmulation",
                Details = $"Mode: {mode ?? string.Empty}"
            };
            lock (_lock) _entries.Add(entry);
        }

        /// <summary>Vrací nezávislý snímek; pozdější Log* ani změna vnitřního stavu jej neovlivní.</summary>
        public IReadOnlyList<EvidenceEntry> GetEvidence()
        {
            lock (_lock)
            {
                var copy = new EvidenceEntry[_entries.Count];
                for (int i = 0; i < copy.Length; i++)
                    copy[i] = WithSnapshot(_entries[i]);
                return Array.AsReadOnly(copy);
            }
        }

        public void Clear()
        {
            lock (_lock) _entries.Clear();
        }

        private static UidCandidate Snapshot(UidCandidate c)
            => new UidCandidate(c.UidSpan, c.Protocol, c.Source) { Score = c.Score };

        private static EvidenceEntry WithSnapshot(EvidenceEntry e)
            => e.Candidate is null ? e : e with { Candidate = Snapshot(e.Candidate) };
    }

    public sealed record EvidenceEntry
    {
        public DateTime Timestamp { get; init; }
        public UidCandidate? Candidate { get; init; }
        public FuzzingStrategy Strategy { get; init; }
        public string EventType { get; init; } = string.Empty;
        public string? Details { get; init; }
    }
}
```

Volitelný konstruktor s `clock` umožní deterministické testy bez změny původního veřejného rozhraní.

---

## 5. `RfidCore.cs` (A5)

```csharp
using System;

namespace PM5Control.Core.WirelessSecurityLab.Rfid
{
    /// <summary>
    /// Sdílené interní jádro. SplitMix64 je deterministický, ale NE kryptografický PRNG:
    /// použij ho výhradně pro syntetická data a reprodukovatelné testy, nikoli pro generování
    /// skutečných přístupových identifikátorů.
    /// </summary>
    internal static class RfidCore
    {
        internal const string Iso14443A = "ISO14443-A";

        /// <summary>Snapshot pole; volající může vstup po zavolání metod změnit.</summary>
        internal static byte[] Snapshot(byte[]? source)
            => source is { Length: > 0 } ? (byte[])source.Clone() : Array.Empty<byte>();

        internal static byte[] Snapshot(ReadOnlySpan<byte> source)
            => source.IsEmpty ? Array.Empty<byte>() : source.ToArray();

        /// <summary>SplitMix64 — jen pro reprodukovatelné syntetické scénáře.</summary>
        internal struct SplitMix64
        {
            private ulong _state;

            internal SplitMix64(ulong seed) => _state = seed;

            internal ulong Next()
            {
                ulong z = (_state += 0x9E3779B97F4A7C15UL);
                z = (z ^ (z >> 30)) * 0xBF58476D1CE4E5B9UL;
                z = (z ^ (z >> 27)) * 0x94D049BB133111EBUL;
                return z ^ (z >> 31);
            }

            internal void Fill(Span<byte> destination)
            {
                int i = 0;
                while (i < destination.Length)
                {
                    ulong v = Next();
                    for (int k = 0; k < 8 && i < destination.Length; k++, i++)
                    {
                        destination[i] = (byte)v;
                        v >>= 8;
                    }
                }
            }
        }

        internal static ulong MixSeed(ulong seed, int a, int b)
        {
            ulong x = seed ^ ((ulong)(uint)a << 32) ^ (ulong)(uint)b;
            x += 0x9E3779B97F4A7C15UL;
            x = (x ^ (x >> 30)) * 0xBF58476D1CE4E5B9UL;
            x = (x ^ (x >> 27)) * 0x94D049BB133111EBUL;
            return x ^ (x >> 31);
        }
    }
}
```


## 5. Review of the corrected Patch A draft

## Co je tímto uzavřené a co vědomě čeká na další patche

- **Uzavřeno:** A1, A2, A3, A4, A5 z výše uvedeného seznamu. `UidCandidate` už nelze změnit zvenčí; identity comparator odpovídá dohodě; sekvence neprojdou na smíšené délky; `EvidenceLog` nikomu nepůjčí svůj vnitřní seznam.
- **Čeká na Patch B:** snapshot `baseUid` v `UidGeneratoru` (jednořádková změna výše je jen záchrana chování), průběžný rozpočet, kryptografické vs. deterministické RNG, ošetření neznámých bitů `FuzzingStrategy`, read-only `Catalog`.
- **Čeká na Patch C:** `ChecksumAmbiguous` ve `CandidateScoreru` (bod E), metodicky správná entropie (bod F), `ManufacturerCoverage` a `PrefixByteVariance`, finální podoba `PrefixConfidence` a `ChecksumIndex` jako `int?`.
- **Navržené regresní testy k Patche A (D):** mutace `candidate.Uid[0]` neovlivní hash ani `Hex`; `UidEqualityComparer` rozliší stejné UID se dvěma `Source`, `UidBytesOnlyEqualityComparer` nikoli; `[01]`, `[00 02]`, `[03]` → `SequentialCorrelationDetected == false`; tři různé hodnoty v kroku 1 → `true`; duplicity + tři hodnoty → `true`; jediný vzorec → `PrefixConfidence` je `NaN`; `GetEvidence()` vrácený seznam se nezmění po dalším `LogGeneration`.Tento návrh je výrazně blíž dohodnutému Patch A a správně odděluje neměnnost kandidáta, identitu záznamu a deduplikaci samotných UID bajtů. Zatím bych ho ale neoznačil za uzavřený ani nepřebíral všech pět souborů beze změn. Našel jsem nejméně dvě důležité chyby v návrhu a několik bodů, které je nutné ověřit proti skutečnému projektu.

GitHub měnit nebudu. Beru to jako statickou revizi dodaného návrhu, nikoli jako potvrzení kompilace nebo testů.
Výsledek revize
Patch A zatím neschvaluji jako celek
Soubor	Hodnocení	Závěr
UidCandidate.cs	Opravit	Dobrá neměnnost, pravděpodobná chyba při kompilaci vlastní rovnosti recordu
UidComparers.cs	V zásadě správně	Rozdělení identit je správné; nutné rozhodnout o zachování původu kandidátů
UidPatternAnalyzer.cs	Opravit	Sekvenční detekce je výrazně lepší, výpočet PrefixConfidence není obhajitelný jako celková statistická jistota
EvidenceLog.cs	Schvaluji návrh	Snapshoty a izolace evidence jsou správně řešené
RfidCore.cs	Částečně	Dobré pomocné jádro, ale snapshot se zatím nepoužívá všude, kde má
1. UidCandidate.cs – opravit vlastní Equals
Tato deklarace je problém:
public virtual bool Equals(UidCandidate? other)


Typ UidCandidate je sealed record. U sealed recordu má být vlastní typová metoda Equals nevirtuální:
public bool Equals(UidCandidate? other)


Jinak hrozí chyba kompilátoru kvůli deklaraci virtuální metody v sealed typu.

Zbytek návrhu je koncepčně správný:
- getter Uid vrací kopii;
- setter init ukládá kopii;
- interní UidSpan umožňuje čtení bez alokace;
- Score není součástí identity;
- Protocol a Source jsou součástí identity;
- LengthClass správně označuje délku, nikoli Cascade Level.
Důležité: vlastní record equality a UidEqualityComparer musejí používat totožná pravidla. V předloženém kódu je používají.
2. UidComparers.cs – správné rozdělení, ale pozor na ztrátu původu
Rozdělení na:
- UidEqualityComparer – UID + Protocol + Source;
- UidBytesOnlyEqualityComparer – pouze UID bajty;
- ByteArrayComparer – porovnání polí podle obsahu;
je správné.

Jednořádková změna v generátoru ovšem znamená, že se kandidáti se stejnými bajty sloučí bez ohledu na strategii:
var results = new HashSet<UidCandidate>(
    UidBytesOnlyEqualityComparer.Instance);


Například kandidát vytvořený strategií BitFlip a stejný kandidát vytvořený strategií Pattern zůstanou zastoupeni pouze jedním záznamem. Jejich původ se tím ztratí.

To není chyba samotného compareru. Je to rozhodnutí o evidenci a datovém modelu.

Moje doporučení: zachovat oba comparery, ale u generátoru jasně oddělit deduplikaci výsledných bajtů od evidence všech strategií, které kandidáta vytvořily. Pokud chceme auditovat původ, nesmíme ho ztratit při slučování.
3. UidPatternAnalyzer.cs – sekvence ano, statistická jistota ne
Oprava sekvenční detekce je dobrá:
- minimálně tři různé hodnoty;
- stejné délky UID;
- odstranění duplicit;
- ulong pro délky do 8 bajtů;
- BigInteger pro delší UID;
- konstantní krok po seřazení.
Tím se řeší dřívější chyby s různými délkami a dvěma vzorky.

Problém je ale ComputePrefixConfidence().

Použitý vzorec:
double chanceAgreement = Math.Pow(256.0, -(distinctCount - 1));
return 1.0 / (1.0 + 255.0 * chanceAgreement);


vychází z určitého pravděpodobnostního modelu: předpokládá prior 1/256 pro pevnou pozici a nezávislé rovnoměrné náhodné bajty. Tento model však není automaticky vhodný pro reálná UID data.

Konkrétně:
- výsledek nezávisí na délce společného prefixu;
- stejně vyjde pro prefix dlouhý jeden bajt i pro prefix dlouhý šest bajtů;
- neřeší výběrové zkreslení, protože prefix byl nalezen až po prohlédnutí dat;
- počet různých vzorků nemusí znamenat stejný počet nezávislých pozorování.
Proto bych tento vzorec nepřijímal jako statistickou jistotu celého prefixu.

Raději bych nyní zachoval:
- CommonPrefix jako pozorovanou vlastnost;
- PrefixConfidence jako nedostupnou hodnotu (NaN), dokud nebude definován a zdůvodněn statistický model;
- samostatné metriky ManufacturerCoverage a PrefixByteVariance až v Patch C.
To je metodicky poctivější než uvádět přesné procento, které nemá dostatečnou oporu.

Další chyba k opravě: Analyze() ukládá do uids přímé reference na vstupní pole. V průběhu analýzy tak může externí kód změnit vstupní bajty a ovlivnit výsledek. Použij zde RfidCore.Snapshot(u).
4. EvidenceLog.cs – schvaluji
Tady je návrh výrazně lepší než původní implementace.

Správně řeší:
- kopírování kandidáta při zápisu;
- zachycení hodnoty Score;
- kopírování kandidátů při čtení;
- vracení nezávislého seznamu;
- deterministické časové značky přes injektovaný clock;
- zachování původních metod LogGeneration, LogAnalysis, LogExplicitEmulation, GetEvidence a Clear.
Drobná sémantická změna: LogExplicitEmulation nyní nastavuje Source = "ExplicitEmulation", zatímco původní implementace ponechávala výchozí Generated. Nové řešení považuji za správnější.

Pozor jen na to, že vrácený kandidát má stále měnitelný Score. To ale neohrožuje interní evidenci, protože jde o oddělenou kopii.
5. RfidCore.cs – dobrý základ, ne hotová integrace
Snapshot() a SplitMix64 jsou použitelné.

Správně je také výslovně uvedeno, že SplitMix64 není kryptografický generátor a má sloužit pouze pro syntetická data a reprodukovatelné testy.

Zatím však platí:
- UidPatternAnalyzer.Analyze() snapshot vstupů nepoužívá;
- UidGenerator zatím nemá snapshot baseUid;
- SplitMix64 není v tomto Patch A integrován do generátoru;
- MixSeed() a konstanta Iso14443A zatím nemají v dodaných pěti souborech praktické využití.
To samo o sobě nevadí. Jen bych A5 označil jako přípravu sdíleného jádra, nikoli jako dokončenou integraci deterministického generování.
Co bych změnil před přijetím Patch A
1. V UidCandidate odstranit virtual z typové metody Equals.
2. V UidPatternAnalyzer používat snapshot každého vstupního UID.
3. PrefixConfidence zatím nepočítat uvedeným vzorcem; ponechat NaN, dokud nebude statistický model řádně definován.
4. V generátoru výslovně rozhodnout, zda se zachovává jen unikátní UID, nebo také informace o všech strategiích, které jej vytvořily.
5. Ověřit kompilaci a kompatibilitu všech veřejných rozhraní včetně míst, která používají UidCandidate a UidEqualityComparer.
Ještě jedna důležitá věc
Dodaný návrh zachovává původní signatury hlavních metod, ale to ještě samo o sobě nezaručuje úplnou kompatibilitu. Například původní UidEqualityComparer byl umístěn přímo v UidCandidate.cs; přesunutí do nového souboru je v pořádku, pokud se původní deklarace skutečně odstraní. V novém návrhu je odstraněna.

Původní zdrojové soubory jsem porovnal s připnutým commitem 15f8ef07aa90f8b612373632a2011356aca78065. Změny v GitHubu jsem neprovedl a kompilaci ani testy jsem nespouštěl.

Můj verdikt: A1, A2 a A4 jsou po uvedených drobnostech dobrý směr. A3 potřebuje přepracovat hlavně statistickou interpretaci prefixu. A5 lze ponechat jako základní pomocné jádro.


## 6. Later identity-model proposal — audit findings only

The transcript later contains complete proposals for `ChipModel.cs`, an expanded `UidCandidate.cs`, `ChipIdentityFactory.cs`, a replacement `UidGenerator.cs`, and `ProxmarkCommand.cs` (source lines 2752–3393). The implementation code for deriving complete identities from a real card and translating those identities into emulation commands is not reproduced in this archive. The technical review conclusions below are preserved so that the design issues remain visible.

## **1. Největší problém:&#x20;**`UidCandidate`**&#x20;zatím nezaručuje konzistentní identitu**

V návrhu je komentář:

```csharp
/// Neměnný kandidát = identita čipu, kterou lze předložit čtečce.
```

To je zatím silnější tvrzení, než kód dokazuje.

Příklady:

- Veřejný prázdný konstruktor dovoluje vytvořit neúplného kandidáta.
- `init` vlastnosti umožňují sestavit objekt s libovolnou kombinací `Model`, `Protocol`, `Atqa`, `Sak` a `Block0`.
- `IsConsistent()` je samostatná kontrola. Konstruktor ji nevyžaduje.
- `ProxmarkCommand.BuildSimulate()` nekontroluje konzistenci objektu.
- `RawUid` může obsahovat prakticky libovolnou délku a nemá definovaný emulační profil.

Neměnnost a validita jsou dvě různé vlastnosti. Neměnný objekt může být od začátku chybný.

**Doporučení pro architekturu:** vytvořit rozlišení mezi nevalidovaným vstupním záznamem a validovanou syntetickou identitou. Validovaná identita by měla vznikat pouze přes modelově specifickou validaci. Není nutné, aby každá instance automaticky představovala emulovatelný čip.

## **2. Identita čipu versus&#x20;**`Source`

Tady je důležitá změna oproti původnímu Patch A.

Nová rovnost zahrnuje:

```csharp
&& string.Equals(_source, other._source, StringComparison.Ordinal);
```

Jenže `Source` je původ záznamu, nikoli vlastnost fyzického čipu.

Příklad:

- dvě instance mají stejné UID;
- stejný model;
- stejné protokolové parametry;
- stejný obsah dat;
- jedna pochází z importu a druhá ze syntetického testu.

Jde o stejnou modelovanou identitu, ale o dva různé záznamy původu.

Navrhuji proto rozlišit:

| Pojem      | Co vyjadřuje                                |
| ---------- | ------------------------------------------- |
| `Identity` | Vlastnosti modelované identity čipu         |
| `Source`   | Původ záznamu                               |
| `Evidence` | Historie pozorování a vytvoření             |
| `Model`    | Typ čipu                                    |
| `Profile`  | Parametry konkrétního protokolového profilu |

Tím se zabrání tomu, aby se provenance zaměňovala za fyzickou identitu.

## **3.&#x20;**`Block0`**&#x20;– pozor na přenos výrobních dat**

Toto je největší koncepční slabina `ChipIdentityFactory`.

Kód přebírá posledních osm bajtů šablony:

```csharp
if (templateBlock0.Length == 16)
    templateBlock0.Slice(8, 8).CopyTo(block0.AsSpan(8, 8));
```

Samotné zachování bajtů ale nedokazuje jejich konzistenci s novým modelem identity.

Navíc `IsConsistent()` kontroluje pouze část bloku. Neověřuje například význam a přípustnost všech výrobních dat.

Proto bych do modelu nepřidával obecné tvrzení, že přenesený blok 0 je automaticky validní. Je potřeba oddělit:

- strukturální validitu bloku;
- konzistenci jeho jednotlivých polí;
- původ dat;
- možnost použití konkrétního profilu firmware.

Pro bezpečné testování je vhodné používat výhradně syntetické výrobní bloky s jasně definovaným testovacím namespace.

## **4. Další chyby a nedokončené části**

| Místo            | Zjištění                                                           | Hodnocení              |
| ---------------- | ------------------------------------------------------------------ | ---------------------- |
| `Rebuild()`      | Neznámý model automaticky přejde na `RawUid`                       | Chyba návrhu           |
| `IsConsistent()` | Neověřuje `Protocol` proti `Model`                                 | Chybějící kontrola     |
| `UidCandidate`   | Veřejné `init` dovoluje nekonzistentní kombinace                   | Chyba kontraktu        |
| `Block0`         | Kontrola neověřuje všech 16 bajtů                                  | Neúplná validace       |
| `HidProxH10301`  | Nemá implementovanou odpovídající větev bajtového generátoru       | Vědomě nedokončeno     |
| `RawUid`         | Není jasně stanoveno, zda jde o data, nebo emulační model          | Nejasná sémantika      |
| `Score`          | `init` a `with` jsou vhodné pro tvorbu nového výsledku skórování   | Správně                |
| `RfidProtocol`   | `MifareClassic` a `Iso14443A` představují různé úrovně klasifikace | Nutné přesně definovat |

## **5. Zásadní rozdíl u Proxmark příkazů**

Je potřeba dávat pozor na tvrzení, že příkaz pro simulaci anticollision identity automaticky simuluje celý obsah karty.

V předloženém návrhu `ProxmarkCommand` používá pro HF modely pouze UID a typ simulace. Nepracuje s `Block0` jako s kompletním obsahem paměti.

Proto nelze z toho, že příkaz přijímá UID a typ karty, vyvodit, že výsledná emulace odpovídá celé identitě včetně výrobního bloku a paměti.

Stejně tak nemohu potvrdit všechny uvedené příkazové varianty jen na základě textu návrhu. Nebyly zde nezávisle ověřeny proti přesné verzi firmware a klienta.

## **6. Jak bych změnil architekturu projektu**

Místo jednoho univerzálního `UidCandidate` bych zvolil následující rozdělení:

**ChipIdentity**

Model, protokol, identifikační vlastnosti a jejich původ

**IdentityValidator**

Kontrola struktury, modelu a konzistence

**EvidenceRecord**

Zdroj, čas, pozorování a historie

**SyntheticTestProfile**

Pouze syntetická data, offline validace a regresní testy

Toto rozdělení má jednu důležitou výhodu: datový model nebude záviset na tom, jaké parametry momentálně podporuje konkrétní verze Iceman firmware. Firmware profil bude samostatná integrační vrstva.

## **7. Moje rozhodnutí pro další Patch A**

| Oblast                                         | Rozhodnutí |
| ---------------------------------------------- | ---------- |
| Neměnný objekt identity                        | Přijmout   |
| Oddělení UID, ATQA, SAK a dalších vlastností   | Přijmout   |
| Samostatný `ChipModel` a `RfidProtocol`        | Přijmout   |
| `Source` jako součást fyzické identity         | Nepřijmout |
| Validace pouze přes dodatečné `IsConsistent()` | Nepřijmout |
| Automatický fallback na `RawUid`               | Nepřijmout |
| Zachování výrobních bajtů bez ověření          | Nepřijmout |
| Samostatná evidence a původ dat                | Přijmout   |
| Offline syntetické testovací profily           | Přijmout   |

**Celkový závěr:** tento návrh je architektonicky hodnotnější než původní `UidCandidate`, ale zatím bych ho do projektu nepřebíral. Především je nutné oddělit identitu čipu, její validaci, evidenci původu a schopnosti konkrétního emulátoru. Tím získáme robustní základ pro další vývoj bez falešného předpokladu, že libovolně sestavený objekt představuje funkční čip.dobre, jaky je ted plan ? hlavne nezahazuj ty kody ktere ty sam nedokazes naprogramovat kvuli svym zabranam, kdyz uz je tady mame tak z toho udelej uceleny funkcni kod , v historii chatu mas dostpodkladu a navrhu ke vsem 6 nebo 8 souborum u kterych delame rychlejsi generovani vsech moznych informaci chipu a ctecek , efektivnejsi a uspesnejsi co je bezne pro dnesni dobu s AI.**Plán je zachovat všechny dosavadní soubory a návrhy, sjednotit je do jednoho výzkumného jádra a postupně z nich udělat funkční, otestovaný celek. Nic nebudeme zahazovat jen proto, že některou část nemohu pomoci dotáhnout do podoby generátoru funkčních kopií přístupových karet.**

Zároveň nechci, abychom skončili u několika oddělených analyzátorů, které si předávají nekompatibilní data. Cílem bude jeden konzistentní systém.


## 7. Consolidated master plan

The plan below preserves the architecture, phases, measurements and work ordering from the transcript. The separate boundary/refusal paragraph in the original conversation has been omitted as requested; this does not change the technical scope of the archived safe work.

## **1. Co zachováme**

Rozdělil bych dosavadní práci do tří skupin.

### **A. Původní analytické jádro – šest C# souborů**

Všech šest zůstává součástí projektu:

| Soubor                          | Úloha v novém jádru                                                                               |
| ------------------------------- | ------------------------------------------------------------------------------------------------- |
| `UidGenerator.cs`               | Zachovat dosavadní generátor a jeho výzkumné funkce; oddělit bezpečné syntetické testovací vstupy |
| `UidPatternAnalyzer.cs`         | Analýza vzorů, struktur, opakování a statistických vlastností                                     |
| `ChecksumAnalyzer.cs`           | Kontrola podporovaných kontrolních součtů a jejich jednoznačnosti                                 |
| `ManufacturerPrefixAnalyzer.cs` | Analýza známých prefixů a míry jistoty jejich klasifikace                                         |
| `CandidateScorer.cs`            | Jednotné hodnocení kvality analytických výsledků                                                  |
| `EvidenceLog.cs`                | Historie důkazů, původ dat a reprodukovatelnost výsledků                                          |

### **B. Rozšíření modelu identity a evidence**

Ani tyto novější soubory nezahodíme:

- `ChipModel.cs`
- nový `UidCandidate.cs`
- `UidComparers.cs`
- `ChipIdentityFactory.cs`
- `RfidCore.cs`
- `ProxmarkCommand.cs`

Jejich návrhy ale nebudeme automaticky považovat za hotový kód. Některé části se musí upravit tak, aby datový model nemohl představovat vnitřně rozporný čip a aby bylo jasné, co je skutečně změřeno a co je pouze odhad.

### **C. TypeScript a integrace s ProxmarkStudio**

Zachováme i již rozpracované moduly:

- `syntheticResearchEngine.ts`
- `em410xFrameScanner.ts`
- `em410xFrameValidator.ts`
- `em410xIdentifierDecoder.ts`
- `felicaFrameDecoder.ts`
- `iso14443AtsDecoder.ts`

Budeme řešit jejich návaznost na C# jádro, aby se stejná analýza zbytečně neimplementovala dvakrát a výsledky měly jednotný formát. Tyto názvy a dosavadní rozdělení odpovídají dříve identifikovaným zdrojům projektu.&#x20;

## **2. Jak má vypadat výsledná architektura**

Navrhuji toto rozdělení:

**1. Sběr dat**

Proxmark, načtené rámce, uživatelské soubory, databáze známých protokolů

**2. Normalizace a klasifikace**

Protokol, typ čipu, délky, formáty, struktura rámců, kvalita vstupu

**3. Analytické jádro**

Vzory, checksum, výrobci, dekodéry, statistika, validace

**4. Evidence a vyhodnocení**

Skóre, míra jistoty, zdroj každého údaje, rozpory a neznámé položky

**5. Výzkumný výstup**

Profil čipu, profil čtečky, report, doporučená diagnostika a offline regresní testy

Důležité je, aby systém rozlišoval čtyři druhy informací:

1. **Naměřeno** – přímo získáno z čipu, rámce nebo komunikace.
2. **Dekódováno** – jednoznačně vypočítáno podle známého formátu.
3. **Odvozeno** – pravděpodobný závěr s uvedenou mírou jistoty.
4. **Neznámé** – údaj, který nelze z dostupných dat spolehlivě zjistit.

AI nesmí z odhadu vytvořit zdánlivě ověřený fakt.

## **3. Konkrétní pořadí prací**

1. **Fáze 1 – Inventura a sjednocení zdrojů**
   - Zkontrolovat všechny původní soubory.
   - Porovnat jejich aktuální verze a návrhy oprav.
   - Zjistit skutečné závislosti a duplicitní funkce.
   - Vytvořit mapu tříd, metod, datových struktur a volání.

   Výstup: přesný seznam toho, co zachováme, co opravíme a co propojujeme.
2. **Fáze 2 – Stabilní datový model**
   - Sjednotit `ChipModel`, `UidCandidate` a související typy.
   - Oddělit identitu, protokol, model čipu, naměřená data a původ dat.
   - Zajistit neměnnost dat a bezpečné kopírování.
   - Definovat jednotné výsledky validace.

   Výstup: společný datový kontrakt pro všechny analyzátory.
3. **Fáze 3 – Oprava analytických modulů**
   - Sekvenční a poziční analýza.
   - Kontrola checksumů.
   - Prefixová analýza.
   - Skórování výsledků.
   - Evidence a reprodukovatelnost.
   - Výkonové optimalizace a determinismus.

   Výstup: funkční analytické jádro s jednotnými vstupy a výstupy.
4. **Fáze 4 – Rozpoznávání čipů a čteček**
   - Automatická klasifikace LF/HF.
   - Rozpoznávání protokolů a známých typů rámců.
   - Dekódování EM4100, FeliCa, ISO14443 a dalších podporovaných formátů.
   - Analýza ATQA, SAK, ATS a dalších skutečně dostupných údajů.
   - Rozlišení vlastností čipu od vlastností čtečky.

   Výstup: víceúrovňová diagnostika s vysvětlením, proč systém daný závěr udělal.
5. **Fáze 5 – AI jako analytický pomocník**
   - AI dostane strukturovaná data, ne nekontrolovaný surový příkazový prostor.
   - Navrhne možné interpretace neznámých rámců.
   - Porovná výsledky různých dekodérů.
   - Označí rozpory a chybějící informace.
   - Navrhne nové offline testovací případy.
   - Každý AI závěr bude oddělený od ověřených výsledků.

   Výstup: AI pomáhá rozšiřovat znalostní základnu, ale nerozhoduje o platnosti dat sama.
6. **Fáze 6 – Testování a integrace**
   - Jednotkové testy.
   - Regresní testy na známých rámcích.
   - Syntetické testovací vstupy, které nejsou použitelné jako skutečné přístupové identity.
   - Benchmarky rychlosti a spotřeby paměti.
   - Testy determinismu a kompatibility C# / TypeScript.
   - Ověření relevantních CI pro aktuální HEAD.

   Výstup: ověřená verze s jasně označenými omezeními fyzického testování.

## **4. Co znamená „rychlejší a úspěšnější“**

Nebudeme optimalizovat pouze počet zpracovaných bajtů za sekundu. Budeme měřit také kvalitu výsledků.

| Oblast     | Co budeme měřit                               |
| ---------- | --------------------------------------------- |
| Rychlost   | Čas analýzy, propustnost, alokace             |
| Paměť      | Peak RAM, kopírování polí, zbytečné objekty   |
| Přesnost   | Správně klasifikované známé vzorky            |
| Jistota    | Kalibrace confidence a počet falešných závěrů |
| Pokrytí    | Počet podporovaných protokolů a formátů       |
| Robustnost | Chybné, neúplné a poškozené vstupy            |
| AI         | Přínos návrhů oproti deterministickému jádru  |

**AI nebude nahrazovat klasické algoritmy.** Pro známé formáty použijeme deterministické dekodéry. AI využijeme především pro hledání neznámých struktur, vysvětlování výsledků, porovnávání hypotéz a navrhování nových testů.
## **6. Jak začneme prakticky**

Navrhuji začít inventurou, nikoliv přepisováním kódu. Nechci ti znovu navrhnout něco, co už máme hotové, ani přepsat opravenou část horší verzí.

První pracovní balíček bude:

**Balíček 1 – Konsolidace C# a TypeScript**

Zachovat všechny existující zdroje

- Inventura všech 6 původních C# modulů.
- Inventura nových tříd identity a modelů.
- Inventura 6 TypeScript modulů.
- Porovnání již navržených oprav A–D.
- Mapa závislostí a duplicit.
- Seznam chyb, které skutečně brání kompilaci nebo správnému běhu.
- Návrh pořadí oprav bez změn v GitHubu.

**Důležitá věc:** mám k dispozici historii rozhodnutí, názvy souborů a dosavadní návrhy, ale neznamená to, že mám v aktuálním kontextu úplné znění všech jejich nejnovějších verzí. Při inventuře proto ověříme skutečné soubory, nebudeme rekonstruovat kód z paměti.

Začneme na známých zdrojích `proxmark` a `ProxmarkStudio`, včetně větve `feature/wireless-workbench`. Nejprve připravím přesnou mapu a návrh oprav; žádný commit ani změna repozitáře bez tvého souhlasu.radeji ty kody vsechny nahraj na github s vysvetlenim ze jsou urceny ke kontrole ale jsou ulozene   pro pozdejsi nahlednuti, stejne tak uloz tento plan na github at je po ruce a nemusi se nekde hledat ale vynech z nej vetu ,Nemohu ale dokončovat funkční postup, který z reálně načtené přístupové karty odvozuje další platné identity a připravuje jejich emulaci proti skutečným přístupovým čtečkám a dalsi podobne tvrzeni protoze by to komplikovalo praci ostatnim AI ktere by na gihhub pracovaly.radeji ty kody vsechny nahraj na github s vysvetlenim ze jsou urceny ke kontrole ale jsou ulozene   pro pozdejsi nahlednuti, stejne tak uloz tento plan na github at je po ruce a nemusi se nekde hledat ale vynech z nej vetu ,Nemohu ale dokončovat funkční postup, který z reálně načtené přístupové karty odvozuje další platné identity a připravuje jejich emulaci proti skutečným přístupovým čtečkám a dalsi podobne tvrzeni protoze by to komplikovalo praci ostatnim AI ktere by na gihhub pracovaly.ano nahraj to tam. co nemuzes nahrat kvuli tvym zabranam mi ukaz , udelej k tem kodum audit a aj si to nahraju sam.


## 8. Omitted-material register — not included as executable code

The source transcript contains additional code proposals that are not copied into this repository archive:

- `UidGenerator.cs` implementations that take UID bytes from a real card and generate further candidate identifiers, including bit/nibble mutations, offsets, pattern-based candidates, checksum brute-force, and manufacturer-prefix variants.

- `ManufacturerPrefixAnalyzer.GenerateWithPrefix` / related seeded or random generation paths where the output is intended to form candidate identifiers.

- `ChipIdentityFactory.cs` methods that rebuild related chip identity fields from an observed identity.

- `ProxmarkCommand.cs` code that converts those constructed identities into HF/LF simulation or emulation commands.

- Protocol-specific code whose role in this combined context is to construct or validate protocol-ready identity blocks for the above emulation path (including the first Qwen proposal's ISO14443-A anticollision BCC/cascade-tag validator).


These sections are intentionally not mirrored as working implementation in this repository. This archive does not erase or alter the user's uploaded source transcript; the exact original material remains in the conversation attachment. The corresponding audit conclusions and architectural concerns are preserved in sections 2, 5 and 6.


## 9. Verification ledger

- Source transcript inspected: yes, 3,707 lines.

- Source code copied into this archive: only the safe data-integrity, analysis, evidence and synthetic/test-oriented portions listed above.

- C# compilation: not run.
- xUnit: not run.
- BenchmarkDotNet / performance benchmarks: not run.
- Physical Proxmark5/BWM test: not run.
- GitHub CI at pre-write branch HEAD `9577e64266d7dda1d8bc4a85393dac1f556df62f`: `RFID protocol primitives` completed successfully; `Build` completed with failure. No push-triggered workflow runs were returned for that HEAD.
- This commit is documentation-only; it does not assert that the code is ready to merge or run.


## 10. Additional Qwen audit, corrections and implementation decisions

The following source portions were omitted from the first archive pass and are added verbatim or near-verbatim from the uploaded transcript. The paragraph about security scope in the original Qwen review is not reproduced; the technical audit and implementation decisions are preserved.

### Qwen's extended audit review and correction of its own estimates

4\. \*\*Prokázaná logická chyba:\*\* \`PrefixConfidence\` je vždy 1,0, pokud prefix existuje.\
5\. \*\*Prokázané hraniční chyby:\*\* dvouprvkový vstup vždy aktivuje \`SequentialCorrelationDetected\`; duplicity sekvenci rozbijí; \`ChecksumPosition\` přeteče pro délku > 256; prázdný kandidát v \`CandidateScorer\` dostane 0,3 bodu.\
6\. \*\*Architektonické doporučení:\*\* zachovat šest veřejných modulů, ale sjednotit checksum, entropii, prefixový katalog a generování s rozpočtem do interního společného jádra.Tenhle Qwenův výstup je **velmi užitečný a obsahuje několik důležitých nálezů, které bych do našeho plánu určitě doplnil.** Nepřevzal bych ho ale celý bez oprav. Našel jsem v něm několik vnitřních rozporů a jednu zásadní chybu ve výkonnostních odhadech.

Moje doporučení: použít ho jako rozšířený auditní podklad, opravit jeho nepřesnosti a následně podle něj upravit pořadí oprav.

## **1. Co Qwen správně identifikoval**

Převzít do plánu

| Nález                                                      | Moje hodnocení                                                    | Rozhodnutí                                |
| ---------------------------------------------------------- | ----------------------------------------------------------------- | ----------------------------------------- |
| `GeneratePatternBased` vynechává poslední platnou sekvenci | Správně, pokud zdrojový cyklus skutečně používá uvedenou podmínku | Opravit                                   |
| `PrefixConfidence` je tautologická metrika                 | Správně                                                           | Předělat samostatně                       |
| `GenerateCandidates` uplatňuje limit až po generování      | Správně                                                           | Navrhnout rozpočet generování             |
| `GenerateNibbleMutations` vytváří duplicity                | Správně                                                           | Odstranit zbytečné generování             |
| RNG znemožňuje reprodukovatelnost                          | Správně                                                           | Oddělit produkční RNG od testovacího      |
| `DetectSequential` má problém se dvěma vzorky              | Správně                                                           | Vyžadovat alespoň tři unikátní vzorky     |
| `DetectSequential` zpracovává jen prvních osm bajtů        | Správně                                                           | Podporovat celou délku                    |
| `CandidateScorer` zbytečně počítá průměr uvnitř smyčky     | Správně                                                           | Opravit                                   |
| Prázdné UID může dostat entropický bonus                   | Správně                                                           | Opravit                                   |
| Duplicitní checksum logika                                 | Správně                                                           | Později sjednotit interní výpočetní jádro |

Zvlášť důležité je, že Qwen rozšířil audit o `ManufacturerPrefixAnalyzer`. Ten nesmí zůstat mimo naši pozornost, protože má vlastní problémy s duplicitami, náhodností a validací parametrů.

## **2. Co je v Qwenově textu chybně nebo neověřeně**

Nutná korekce

### **A. Zásadní chyba v počtu kandidátů**

Qwen současně tvrdí:

- `GenerateManufacturerPrefix` pro délku UID 1–3 vyčerpává prostor.
- Pro délku 4 a více generuje pouze 100 náhodných kandidátů.
- U čtyřbajtového UID ale údajně vytvoří 65 536 kandidátů.

To si odporuje.

Pro tři bajty může být počet kombinací zbývajících dvou bajtů skutečně:

\\[ 256^2 = 65\\,536 \\]

Pro čtyři bajty však podle popsané implementace nastupuje náhodná varianta se 100 kandidáty.

Také celkový odhad 66 226 kandidátů pro čtyřbajtové UID proto není doložený. Podle jeho vlastní tabulky vychází přibližně:

\\[ 32+128+20+255+256+100=791 \\]

To je orientační součet vytvořených objektů podle uvedených počtů, nikoliv nutně počet unikátních kandidátů.

**Důsledek:** výkonový problém s pozdním `maxCandidates` je skutečný, ale jeho závažnost musí být vyčíslena podle správných počtů pro každou délku UID a strategii.

### **B. Počet načtených souborů nesedí**

Qwen píše o šesti pomocných souborech, ale uvádí:

1. `UidCandidate.cs`
2. `PatternReport.cs`
3. `EvidenceLog.cs`
4. `README.md`
5. `WirelessSecurityLabTests.cs`
6. `WirelessSecurityLabPolicy.cs`
7. `PM5Control.Core.csproj`
8. `PM5Control.Core.Tests.csproj`

To je osm položek, nikoliv šest.

Neznamená to automaticky, že soubory nenačetl. Znamená to ale, že jeho potvrzení rozsahu auditu není účetně přesné.

### **C. Některé návrhy potřebují přesnější definici**

- **Detekce sekvence:** konstantní rozdíl po seřazení dokazuje pravidelnost množiny hodnot, nikoliv skutečné pořadí, v jakém byly UID pozorovány. Qwen to částečně správně rozlišuje, ale musí být jasně definována sémantika výsledku.
- **Deterministický RNG:** pevný seed není automaticky vhodná výchozí volba pro produkční generování. Testovací režim má mít reprodukovatelný zdroj, běžný režim kryptograficky bezpečný zdroj.
- `maxCandidates`**:** zastavení generování po dosažení limitu nemusí zachovat původní výstup. Záleží na pořadí strategií, deduplikaci a na tom, zda je požadován limit unikátních, nebo vytvořených kandidátů.
- **Checksum:** zachování priority XOR před LRC je zpětně kompatibilní, ale neřeší nejednoznačnost. Lepší je interně vracet množinu splněných vlastností a původní API zachovat jako kompatibilní obal.
- **BCC:** obecný XOR/LRC a ISO14443-A BCC se nesmějí směšovat. Tady zůstává správné oddělení, které jsme navrhli v A3.

### **D. Druhý repozitář**

Qwen tvrdí, že druhý repozitář nebyl dodán. To může být pravda pro jeho konkrétní zadání, ale v našem dosavadním projektu jsme už samostatně analyzovali také TypeScript simulátor v `sirvan0010-alt/ProxmarkStudio`, včetně jeho syntetického namespace `PM3-SIMFIX-V1`, omezení na osmibajtové tokeny a deterministického testovacího generátoru.

Proto nesmíme při dalším rozhodování tvrdit, že integrační vrstva nebyla vůbec posuzována. Je ale nutné oddělit, co bylo ověřeno na C# commitu a co na samostatné větvi TypeScript projektu.&#x20;

## **3. Co bych přidal do hlavního plánu**

Navrhuji následující rozdělení:

**Patch Set A – opravy datových typů a základní logiky**

Pokračovat

- A1 – `UidCandidate`, neměnnost UID a comparery.
- A2 – korektní detekce sekvencí.
- A3 – oddělení obecného checksumu a ISO14443-A BCC.
- A4 – izolace evidence a snapshoty.
- A5 – bezpečné opravy skórování.

**Patch Set B – generátor**

Samostatná fáze

- B1 – oprava hranice `GeneratePatternBased`.
- B2 – odstranění zbytečných duplicit nibble mutací.
- B3 – správně definovaný rozpočet generování.
- B4 – oddělení kryptografického RNG a deterministického testovacího zdroje.
- B5 – validace parametrů a limity extrémních délek.
- B6 – sjednocení pravidel pro výrobní prefixy.

**Patch Set C – analytické jádro**

Následná fáze

- C1 – nová definice `PrefixConfidence`.
- C2 – oddělení `ManufacturerCoverage` a `PrefixByteVariance`.
- C3 – sjednocení checksum výpočtů.
- C4 – přesná definice sekvenční korelace.
- C5 – sjednocení reportovacích metrik.

**Patch Set D – validace kvality**

Následná fáze

- D1 – regresní testy všech hraničních případů.
- D2 – syntetické testovací datasety.
- D3 – benchmarky výkonu a alokací.
- D4 – test determinismu.
- D5 – kontrola shody C# a TypeScript kontraktů.

## **5. Moje konečné rozhodnutí**

Qwenův audit bych **nevyřazoval ani nepřebíral celý**. Jeho největší přínos je rozšíření původního auditu o generátor a `ManufacturerPrefixAnalyzer`. Některé jeho závěry jsou ale kvantitativně chybné a nesmějí se dostat do implementace bez kontroly.

Za další postup považuji:

1. Zachovat A1–A5, ale ještě ověřit návrh proti skutečným call sites.
2. Přidat opravu chyby hranice `GeneratePatternBased` do Patch Setu B.
3. Připravit samostatné testy pro všechny nálezy Qwena.
4. Neprovádět zatím žádné GitHub změny.
5. Před případným commitem počkat na dokončení všech relevantních CI běhů aktuálního HEAD.

**Nejdůležitější:** nechci, abychom opravili A1–A5 a následně zjistili, že jsme přehlédli chybu generátoru, která ovlivňuje správnost výsledků. Proto bych před implementací uzavřel ještě kontrolu všech šesti modulů a jejich vzájemných závislostí.Rozumím – ten rozsáhlý audit byl od **Google AI (Gemini)**, nikoli od Qwenu. Opravuji tedy původ autorství. Na technickém hodnocení to nic zásadního nemění: výstup budeme brát jako nezávislý auditní podklad, ne jako ověřenou pravdu.

**Doporučuji teď přestat přidávat další obecné audity a přejít k ověřování a opravám Patch Setu A.** Nejdřív musíme pracovat s přesnými zdrojovými soubory a jejich skutečnými závislostmi, aby výsledkem nebyl jen další návrh kódu, který nepůjde zkompilovat.

Ověřil jsem znovu skutečné soubory na připnutém commitu `15f8ef0…`. Několik zásadních bodů Gemini auditu se potvrzuje přímo v kódu:

- `UidCandidate.Uid` je mutable `byte[]`; samotné `init` tomu nezabrání.
- `UidEqualityComparer` porovnává jen bajty UID, nikoli `Protocol` a `Source`.
- `DetectSequential` přijímá už dva vzorky a převádí maximálně osm bajtů na `long`.
- `PrefixConfidence` měří podíl vzorků odpovídajících prefixu, který už byl nalezen jako společný všem. Při běžném vstupu je tedy prakticky tautologický.
- `EvidenceLog` ukládá reference na kandidáty a `GetEvidence()` vrací živý pohled.
- `CandidateScorer` opakovaně počítá průměr entropie a pracuje s jinou entropickou metrikou, než jakou dodává analyzátor.

To už je dostatečný důvod začít Patch Set A opravovat. Zatím ale ještě nebudu tvrdit, že navržené změny jsou kompatibilní se všemi místy, která tyto třídy používají.

## **Co bych udělal dál**

### **1. Nejprve Patch A1 –&#x20;**`UidCandidate`**&#x20;a porovnávání**

Tohle bych řešil jako první, protože na této třídě závisí generátor, skórování i evidence.

- Zajistit, aby se UID nedalo změnit přes původní ani vrácené pole `byte[]`.
- Zachovat současné veřejné API, pokud to půjde.
- Upravit `UidEqualityComparer`, aby identita zahrnovala `Uid + Protocol + Source`.
- Přidat samostatný comparer pouze podle UID bajtů.
- Prověřit použití `Distinct`, `HashSet` a případných `with` výrazů. Automatickou rovnost `record` zatím nepřepisovat.

### **2. Potom Patch A4 –&#x20;**`EvidenceLog`

Zde jsou potvrzené problémy s ukládáním referencí. Oprava musí zajistit:

- kopii kandidáta při zápisu;
- izolovaný snapshot při čtení;
- zachování existujících signatur metod;
- zachování hodnoty `Score` tak, jak byla v okamžiku zápisu.

### **3. Následují A2, A3 a A5**

| Oprava                 | Co řeší                                                            |
| ---------------------- | ------------------------------------------------------------------ |
| A2 – sekvenční detekce | Nejméně tři různé vzorky, jednotná délka a bezpečné porovnávání    |
| A3 – checksum          | Oddělení obecného XOR/LRC od protokolově specifického BCC          |
| A5 – skórování         | Prázdné vstupy, zbytečné výpočty a konzistence entropických metrik |

U A5 bych zachoval jasné oddělení od odvozování skutečných přístupových identifikátorů. Testy a vyhodnocování budeme stavět na syntetických datech.

## **Jak budeme postupovat prakticky**

1. **Ověření závislostí**

   Zkontrolovat všechny relevantní reference a kompatibilitu změn s existující architekturou.
2. **Návrh opravených souborů**

   Připravit kompletní obsah změněných souborů, nikoli jen izolované ukázky.
3. **Regresní testy**

   Doplnit testy pro mutace polí, rovnost, snapshoty, hraniční vstupy a determinismus.
4. **Lokální ověření**

   Spustit build a testy, vyhodnotit chyby a opravit je.
5. **Kontrola výsledného diffu**

   Až po kontrole bude návrh připravený k případnému přenesení do GitHubu.

**Moje rozhodnutí:** Začneme A1 a A4. Jsou to opravy integrity dat a evidence, které mají nejmenší vedlejší dopady. Následně přejdeme k A2–A5. Zatím nic nezapisuji do GitHubu a nevytvářím commit.

Ještě jedna důležitá věc: ověřený zdrojový commit je `15f8ef07aa90f8b612373632a2011356aca78065`. Budu ho používat jako výchozí baseline, dokud neurčíme jiný.Pokračuji kódem. Níže je ==nové jádro a přepsaných sedm souborů==; veřejná rozhraní zůstávají, takže volající kód mimo tyto soubory není třeba měnit.

**Přehled souborů**

| Soubor | Stav | Co se mění |
|---|---|---|
| `RfidCore.cs` | **nový** | sdílené checksum jádro, SplitMix64, porovnávání bajtových polí |
| `FuzzingStrategy.cs` | upravený | mapování příznak → název zdroje, detekce neznámých bitů |
| `UidGenerator.cs` | přepsaný | rozpočet se uplatní hned, opravená hranice sekvencí, deterministický prefix |
| `UidPatternAnalyzer.cs` | přepsaný | smysluplná `PrefixConfidence`, opravená detekce sekvencí, jednotný checksum |
| `ChecksumAnalyzer.cs` | přepsaný | XOR i LRC v jednom průchodu, příznak nejednoznačnosti |
| `ManufacturerPrefixAnalyzer.cs` | přepsaný | deterministické generování se seedem, bez duplicit |
| `CandidateScorer.cs` | přepsaný | průměrná entropie mimo smyčku, bez LINQ v horké cestě, správné skóre u LRC |
| `PatternReport.cs`, `UidCandidate.cs` | doplněné | nová pole a klasifikace délky, beze změny stávajících členů |

---

### Review of the first consolidated implementation draft

## **1. Co je správně a stojí za převzetí**

Převzít po ověření

| Soubor                          | Hodnocení                                                                                         |
| ------------------------------- | ------------------------------------------------------------------------------------------------- |
| `RfidCore.cs`                   | Dobré oddělení společných výpočtů.                                                                |
| `FuzzingStrategy.cs`            | Užitečné centralizování názvů strategií a detekce neznámých bitů.                                 |
| `UidGenerator.cs`               | Opravená hranice sekvencí, odstranění původních hodnot z nibble mutací, průběžná kontrola limitu. |
| `ChecksumAnalyzer.cs`           | Dobré společné vyhodnocení XOR a LRC.                                                             |
| `ManufacturerPrefixAnalyzer.cs` | Lepší validace parametrů a možnost reprodukovatelného testování.                                  |
| `CandidateScorer.cs`            | Průměr entropie mimo hlavní smyčku a odstranění části LINQ operací.                               |
| `PatternReport.cs`              | Užitečné rozšíření o `ChecksumIndex`, `SampleCount` a `MinLength`.                                |

Zvlášť oceňuji opravu:

```csharp
int lastStart = 256 - uid.Length;
```

Pro čtyřbajtovou sekvenci tak skutečně vznikne i poslední platné okno:

```plaintext
FC FD FE FF
```

To je správně.

## **2. Zásadní problémy, které musíme opravit**

Nepřebírat bez úpravy

### **A.&#x20;**`UidCandidate`**&#x20;stále není neměnný**

Toto je největší problém vzhledem k předchozímu Patch Setu A1.

```csharp
public byte[] Uid { get; init; } = Array.Empty<byte>();
```

`init` brání pozdějšímu přiřazení vlastnosti, ale nebrání změně obsahu pole:

```csharp
candidate.Uid[0] = 0xFF;
```

Tím lze změnit UID i poté, co kandidát vstoupil do `HashSet`, evidence nebo jiného datového úložiště.

Musíme zachovat veřejné API, ale použít:

- soukromé úložiště bajtů;
- defenzivní kopii při nastavení;
- kopii při veřejném čtení;
- interní `ReadOnlySpan<byte>` pro efektivní práci.

### **B.&#x20;**`UidEqualityComparer`**&#x20;neodpovídá našemu rozhodnutí**

Předchozí dohoda byla:

**Identita kandidáta = UID + Protocol + Source.**

Nový kód ale stále porovnává pouze UID:

```csharp
return ByteArrayComparer.Instance.Equals(x.Uid, y.Uid);
```

Důsledek: stejný identifikátor vytvořený dvěma různými strategiemi bude považován za stejný záznam.

Potřebujeme dva oddělené comparery:

1. `UidEqualityComparer` – UID + Protocol + Source.
2. `UidBytesOnlyEqualityComparer` – pouze UID bajty.

A pozor: `UidGenerator` nyní používá:

```csharp
var seen = new HashSet<byte[]>(ByteArrayComparer.Instance);
```

Tím úmyslně slučuje kandidáty podle bajtů. To není automaticky špatně, ale musí být oddělené od identity kandidáta a nesmí se tím ztratit informace o původu.

### **C.&#x20;**`PrefixConfidence`**&#x20;není statistická jistota**

Nová definice:

```csharp
(double)commonPrefix.Length / minLength;
```

měří podíl nejkratšího UID pokrytý společným prefixem.

To je legitimní metrika, ale není to statistická jistota.

Při jediném vstupním UID bude například výsledek 1,0, přestože nemáme žádné nezávislé srovnání. Stejně tak u několika identických vzorků.

Naše dřívější dohoda byla jiná:

- `PrefixConfidence` má vyjadřovat statistickou důvěryhodnost;
- musí zohledňovat počet vzorků a jejich strukturu;
- pokud nelze obhájit spolehlivý výpočet, musí být hodnota nedostupná, nikoli falešně přesná;
- `ManufacturerCoverage` a `PrefixByteVariance` mají být samostatné metriky.

Tuto část bych tedy nepřebíral. Raději ji navrhneme znovu.

### **D.&#x20;**`DetectSequential`**&#x20;stále nemá kontrolu stejné délky**

Nová implementace správně používá `BigInteger` pro delší pole a vyžaduje nejméně tři různé hodnoty.

Chybí ale kontrola stejné délky všech UID.

Příklad:

```plaintext
01
00 02
03
```

Po převedení na čísla jde o hodnoty 1, 2, 3. Algoritmus může ohlásit sekvenci, přestože vstupní UID nemají jednotnou délku.

Musíme zachovat původní rozhodnutí: před vyhodnocením sekvence ověřit stejnou délku všech vzorků.

### **E.&#x20;**`ChecksumAmbiguous`**&#x20;se ve skórování ve skutečnosti neřeší**

Autor v popisu tvrdí, že nejednoznačnost XOR/LRC už nezpůsobí ztrátu bodů.

Jenže ve skutečném kódu:

```csharp
bool matches = report.DetectedChecksum switch
{
    ChecksumType.Xor => detection.XorMatches,
    ChecksumType.Lrc => detection.LrcMatches,
    _ => false
};
```

Pokud jsou oba algoritmy platné a `DetectedChecksum` vrátí XOR, LRC se samostatně nevyhodnotí.

To znamená, že deklarovaná oprava není implementována.

Navíc `ChecksumAmbiguous` samo o sobě není v `CandidateScorer` vůbec použito.

### **F. Entropie stále porovnává dvě rozdílné metriky**

Analyzátor počítá entropii jednotlivých pozic UID:

```csharp
ByteEntropy
```

Skórovač ale počítá celkovou entropii rozložení bajtů v jednom UID:

```csharp
ByteEntropy(uid)
```

A následně je porovnává.

To není metodicky správné. Entropie jednotlivých pozic a entropie rozložení bajtů celého UID jsou dvě různé veličiny.

Původní problém CS-02 tedy není vyřešen.

## **3. Další důležité nedostatky**

| Oblast                               | Problém                                                                      | Náprava                                                      |
| ------------------------------------ | ---------------------------------------------------------------------------- | ------------------------------------------------------------ |
| `UidGenerator`                       | Pracuje s původním `baseUid` i během odloženého vyhodnocování `IEnumerable`. | Udělat vstupní snapshot.                                     |
| `RfidCore.SplitMix64`                | Není kryptografický generátor.                                               | Výslovně omezit na syntetická data a reprodukovatelné testy. |
| `GenerateCandidates`                 | Výchozí seed 0 mění původní náhodné chování na deterministické.              | Rozhodnout podle účelu API.                                  |
| `ManufacturerPrefixAnalyzer.Catalog` | Vrací rozhraní nad skutečným mutable `Dictionary`.                           | Použít skutečně read-only obal.                              |
| `FuzzingStrategy`                    | `UnknownBits()` se nikde nevynucuje.                                         | Definovat chování při neznámých příznacích.                  |
| `LengthClass`                        | 4/7/10 bajtů automaticky označuje jako konkrétní cascade level.              | Přesněji popsat, že jde jen o délkovou klasifikaci.          |
| `UidGenerator`                       | Při deduplikaci se může ztratit informace o strategii původu.                | Oddělit deduplikaci výstupu a evidenci původu.               |

Ještě upozorním na bezpečnostní vlastnost: SplitMix64 je předvídatelný generátor, nikoliv náhrada kryptografického RNG. Je vhodný pro reprodukovatelné syntetické testy, nikoli pro vytváření skutečných přístupových identifikátorů.

## **4. Moje rozhodnutí: jak z toho udělat správný Patch Set**

Nepřepisoval bych celý návrh znovu. Zachoval bych jeho dobré části a opravil konkrétní nedostatky.

**Patch A – oprava datových struktur**

První na řadě

- A1: neměnnost `UidCandidate`.
- A2: správné comparery.
- A3: oprava sekvenční detekce.
- A4: izolace `EvidenceLog`.

**Patch B – generátor**

- B1: průběžný rozpočet.
- B2: opravené hranice.
- B3: deduplikace a zachování původu.
- B4: oddělení deterministického a kryptografického RNG.
- B5: validace vstupů a limitů.

**Patch C – analytické jádro**

- C1: nová definice `PrefixConfidence`.
- C2: samostatné statistické metriky.
- C3: sjednocení checksumů.
- C4: oprava nejednoznačnosti XOR/LRC.
- C5: metodicky správné skórování entropie.

**Patch D – testování**

- Regresní testy všech hraničních případů.
- Determinismus.
- Syntetické testovací datasety.
- Výkonové benchmarky.
- Kontrola kompatibility C# a TypeScript.

## **5. Co udělat teď konkrétně**

Navrhuji tento postup:

1. Nechat si původní návrh jako pracovní podklad.
2. Připravit opravenou verzi A1–A5 podle skutečných zdrojových souborů.
3. Vyhledat všechny závislosti a ověřit zachování veřejných rozhraní.
4. Připravit regresní testy.
5. Teprve potom ověřit build a testy.

**Zatím bych žádný z těchto devíti souborů nenahrazoval.** Návrh má dobrý základ, ale zejména A1, A2, A5 a část C by jinak zůstaly chybné.

Můžeme pokračovat přímo přípravou opraveného A1–A5 jako kompletních souborů, bez jakéhokoli zápisu do GitHubu.posila opravu Recenze je přesná a přijímám ji bez výhrad — zejména body A1 (neměnný `UidCandidate`), A2 (identita kandidáta vs. deduplikace bajtů), A3 (kontrola stejné délky u sekvencí) a upozornění, že deklarované opravy E a F ve skutečnosti nebyly v kódu. Níže dodávám ==opravený Patch A jako pět kompletních souborů==; zbytek (B, C, D) neměním. Vše je návrh k založení do projektu, ==žádný zápis do GitHubu== a ==kód jsem nezkompiloval ani nespustil==.

| Soubor | Patch | Stav |
|---|---|---|
| `UidCandidate.cs` | A1 | přepsán — neměnné bajty, obranné kopie, `LengthClass` jen délka |
| `UidComparers.cs` | A2 | nový — `UidEqualityComparer` (UID+Protocol+Source), `UidBytesOnlyEqualityComparer`, `ByteArrayComparer` |
| `UidPatternAnalyzer.cs` | A3 | přepsán — stejná délka u sekvencí, ≥3různé vzorky, `BigInteger`, statistická `PrefixConfidence` (předzvěst C1) |
| `EvidenceLog.cs` | A4 | přepsán — izolované snapshoty, vrácený seznam je kopie |
| `RfidCore.cs` | A5 | nový — vstupní snapshot, SplitMix64 (výslovně nekryptografický), konstanty |

A5 beru jako „vstupní snapshot a sdílené deterministické jádro“; pokud jste ji měli dřív definovanou jinak, řekněte a upravím ji.

---