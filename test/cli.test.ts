import test from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rename, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { makeOpenSpec } from "./helpers.js";

async function makeInstalledProject() {
  const root = await mkdtemp(join(tmpdir(), "openroad-cli-"));
  await makeOpenSpec(root);
  await writeFile(join(root, ".openroad.json"), JSON.stringify({
    schemaVersion: 1,
    packageVersion: "0.2.0",
    installedAt: "2026-09-19T00:00:00.000Z",
    consumers: [],
    files: ["openspec/roadmap.md"]
  }));
  await writeFile(join(root, "openspec/roadmap.md"), `### RM-001 — Done\n**Status:** done\n**Priority:** 1\n\n### RM-004 — Selected\n**Status:** ready\n**Priority:** 10\n**Depends on:** RM-001\n`);
  return root;
}

function cli(root: string, ...args: string[]) {
  return spawnSync(process.execPath, [join(process.cwd(), "dist/src/cli.js"), ...args, "--root", root], {
    cwd: root,
    encoding: "utf8"
  });
}

test("next emits one machine-readable JSON document", async () => {
  const root = await makeInstalledProject();
  const result = cli(root, "next", "--json");
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr, "");
  const output = JSON.parse(result.stdout);
  assert.equal(output.schemaVersion, 1);
  assert.equal(output.item.id, "RM-004");
  assert.deepEqual(output.status, []);
});

test("start emits JSON success and an idempotent retry", async () => {
  const root = await makeInstalledProject();
  await mkdir(join(root, "openspec/changes/selected-change"));
  const first = cli(root, "start", "RM-004", "--change", "selected-change", "--json");
  assert.equal(first.status, 0, first.stderr);
  assert.equal(JSON.parse(first.stdout).changed, true);
  const retry = cli(root, "start", "RM-004", "--change", "selected-change", "--json");
  assert.equal(retry.status, 0, retry.stderr);
  assert.equal(JSON.parse(retry.stdout).changed, false);
});

test("JSON failures use stdout only and exit non-zero", async () => {
  const root = await makeInstalledProject();
  const result = cli(root, "start", "RM-004", "--change", "missing-change", "--json");
  assert.notEqual(result.status, 0);
  assert.equal(result.stderr, "");
  const output = JSON.parse(result.stdout);
  assert.equal(output.item, null);
  assert.equal(output.change, null);
  assert.equal(output.changed, false);
  assert.equal(output.status[0].code, "change_not_found");
});

test("finish emits JSON failure, success, and an idempotent retry", async () => {
  const root = await makeInstalledProject();
  await mkdir(join(root, "openspec/changes/selected-change"));
  assert.equal(cli(root, "start", "RM-004", "--change", "selected-change", "--json").status, 0);

  const early = cli(root, "finish", "RM-004", "--json");
  assert.notEqual(early.status, 0);
  assert.equal(early.stderr, "");
  const failure = JSON.parse(early.stdout);
  assert.equal(failure.item, null);
  assert.equal(failure.change, null);
  assert.equal(failure.changed, false);
  assert.equal(failure.status[0].code, "change_not_archived");

  await mkdir(join(root, "openspec/changes/archive"), { recursive: true });
  await rename(join(root, "openspec/changes/selected-change"), join(root, "openspec/changes/archive/2026-01-02-selected-change"));
  const first = cli(root, "finish", "RM-004", "--json");
  assert.equal(first.status, 0, first.stderr);
  const output = JSON.parse(first.stdout);
  assert.equal(output.schemaVersion, 1);
  assert.equal(output.item.status, "done");
  assert.equal(output.change.name, "selected-change");
  assert.equal(output.changed, true);
  const retry = cli(root, "finish", "RM-004", "--json");
  assert.equal(retry.status, 0, retry.stderr);
  assert.equal(JSON.parse(retry.stdout).changed, false);
});

test("finish rejects a missing id and the start-only change option", async () => {
  const root = await makeInstalledProject();
  assert.match(cli(root, "finish").stderr, /Usage: openroad finish/);
  assert.match(cli(root, "finish", "RM-004", "--change", "x").stderr, /finish does not accept --change/);
});
