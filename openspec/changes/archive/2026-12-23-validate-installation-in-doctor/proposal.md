# Proposal

## Why

`openroad doctor` promises to validate the installation and roadmap, but only checks that the manifest exists and the roadmap parses. It reports Healthy after installed skills are deleted, config guidance is stripped, a dependency cycle is created, or an active item is linked to a change that does not exist.

## What Changes

- Doctor verifies that every managed skill file exists.
- Doctor verifies that every managed guidance entry is present in `openspec/config.yaml`.
- Doctor verifies that every active item's change exists under `openspec/changes/`.
- Roadmap validation rejects dependency cycles, which also applies to `next` and `start`.
- Doctor reports all problems in one run instead of stopping at the first.

## Capabilities

### New Capabilities

- `installation-health-check`: Defines what `openroad doctor` verifies and how it reports problems.

### Modified Capabilities

- `roadmap-workflow-cli`: Roadmap validation rejects dependency cycles.

## Impact

CLI compatibility: doctor's healthy output and options are unchanged, but projects that were incorrectly reported as healthy now exit non-zero. `next` and `start` now fail on a cyclic roadmap, as they already do for self-dependencies. No managed or persisted file format changes, so no migration is needed; `openroad update` repairs missing skills and guidance. Rollback is reverting the release.

This proposal is linked to roadmap item `RM-004`, whose active OpenSpec change is `validate-installation-in-doctor`.
