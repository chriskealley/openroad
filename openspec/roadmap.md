# OpenRoad

This file coordinates planned work with OpenSpec changes. `Status` is lifecycle; `Work state` only describes whether an active item can proceed. More than one item may be active.

## Status model

- `planned` — captured but not ready to start
- `ready` — eligible once dependencies are done
- `active` — has an OpenSpec change; requires `Work state`
- `done` — shipped and archived
- `cancelled` — intentionally abandoned

Active work states are `available`, `blocked`, or `paused`. Lower priority numbers run first.

## Items

### RM-001 — Adopt OpenSpec for project changes

**Status:** done
**Priority:** 10
**Depends on:**

The repository contains a healthy OpenSpec workspace, project-specific planning rules, and generated Codex workflows. Contributors can plan user-visible changes through a documented spec-driven process.

### RM-002 — Dogfood current agent skill integrations

**Status:** done
**Priority:** 20
**Change:** current-agent-skill-paths
**Depends on:** RM-001
OpenRoad installs and safely manages discoverable skills for current Codex, Claude, and Pi projects, migrates its legacy Codex path, and validates itself against a real OpenSpec-initialized project.

### RM-003 — Add agent-facing JSON workflow commands

**Status:** done
**Priority:** 30
**Change:** add-json-roadmap-workflow
**Depends on:** RM-002

`openroad next --json` deterministically selects eligible work and `openroad start <id> --change <name> --json` safely links an existing OpenSpec change using a stable machine-readable contract.

### RM-006 — Add a command to finish roadmap items

**Status:** done
**Priority:** 40
**Change:** add-finish-command
**Depends on:** RM-003

`openroad finish <id> --json` safely marks an active item done once its linked OpenSpec change is archived, so completing roadmap work no longer requires a manual Markdown edit.
