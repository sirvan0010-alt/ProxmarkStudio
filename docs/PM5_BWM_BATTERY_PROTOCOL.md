# PM5/BWM battery telemetry — protocol and evidence record

**Application repository:** sirvan0010-alt/ProxmarkStudio  
**Application branch:** feature/wireless-workbench  
**Upstream firmware:** RfidResearchGroup/proxmark3  
**Pinned source revision:** 4a49d1d1cbbb48f2131ee94add03f95e98eb76a2  
**Last source audit:** 2026-12-27

## 1. Hardware path

The PM5 BWM power subsystem uses a BQ27427 fuel gauge (I²C 7-bit address 0x55, 8-bit form 0xAA) and an AW32001E charger (I²C 8-bit address 0x93).

The upstream firmware detects the charger at boot in bwm_detect_and_init(), records BWM presence and obtains telemetry through bwm_read_battery_info() in armsrc/bwm_charger.c.

## 2. Native command and binary response

The firmware defines CMD_PM5_BWM_GET_BATTERY = 0x0184 in include/pm3_cmd.h. The handler in armsrc/appmain.c calls bwm_read_battery_info() and replies with the packed bwm_battery_info_t structure.

The structure is 19 bytes, packed, with these offsets. The 16-bit members are serialized little-endian on the PM5 ARM target; signed fields use the native signed 16-bit representation:

| Offset | Size | Field | Meaning |
|---:|---:|---|---|
| 0 | 1 | bwm_present | Charger/BWM was detected |
| 1 | 1 | gauge_ok | Required gauge reads succeeded |
| 2 | 2 | soc_pct | State of charge, percent |
| 4 | 2 | voltage_mv | Pack voltage, mV |
| 6 | 2 | current_ma | Signed mA; positive charging, negative discharging |
| 8 | 2 | remaining_mah | Remaining capacity, mAh |
| 10 | 2 | full_charge_mah | Full-charge capacity, mAh |
| 12 | 2 | design_cap_mah | Configured Design Capacity, mAh |
| 14 | 2 | temp_c10 | Signed tenths of °C |
| 16 | 1 | charger_fault | AW32001E REG09 fault bits, mask 0x3F |
| 17 | 1 | charge_status | 0=not charging, 1=pre-charge, 2=charging, 3=done |
| 18 | 1 | health_pct | Firmware estimate from FCC / Design Capacity |

The separate CMD_CEP_STATUS = 0x0185 response embeds this battery structure together with CEP state and firmware version. ProxmarkStudio does not need CEP to read the battery report.

## 3. What ProxmarkStudio actually calls

The application-facing native bridge currently exposes the upstream command-line runner, not a raw SendCommandNG API. Therefore the Battery page deliberately uses the existing native command hw status.

On PM5 firmware built with BWM status support, SendStatus() invokes bwm_print_battery_status(). That routine and the 0x0184 handler share bwm_read_battery_info(), so the same firmware measurement function supplies both the human-readable status and the binary response. The hw version path also queries 0x0184 to determine BWM presence, but it does not expose the full telemetry to the application.

**Important distinction:** ProxmarkStudio parses the native hw status text. It does not claim to send 0x0184 directly or to decode a raw 19-byte packet in the UI. No second USB/BLE/TCP transport or duplicated firmware I²C implementation is added.

## 4. Evidence levels

- **Source verified:** the PM5/BWM hardware path, firmware read routine, command handler and display labels were inspected at the pinned upstream revision.
- **Protocol verified:** opcode 0x0184, the packed 19-byte structure, field offsets, signed current and units are defined in the upstream source.
- **Hardware verified:** **pending**. No live PM5+BWM capture was made as part of this software change. UI samples are labelled as firmware-reported; they are not labelled as physically verified.

A valid protocol definition does not prove that a particular physical device, battery, gauge calibration or firmware build returns correct values.

## 5. Measurement caveats

1. The firmware sets gauge_ok when the SoC and voltage reads succeed. It does not independently check the return value of every subsequent remaining-capacity, temperature and current read before assigning those fields. Those values must therefore remain firmware-reported, not hardware-verified.
2. Health is calculated as learned Full Charge Capacity divided by Design Capacity. Upstream explicitly warns that this estimate is not meaningful until the gauge has completed an Impedance Track learning cycle and the fitted-cell Design Capacity is correctly provisioned. The standard hw status output does not expose Design Capacity; an optional Gauge debug line can include it if the client's debug level was already enabled. ProxmarkStudio parses that line if present but never changes the debug level. A zero FCC is treated as unavailable; a reported 0% health remains valid when FCC is positive.
3. AW32001E REG09 is read-on-clear. Upstream reads it twice consecutively: first for latched history, then for live state. The UI does not issue a separate charger-register read. The charger detail line is emitted only at debug level or when a fault/FET condition is present; absence of that line is not evidence of no faults, so the UI says "not reported".
4. The app refreshes hw status every 15 seconds while connected and in the foreground, so BWM discovery is retried even when the first probe did not identify a battery. It uses the existing native command channel and skips refresh while the command queue is busy. It does not poll in the background.
5. The native status formatter omits a current value when absolute current is within its idle threshold; the parser leaves current null rather than fabricating 0 mA.
6. The feature is read-only from the application: it does not run pm5 bwm charge, setcap, vchg, or any charger/PM5 configuration write.

## 6. Physical validation checklist

Complete this only on an identified physical PM5+BWM unit and record PM5 firmware commit, BWM firmware version, hardware revision, test date and raw output.

- [ ] USB connected, BWM detected, fuel gauge responds.
- [ ] BLE connected, repeated samples remain coherent.
- [ ] Wi-Fi/TCP connected, repeated samples remain coherent.
- [ ] Charging state and positive current verified against a known charging condition.
- [ ] Discharging state and negative current verified against a known load.
- [ ] Voltage and temperature compared with independent instruments.
- [ ] Fuel-gauge unavailable state verified without zero-filling in the UI.
- [ ] Charger no-fault and safely reproducible fault states checked without deliberately creating unsafe electrical conditions.
- [ ] Polling does not interrupt a running command/macro or cause disconnect.
- [ ] Stale/error state appears after loss of telemetry and recovers after reconnect.

Until this checklist is completed, hardwareVerified remains false.
