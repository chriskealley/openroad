# Design

## Context

Selection is already implemented as a pure sort/filter operation, but the CLI exposes only installation and validation commands. Roadmaps are user-authored Markdown, so mutation must preserve prose, comments, headings, and unrelated fields. Multiple agents may operate in one repository.

## Goals / Non-Goals

**Goals:**

- Expose existing eligibility rules through a stable machine interface.
- Make start transitions validated, retry-safe, and serialized.
- Preserve unrelated Markdown without introducing a Markdown serializer.
- Keep OpenSpec change creation under OpenSpec's own workflows.

**Non-Goals:**

- Creating proposals or planning artifacts from `openroad start`.
- Starting planned items or bypassing unmet dependencies.
- Supporting external OpenSpec stores in this first command surface.
- General-purpose roadmap editing commands.

## Decisions

### Keep selection and creation separate

`next` only reads and selects. `start` requires an existing local OpenSpec change directory and only links it. This preserves the transactional ordering already required by the OpenRoad skill: OpenSpec creation must succeed before the roadmap becomes active. Spawning an interactive OpenSpec workflow from OpenRoad was rejected because it would couple two CLIs and make JSON mode nondeterministic.

### Use a versioned envelope

Both commands return `schemaVersion: 1`, an absolute `root`, nullable `item`, and `status` diagnostics. `start` adds a `change` object and `changed` boolean. A no-eligible-work result is a successful domain state with `item: null`; malformed input is an error with a non-zero exit code.

### Parse with source-preserving offsets

Comment contents are masked with same-length whitespace rather than removed, preserving heading offsets into the original source. Start edits only the selected item's field lines and inserts the two new fields in canonical positions. The rest of the file remains byte-identical.

### Serialize mutations with an exclusive lock

Start obtains an exclusive `.openroad.lock` file before re-reading and validating the roadmap. Contention fails immediately with a specific diagnostic. The lock is removed in a `finally` block. A lock left by a crashed process includes PID and creation time and may be removed manually; automatic stale-lock deletion is excluded to avoid deleting a live writer's lock.

### Replace the roadmap atomically

The updated source is written to a uniquely named sibling temporary file and renamed over the roadmap. Temporary files are removed on failure. This prevents readers from observing a partially written Markdown document.

### Use Node's built-in argument parser

The CLI moves to `node:util.parseArgs` so missing values and unknown options fail predictably without adding a runtime dependency.

## Risks / Trade-offs

- **A crashed writer can leave a lock:** diagnostics identify the lock and its manual recovery path.
- **External editors do not honor the lock:** atomic replacement prevents partial reads but cannot prevent a manual edit racing the final rename.
- **Stricter validation rejects formerly tolerated ambiguity:** errors point to the affected roadmap item and field so users can repair it.
- **Atomic replacement varies by platform:** Windows and Linux CI exercise the full command behavior.

## Migration Plan

No valid roadmap migration is needed. Update installed skills so agents call `next` and `start`; existing manual workflows continue to work. Rolling back the binary leaves started roadmap entries in the existing, already-supported active-item format.
