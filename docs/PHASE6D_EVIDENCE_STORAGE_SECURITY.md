# Phase 6D — evidence, history and security

Implementation record for the Phase 6D fixes.

## INT-020 — evidence classification

New macro captures retain the complete native output and carry explicit metadata: `classification: heuristic`, `classificationMethod: text-regex-v1`, and `parserVersion: 1`. Protocol and outcome strings derived from output text are hints, not protocol verification. Legacy records without classification metadata remain readable and are unclassified; they are not retroactively verified.

## INT-021 — bounded persistence without silent loss

Macro history and work-order persistence use a conservative 4 MiB UTF-16 localStorage budget. A write that exceeds the budget fails before replacing the current value. The application does not truncate output, delete old entries, or silently apply retention. Browser quota errors still surface as write failures because other localStorage keys share the browser's quota. Work-order text fields are validated up to 1,000,000 characters; total serialized size is the authoritative cap.

## RE-005 — validation binding

An adoption's source must belong to its analysis. Every linked validation must refer to the same analysis and include the exact adopted source. Negative tests cover cross-analysis and cross-source references.

## INT-022 — BLE link versus client session

The UI exposes a separate BLE GATT link state. It is not inferred from the Proxmark client session or loopback bridge socket. Transport errors produce an unknown link state; only the BLE connection callback reports GATT disconnection. BWM battery voltage/percentage remains unavailable until a real, validated telemetry source is implemented; no estimated values are displayed.

## INT-023 — preservation and export redaction

Local evidence and history preserve native output. Redaction is an explicit export-time operation only. Legacy names that contain “redact” are compatibility aliases and do not redact persisted data.

## Verification boundaries

These changes do not validate physical BLE behavior or BWM battery telemetry on hardware. Those require a PM5/BWM device and must remain listed as hardware verification limitations. Reconnect lifecycle remains deferred to a relevant upstream Iceman fix.
