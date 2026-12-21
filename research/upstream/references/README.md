# Upstream source research registry

This directory records upstream provenance and review decisions; it does not import upstream code into the application.

- `registry/repositories.json`: repositories and pinned revisions.
- `registry/sources.json`: file paths, exact content SHA-256, code layer, protocol, license/copyright status and line references.
- `registry/analyses.json`: analysis records and findings.
- `registry/validations.json`: test vectors, expected/actual results, decoder versions and evidence provenance.
- `registry/adoptions.json`: explicit adoption decisions.
- `schemas/`: JSON Schema 2020-12 documents.
- `reports/STATUS.md`: inventory and adoption status.

Evidence classes: `normative` (standard clause), `manufacturer` (exact chip documentation), `upstream` (implementation only), `independent` (independently sourced/verified), and `synthetic` (generated test data). Synthetic data alone cannot establish normative conformance.

## Adoption gates

No upstream code is copied automatically. An `adopt` decision requires a pinned source revision, reviewed-compatible file-level license, completed copyright/header review, validated analysis and passing linked tests with verified provenance. Repository-level license metadata is not a file-level review. Unknown licensing blocks adoption.

A new upstream commit creates a new source revision; historical records are not overwritten. SHA-256 values fingerprint the exact raw source bytes fetched from the pinned revision. CI checks registry structure, references and hash format; it does not fetch upstream over the network to recompute remote hashes.

Run `pnpm test:source-registry`. The dependency-free schema validator supports only its documented keyword subset and fails closed on unknown assertion keywords; it is not a full JSON Schema implementation.
