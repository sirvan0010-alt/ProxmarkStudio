# MIFARE Classic / Crypto1 — bezpečnostní přehled

Status: **studijní a obranná dokumentace; nejde o implementační návod k získávání klíčů**  
Datum revize: 2026-12-22

## 1. Rozsah a účel

Tento dokument shrnuje historické a kryptografické důvody, proč je MIFARE Classic s Crypto1 považován za prolomený, a vysvětluje rozdíly mezi hlavními rodinami publikovaných útoků. Je určen pro studium protokolu, audit zdrojového kódu a posuzování bezpečnosti vlastních systémů.

Neobsahuje provozní postupy, parametry, sekvence příkazů ani implementaci získávání klíčů nebo čtení cizích karet. Research Engine v tomto projektu zůstává v offline analytickém rozsahu.

## 2. Proč je Crypto1 slabý

Crypto1 je proprietární proudová šifra používaná v MIFARE Classic. Pracuje s 48bitovým interním stavem založeným na LFSR a nelineární filtrovací funkcí. Bezpečnostní problém není jediná izolovaná chyba: kombinují se slabiny samotné šifry, vlastnosti generátoru nonce a nedostatky v některých implementacích autentizačního protokolu.

Výzkum z let 2008–2010 ukázal, že utajení algoritmu neposkytuje skutečnou ochranu. Reverzní inženýrství čipu a matematická analýza umožnily popsat Crypto1 a následně publikovat praktické útoky.

## 3. Nonce, autentizace a parita — pojmy

- **Nonce (n_T):** hodnota generovaná kartou v autentizačním procesu. Její nepředvídatelnost a vztah mezi opakovanými hodnotami mají zásadní význam pro bezpečnost některých variant karet.
- **Crypto1 keystream:** pseudonáhodná posloupnost bitů odvozená z interního stavu šifry; používá se pro šifrování dat a souvisejících kontrolních bitů.
- **Parita ISO/IEC 14443-A:** na úrovni rámců se používá lichá parita pro každý datový bajt. V šifrované části komunikace se paritní bit odvozuje z plaintextu a následně se kombinuje s příslušným bitem keystreamu. Pozorování parity proto může v určitých chybných implementacích prozradit informaci o keystreamu.
- **NACK:** negativní potvrzení. U některých zranitelných implementací může mít šifrovaná chybová odpověď vlastnosti, které vytvářejí postranní informační kanál. Není správné předpokládat, že všechny karty odpovídají stejně.

Zjednodušené vysvětlení třífázové autentizace je vhodné pro výuku, ale konkrétní bitové formáty, pořadí a chování při chybě je nutné ověřovat proti příslušné dokumentaci a konkrétní revizi čipu.

## 4. Rodiny útoků — rozdíly a předpoklady

### Darkside

Darkside je známý jako útok, který za určitých podmínek nevyžaduje předem známý klíč. Využívá kombinaci opakovatelnosti počátečního nonce a informačního úniku při chybové odpovědi, zejména vlastností šifrovaného NACK a parity. Nejde o univerzální vlastnost všech MIFARE Classic karet: výsledek závisí na chování konkrétní implementace. Není přesné popisovat jej jako jednoduché „jeden pokus = jeden bit klíče“.

### Nested

Nested varianta předpokládá znalost alespoň jednoho platného klíče, který umožní navázat autentizační kontext. Útok těží ze slabého nebo předvídatelného generátoru nonce u příslušných starších či zranitelných implementací. Není správné zobecnit jej na všechny karty nebo tvrdit, že každý nonce má automaticky malou entropii.

### Hardnested

Hardnested je rodina metod určená pro situace, ve kterých běžný nested přístup založený na slabém PRNG nestačí. Výpočetní náročnost souvisí s kryptanalytickým filtrováním kandidátních stavů a efektivní implementací výpočtů; bitslicing umožňuje paralelní zpracování bitových operací na CPU SIMD jednotkách.

Důležitá terminologická oprava: hardnested nelze jednoduše definovat jako „nested s větším počtem nonce a šifrovaným NACK“. Je nutné rozlišovat konkrétní algoritmus implementovaný v Proxmark3 od samostatných akademických výsledků, například ciphertext-only analýzy hardened karet publikované Meijerem a Verdultem v roce 2015. Tato práce výslovně zkoumá útok bez spoléhání na dvě známé implementační chyby — slabý PRNG a šifrovanou chybovou zprávu.

### Static nested / static encrypted nonce

Jde o zvláštní skupinu variant spojených se statickými nebo opakovanými vlastnostmi nonce. Nesmí se zaměňovat s běžným nested útokem ani s každou kartou, která má „hardened“ PRNG. Novější výzkum zkoumá konkrétní variantu statického šifrovaného nonce; její použitelnost je závislá na přesném chování čipu.

### Dictionary / weak-key checks

Nejde o prolomení Crypto1. Jde o kontrolu známých slabých, výchozích nebo často používaných klíčů. Úspěch vypovídá o špatné správě klíčů v nasazení, nikoli o nové kryptografické slabině šifry.

