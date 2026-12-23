# Proposal

## Why

OpenSpec 2.1 and later installs its skills in the user's home directory by default. A new project therefore has no agent directories for `openroad init` to detect, so without `--tools` it installs no skills, prints "Installed OpenRoad for no detected skill consumers", and exits 0. `openroad doctor` then reports the project as healthy.

## What Changes

- `init` and `update` exit non-zero, before changing any files, when no agents are requested, recorded, or detected.
- The error names the `--tools` option and the supported agents.
- `doctor` reports an installation that has no agents.
- `--tools none` explicitly installs the roadmap and config guidance without skills.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `agent-skill-installation`: Installation requires at least one agent or an explicit choice of none.

## Impact

CLI compatibility: `init` and `update` now exit 1 in a case that previously exited 0, so an installation with only a roadmap and config guidance now requires `--tools none`. Automation that passes `--tools` is unaffected. The manifest gains an optional `roadmapOnly` field, written only for `--tools none`; earlier releases ignore it. Existing installations without agents are repaired with `openroad update --tools <list>`, or kept as they are with `--tools none`. Rollback is reverting the release.

This proposal is linked to roadmap item `RM-007`, whose active OpenSpec change is `require-agents-on-install`.
