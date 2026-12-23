import { open, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import { activateRoadmapItem, eligibleReadyItems, parseRoadmap } from "./roadmap.js";
import type { NextResult, StartResult, StatusDiagnostic } from "./types.js";

const CHANGE_NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export class WorkflowError extends Error {
  constructor(public readonly status: StatusDiagnostic[]) {
    super(status.map(item => item.message).join("\n"));
  }
}

function failure(code: string, message: string, target?: string): WorkflowError {
  return new WorkflowError([{ severity: "error", code, message, target }]);
}

function roadmapPath(root: string): string {
  return join(root, "openspec/roadmap.md");
}

async function readValidRoadmap(root: string) {
  let source: string;
  try {
    source = await readFile(roadmapPath(root), "utf8");
  } catch {
    throw failure("roadmap_unreadable", "Could not read openspec/roadmap.md", "openspec/roadmap.md");
  }
  const parsed = parseRoadmap(source);
  if (parsed.errors.length) {
    throw new WorkflowError(parsed.errors.map(message => ({
      severity: "error",
      code: "roadmap_invalid",
      message,
      target: message.split(":", 1)[0]
    })));
  }
  return { source, items: parsed.items };
}

export async function nextRoadmapItem(projectRoot: string): Promise<NextResult> {
  const root = resolve(projectRoot);
  const { items } = await readValidRoadmap(root);
  const item = eligibleReadyItems(items)[0] ?? null;
  if (item) return { schemaVersion: 1, root, item, status: [] };

  const byId = new Map(items.map(candidate => [candidate.id, candidate]));
  const ready = items.filter(candidate => candidate.status === "ready");
  const status: StatusDiagnostic[] = ready.length
    ? ready.map(candidate => {
        const dependencies = candidate.dependsOn.filter(id => byId.get(id)?.status !== "done");
        return {
          severity: "info" as const,
          code: "dependencies_not_done",
          message: `${candidate.id} is waiting for: ${dependencies.join(", ")}`,
          target: candidate.id
        };
      })
    : [{ severity: "info", code: "no_ready_items", message: "No roadmap items are ready." }];
  return { schemaVersion: 1, root, item: null, status };
}

// Explains why a name cannot identify an unarchived OpenSpec change, if it cannot.
export function changeNameProblem(change: string): string | undefined {
  if (!CHANGE_NAME.test(change)) return "Change names must use lowercase kebab-case.";
  if (change === "archive") return "The name archive is reserved for completed changes.";
  return undefined;
}

// Path of a local, unarchived OpenSpec change, or undefined when it does not exist.
export async function findChange(root: string, change: string): Promise<string | undefined> {
  if (changeNameProblem(change)) return undefined;
  const path = join(root, "openspec/changes", change);
  try {
    return (await stat(path)).isDirectory() ? path : undefined;
  } catch {
    return undefined;
  }
}

async function requireChange(root: string, change: string): Promise<string> {
  const nameProblem = changeNameProblem(change);
  if (nameProblem) throw failure("invalid_change_name", nameProblem, change);
  const path = await findChange(root, change);
  if (!path) throw failure("change_not_found", `OpenSpec change does not exist: ${change}`, change);
  return path;
}

async function replaceFile(path: string, source: string): Promise<void> {
  const temporary = join(dirname(path), `.${basename(path)}.${process.pid}.${Date.now()}.tmp`);
  try {
    await writeFile(temporary, source, "utf8");
    await rename(temporary, path);
  } finally {
    await rm(temporary, { force: true });
  }
}

async function lockedMessage(lockPath: string): Promise<string> {
  let owner: { pid?: unknown; createdAt?: unknown } | null = null;
  try {
    owner = JSON.parse(await readFile(lockPath, "utf8"));
  } catch {
    // A crash before the owner is recorded leaves an empty lock; the generic advice below covers it.
  }
  const held = `Another OpenRoad mutation holds ${lockPath}`;
  if (!Number.isInteger(owner?.pid)) {
    return `${held} (owner not recorded). Once you confirm no OpenRoad mutation or recovery is in progress for this project on any machine or container, delete the lock file and retry.`;
  }
  const created = typeof owner?.createdAt === "string" ? `, created ${owner.createdAt}` : "";
  return `${held} (PID ${owner?.pid}${created}). Check that PID on the machine or container that created the lock. If the owner is still running, wait and retry. Once you confirm the owner has exited and no other OpenRoad mutation or recovery is in progress for this project, delete the lock file and retry.`;
}

export async function startRoadmapItem(projectRoot: string, id: string, changeName: string): Promise<StartResult> {
  const root = resolve(projectRoot);
  const lockPath = join(root, ".openroad.lock");
  let lock;
  try {
    lock = await open(lockPath, "wx");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST") {
      throw failure("roadmap_locked", await lockedMessage(lockPath), lockPath);
    }
    throw failure("lock_failed", `Could not lock the roadmap: ${String(error)}`, lockPath);
  }

  try {
    await lock.writeFile(JSON.stringify({ pid: process.pid, createdAt: new Date().toISOString() }) + "\n");
    const { source, items } = await readValidRoadmap(root);
    const item = items.find(candidate => candidate.id === id);
    if (!item) throw failure("item_not_found", `Roadmap item does not exist: ${id}`, id);
    const changePath = await requireChange(root, changeName);
    if (item.status === "active" && item.change === changeName) {
      return { schemaVersion: 1, root, item, change: { name: changeName, path: changePath }, changed: false, status: [] };
    }
    if (item.status !== "ready") {
      throw failure("item_not_ready", `${id} is ${item.status}, not ready.`, id);
    }
    const byId = new Map(items.map(candidate => [candidate.id, candidate]));
    const unmet = item.dependsOn.filter(dependency => byId.get(dependency)?.status !== "done");
    if (unmet.length) {
      throw failure("dependencies_not_done", `${id} is waiting for: ${unmet.join(", ")}`, id);
    }
    const owner = items.find(candidate => candidate.change === changeName);
    if (owner) {
      throw failure("change_already_linked", `${changeName} is already linked to ${owner.id}`, changeName);
    }

    const updatedSource = activateRoadmapItem(source, id, changeName);
    const updated = parseRoadmap(updatedSource);
    if (updated.errors.length) {
      throw new WorkflowError(updated.errors.map(message => ({ severity: "error", code: "roadmap_invalid", message })));
    }
    await replaceFile(roadmapPath(root), updatedSource);
    const updatedItem = updated.items.find(candidate => candidate.id === id) ?? null;
    return { schemaVersion: 1, root, item: updatedItem, change: { name: changeName, path: changePath }, changed: true, status: [] };
  } finally {
    try {
      await lock.close();
    } finally {
      await rm(lockPath, { force: true });
    }
  }
}
