# Proxmark Studio – architektura enginu

Tento dokument popisuje skutečný stav implementace ve větvi `feature/wireless-workbench`. Rozlišuje hotové moduly, simulace, podporu danou embedded klientem a funkce, které zatím nejsou implementované.

## 1. Vrstvy systému

```mermaid
flowchart TD
  UI[Vue UI: Workbench, Reader Analyzer, Identity Lab] --> Stores[Pinia stores]
  Stores --> Policy[Command policy and versioned catalogue]
  Policy --> Queue[Serialized command queue]
  Queue --> PM3[Proxmark client plugin]
  PM3 --> Transport[USB / BLE bridge / SPP / TCP]
  UI --> Sim[Offline synthetic research engine]
  UI --> Assess[Security and installation assessment]
  UI --> Ledger[Reader-scoped test ledger]
  Sim -. synthetic data only .-> UI
```

- **UI:** obrazovky pro připojení, katalog příkazů, vlastní tlačítka, makra, diagnostiku a hodnocení instalace.
- **Stores:** lokální stav aplikace, seznam maker, evidence a pracovní zakázky.
- **Command policy:** příkaz se posuzuje podle přesného katalogového záznamu, verze klienta a bezpečnostního schválení. Neznámý příkaz se automaticky nepovažuje za bezpečný.
- **Command queue:** jediný serializovaný proud. Příkazy se nesmějí překrývat.
- **Proxmark plugin:** aktuálně poskytuje připojení, odpojení, provedení příkazu, stream výstupu, stav, verzi a vstup.
- **Transport:** USB, BLE přes bridge, Bluetooth SPP a TCP. Skutečné možnosti závisí na sestavení aplikace, zařízení a klientovi.
- **Synthetic engine:** offline výzkumné scénáře. Je oddělený od RF adaptéru a jeho syntetické tokeny nejsou vstupem pro Proxmark.
- **Assessment / ledger:** strukturovaná evidence, výsledky testů a hodnocení instalace.

## 2. Katalog příkazů a kompatibilita

Katalog byl vytvořen z dokumentace embedded Iceman klienta připnutého na commit `86a854f88975fe39fcbea6e852518edbb53e2d74`. Obsahuje 1 141 dokumentovaných příkazů. Katalog uvádí zdroj, syntaxi, popis, kategorii a dostupné příklady.

Počet příkazů v katalogu neznamená, že každý příkaz podporuje každá deska Proxmark, firmware nebo připojený čip. Kompatibilita se musí ověřovat proti skutečnému klientovi, firmware a hardwaru.

AI plánovač dostává pouze omezený seznam ručně prověřených read-only příkazů. Automatizace používá přesnou politiku a zakazuje příkazy, které nejsou výslovně schválené pro automatické spuštění. Help text lze načíst z klienta a uložit lokálně pro konkrétní verzi; automatické odvozování všech parametrů a schémat výstupu zatím není kompletní.

## 3. Moduly a jejich účel

| Modul | Účel | Co skutečně dělá |
|---|---|---|
| Connection / BLE | Připojení a obnova relace | Serializuje BLE zápisy, sleduje stav BLE/TCP, omezeně obnovuje relaci; nikdy neopakuje předchozí RF příkaz |
| Custom buttons | Vlastní tlačítka | Ukládá uživatelské příkazy lokálně, před spuštěním používá centrální politiku |
| Macro engine | Vícekrokové postupy | Příkaz, čekání, podmínka, proměnná, výstup, simulace a bezpečné zastavení |
| Command catalogue | Znalost příkazů | Verze, syntaxe, zdroj, popis, riziko a ručně kontrolovaný allowlist |
| Reader Analyzer | Výuka klasifikace odpovědí | Zatím offline simulace se syntetickými scénáři, nikoli pasivní RF sniffer |
| Identity Lab | Testovací identity | Lokální evidence syntetických a zákazníkem vydaných testovacích identit; žádné RF vysílání |
| Synthetic Research Engine | Výzkum vzorů | Šest syntetických strategií, omezené generování, analýza entropie a metadat |
| Research device adapter | Diagnostika zařízení | Přesný read-only allowlist; výstup rediguje před uložením |
| Security assessment | Posouzení autentizace | Evidence a konzervativní klasifikace; ruční důkaz není označen jako automaticky potvrzený |
| Installation assessment | Kontrola celé instalace | Kontrolní seznam čtečky, řadiče, komunikace, napájení, prostředí a správy klíčů |
| Work orders | Zakázky | Lokální struktura zákazník–místo–dveře–čtečka–zakázka–evidence |

