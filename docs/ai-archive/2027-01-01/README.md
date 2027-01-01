# AI import quarantine — 2027-01-01

## Provenance
- Original user-provided file: `Vložený text(20270101-180200).txt`
- Original size: 66,437 bytes; 1,306 lines.
- Source branch: `feature/wireless-workbench`
- Source HEAD: `6fb34760d408b7667a0945192c44aa5cd1deeb1f`
- Archive state: `UNREVIEWED`; not a production or release branch.

## Stored files
- `REPORT_REVIEWED.md`: report narrative, file mapping, source notes, findings, test observations and implementation status. Executable code fences are omitted from this reviewed copy.
- The branch snapshot preserves the existing `src/services/rfidIdentityModel.ts` work already present at the source HEAD.

## Not approved / not tested
- Candidate-generation and credential-enumeration implementations.
- HID identity-generation implementation.
- MIFARE dump-construction and credential-emulation-plan implementations.
- Proposed test suite and package-script changes in the source report.

## Review rules
- Treat AI-originated content as untrusted until independently reviewed.
- No automatic merge into `feature/wireless-workbench`, `feature/command-center-hybrid-ai`, or `main`.
- Technical claims in the report are claims, not verified facts.
- CI/build status is separate from archival integrity.
