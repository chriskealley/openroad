# Proposal

## Why

OpenRoad still installs Codex skills into the legacy `.codex/skills` directory, so current Codex versions do not discover them. The project also does not exercise its own installer against the agent integrations it promises to support.

## What Changes

- Install Codex skills into the current shared `.agents/skills` location.
- Keep Claude and Pi skills in their supported project-local locations.
- Generate and version OpenSpec workflows for Codex, Claude, and Pi.
- Initialize OpenRoad in its own repository and maintain a real project roadmap.
- Exercise OpenSpec initialization in the packaged CLI smoke test.
- Preserve removal safety for skills that share a parent directory with other tools.

## Capabilities

### New Capabilities

- `agent-skill-installation`: Defines supported agent skill destinations, detection, updates, and safe removal.

### Modified Capabilities

None.

## Impact

This changes managed skill destinations for Codex and therefore affects OpenSpec interoperability and persisted manifest paths. Existing `.codex/skills/openroad*` files recorded by older manifests remain removable during update/removal, while newly installed skills use `.agents/skills`. Public CLI commands and roadmap semantics are unchanged. Rolling back consists of running `openroad remove` with the current manifest before installing an older release.
