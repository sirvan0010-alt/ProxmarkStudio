# CI build matrix policy

This document records the fork's intentional CI/release matrix policy.

## Regular pull-request and branch validation

- Windows x64, Linux x64 and macOS ARM64 desktop builds remain enabled.
- Android universal and unsigned iOS validation remain enabled.
- Windows x86 is intentionally not built or published.
- macOS x64 is excluded from normal push and pull-request validation to avoid duplicating the macOS ARM64 build on the Intel runner.

## Version-tagged releases

- A `v*` tag adds macOS x64 to the dynamically generated desktop matrix, preserving the Intel/Rosetta release artifact.
- The release job continues to normalize and publish macOS x64 and ARM64 artifacts.
- Windows release assets are x64 only; x86 asset normalization is removed.
- The release job still waits for desktop, Android and iOS jobs.

## Guardrails

- This is a build-cost optimization only; it does not change application runtime behavior or protocol implementation.
- Keep Android, iOS, Windows x64, Linux x64 and macOS ARM64 validation in ordinary CI.
- Revisit Windows x86 only if a concrete supported-user requirement appears.
- Keep PR #4 in Draft; do not merge it without explicit approval.