## 5. Autopwn v Proxmark3 — co to znamená

V upstream klientovi Proxmark3/Iceman existuje příkazová funkce označená `hf mf autopwn`. Zdrojový kód ji popisuje jako automatizovaný proces obnovy klíčů pro MIFARE Classic. Orchestrace kombinuje několik metod kontroly a obnovy klíčů; při úspěšném získání potřebných klíčů může následovat také uložení obsahu karty do souboru a emulační paměti.

To je podstatný rozdíl proti pouhému „zjištění typu karty“: jde o aktivní práci s kartou a o funkci, která může vést k získání přístupových klíčů a obsahu paměti. Proto ji ProxmarkStudio v rámci současného projektového rozsahu nesmí zpřístupnit jako obecný příkazový passthrough ani spouštět na připojeném Proxmarku.

Zdroj pro ověření existence a role funkce (upstream, konkrétní prohlédnutý commit):
- https://github.com/RfidResearchGroup/proxmark3/blob/68c23b1a08a4ed1a72f4d703d9a6f52fdd9819e5/client/src/cmdhfmf.c
- https://github.com/RfidResearchGroup/proxmark3/blob/68c23b1a08a4ed1a72f4d703d9a6f52fdd9819e5/doc/commands.md

## 6. CPU, GPU, FPGA a NPU

Bitslicing a další optimalizace Crypto1 pracují převážně s bitovými operacemi, posuny, XOR/AND a stavovými přechody. CPU SIMD, GPU nebo FPGA mohou být pro takové úlohy vhodné podle konkrétní implementace a datového paralelismu.

NPU v běžném notebooku nebo telefonu je primárně navržena pro neuronové a tenzorové operace, typicky maticové násobení s nízkou přesností. Nelze proto očekávat automatické zrychlení Crypto1 analýzy jen proto, že zařízení obsahuje NPU. Teoretická možnost mapovat některé výpočty na jinou architekturu není důkazem praktického výkonového přínosu.

## 7. Dopady a obranná doporučení

- Nepoužívat UID jako jediný autentizační faktor.
- Nespoléhat na výchozí nebo sdílené klíče.
- Používat bezpečnou diverzifikaci klíčů a řídit jejich životní cyklus.
- Pro nové návrhy preferovat moderní karty a autentizační mechanismy s aktuálně uznávanou kryptografickou ochranou, například vhodné profily DESFire EV2/EV3 podle bezpečnostních požadavků.
- Kritické systémy mají ověřovat kryptografický důkaz a oprávnění, nikoli pouze přítomnost karty nebo její sériové číslo.
- Při auditu rozlišovat vlastnosti čipu, chyby čtečky, chyby integrace a chyby správy klíčů.

## 8. Hranice implementace v ProxmarkStudio

Povolený rozsah Research Engine:
- vysvětlující dokumentace a terminologický slovník;
- offline dekódování a analýza uživatelem dodaných trace souborů;
- syntetické testovací vektory a regresní testy parserů;
- detekce a vysvětlení slabých konfigurací bez pokusu o získání tajných klíčů;
- evidence zdrojů, verzí upstream a omezení.

Mimo současný rozsah:
- živé spouštění Darkside, Nested, Hardnested, Static Nested nebo Autopwn;
- získávání či ověřování tajných klíčů na reálné kartě;
- čtení, dumpování, klonování, zápis nebo replay obsahu karet;
- automatické předávání libovolných příkazů z UI do Proxmark hardwaru.

## 9. Vybrané akademické a primární zdroje

1. Karsten Nohl, David Evans, Starbug, Henryk Plötz — *Reverse-Engineering a Cryptographic RFID Tag*, USENIX Security 2008.  
   https://www.usenix.org/legacy/event/sec08/tech/full_papers/nohl/nohl_html/
2. Gerhard de Koning Gans, Jaap-Henk Hoepman, Flavio D. Garcia — *A Practical Attack on the MIFARE Classic*, CARDIS 2008.  
   https://arxiv.org/abs/0803.2285
3. Flavio D. Garcia et al. — *Dismantling MIFARE Classic*, ESORICS 2008.  
   https://doi.org/10.1007/978-3-540-85893-5_6
4. Christof Meijer, Roel Verdult — *Ciphertext-only Cryptanalysis on Hardened Mifare Classic Cards*, ACM CCS 2015.  
   https://cs.ru.nl/~cmeijer/publications/Ciphertext-only_Cryptanalysis_on_Hardened_Mifare_Classic_Cards-CCS_2015.pdf
5. *MIFARE Classic: exposing the static encrypted nonce variant*, IACR ePrint 2024/1275.  
   https://eprint.iacr.org/2024/1275

---

**Poznámka k přesnosti:** názvy útoků se v literatuře, nástrojích a komunitních textech někdy používají volně. Při technickém auditu je nutné vždy uvést konkrétní publikaci, variantu útoku, předpoklady a verzi implementace. Tento přehled proto nepředstírá, že všechny varianty fungují na každé kartě.
