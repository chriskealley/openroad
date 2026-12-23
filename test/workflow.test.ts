import test from "node:test";
import assert from "node:assert/strict";
import { access, mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { makeOpenSpec } from "./helpers.js";
import { nextRoadmapItem, startRoadmapItem, WorkflowError } from "../src/workflow.js";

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
