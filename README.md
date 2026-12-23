# OpenRoad

A companion CLI that connects a project-level roadmap to [OpenSpec](https://openspec.dev/) without forking OpenSpec or modifying its generated skills.

## Requirements

- Node.js 22 or later, with npm and `npx` available.
- An existing project initialized with OpenSpec. The project must contain `openspec/config.yaml`, `openspec/specs/`, and `openspec/changes/`.
- At least one supported agent/tool if you want skills installed: Codex, Pi, Claude, or Cursor.
- Write access to the target project. A global installation may also require permission to write to npm's global package directory.

Initialize OpenSpec in the target project before installing this integration:

```sh
cd path/to/your-project
openspec init
```

## Run with npx

You can run the CLI without installing it globally:

```sh
npx @chriskealley/openroad init --tools codex,pi,claude,cursor
```

To install only for Codex, for example:

```sh
npx @chriskealley/openroad init --tools codex
```

## Install globally

Install the CLI globally if you plan to use it across several OpenSpec projects:

```sh
npm install --global @chriskealley/openroad
```

Then run it from the root of an initialized OpenSpec project:

```sh
openroad init --tools codex,pi,claude,cursor
```

If npm reports a permissions error during global installation, configure an npm-managed user-level global directory or use the `npx` option above; avoid running npm with `sudo`.

## What installation changes

If `--tools` is omitted, the CLI detects existing `.agents`, `.pi`, `.claude`, and `.cursor` directories. Codex uses the shared `.agents/skills` location. OpenSpec 2.1 and later installs its own skills in your home directory by default, so a new project often has none of these directories. If none are found, `init` changes nothing and exits with an error asking for `--tools`. Use `--tools none` to install the roadmap and config guidance without any skills. Future updates preserve that choice until you select an agent.

If an existing OpenRoad manifest lists zero agents, run `openroad update --tools none` once to keep the project roadmap-only, or run `openroad update --tools <list>` to install skills. For a project with managed skills, run `openroad remove` before switching to `--tools none`. Removal preserves the roadmap.

The CLI then:

- Creates `openspec/roadmap.md` if it does not already exist.
- Installs the `openroad` and `openroad-next` skills for each selected tool.
- Adds narrowly scoped context, rules, and archive guidance to `openspec/config.yaml`.
- Records managed files in `.openroad.json` so updates and removal are safe.

Existing roadmap content is preserved during updates. Removal preserves `openspec/roadmap.md` and removes only this package's exact configuration guidance and managed skill files.

## Commands

```sh
openroad init
openroad update
openroad doctor
openroad remove
openroad next --json
openroad start RM-004 --change add-example-outcome --json
openroad finish RM-004 --json
```

All commands accept `--root <path>`; the default is the current directory. `init` and `update` accept `--tools <comma-separated-list>` using any combination of `codex`, `pi`, `claude`, and `cursor`.

`doctor` checks that the installed skills and config guidance are present, the roadmap is valid and free of dependency cycles, and every active item links to an existing OpenSpec change. It lists every problem it finds and exits non-zero, without changing any files. `openroad update` restores missing skills and guidance.

`next` validates the roadmap and reports the highest-priority eligible ready item without changing any files. `start` links an existing local OpenSpec change, then atomically transitions an eligible item to `active` with work state `available`. Repeating the same start is a successful no-op.

`finish` marks an active item `done` and removes its work state. Run it after archiving the linked OpenSpec change: it refuses while the change is still open or when no matching archive exists under `openspec/changes/archive/`. It accepts any work state, because the archive is the evidence that the work is complete. Repeating it on a done item is a successful no-op.

`start` and `finish` share one lock, `.openroad.lock`, and fail immediately if another mutation holds it. In `--json` mode, both success and failure emit exactly one schema-versioned JSON document for agents and scripts.

### Recovering from a stale lock

`start` and `finish` hold `.openroad.lock` in the project root while they edit the roadmap and remove it afterwards. If either is killed or crashes, the lock stays behind and later runs of both commands fail with `roadmap_locked`. OpenRoad never deletes an existing lock itself, because it could belong to a running process. To recover:

1. Take the PID from the error message, or from `.openroad.lock`. On the machine or container that ran the command, check whether it is still an OpenRoad process: `ps -p <pid> -o args=` on macOS and Linux, or `tasklist /FI "PID eq <pid>"` on Windows.
2. If it is still running, wait for it to finish and run your command again.
3. If it is gone, or the PID now belongs to an unrelated program, make sure nobody else is running or recovering `openroad start` or `openroad finish` for this project, then delete `.openroad.lock` and run your command again. If no PID was recorded, make the same check on every machine or container that uses the checkout.

The roadmap is replaced atomically, so a crash leaves either the old or the new version, never a partial one. It may also leave an `openspec/.roadmap.md.*.tmp` file, which is safe to delete once neither command is running. Repeating a command that had already been applied is a no-op.

## Roadmap semantics

Lifecycle statuses are `planned`, `ready`, `active`, `done`, and `cancelled`. Only active items have a work state: `available`, `blocked`, or `paused`. Multiple items may be active simultaneously. `openroad-next` selects the eligible ready item with the lowest numeric priority, after checking dependencies, regardless of other blocked or paused active work.

## Development

The CLI is TypeScript compiled to ES modules. Developing this repository requires Node.js 22.20.0 or later, the minimum for its OpenSpec development dependency; the published CLI still supports Node.js 22 and later. The repository has one runtime dependency (`yaml`) and no build tooling beyond `tsc`.

This repository uses OpenSpec for user-visible behavior and workflow changes. Start a change with the installed OpenSpec workflow, keep its artifacts under `openspec/changes/`, and archive it after implementation and validation. Small maintenance changes that do not alter behavior may remain lightweight.

```sh
git clone https://github.com/chriskealley/openroad.git
cd openroad
npm install
npm test
```

| Command | Purpose |
| --- | --- |
| `npm run build` | Compile `src/` and `test/` to `dist/` |
| `npm test` | Build, then run the suite with the Node test runner |
| `npm run typecheck` | Type-check without emitting output |

OpenSpec project context and artifact rules live in `openspec/config.yaml`. Generated OpenSpec workflow skills live in `.agents/skills/`, which Codex and Pi read directly; `.claude/skills/` holds symlinks to them. Refresh them with `openspec update` after upgrading OpenSpec.

On Windows, Claude reads the skills through those symlinks, so enable Developer Mode and clone with `git clone -c core.symlinks=true`. If you can't use symlinks, Git checks each one out as a small text file. Don't rely on `openspec update` to repair these, because its fallback can copy `SKILL.md` without the `references/` files that some skills need. Instead, run this from PowerShell in the repository root. It replaces only those placeholder files with the complete folders, and leaves existing directories alone:

```powershell
Get-ChildItem .claude/skills -File -Filter openspec* | ForEach-Object {
  $source = ".agents/skills/$($_.Name)"
  if ("$(Get-Content $_.FullName -Raw)".Trim() -ceq "../../$source") {
    Remove-Item $_.FullName
    Copy-Item $source .claude/skills/ -Recurse
  }
}
```

Don't commit the copies. To refresh them after `openspec update`, delete the folders you copied, restore the placeholders with `git restore .claude/skills`, and run the script again.

Sources live in [src/](src/); `cli.ts` handles argument parsing, `installer.ts` manages the managed-file lifecycle and `.openroad.json` manifest, `config.ts` merges, checks, and removes the OpenSpec `config.yaml` guidance, `doctor.ts` checks the health of an installation, and `roadmap.ts` parses and validates `roadmap.md`. The roadmap template shipped to new projects is [templates/roadmap.md](templates/roadmap.md), and the agent skills are in [skills/](skills/).

Two behaviours are worth preserving when changing the installer or parser, and both are covered by tests: installing and removing must leave an existing `openspec/config.yaml` byte-identical, and the shipped roadmap template must validate cleanly under `openroad doctor`.

To try a change against a real project, pack the tarball and install it rather than linking, so you exercise the same layout users get:

```sh
npm pack
npm install --global ./chriskealley-openroad-*.tgz
```
