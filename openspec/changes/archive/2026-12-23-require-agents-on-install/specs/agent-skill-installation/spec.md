# Spec Delta

## ADDED Requirements

### Requirement: Require at least one agent
OpenRoad SHALL NOT report a successful installation or update when there is no agent to install skills for.

#### Scenario: No agents are requested or detected
- **WHEN** a user runs `openroad init` without `--tools` in an initialized OpenSpec project that has no supported agent directories
- **THEN** the command names the `--tools` option and the supported agents
- **THEN** the command exits with status 1 without changing any project files

#### Scenario: Retrying with explicit agents
- **WHEN** the user then runs `openroad init --tools claude`
- **THEN** both OpenRoad skills are installed for Claude
- **THEN** the command exits with status 0

#### Scenario: Existing installation has no agents
- **WHEN** the manifest records no agents and the user runs `openroad doctor`, or runs `openroad update` without `--tools` and no agent directories exist
- **THEN** the command names `openroad update --tools` as the repair
- **THEN** the command exits with status 1 without changing any project files
