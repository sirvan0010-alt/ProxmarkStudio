# Android – životní cyklus a bezpečný provoz na pozadí

## Cíl

Udržet bezdrátovou relaci co nejstabilnější, ale nikdy neobětovat bezpečnost příkazové fronty kvůli tomu, aby spojení za každou cenu zůstalo otevřené.

## Chování

- Android `onStop` a WebView `visibilitychange` označí aplikaci jako background.
- Návrat do popředí přes `onResume` / `visibilitychange` obnoví foreground stav.
- Ve stavu background se zastaví periodické kontroly přítomnosti USB/SPP a stavové dotazy BLE/TCP. Tím se zabrání tomu, aby WebView soutěžil o jediný proud klienta během systémového uspání.
- Transport se při běžném přechodu do pozadí úmyslně nezavírá.
- Při návratu se znovu spustí odpovídající monitor a jednorázově ověří stav klientské relace.
- Přímý nový hardwarový příkaz ve stavu background je odmítnut okamžitě při zadání; nesmí zůstat čekat ve frontě na pozdější spuštění.
- Druhá kontrola probíhá i při vyzvednutí položky z fronty, takže příkaz zablokuje také přechod do background během čekání na předchozí operaci.
- Makro čeká mezi kroky na návrat do foreground. Již běžící nativní příkaz se nepovažuje za přerušený a není automaticky opakován.
- Uživatel může makro během čekání stále zastavit; abort signál ukončí čekání.
- Pokud Android proces ukončí, není garantováno zachování BLE socketu ani rozpracovaného makra. Po novém spuštění se relace ověří, ale žádný starý příkaz se nepřehraje.

## Baterie a výrobci telefonů

Výjimka z optimalizace baterie je uživatelské nastavení Androidu. Aplikace ji nesmí tajně ani automaticky povolit. Doporučený servisní postup:

1. Android Nastavení → Aplikace → Proxmark Studio → Baterie.
2. Pokud je volba dostupná, zvolit režim bez omezení / unrestricted.
3. V Xiaomi HyperOS/MIUI může být navíc potřeba povolit automatické spouštění a zkontrolovat další omezení běhu na pozadí.
4. Názvy a dostupnost položek se liší podle verze systému a regionu.

Výjimka baterie není záruka nepřetržitého BLE spojení. Android může aplikaci stále pozastavit nebo ukončit. Dlouhodobá komunikace i při zhasnutém displeji může vyžadovat foreground service s viditelným oznámením a odpovídající oprávnění; tato větev není součástí první implementace.

## Testovací scénáře

- Přechod do jiné aplikace a návrat.
- Zhasnutí a opětovné rozsvícení displeje.
- Přepnutí obrazovky během běžícího příkazu.
- Makro čekající mezi kroky; po návratu pokračuje bez opakování dokončeného příkazu.
- Zastavení makra během čekání na návrat.
- Ztráta BLE během background a ověření stavu po návratu.
- Android ukončí proces; po novém spuštění se staré příkazy nepřehrají.
- Ruční odpojení během pozastavení; po návratu se spojení samo neobnoví proti vůli uživatele.

## Foreground service pro bezdrátové spojení

- Při úspěšném navázání BLE nebo TCP/Wi-Fi relace se na Androidu spustí služba typu `connectedDevice`, pokud ji uživatel pro aktuální relaci nevypnul.
- Služba zobrazí trvalé oznámení s akcí „Vypnout ochranu na pozadí“. Tato akce zastaví pouze foreground service; neodpojí Proxmark a neodesílá mu žádný příkaz.
- Po použití akce se služba při návratu aplikace do popředí znovu sama nespustí. Znovu ji aktivuje až nové ruční připojení. Automatické opětovné připojení respektuje volbu uživatele.
- Při ručním odpojení nebo ztrátě relace se služba zastaví.
- Při návratu aplikace do popředí se služba znovu ověří/spustí, pokud je relace stále aktivní.
- Služba pouze zvyšuje prioritu procesu. Vlastní GATT spojení zůstává spravováno stávajícím BLE pluginem; služba sama nepřenáší data a neodesílá příkazy.
- Služba je záměrně `START_NOT_STICKY`: po ukončení procesu se nesmí předstírat, že stará relace stále existuje. Po novém spuštění se musí stav zařízení znovu ověřit.
- Oznámení obsahuje akci pro vypnutí ochrany na pozadí. Vypnutí služby samo o sobě neodesílá příkaz do Proxmarku a neukončuje BLE/TCP transport.
- Android 14+ vyžaduje oprávnění `FOREGROUND_SERVICE_CONNECTED_DEVICE` a deklarovaný typ služby. Služba se spouští pouze při aktivní aplikaci po uživatelském navázání spojení.
- Foreground service nezaručuje přežití při force-stop, restartu telefonu, vypnutí Bluetooth, ztrátě signálu ani agresivním zásahu výrobce systému.

## Omezení

Výjimku optimalizace baterie si uživatel nastavuje sám. Foreground service není ochrana proti force-stop ani hardwarovému odpojení. Hardware smoke testy na fyzickém telefonu a Proxmarku jsou stále nutné.
