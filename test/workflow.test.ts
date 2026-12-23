import test from "node:test";
import assert from "node:assert/strict";
import { access, mkdir, mkdtemp, readFile, rename, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { makeOpenSpec } from "./helpers.js";
import { finishRoadmapItem, nextRoadmapItem, startRoadmapItem, WorkflowError } from "../src/workflow.js";

const ROADMAP = `# Roadmap

### RM-001 — Dependency
**Status:** done
**Priority:** 1

### RM-003 — Later
**Status:** ready
**Priority:** 30
**Depends on:** RM-001

### RM-004 — Selected
**Status:** ready
**Priority:** 20
**Depends on:** RM-001

Keep this prose and formatting.
`;

async function makeProject() {
  const root = await mkdtemp(join(tmpdir(), "openroad-workflow-"));
  await makeOpenSpec(root);
  await writeFile(join(root, "openspec/roadmap.md"), ROADMAP);
  return root;
}

test("next returns the highest-ranked eligible item without writing", async () => {
  const root = await makeProject();
  const before = await readFile(join(root, "openspec/roadmap.md"), "utf8");
  const result = await nextRoadmapItem(root);
  assert.equal(result.item?.id, "RM-004");
  assert.equal(result.schemaVersion, 1);
  assert.deepEqual(result.status, []);
  assert.equal(await readFile(join(root, "openspec/roadmap.md"), "utf8"), before);
});

test("next explains when ready work has unmet dependencies", async () => {
  const root = await makeProject();
  await writeFile(join(root, "openspec/roadmap.md"), `### RM-001 — Active\n**Status:** active\n**Work state:** available\n**Priority:** 1\n**Change:** active-change\n\n### RM-002 — Waiting\n**Status:** ready\n**Priority:** 2\n**Depends on:** RM-001\n`);
  const result = await nextRoadmapItem(root);
  assert.equal(result.item, null);
  assert.equal(result.status[0].code, "dependencies_not_done");
  assert.match(result.status[0].message, /RM-001/);
});

test("start updates one item and identical retries are no-ops", async () => {
  const root = await makeProject();
  await mkdir(join(root, "openspec/changes/selected-change"));
  const first = await startRoadmapItem(root, "RM-004", "selected-change");
  assert.equal(first.changed, true);
  assert.equal(first.item?.status, "active");
  assert.equal(first.item?.workState, "available");
  assert.equal(first.item?.change, "selected-change");
  const after = await readFile(join(root, "openspec/roadmap.md"), "utf8");
  assert.match(after, /Keep this prose and formatting\./);
  assert.match(after, /### RM-003 — Later\n\*\*Status:\*\* ready/);

  const retry = await startRoadmapItem(root, "RM-004", "selected-change");
  assert.equal(retry.changed, false);
  assert.equal(await readFile(join(root, "openspec/roadmap.md"), "utf8"), after);
});

test("failed starts preserve the roadmap byte-for-byte", async () => {
  const root = await makeProject();
  const path = join(root, "openspec/roadmap.md");
  const before = await readFile(path, "utf8");
  await assert.rejects(startRoadmapItem(root, "RM-004", "missing-change"), (error: WorkflowError) => {
    assert.equal(error.status[0].code, "change_not_found");
    return true;
  });
  assert.equal(await readFile(path, "utf8"), before);
  await assert.rejects(access(join(root, ".openroad.lock")));
});

test("start refuses an existing mutation lock without changing the roadmap", async () => {
  const root = await makeProject();
  await mkdir(join(root, "openspec/changes/selected-change"));
  await writeFile(join(root, ".openroad.lock"), "held\n");
  const before = await readFile(join(root, "openspec/roadmap.md"), "utf8");
  await assert.rejects(startRoadmapItem(root, "RM-004", "selected-change"), (error: WorkflowError) => {
    assert.equal(error.status[0].code, "roadmap_locked");
    assert.match(error.status[0].message, /owner not recorded/);
    assert.match(error.status[0].message, /on any machine or container, delete the lock file and retry/);
    return true;
  });
  assert.equal(await readFile(join(root, "openspec/roadmap.md"), "utf8"), before);
  assert.equal(await readFile(join(root, ".openroad.lock"), "utf8"), "held\n");
});

test("start rejects the reserved archive directory as a change", async () => {
  const root = await makeProject();
  await mkdir(join(root, "openspec/changes/archive"));
  await assert.rejects(startRoadmapItem(root, "RM-004", "archive"), (error: unknown) =>
    error instanceof WorkflowError && error.status[0].code === "invalid_change_name");
  assert.equal(await readFile(join(root, "openspec/roadmap.md"), "utf8"), ROADMAP);
});

const ACTIVE = `# Roadmap

### RM-001 — Shipped
**Status:** active
**Work state:** paused
**Priority:** 1
**Change:** shipped-change

Keep this prose.

### RM-002 — Other
**Status:** active
**Work state:** available
**Priority:** 2
**Change:** other-change
`;

async function makeActiveProject(source = ACTIVE, archived: string[] = ["2026-01-02-shipped-change"]) {
  const root = await makeProject();
  const path = join(root, "openspec/roadmap.md");
  await writeFile(path, source);
  for (const name of archived) await mkdir(join(root, "openspec/changes/archive", name), { recursive: true });
  return { root, path };
}

async function assertFinishFails(root: string, id: string, code: string) {
  const path = join(root, "openspec/roadmap.md");
  const before = await readFile(path, "utf8");
  await assert.rejects(finishRoadmapItem(root, id), (error: WorkflowError) => {
    assert.equal(error.status[0].code, code);
    return true;
  });
  assert.equal(await readFile(path, "utf8"), before);
}

test("finish updates only the requested item and retries are no-ops", async () => {
  const { root, path } = await makeActiveProject();
  const first = await finishRoadmapItem(root, "RM-001");
  assert.equal(first.changed, true);
  assert.equal(first.item?.status, "done");
  assert.equal(first.item?.workState, undefined);
  assert.deepEqual(first.change, {
    name: "shipped-change",
    path: join(root, "openspec/changes/archive", "2026-01-02-shipped-change")
  });
  const after = await readFile(path, "utf8");
  assert.equal(after, ACTIVE.replace("**Status:** active\n**Work state:** paused\n", "**Status:** done\n"));
  await assert.rejects(access(join(root, ".openroad.lock")));

  const retry = await finishRoadmapItem(root, "RM-001");
  assert.equal(retry.changed, false);
  assert.deepEqual(retry.change, first.change);
  assert.equal(await readFile(path, "utf8"), after);
});

test("finish preserves CRLF endings and comments", async () => {
  const source = "### RM-001 — Shipped\r\n<!--\r\n**Status:** active\r\n**Work state:** blocked\r\n-->\r\n**Status:** active <!-- note -->\r\n**Work state:** available <!-- why -->\r\n**Priority:** 1\r\n**Change:** shipped-change\r\n";
  const { root, path } = await makeActiveProject(source);
  await finishRoadmapItem(root, "RM-001");
  assert.equal(await readFile(path, "utf8"), source
    .replace("active <!-- note", "done <!-- note")
    .replace("**Work state:** available <!-- why", "<!-- why"));
});

test("finish requires the linked change to be archived", async () => {
  const missing = await makeActiveProject(ACTIVE, ["2026-01-02-not-shipped-change", "shipped-change"]);
  await assertFinishFails(missing.root, "RM-001", "change_not_archived");
  await assert.rejects(access(join(missing.root, ".openroad.lock")));

  // An older archive with the same name does not count while the change is open again.
  const reopened = await makeActiveProject();
  await mkdir(join(reopened.root, "openspec/changes/shipped-change"));
  await assertFinishFails(reopened.root, "RM-001", "change_not_archived");
});

test("finish recognizes changes whose own name starts with a date", async () => {
  const { root } = await makeActiveProject(ACTIVE.replace("shipped-change", "2026-01-01-shipped-change"), ["2026-01-01-shipped-change"]);
  assert.equal((await finishRoadmapItem(root, "RM-001")).changed, true);
});

test("finish accepts done items without a change and rejects missing or inactive items", async () => {
  const root = await makeProject();
  const done = await finishRoadmapItem(root, "RM-001");
  assert.equal(done.changed, false);
  assert.equal(done.change, null);
  await assertFinishFails(root, "RM-004", "item_not_active");
  await assertFinishFails(root, "RM-999", "item_not_found");
});

test("finish refuses an existing mutation lock and leaves it in place", async () => {
  const { root } = await makeActiveProject();
  await writeFile(join(root, ".openroad.lock"), "held\n");
  await assertFinishFails(root, "RM-001", "roadmap_locked");
  assert.equal(await readFile(join(root, ".openroad.lock"), "utf8"), "held\n");
});

test("finish edits fields whose values follow a comment and keeps every comment", async () => {
  const item = (status: string, workState: string) =>
    `### RM-001 — Shipped\n**Status:** <!-- active note --> ${status}\n${workState}\n**Priority:** 1\n**Change:** shipped-change\n`;
  const { root, path } = await makeActiveProject(
    item("active", "**Work state:** <!-- decision record --> available <!-- multi\nline -->"));
  assert.equal((await finishRoadmapItem(root, "RM-001")).item?.status, "done");
  assert.equal(await readFile(path, "utf8"), item("done", "<!-- decision record --> <!-- multi\nline -->"));
});

test("finish follows symlinked changes, as start does", async () => {
  const { root } = await makeActiveProject();
  const target = join(root, "shared-change");
  const link = join(root, "openspec/changes/shipped-change");
  await mkdir(target);
  await symlink(target, link, "junction");
  // The older archive must not hide the change that is still open.
  await assertFinishFails(root, "RM-001", "change_not_archived");

  const archived = join(root, "openspec/changes/archive/2026-02-03-shipped-change");
  await rename(link, archived);
  assert.equal((await finishRoadmapItem(root, "RM-001")).change?.path, archived);
});
