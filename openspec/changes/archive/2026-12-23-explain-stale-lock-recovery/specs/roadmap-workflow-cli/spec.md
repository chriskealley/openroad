# Spec Delta

## ADDED Requirements

### Requirement: Explain recovery from an existing mutation lock
When a roadmap mutation lock already exists, `openroad start` SHALL report how to determine whether the lock is stale and how to clear it, and SHALL NOT remove or replace that lock.

#### Scenario: Lock owner is recorded
- **WHEN** start finds an existing lock containing a process ID
- **THEN** the `roadmap_locked` diagnostic identifies the lock path, the process ID, and the creation time when recorded
- **THEN** it instructs the user to wait for a running owner, or to delete the lock and retry if the owner is no longer a running OpenRoad process
- **THEN** the command exits with a non-zero status, leaving the lock and roadmap byte-identical

#### Scenario: Lock owner is not recorded
- **WHEN** start finds an existing lock that is empty or malformed
- **THEN** the `roadmap_locked` diagnostic instructs the user to delete the lock and retry only if no start is running for the project
- **THEN** the command exits with a non-zero status, leaving the lock and roadmap byte-identical

#### Scenario: Start is retried after a stale lock is cleared
- **WHEN** the user deletes a stale lock and repeats the start
- **THEN** the command proceeds under the normal start preconditions
