# installation-health-check Specification

## Purpose
Defines what `openroad doctor` verifies about an installation and its roadmap, and how it reports problems.

## Requirements

### Requirement: Validate the installed integration
The `openroad doctor` command SHALL verify that every managed skill file and every managed guidance entry in `openspec/config.yaml` is present, without modifying project files.

#### Scenario: Healthy project
- **WHEN** all managed skills and guidance are present and the roadmap is valid
- **THEN** the command reports the project as healthy
- **THEN** the command exits with status 0

#### Scenario: Installed skill is missing
- **WHEN** a skill file recorded in the manifest, or expected for a recorded consumer, does not exist
- **THEN** the command names each missing file and the command that restores it
- **THEN** the command exits with status 1

#### Scenario: Config guidance is missing
- **WHEN** managed guidance is absent from `openspec/config.yaml`
- **THEN** the command names each config location that lacks guidance and the command that restores it
- **THEN** the command exits with status 1

#### Scenario: Config field has the wrong type
- **WHEN** a field that holds managed guidance has a type that `openroad update` cannot merge into
- **THEN** the command names the field and its required type and asks for a manual repair
- **THEN** the command exits with status 1

#### Scenario: Doctor is retried after repair
- **WHEN** missing skills or guidance were reported and the user runs `openroad update`
- **THEN** a subsequent doctor run no longer reports them

### Requirement: Validate active change links
The `openroad doctor` command SHALL verify that the OpenSpec change linked from each active roadmap item exists under `openspec/changes/`.

#### Scenario: Active item links to a missing change
- **WHEN** an active item's change directory does not exist
- **THEN** the command names the item and the missing change
- **THEN** the command exits with status 1

#### Scenario: Active item links to an invalid change name
- **WHEN** an active item's change is not lowercase kebab-case, or is the reserved name `archive`
- **THEN** the command names the item and explains why the name is invalid
- **THEN** the command exits with status 1

### Requirement: Report all problems together
The `openroad doctor` command SHALL report every installation and roadmap problem it finds in a single run.

#### Scenario: Installation and roadmap are both broken
- **WHEN** a managed skill is missing and the roadmap is invalid
- **THEN** the command reports both problems
- **THEN** the command exits with status 1
