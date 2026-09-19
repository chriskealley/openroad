# Proposal

## Why

OpenRoad currently leaves roadmap selection and lifecycle mutation to agent-written Markdown edits, even though the CLI already contains the selection rules. Agents and scripts need deterministic, retry-safe commands with machine-readable output so they can coordinate work without reimplementing those rules.

## What Changes

- Add read-only `openroad next --json` selection with structured no-work and validation results.
- Add `openroad start <roadmap-id> --change <name> --json` to link an existing OpenSpec change and transition an eligible item atomically.
- Define stable JSON success and failure envelopes and corresponding text output.
- Strengthen roadmap validation for duplicate fields, invalid change placement, and reused change names.
- Serialize OpenRoad roadmap mutations and preserve unrelated Markdown content.
- Update installed OpenRoad skills to use the deterministic commands.

## Capabilities

### New Capabilities

- `roadmap-workflow-cli`: Defines deterministic roadmap selection and start transitions for humans, agents, and scripts.

### Modified Capabilities

None.

## Impact

This adds backwards-compatible public CLI commands and a versioned JSON interface. It changes roadmap validation by rejecting ambiguous documents that previously parsed with last-value-wins behavior. Existing valid roadmaps require no migration. Failed starts and retries must leave unrelated content unchanged; rollback is removal of the new commands without a persisted-data migration.

This proposal is linked to roadmap item `RM-003`, whose active OpenSpec change is `add-json-roadmap-workflow`.
