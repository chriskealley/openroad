import test from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises";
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

test("start explains how to clear a crashed process's lock, and works once it is cleared", async () => {
  const root = await makeInstalledProject();
  await mkdir(join(root, "openspec/changes/selected-change"));
  const lockPath = join(root, ".openroad.lock");
  const crashed = spawnSync(process.execPath, ["-e", ""]);
  const lock = JSON.stringify({ pid: crashed.pid, createdAt: "2026-01-02T03:04:05.000Z" }) + "\n";
  await writeFile(lockPath, lock);

  const blocked = cli(root, "start", "RM-004", "--change", "selected-change");
  assert.equal(blocked.status, 1);
  assert.equal(blocked.stdout, "");
  assert.ok(blocked.stderr.includes(lockPath));
  assert.ok(blocked.stderr.includes(`PID ${crashed.pid}, created 2026-01-02T03:04:05.000Z`));
  assert.match(blocked.stderr, /on the machine or container that created the lock.*delete the lock file and retry/);
  assert.equal(await readFile(lockPath, "utf8"), lock);

  await rm(lockPath);
  const recovered = cli(root, "start", "RM-004", "--change", "selected-change", "--json");
  assert.equal(recovered.status, 0, recovered.stderr);
  assert.equal(JSON.parse(recovered.stdout).changed, true);
});

test("start never removes a lock held by a live process", async () => {
  const root = await makeInstalledProject();
  await mkdir(join(root, "openspec/changes/selected-change"));
  const lockPath = join(root, ".openroad.lock");
  const lock = JSON.stringify({ pid: process.pid, createdAt: new Date().toISOString() }) + "\n";
  await writeFile(lockPath, lock);
  const before = await readFile(join(root, "openspec/roadmap.md"), "utf8");

  const result = cli(root, "start", "RM-004", "--change", "selected-change", "--json");
  assert.equal(result.status, 1);
  const [diagnostic] = JSON.parse(result.stdout).status;
  assert.equal(diagnostic.code, "roadmap_locked");
  assert.equal(diagnostic.target, lockPath);
  assert.match(diagnostic.message, new RegExp(`PID ${process.pid},.*still running, wait and retry`));
  assert.equal(await readFile(lockPath, "utf8"), lock);
  assert.equal(await readFile(join(root, "openspec/roadmap.md"), "utf8"), before);
});

test("finish gives the same stale lock guidance as start and leaves the lock alone", async () => {
  const root = await makeInstalledProject();
  await mkdir(join(root, "openspec/changes/selected-change"));
  const lockPath = join(root, ".openroad.lock");
  for (const lock of [JSON.stringify({ pid: process.pid, createdAt: "2026-01-02T03:04:05.000Z" }) + "\n", ""]) {
    await writeFile(lockPath, lock);
    const start = cli(root, "start", "RM-004", "--change", "selected-change", "--json");
    const finish = cli(root, "finish", "RM-004", "--json");
    assert.equal(finish.status, 1);
    const status = JSON.parse(finish.stdout).status;
    assert.equal(status[0].code, "roadmap_locked");
    assert.match(status[0].message, /delete the lock file and retry/);
    assert.deepEqual(status, JSON.parse(start.stdout).status);
    assert.equal(await readFile(lockPath, "utf8"), lock);
  }
});
