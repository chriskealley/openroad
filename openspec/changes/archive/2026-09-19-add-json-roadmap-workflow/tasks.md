# Tasks

## 1. Roadmap domain behavior

- [x] 1.1 Preserve source offsets while ignoring comments and reject duplicate fields, invalid change placement, and reused change names; verify focused parser tests pass.
- [x] 1.2 Add read-only next selection results and diagnostics, and verify selection, tie-breaking, blocked dependency, and no-ready tests pass.
- [x] 1.3 Add locked, source-preserving, atomic start transitions with idempotent retry behavior, and verify mutation, precondition, preservation, and contention tests pass.

## 2. CLI contracts

- [x] 2.1 Replace permissive option lookup with strict built-in argument parsing and verify existing commands retain their documented behavior.
- [x] 2.2 Add text and schema-versioned JSON output for next and start, including single-document JSON failures, and verify process-level stdout and exit-code tests pass.
- [x] 2.3 Update OpenRoad skills and command documentation to use the deterministic selection and start flow, then refresh dogfooded skills for all three agents.

## 3. Integration and release

- [x] 3.1 Extend packaged smoke coverage for next and start against a real OpenSpec project and verify the full lifecycle succeeds.
- [x] 3.2 Update changelog and package metadata for 0.2.0 and verify the tarball contains the expected commands and skills.
- [x] 3.3 Run all tests, type-checking, OpenRoad doctor, strict OpenSpec validation, and formatting checks successfully.
