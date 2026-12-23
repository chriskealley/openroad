# agent-skill-installation Specification

## Purpose
Defines how OpenRoad installs, refreshes, migrates, and removes project-local skills for supported coding agents without disturbing unrelated files.

## Requirements

### Requirement: Install skills in current agent locations
OpenRoad SHALL install both bundled OpenRoad skills into `.agents/skills` for Codex, `.claude/skills` for Claude, and `.pi/skills` for Pi when those consumers are requested.

#### Scenario: Explicit multi-agent installation
- **WHEN** a user runs `openroad init --tools codex,claude,pi` in an initialized OpenSpec project
- **THEN** both OpenRoad skills exist in each agent's current project-local skill directory
- **THEN** the command exits successfully and records every installed file in the manifest

#### Scenario: Automatic consumer detection
- **WHEN** no `--tools` option is supplied and one or more supported agent roots already exist
- **THEN** OpenRoad installs skills for every detected supported consumer

### Requirement: Migrate managed legacy Codex skills
OpenRoad SHALL replace manifest-managed Codex skills from the legacy `.codex/skills` directory with equivalent skills in `.agents/skills` during an update.

#### Scenario: Updating an earlier Codex installation
- **WHEN** the existing manifest records OpenRoad skills under `.codex/skills`
- **THEN** OpenRoad writes their replacements under `.agents/skills`
- **THEN** OpenRoad removes only the legacy skill files recorded in its manifest
- **THEN** the updated manifest records the current paths and no longer records the legacy paths

#### Scenario: Migration fails before replacement is written
- **WHEN** OpenRoad cannot write the current Codex replacement skill
- **THEN** it exits unsuccessfully without deleting the manifest-managed legacy skill

### Requirement: Preserve files owned by other tools and users
OpenRoad SHALL remove only paths recorded as managed OpenRoad files and SHALL preserve unrelated files that share an agent skill directory.

#### Scenario: Removing a multi-agent installation
- **WHEN** a user runs `openroad remove`
- **THEN** managed OpenRoad skill files are removed from all recorded consumers
- **THEN** OpenSpec-generated and user-authored sibling skills remain unchanged
- **THEN** the roadmap remains preserved

#### Scenario: Retrying installation or update
- **WHEN** initialization or update is repeated for the same consumers
- **THEN** OpenRoad refreshes its managed skills without duplicating manifest entries or altering unrelated files

### Requirement: Require at least one agent
OpenRoad SHALL NOT report a successful installation or update when there is no agent to install skills for, unless the user explicitly chose none.

#### Scenario: No agents are requested or detected
- **WHEN** a user runs `openroad init` without `--tools` in an initialized OpenSpec project that has no supported agent directories
- **THEN** the command names the `--tools` option and the supported agents
- **THEN** the command exits with status 1 without changing any project files

#### Scenario: Retrying with explicit agents
- **WHEN** the user then runs `openroad init --tools claude`
- **THEN** both OpenRoad skills are installed for Claude
- **THEN** the command exits with status 0

#### Scenario: Existing installation has no agents
- **WHEN** the manifest records neither agents nor a choice of none, and the user runs `openroad doctor`, or runs `openroad update` without `--tools` and no agent directories exist
- **THEN** the command names `openroad update --tools` as the repair
- **THEN** the command exits with status 1 without changing any project files

#### Scenario: Explicitly installing without agents
- **WHEN** a user runs `openroad init --tools none`, or `openroad update --tools none` when the manifest records no agents
- **THEN** the roadmap and config guidance are installed without skills and the manifest records the choice
- **THEN** the command exits with status 0, and later `openroad doctor` and `openroad update` runs accept the installation without detecting agents

#### Scenario: Adding agents after choosing none
- **WHEN** the user then runs `openroad update --tools claude`
- **THEN** both OpenRoad skills are installed for Claude and the manifest no longer records the choice of none
- **THEN** the command exits with status 0

#### Scenario: Conflicting choice of none
- **WHEN** `none` is combined with other tools, or requested when the manifest already records agents
- **THEN** the command explains the conflict
- **THEN** the command exits with status 1 without changing any project files
