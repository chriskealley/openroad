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

### Requirement: Reject ambiguous roadmap state
Roadmap validation SHALL reject duplicate fields within an item, change names linked from more than one item, and change links on lifecycle states where no OpenSpec change may exist.

#### Scenario: Ambiguous fields or links are present
- **WHEN** a roadmap contains a duplicate field, reused change name, or a change on a planned, ready, or cancelled item
- **THEN** doctor, next, start, and finish report validation failure
- **THEN** no start or finish mutation occurs

### Requirement: Reject dependency cycles
Roadmap validation SHALL reject dependencies that form a cycle and SHALL identify the items in the cycle.

#### Scenario: Items depend on each other
- **WHEN** a roadmap item depends on itself through one or more other items
- **THEN** doctor, next, start, and finish report the cycle and exit non-zero
- **THEN** no project file is modified

### Requirement: Explain recovery from an existing mutation lock
When a roadmap mutation lock already exists, `openroad start` and `openroad finish` SHALL report how to determine whether the lock is stale and how to clear it, and SHALL NOT remove or replace that lock.

#### Scenario: Lock owner is recorded
- **WHEN** start or finish finds an existing lock containing a process ID
- **THEN** the `roadmap_locked` diagnostic identifies the lock path, the process ID, and the creation time when recorded
- **THEN** it instructs the user to check the process on the machine or container that created the lock, to wait for a running owner, and to delete the lock and retry only once the owner has exited and no other mutation or recovery is in progress
- **THEN** the command exits with a non-zero status, leaving the lock and roadmap byte-identical

#### Scenario: Lock owner is not recorded
- **WHEN** start or finish finds an existing lock that is empty or malformed
- **THEN** the `roadmap_locked` diagnostic instructs the user to delete the lock and retry only if no mutation or recovery is in progress for the project on any machine or container
- **THEN** the command exits with a non-zero status, leaving the lock and roadmap byte-identical

#### Scenario: Command is retried after a stale lock is cleared
- **WHEN** the user deletes a stale lock and repeats the start or finish
- **THEN** the command proceeds under its normal preconditions
