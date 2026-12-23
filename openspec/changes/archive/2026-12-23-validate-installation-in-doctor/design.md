# Design

## Context

The installer, config merger, and workflow commands each already know what a correct project looks like. Doctor used none of that knowledge.

## Goals / Non-Goals

**Goals:**

- Detect missing skills, missing guidance, dependency cycles, and missing linked changes.
- Give each problem a specific message, and report all of them in one run.

**Non-Goals:**

- Repairing problems from doctor; it stays read-only.
- Comparing installed skill contents with the bundled version.
- Checking the archive for changes linked from done items.

## Decisions

### Match guidance exactly as the installer does

The check uses the same matching as the config merge, so every missing entry reported is one that `openroad update` restores.

### Check manifest paths and current consumer paths

Doctor expects the files recorded in the manifest plus the current skill location of each recorded consumer. A pre-0.1.2 Codex installation, whose skills are in the legacy location, is therefore told to update.

### Reject cycles in the parser

A cycle is a property of the roadmap document, like a self-dependency or unknown dependency, so it is reported by the shared parser. Checking only in doctor was rejected because `next` would then silently report the cyclic items as waiting forever.

### Keep the linked change check in doctor

It depends on the file system, not the roadmap text. `next` remains able to select other work when an unrelated active item has a missing change.

## Risks / Trade-offs

- **Automation that relies on doctor passing may start failing:** each message names the file or item, and missing files name the repair command.
- **Doctor fails between archiving a change and marking its item done:** this is a real inconsistency and is resolved by completing the archive step.
