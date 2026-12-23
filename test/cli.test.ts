import test from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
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

test("init without agents exits non-zero and succeeds once --tools is given", async () => {
  const root = await mkdtemp(join(tmpdir(), "openroad-cli-"));
  await makeOpenSpec(root);
  const failed = cli(root, "init");
  assert.equal(failed.status, 1);
  assert.equal(failed.stdout, "");
  assert.match(failed.stderr, /openroad init --tools <list>/);
  const retry = cli(root, "init", "--tools", "claude");
  assert.equal(retry.status, 0, retry.stderr);
  assert.equal(retry.stdout, "Installed OpenRoad for claude.\n");
});

test("doctor and update report an existing installation without agents until update --tools repairs it", async () => {
  const root = await makeInstalledProject();
  for (const command of ["doctor", "update"]) {
    const result = cli(root, command);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /openroad update --tools <list>/);
  }
  const repaired = cli(root, "update", "--tools", "codex");
  assert.equal(repaired.status, 0, repaired.stderr);
  const healthy = cli(root, "doctor");
  assert.equal(healthy.status, 0, healthy.stderr);
});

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
