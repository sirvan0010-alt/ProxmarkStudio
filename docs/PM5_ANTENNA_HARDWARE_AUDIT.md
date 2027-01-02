# PM5 antenna controller and swappable antenna audit

Date: 2026-12-28

## Scope and pinned source

The current upstream reference checked for this audit is RfidResearchGroup/proxmark3 master at the time of review. Relevant files: client/src/cmdpm5.c, armsrc/appmain.c, common_arm/ant/ant_apis.h, the PM5 ANT Controller Technical Manual, and the PM5 hardware reference.

The current upstream client command is pm5 ant. Older clients/docs used hw ant_pm5; Studio follows the native client bundled with the app and does not silently rewrite commands. The current native command supports pm5 ant -m to read the map register and pm5 ant -m --set <u8> to write it. The native implementation reads the current register before an optional write. Studio additionally performs an independent read-back through the existing native command queue.

## What the controller controls

The antenna controller is an I2C slave at 7-bit address 0x51. Its map register 0x02 controls five LF carrier choices (125 / 134 / 250 / 375 / 500 kHz), HF and LF indicator LEDs, and High-Q / Low-Q.

The register has five mutually exclusive LF frequency bits. The documented fallback when all five bits are zero is 125 kHz. When multiple bits are set, controller priority selects the lowest frequency, but Studio rejects such ambiguous configurations. A write with no selected frequency is normalized to an explicit 125 kHz bit. High-Q is only effective at 125 or 134 kHz; Studio rejects High-Q at the other frequencies.

The low-level IO register 0x01 bypasses logical mapping arbitration and can diverge from the map register. Studio does not expose raw IO writes; it uses the recommended map register.

## What firmware can identify

The controller I2C register map documents 0xFE as an 8-byte pm5_antx signature and 0xFF as a 2-byte controller firmware version. These identify the antenna-controller chip and its firmware.

The current native pm5 ant command only reads/writes the IO register or map register; it does not expose reads of 0xFE or 0xFF. The current CMD_ANT_CONTROL_READ firmware handler selects only PM5_ANT_REG_IO or PM5_ANT_REG_MAP. There is therefore no verified Studio command for controller chip ID/version today.

Crucially, pm5_antx identifies the controller, not the connected antenna coil. The inspected firmware does not expose an antenna-coil model, serial number, type, impedance, tuning profile or external-antenna detection result. A reported is_pm5_std_ant capability indicates the standard PM5 antenna support path, not the identity of whichever coil is physically plugged in.

## Swappable and external antenna hardware

The PM5 hardware reference describes a standard dual-band HF/LF antenna. Compared with RDV4, it adds an antenna controller and uses the ICX301 removable interface to make antenna swapping practical. This establishes that the standard antenna assembly is replaceable. It does not establish that every arbitrary coil or third-party antenna is electrically/RF compatible.

Studio separates controller configuration from a physical antenna profile. The profile is a manual local note identifying the standard assembly or a user-described custom/swappable antenna. It is not inferred from firmware and is not a compatibility certification.

No arbitrary drive-voltage / pm5 fpga pwrpwm control is added. Upstream documentation warns that acceptable ranges are not established. No automatic antenna detection is claimed.

## Verification status

- Source and command semantics: verified against upstream source and controller manual.
- Automated software validation: tracked by the Smart Antenna CI.
- Physical connector/coil verification on the user's Kickstarter PM5 + BWM: not performed; hardware unavailable during this work.
- The Phase 2 extended HF antenna and any third-party external antenna remain a separate compatibility question. No range claim is made for the user's hardware revision.
