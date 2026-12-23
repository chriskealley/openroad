## ADDED Requirements

### Requirement: Finish an archived roadmap item
The `openroad finish <roadmap-id>` command SHALL transition an active roadmap item to done and remove its work state after verifying that its linked OpenSpec change has been archived.

#### Scenario: Linked change is archived
- **WHEN** the requested item is active in any work state, its change is absent from `openspec/changes`, and a matching change exists in `openspec/changes/archive`
- **THEN** only that item's status is updated to done and its work state removed
- **THEN** its change link and unrelated roadmap content are preserved
- **THEN** the command exits with status 0

#### Scenario: Finish is retried
- **WHEN** the requested item is already done
- **THEN** the command succeeds as a no-op, reports that no mutation occurred, and exits with status 0

#### Scenario: Finish precondition fails
- **WHEN** the item is missing or neither active nor done, its change is still open or has no matching archive, or the roadmap is invalid
- **THEN** the command reports a specific diagnostic and exits with a non-zero status
- **THEN** the roadmap remains byte-identical

#### Scenario: Another mutation holds the lock
- **WHEN** a start or finish operation already holds the roadmap mutation lock
- **THEN** the command immediately reports the lock and exits with a non-zero status
- **THEN** the roadmap and the existing lock are unchanged

## MODIFIED Requirements

### Requirement: Provide a stable JSON contract
The `--json` option on `next`, `start`, and `finish` SHALL write exactly one JSON document to standard output for both success and failure, with no human-oriented text mixed into standard output.

#### Scenario: JSON success
- **WHEN** a JSON-mode command succeeds
- **THEN** output contains `schemaVersion`, `root`, the selected or updated `item`, and a `status` array
- **THEN** start output also contains the linked change and whether the roadmap changed
- **THEN** finish output also contains the archived change, or null when a done item has none, and whether the roadmap changed

#### Scenario: JSON failure
- **WHEN** a JSON-mode command fails
- **THEN** output contains the same stable envelope with a null item and at least one error diagnostic
- **THEN** the process exits non-zero
