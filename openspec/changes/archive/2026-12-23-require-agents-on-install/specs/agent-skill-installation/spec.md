# Spec Delta

## ADDED Requirements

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
