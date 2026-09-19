# Tasks

## 1. Agent compatibility

- [x] 1.1 Move the Codex destination and detection logic to `.agents/skills`, and verify focused installer tests pass.
- [x] 1.2 Migrate only manifest-owned legacy Codex skill entries after replacements are written, and verify migration and failure-safety tests pass.
- [x] 1.3 Verify removal and repeated updates preserve OpenSpec-generated and user-authored sibling files.

## 2. Dogfooding and integration

- [x] 2.1 Version generated OpenSpec workflows for Codex, Claude, and Pi and verify `openspec doctor --json` reports a healthy root.
- [x] 2.2 Initialize OpenRoad in this repository for Codex, Claude, and Pi, replace the template roadmap with real tracked outcomes, and verify `openroad doctor` succeeds.
- [x] 2.3 Exercise packaged OpenRoad against a project initialized by a pinned real OpenSpec CLI and verify the CI smoke lifecycle succeeds.

## 3. Release validation

- [x] 3.1 Update documentation, changelog, and package metadata for 0.1.2 and verify the packed tarball contains the expected skills.
- [x] 3.2 Run `npm test`, `npm run typecheck`, `openspec validate current-agent-skill-paths --strict`, and `git diff --check` successfully.
