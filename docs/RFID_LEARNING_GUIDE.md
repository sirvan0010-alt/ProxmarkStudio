# RFID / NFC – výukový průvodce

Průvodce vysvětluje principy identifikace a paměti bez předpokladu, že všechny bezkontaktní čipy fungují stejně. Konkrétní vlastnosti se vždy ověřují podle přesného výrobce, označení čipu, revize a datasheetu.

## 1. Jak probíhá komunikace

Pasivní bezkontaktní karta obvykle nemá vlastní baterii. Anténa čtečky vytváří elektromagnetické pole. Karta z něj získává energii a odpovídá modulací pole nebo jiným způsobem definovaným standardem.

```mermaid
sequenceDiagram
  participant R as Čtečka
  participant C as Bezkontaktní čip
  R->>C: Pole a inicializace
  C-->>R: Odpověď / přítomnost
  R->>C: Výběr technologie a protokolu
  C-->>R: Protokolové údaje a identifikátor
  R->>C: Volitelná autentizace
  C-->>R: Výsledek autentizace
  R->>C: Čtení povolených aplikačních dat
  C-->>R: Data podle oprávnění
  Note over R,C: Identifikace není totéž co autentizace ani povolení vstupu
```

### Čtyři odlišné kroky

1. **Detekce:** čtečka zjistí, že se v poli nachází karta.
2. **Identifikace / výběr:** protokol zjistí technologii a identifikátor potřebný pro výběr.
3. **Autentizace:** podle typu karty může proběhnout kryptografické ověření.
4. **Rozhodnutí o přístupu:** přístupový řadič vyhodnotí oprávnění, stav karty, časová pravidla a další podmínky.

Čtečka, která přečte UID, tím ještě nedokázala, že karta je pravá. A úspěšná autentizace sama o sobě ještě nemusí znamenat povolený vstup.

## 2. LF a HF nejsou jeden systém

| Rodina | Typické pásmo | Příklady | Poznámka |
|---|---:|---|---|
| LF | přibližně 125/134 kHz | EM410x kompatibilní, některé HID Prox a další proprietární rodiny | Často jednoduchý identifikátor; bezpečnost závisí na konkrétní technologii |
| HF | 13,56 MHz | ISO/IEC 14443 A/B, ISO/IEC 15693, NFC | Mnoho odlišných protokolů, pamětí a bezpečnostních modelů |

Frekvence sama neurčuje bezpečnost. Dvě karty na 13,56 MHz mohou mít zcela odlišnou paměť, autentizaci i možnosti čtení.

## 3. Příklady čipových rodin

### MIFARE Classic

- Rodina karet podle ISO/IEC 14443-A.
- Paměť je organizována do sektorů a bloků; konkrétní kapacita závisí na variantě.
- Sektory mají přístupové podmínky a autentizační klíče.
- UID a výrobní oblast mají zvláštní postavení; možnosti změny závisí na konkrétní variantě čipu a nejsou obecnou vlastností celé rodiny.
- Starší proprietární kryptografický návrh má známá bezpečnostní omezení. Pro nové instalace je nutné posoudit alternativy a celý systém.

### MIFARE Ultralight / NTAG

- Rodiny s pamětí členěnou do stránek.
- Použití zahrnuje NFC štítky a jednoduché bezkontaktní aplikace.
- Podle varianty mohou existovat jednorázové bity, ochrana zápisu, heslová ochrana, čítače nebo jiné bezpečnostní funkce.
- Jednotlivé varianty Ultralight a NTAG nejsou zaměnitelné; neodvozujte vlastnosti jen z obecného názvu.

### MIFARE DESFire EV1 / EV2 / EV3

- Bezpečnější aplikační architektura s více aplikacemi a soubory.
- Podporuje kryptografickou autentizaci a řízení přístupu k souborům.
- Konkrétní algoritmy, profily a funkce závisí na generaci a konfiguraci.
- Identifikátor karty není náhradou za kryptografické ověření.
- Správa klíčů, diverzifikace, rotace a revokace jsou zásadní součástí návrhu.

### ISO/IEC 15693 – například ICODE

- HF technologie pro okolní pole a aplikace, které se liší od ISO14443.
- Paměť se často čte po blocích; existují různé typy ochrany a systémových informací.
- ICODE SLIX a další varianty mají odlišné funkce. Nepředpokládejte stejnou velikost paměti ani ochrany.

### LF identifikátory typu EM410x

- Typicky nesou pevný identifikační kód.
- Samotné přečtení kódu obvykle neprokazuje kryptografickou pravost.
- V systému, který rozhoduje pouze podle statického čísla, může být slabinou celý návrh přístupového systému, nejen konkrétní karta.

## 4. Co může čip obsahovat

Ne každý čip má všechny následující položky:

