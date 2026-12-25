# RFID Research Engine golden fixtures

These immutable, synthetic-only fixtures are inputs to the production-backed P0/P1 golden runner.

- `01_dedup_cross_strategy_overlap.json` — exact profile-scoped key equality across strategy provenance.
- `02_bloom_false_positive_guard.json` — Bloom positives are hints; the exact set decides duplicates.
- `03_repro_seed_and_versions.json` — deterministic synthetic output for a fixed seed and version set.
- `04_unknown_profile_unverified.json` — unknown stays unknown; imported manifests are unverified and non-executable.
- `05_checksum_xor_lrc_edge_cases.json` — XOR-LRC is distinct from additive two's-complement LRC.
- `06_manifest_import_tamper_and_redact.json` — integrity tampering and sensitive export redaction.

Fixtures contain no customer credentials or captured identifiers. Change a fixture only with a documented protocol/contract reason and corresponding expected-behavior review; do not regenerate expected values simply to silence a failing test.
