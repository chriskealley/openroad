# Proposal

## Why

A crashed `openroad start` leaves `.openroad.lock` behind and blocks every later start. The original design promised that diagnostics would identify the manual recovery path, but the error names only the file and the README does not mention it.

## What Changes

- Extend the `roadmap_locked` message with the recorded PID, creation time, and instructions for clearing the lock.
- Document stale-lock recovery in the README.
- Keep automatic stale-lock deletion excluded.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `roadmap-workflow-cli`: Lock contention must report the owner when recorded and explain how to recover, without removing the lock.

## Impact

CLI compatibility: only the human-readable `message` text changes. The `roadmap_locked` code, `target`, JSON envelope, and exit status are unchanged. Managed files, roadmap semantics, the lock file format, and OpenSpec interoperability are unaffected. No migration is needed, and rollback restores the shorter message.

This proposal is linked to roadmap item `RM-005`, whose OpenSpec change is `explain-stale-lock-recovery`.