| Oblast | Co znamená | Proč na ní záleží |
|---|---|---|
| UID / sériové číslo | Identifikátor používaný při výběru karty | Není automaticky tajemstvím ani důkazem pravosti |
| Výrobní údaje | Informace z výroby, rodina, revize či interní data | Pomáhají identifikovat typ; formát je závislý na výrobci |
| Aplikační data | Záznamy, konfigurace aplikace, NDEF nebo vlastní soubory | Obsahují skutečná data aplikace |
| Přístupové podmínky | Kdo smí číst nebo zapisovat | Chybná konfigurace může zpřístupnit nebo zablokovat data |
| Kryptografické klíče | Tajemství používaná při autentizaci | Nesmí se zveřejňovat ani ukládat do běžných diagnostických reportů |
| Čítače a stavové bity | Počty použití, jednorázové bity, stavové příznaky | Některé změny jsou nevratné |
| Zámky / ochrana zápisu | Omezení změn paměti | Mohou být trvalé a po aktivaci nemusí jít vrátit |

## 5. Co je vhodné měnit a co ne

Toto je bezpečnostní a servisní rozhodovací pomůcka, nikoli návod k přepisování cizích karet.

| Položka | Obvyklý servisní přístup |
|---|---|
| Aplikační data | Měnit pouze v rámci vlastní aplikace, schváleného testu a po záloze |
| NDEF obsah | Lze spravovat u vlastních NFC štítků, pokud to dovolují přístupová práva |
| Přístupové podmínky | Měnit jen podle návrhu systému, s ověřeným plánem obnovy |
| Klíče | Spravovat bezpečným procesem výrobce/organizace, ne v diagnostickém exportu |
| UID / výrobní identifikátor | Považovat za identifikační údaj; nepřepisovat kvůli napodobení jiné přístupové karty |
| Jednorázové bity a zámky | Považovat za potenciálně nevratné; před změnou vyžadovat datasheet a výslovné schválení |
| Neznámé paměťové oblasti | Nezapisovat; nejdříve určit přesný typ a význam podle primární dokumentace |

Před každou legitimní změnou je třeba znát přesný čip, variantu, revizi, paměťovou mapu, přístupová práva, dopad na systém a možnost obnovy. Obecný název rodiny nestačí.

## 6. Jak poznat slabý přístupový systém

Nejdůležitější otázka není pouze „jaký čip je v kartě?“, ale „co přesně systém ověřuje?“.

- **Pouze UID:** řadič porovnává statický identifikátor. Kryptografická pravost karty tím není prokázána.
- **Kryptografická autentizace:** karta prokazuje znalost tajemství nebo provádí kryptografický protokol.
- **Smíšený režim / fallback:** systém může mít silnou cestu, ale v některém režimu přijmout i slabší identifikaci.
- **Neznámé:** chybí dostatečný důkaz. Neznámé se nesmí automaticky označit jako bezpečné.

Dále se musí posoudit komunikace čtečka–řadič. OSDP Secure Channel poskytuje ochranu, kterou běžné nešifrované Wiegand propojení neposkytuje. Ani zabezpečená karta a čtečka ale nezaručí bezpečný systém, pokud je slabě chráněný řadič nebo správa oprávnění.

## 7. Návrh výukových animací v aplikaci

Animace mají vysvětlovat princip, ne simulovat reálné tajné klíče nebo přístupové identity.

1. **Indukční napájení:** čtečka vytvoří pole, karta získá energii, odpoví.
2. **Průchod protokolem:** detekce → výběr → autentizace → aplikační data.
3. **Mapa paměti:** vizualizace sektorů/bloků, stránek nebo souborů podle zvolené rodiny.
4. **UID versus autentizace:** statické číslo se porovná s kryptografickým důkazem.
5. **Řetězec přístupu:** karta → čtečka → Wiegand/OSDP → řadič → rozhodnutí.
6. **Bezpečná změna konfigurace:** záloha → ověření typu → oprávnění → změna → kontrola → možnost obnovy.

Každá animace musí mít popisek, co je skutečný standard, co je zjednodušený model a co závisí na konkrétní variantě čipu.

## 8. Doporučené primární zdroje pro další rozšíření

- ISO/IEC 14443 – bezkontaktní karty proximity.
- ISO/IEC 15693 – karty vicinity.
- NFC Forum – specifikace NFC Forum Tag Types a NDEF.
- NXP – datasheety a aplikační poznámky pro MIFARE Classic, Ultralight, NTAG a DESFire.
- STMicroelectronics – datasheety a aplikační poznámky pro ST25.
- HID – technická dokumentace konkrétní rodiny HID credential.
- Proxmark3 Iceman – dokumentace klienta a zdrojové kódy pro podporu konkrétních příkazů.

Dokumentace výrobce konkrétního čipu má přednost před obecným popisem rodiny. Seznam podporovaných příkazů Proxmarku není totéž co seznam všech čipů, které lze bezpečně a úplně diagnostikovat.
