# Design

## Context

Agent detection looks for agent directories in the project. That worked while OpenSpec created them there, but OpenSpec 2.1 changed its default to a global installation.

## Goals / Non-Goals

**Goals:**

- Never report success when no skills were installed.
- Tell the user the exact command that fixes it.

**Non-Goals:**

- Installing OpenRoad skills globally.
- Prompting interactively for agents.

## Decisions

### Fail instead of guessing the agents

OpenSpec 2.4.2 does not record which agents were chosen for a global installation. It always writes to `~/.agents/skills`, so home directories do not show which agents the project uses. Inferring agents from them was rejected because it could add files for the wrong agents to a shared repository.

### Check before the first write

The check runs before the roadmap, config, or manifest is touched, so a failed run leaves nothing to clean up and can be retried with `--tools`.

### Apply the same rule to update and doctor

Projects already affected have a manifest with no agents. Both commands point them to `openroad update --tools <list>`.

## Risks / Trade-offs

- **Roadmap-only installations stop passing update and doctor:** this state cannot be told apart from the bug, and `next` and `start` keep working in it.
