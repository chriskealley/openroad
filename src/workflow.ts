import { open, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import { activateRoadmapItem, eligibleReadyItems, finishRoadmapItem as markItemDone, parseRoadmap } from "./roadmap.js";
import type { FinishResult, NextResult, RoadmapItem, StartResult, StatusDiagnostic } from "./types.js";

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

async function withRoadmapLock<T>(root: string, mutate: () => Promise<T>): Promise<T> {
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
    return await mutate();
  } finally {
    try {
      await lock.close();
    } finally {
      await rm(lockPath, { force: true });
    }
  }
}

async function writeValidRoadmap(root: string, source: string): Promise<RoadmapItem[]> {
  const updated = parseRoadmap(source);
  if (updated.errors.length) {
    throw new WorkflowError(updated.errors.map(message => ({ severity: "error", code: "roadmap_invalid", message })));
  }
  await replaceFile(roadmapPath(root), source);
  return updated.items;
}

export async function startRoadmapItem(projectRoot: string, id: string, changeName: string): Promise<StartResult> {
  const root = resolve(projectRoot);
  return withRoadmapLock(root, async () => {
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

    const updatedItems = await writeValidRoadmap(root, activateRoadmapItem(source, id, changeName));
    const updatedItem = updatedItems.find(candidate => candidate.id === id) ?? null;
    return { schemaVersion: 1, root, item: updatedItem, change: { name: changeName, path: changePath }, changed: true, status: [] };
  });
}

function isMissing(error: unknown): boolean {
  return ["ENOENT", "ENOTDIR"].includes((error as NodeJS.ErrnoException).code ?? "");
}

/** Follows symlinks, as start does when it checks that a change exists. */
async function isDirectory(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isDirectory();
  } catch (error) {
    if (isMissing(error)) return false;
    throw failure("changes_unreadable", `Could not read ${path}: ${String(error)}`, path);
  }
}

async function findArchivedChange(root: string, change: string): Promise<string | null> {
  const archive = join(root, "openspec/changes/archive");
  let names: string[];
  try {
    names = await readdir(archive);
  } catch (error) {
    if (isMissing(error)) return null;
    throw failure("changes_unreadable", `Could not read ${archive}: ${String(error)}`, archive);
  }
  // OpenSpec prepends the archive date unless the change name already starts with one.
  const dated = /^\d{4}-\d{2}-\d{2}-/;
  const matches = names.filter(name =>
    dated.test(change) ? name === change : dated.test(name) && name.replace(dated, "") === change);
  for (const name of matches.sort().reverse()) {
    if (await isDirectory(join(archive, name))) return join(archive, name);
  }
  return null;
}

export async function finishRoadmapItem(projectRoot: string, id: string): Promise<FinishResult> {
  const root = resolve(projectRoot);
  return withRoadmapLock(root, async () => {
    const { source, items } = await readValidRoadmap(root);
    const item = items.find(candidate => candidate.id === id);
    if (!item) throw failure("item_not_found", `Roadmap item does not exist: ${id}`, id);
    const name = item.change;
    const archivedPath = name ? await findArchivedChange(root, name) : null;
    const change = name && archivedPath ? { name, path: archivedPath } : null;
    if (item.status === "done") {
      return { schemaVersion: 1, root, item, change, changed: false, status: [] };
    }
    if (item.status !== "active" || !name) {
      throw failure("item_not_active", `${id} is ${item.status}, not active.`, id);
    }
    if (await isDirectory(join(root, "openspec/changes", name))) {
      throw failure("change_not_archived", `OpenSpec change is still open; archive it first: ${name}`, name);
    }
    if (!change) {
      throw failure("change_not_archived", `No archived OpenSpec change found: ${name}`, name);
    }

    const updatedItems = await writeValidRoadmap(root, markItemDone(source, id));
    const updatedItem = updatedItems.find(candidate => candidate.id === id) ?? null;
    return { schemaVersion: 1, root, item: updatedItem, change, changed: true, status: [] };
  });
}
