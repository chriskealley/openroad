# Design

## Context

Start creates `.openroad.lock` exclusively and records its PID and creation time. The `add-json-roadmap-workflow` design excluded automatic deletion to avoid removing a live writer's lock, and relied on diagnostics to explain manual recovery.

## Goals / Non-Goals

**Goals:**

- Give a blocked user everything needed to decide whether the lock is stale and clear it.

**Non-Goals:**

- Deleting or taking over an existing lock automatically.
- Changing the lock file format.

## Decisions

### Explain recovery instead of breaking the lock

Checking the PID and then deleting the file is not atomic: two starts can both see a dead owner, and the slower one can delete the lock the faster one just acquired. PIDs also mean nothing across containers or machines sharing a directory. The message therefore gives the user the facts and the exact step.

### Do not report liveness

The message does not claim that the owner is dead, because PID reuse and PID namespaces can make that claim wrong. It states the condition the user must confirm.

### Tolerate unreadable owners

A crash between creating and writing the lock leaves it empty. Missing or malformed metadata falls back to advice that does not depend on a PID.

## Risks / Trade-offs

- **Recovery stays manual:** a crash is rare and clearing it is one file deletion.
- **A user may delete a live lock:** the message and README both put checking the process before deleting.
