# Changelog

All notable changes to this integration are documented in this file. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project
uses [semantic versioning](https://semver.org/).

Describe each change under `## [Unreleased]` as you make it. The Release
workflow moves that section under the version it ships, and the section becomes
the notes of the version's GitHub Release.

## [Unreleased]

## [1.1.1] - 2026-12-22

- Maintenance release, no functional change.

## [1.1.0] - 2026-12-08

### Added

- First version of the Bold Smart Lock integration, created from the Gladys JavaScript template.
- Bold account connection through OAuth2 (client ID and secret provided by Bold), with automatic token rotation.
- One device per Bold lock: lock feature (unlock through the Bold remote activation, lock again before the end) and battery level.
- Transport badge: cloud when a Bold Connect reaches the lock, unreachable otherwise, degraded without the remote opening permission.
- Scene triggers `battery_low` and `connection_changed`, scene actions `unlock`, `lock` and `refresh_locks`.
- `bold_lock` dashboard widget: lock state, battery, Bold Connect, firmware, Unlock and Lock buttons.
- "Test the Bold connection" button in the configuration.
- Documentation in English, French, German and Spanish, and a cover image.

### Changed

- `@gladysassistant/integration-sdk` checked at its latest version (0.16.1).

### Removed

- The template demo devices, the Open-Meteo weather example and their manifest entries.

[Unreleased]: https://github.com/prohand/gladys-bold-smart-lock/compare/v1.1.1...HEAD
[1.1.1]: https://github.com/prohand/gladys-bold-smart-lock/compare/v1.1.0...v1.1.1
[1.1.0]: https://github.com/prohand/gladys-bold-smart-lock/releases/tag/v1.1.0
