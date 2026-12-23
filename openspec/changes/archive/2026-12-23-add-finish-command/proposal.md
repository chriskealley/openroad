# Proposal

## Why

`openroad start` moves an item to active through a validated, locked transition, but completing the item after its OpenSpec change is archived is still a manual Markdown edit. Agents have to reimplement the rule that done items have no work state, and nothing checks that the change was actually archived.

## What Changes

- Add `openroad finish <roadmap-id> --json` to move an active item to done and remove its work state.
- Require the linked OpenSpec change to be archived before the transition.
- Match the lock, retry, atomic replacement, and JSON envelope behavior of `start`.
- Update the OpenRoad skill and README to use the command.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `roadmap-workflow-cli`: Adds the finish transition and extends the JSON contract to cover it.

## Impact

This adds one backwards-compatible public CLI command. Existing commands, their JSON output, roadmap semantics, and installation behavior are unchanged; the managed `openroad` skill text changes. No roadmap migration is required. Finished items use the existing done format, so rolling back the binary leaves valid roadmaps.

This proposal is linked to roadmap item `RM-006`, whose OpenSpec change is `add-finish-command`.
