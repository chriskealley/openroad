# Design

## Context

OpenRoad currently maps Codex to `.codex/skills`, while current Codex and OpenSpec use the shared `.agents/skills` location. Installer manifests from version 0.1.x may still contain legacy managed paths. Claude and Pi already use current project-local paths.

## Goals / Non-Goals

**Goals:**

- Make new Codex installations discoverable by current Codex.
- Migrate only legacy files that OpenRoad previously recorded as managed.
- Prove that OpenRoad can coexist with OpenSpec-generated skills for Codex, Claude, and Pi.
- Exercise initialization using a real OpenSpec CLI in CI.

**Non-Goals:**

- Supporting every agent recognized by OpenSpec.
- Managing or rewriting OpenSpec-generated skills and commands.
- Making OpenSpec a runtime dependency of OpenRoad.

## Decisions

### Use `.agents/skills` as the Codex destination

The consumer identifier remains `codex`, preserving the CLI interface and manifest schema, while its destination changes to the current standard path. Adding a separate `agents` consumer was rejected because it would create ambiguous duplicate ownership for Codex in this release.

### Migrate only manifest-owned legacy entries

After all current replacement skills have been written successfully, installation removes legacy `.codex/skills/openroad*/SKILL.md` entries only when those exact paths were present in the prior manifest. The new manifest drops those legacy entries. Directory-wide cleanup was rejected because `.codex/skills` can contain user-owned content.

### Keep OpenSpec external at runtime

The packaged smoke test will install a pinned OpenSpec development dependency and initialize its scratch project through the real CLI. OpenRoad itself will continue to validate the project layout without spawning OpenSpec, keeping runtime behavior deterministic and avoiding a second CLI dependency.

### Dogfood using the built package layout

The repository will initialize itself with its compiled CLI for Codex, Claude, and Pi. The resulting manifest, roadmap, and installed OpenRoad skills are versioned so updates and removals exercise the same assets consumers receive.

## Risks / Trade-offs

- **Legacy manifests may contain unusual paths:** migration uses an exact allow-list for the two known legacy OpenRoad skill files.
- **Shared `.agents/skills` ownership:** removal operates on exact files and never removes the shared parent directory.
- **Generated workflow churn after OpenSpec upgrades:** generated files are intentionally versioned and refreshed with `openspec update`.

## Migration Plan

1. Write current skills for all requested and previously installed consumers.
2. Remove only known legacy Codex skill entries recorded by the prior manifest.
3. Write a manifest containing current destinations.
4. On failure before step 2, retain the legacy files and prior manifest.

Rollback requires running `openroad remove` while the current manifest is available, then installing the earlier package version if desired.
