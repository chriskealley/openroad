# Spec Delta

## ADDED Requirements

### Requirement: Reject dependency cycles
Roadmap validation SHALL reject dependencies that form a cycle and SHALL identify the items in the cycle.

#### Scenario: Items depend on each other
- **WHEN** a roadmap item depends on itself through one or more other items
- **THEN** doctor, next, and start report the cycle and exit non-zero
- **THEN** no project file is modified
