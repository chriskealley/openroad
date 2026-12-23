# Spec Delta

## ADDED Requirements

### Requirement: Explain recovery from an existing mutation lock
When a roadmap mutation lock already exists, `openroad start` SHALL report how to determine whether the lock is stale and how to clear it, and SHALL NOT remove or replace that lock.

#### Scenario: Lock owner is recorded
- **WHEN** start finds an existing lock containing a process ID
- **THEN** the `roadmap_locked` diagnostic identifies the lock path, the process ID, and the creation time when recorded
- **THEN** it instructs the user to check the process on the machine or container that created the lock, to wait for a running owner, and to delete the lock and retry only once the owner has exited and no other mutation or recovery is in progress
- **THEN** the command exits with a non-zero status, leaving the lock and roadmap byte-identical

#### Scenario: Lock owner is not recorded
- **WHEN** start finds an existing lock that is empty or malformed
- **THEN** the `roadmap_locked` diagnostic instructs the user to delete the lock and retry only if no mutation or recovery is in progress for the project on any machine or container
- **THEN** the command exits with a non-zero status, leaving the lock and roadmap byte-identical

#### Scenario: Start is retried after a stale lock is cleared
- **WHEN** the user deletes a stale lock and repeats the start
- **THEN** the command proceeds under the normal start preconditions
