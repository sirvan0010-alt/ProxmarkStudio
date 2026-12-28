# Security Policy

## Supported versions

Security fixes target the latest tagged release. The development branch is best-effort until a release is published.

## Reporting a vulnerability

Please use GitHub's **private vulnerability reporting** feature for this repository when it is available. If it is not enabled, contact the repository maintainers through a private GitHub communication channel. Do not publish exploit details in a public issue before maintainers have had a chance to investigate.

Include the affected version, operating system, relevant PM5/BWM firmware information, reproduction steps and impact. Avoid sending credentials, API tokens or raw RFID captures containing UIDs and keys through public issues.

## Scope

In scope:
- ProxmarkStudio desktop/Android application and its native bridge.
- PM5/BWM integration, command queue, cancellation and connection lifecycle.
- RFID protocol parsing, decoding, import/export and evidence handling.
- GitHub Actions, build and release workflows.

## Safe testing

Only test devices, tags, readers and systems that you own or are explicitly authorized to assess. Do not run RF, replay, authentication, write or denial-of-service tests against third-party access systems. Hardware testing should use an isolated test setup and approved test tags/readers.
