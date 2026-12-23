# Design

## Context

The 0.2.0 design excluded general-purpose roadmap editing commands. It added `start` because that transition has preconditions worth enforcing. Finishing an item is the matching lifecycle transition and was left to the OpenRoad skill.

## Goals / Non-Goals

**Goals:**

- Complete the active-to-done transition with the same guarantees as `start`.
- Use the OpenSpec archive as the evidence of completion.

**Non-Goals:**

- Archiving OpenSpec changes from OpenRoad.
- Cancelling, reopening, blocking, pausing, or otherwise editing items. The 0.2.0 exclusion of general editing commands still stands.
- Overriding the archive check, or supporting external OpenSpec stores.

## Decisions

### Require an archived change

The skill tells agents not to infer archival from intent, so the command checks it. The linked change must be absent from `openspec/changes/` and present in `openspec/changes/archive/`. OpenSpec prepends `YYYY-MM-DD-` to archive names unless the change name already starts with a date; both forms are recognized. If a name was archived more than once, the latest is reported. Trusting the caller was rejected because it would make the command little safer than a text edit.

### Accept every work state

A blocked or paused item can be finished. Work state describes whether work can proceed, and an archived change shows that it already has. Requiring `available` would force a manual edit first.

### Take only the roadmap ID

The active item already names its change, so `finish` has no `--change` option.

### Treat done as a successful retry

A done item returns success with `changed: false`, even if it has no change or its archive was later removed. In those cases `change` is null. Otherwise `change.path` is the archived directory.

### Share the mutation path with start

Both commands use the same `.openroad.lock`, validation, and atomic replacement code. A start and a finish therefore also exclude each other.

### Leave the installed config guidance unchanged

The archive guidance in `openspec/config.yaml` still describes the correct outcome. Removal matches that text exactly, so rewording it would leave stale guidance in existing installations.

## Risks / Trade-offs

- **An archive that was renamed or deleted blocks finishing:** the diagnostic names the missing change, and a manual edit remains possible.
- **A reused change name could match an older archive:** this only happens if the newer change was deleted without being archived.