## 4. Synthetic Research Engine – šest strategií

Engine pracuje s vygenerovanými syntetickými vzorky, nikoli s odvozováním dalších funkčních identit z reálné karty.

1. Bitové změny – syntetické změny jednotlivých bitů ve fixture.
2. Nibble změny – syntetické změny čtyřbitových skupin.
3. Sekvenční hodnoty – deterministické pořadové hodnoty s pevně definovaným endian pořadím.
4. Vzorové hodnoty – testovací vzory pro analýzu rozložení.
5. Checksum varianty – pouze omezené XOR/LRC heuristiky; bez protokolových test vectors se netvrdí podpora BCC/CRC.
6. Manufacturer-prefix varianty – výukové hypotézy; neověřený prefix není důkaz výrobce ani typu karty.

Výstup je omezen na 500 syntetických kandidátů. Interní tokeny jsou namespacované jako `PM3-SIMFIX-V1`, nezobrazují se jako přístupové identifikátory a nelze je předat do Proxmark adaptéru. Evidence ukládá metadata, nikoli surové tokeny.

## 5. Skutečný diagnostický adaptér

Adaptér používá existující aktivní klientskou relaci a nepřipojuje druhý paralelní USB/BLE/TCP transport. Povolené diagnostické příkazy jsou přesně:

- `hw version`
- `hw status`
- `hw tune`
- `hf search`
- `hf 14a list`
- `hf 14a info`
- `hf 14b list`
- `hf 14b info`
- `hf 15 list`
- `hf 15 info`

Nejde o raw RF frame capture. Současný plugin neposkytuje obecný proud surových RF rámců ani simulátor čtečky.

## 6. Bezpečnostní model

- Diagnostika je read-only a používá přesný allowlist.
- Makra nesmějí spouštět příkazy mimo automatizační politiku.
- Neznámé nebo neprověřené příkazy se nepovažují za bezpečné.
- Výstup makra se průběžně bufferuje po celých řádcích a rediguje před zobrazením; kompletní výstup se znovu rediguje před uložením do historie nebo kontextu. Vzdálené AI požadavky mají samostatnou kontrolu citlivých dat.
- Lokální AI endpoint přijímá pouze loopback nebo explicitní privátní IP adresy a odmítá HTTP redirecty; hostname se nepovažuje automaticky za lokální.
- Firmware bez potvrzené shody SHA vyžaduje operátorské potvrzení; neobchází kontrolu klienta, přesné syntaxe ani risk review.
- Vybrané vysoce rizikové operace (emulace, ochrana heslem, tear/recovery, credential-analysis a `auto`, které může vyvolat `hf mf autopwn`) jsou blokovány i pro ruční rychlé akce.
- Syntetické identity se nesmějí zaměnit za reálné přístupové karty.
- Testy přístupu používají zákazníkem vydané testovací karty a předem definovaná očekávání.
- Engine neprovádí odhadování funkčních UID, brute-force, klonování cizích identit, obnovu klíčů, replay ani obcházení autentizace.

## 7. Co zatím není hotové

- Automatická validace každého katalogového příkazu na všech variantách Proxmark hardwaru.
- Kompletní parser help výstupů a očekávaných výstupních schémat.
- Obecný RF frame capture / reader simulator přes současný plugin.
- Automatické strojově potvrzené důkazy kryptografické autentizace.
- Plná podpora všech čipů a všech jejich příkazů – musí se ověřovat po technologických rodinách.
- Skutečné testy hardwaru a dlouhodobé testy BLE na různých telefonech.

Viz také [RFID Learning Guide](RFID_LEARNING_GUIDE.md), [Wireless Workbench Recovery](WIRELESS_WORKBENCH_RECOVERY.md) a [Security Hardening](SECURITY_HARDENING.md).
