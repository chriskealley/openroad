# Changelog

All notable changes to OpenRoad are documented here.

## [Unreleased]

## [0.3.0] - 2026-12-23

### Upgrade notes

- If your project's `.openroad.json` lists no agents, `openroad update` and `openroad doctor` now fail until you run `openroad update --tools <list>` to install skills, or `openroad update --tools none` to stay roadmap-only. You only need to do this once.
- `openroad doctor` checks more than before, so a project or CI job that passed on 0.2.0 may now report problems. `openroad update` restores missing skills and config guidance.

### Added

- Add `openroad finish <id> --json` to mark an active item done once its linked OpenSpec change is archived, with the same locking, retry, and JSON behavior as `start`.
- Add `--tools none` to `openroad init` and `openroad update` to install the roadmap and config guidance without skills.

### Changed

- Update the OpenRoad skill to finish items through the CLI instead of a manual edit.
- Reject roadmap dependency cycles in `doctor`, `next`, `start`, and `finish`.
- Reject the reserved name `archive` as a change in `start`.

### Fixed

- Make `openroad doctor` fail when installed skills or config guidance are missing, or an active item links to a missing OpenSpec change. It now reports all problems in one run.
- Explain how to clear a stale `.openroad.lock` when `openroad start` or `openroad finish` reports `roadmap_locked`, including the recorded PID and creation time, and document the recovery steps in the README.
- Make `openroad init` and `openroad update` exit non-zero, without changing any files, when no agents are selected or detected. They previously reported success without installing any skills, which is the default outcome in a new project with OpenSpec 2.1 or later.
- Make `openroad doctor` report an installation that has no agents, unless it was set up with `--tools none`.

## [0.2.0] - 2026-09-19

### Added

- Add `openroad next --json` for deterministic, read-only eligible-work selection.
- Add `openroad start <id> --change <name> --json` for locked, atomic roadmap transitions that link existing OpenSpec changes.
- Add schema-versioned JSON success and failure envelopes for agent and script integration.
- Add idempotent start retries and structured diagnostics for unmet preconditions and lock contention.

### Changed

- Reject duplicate roadmap fields, reused change links, and change links on invalid lifecycle states.
- Update OpenRoad skills to use CLI-owned selection and start transitions.

## [0.1.2] - 2026-09-19

### Fixed

- Install Codex skills into the current `.agents/skills` project directory.
- Migrate only manifest-owned OpenRoad skills from the legacy `.codex/skills` location.

### Added

- Generate OpenSpec skills and commands for Codex, Claude, and Pi.
- Dogfood OpenRoad's roadmap and skills in this repository across all three agents.
- Exercise packaged releases against a project initialized by OpenSpec 1.13.1.

## [0.1.1] - 2026-09-19

### Added

- Adopt OpenSpec for planning and validating user-visible changes.
- Add project-specific OpenSpec context, artifact rules, and Codex workflow skills.
- Document the OpenSpec contribution workflow.

## [0.1.0] - 2026-08-25

### Added

- Initial OpenRoad CLI with installation, update, doctor, and removal commands.
