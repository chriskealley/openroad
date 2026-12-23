import test from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { install } from "../src/installer.js";
import { makeOpenSpec } from "./helpers.js";

async function makeProject() {
  const root = await mkdtemp(join(tmpdir(), "openroad-doctor-"));
  await makeOpenSpec(root);
  await install(root, ["codex", "claude"]);
  return root;
}

function doctor(root: string) {
  return spawnSync(process.execPath, [join(process.cwd(), "dist/src/cli.js"), "doctor", "--root", root], { encoding: "utf8" });
}

const ACTIVE = "### RM-001 — Active\n**Status:** active\n**Work state:** available\n**Priority:** 1\n**Change:** linked-change\n";

test("doctor passes a healthy project, including an active item with an existing change", async () => {
  const root = await makeProject();
  const fresh = doctor(root);
  assert.equal(fresh.status, 0, fresh.stderr);
  assert.equal(fresh.stdout, "Healthy: 1 roadmap item(s), 2 skill consumer(s).\n");

  await writeFile(join(root, "openspec/roadmap.md"), ACTIVE);
  await mkdir(join(root, "openspec/changes/linked-change"));
  const active = doctor(root);
  assert.equal(active.status, 0, active.stderr);
});

test("doctor reports each deleted skill and passes again after an update", async () => {
  const root = await makeProject();
  await rm(join(root, ".claude/skills"), { recursive: true });
  const result = doctor(root);
  assert.equal(result.status, 1);
  assert.equal(result.stdout, "");
  assert.match(result.stderr, /\.claude\/skills\/openroad\/SKILL\.md: installed skill is missing; run `openroad update`/);
  assert.match(result.stderr, /\.claude\/skills\/openroad-next\/SKILL\.md: installed skill is missing/);
  assert.doesNotMatch(result.stderr, /\.agents/);

  await install(root);
  assert.equal(doctor(root).status, 0);
});

test("doctor reports every location stripped of config guidance", async () => {
  const root = await makeProject();
  await makeOpenSpec(root);
  const result = doctor(root);
  assert.equal(result.status, 1);
  for (const location of ["context", "rules.proposal", "rules.tasks", "operations.archive.guidance"]) {
    assert.ok(result.stderr.includes(`openspec/config.yaml: OpenRoad guidance is missing from ${location};`), result.stderr);
  }
});

test("doctor reports a dependency cycle", async () => {
  const root = await makeProject();
  await writeFile(join(root, "openspec/roadmap.md"), "### RM-001 — A\n**Status:** ready\n**Priority:** 1\n**Depends on:** RM-002\n\n### RM-002 — B\n**Status:** ready\n**Priority:** 2\n**Depends on:** RM-001\n");
  const result = doctor(root);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /RM-001: dependency cycle RM-001 -> RM-002 -> RM-001/);
});

test("doctor reports an active item linked to a missing change", async () => {
  const root = await makeProject();
  await writeFile(join(root, "openspec/roadmap.md"), ACTIVE);
  const result = doctor(root);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /RM-001: active item is linked to missing OpenSpec change linked-change/);
});

test("doctor reports installation and roadmap problems together", async () => {
  const root = await makeProject();
  await rm(join(root, ".agents/skills/openroad/SKILL.md"));
  await rm(join(root, "openspec/config.yaml"));
  await rm(join(root, "openspec/roadmap.md"));
  const result = doctor(root);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /\.agents\/skills\/openroad\/SKILL\.md: installed skill is missing/);
  assert.match(result.stderr, /openspec\/config\.yaml: ENOENT/);
  assert.match(result.stderr, /Could not read openspec\/roadmap\.md/);
});

test("doctor rejects an active item linked to the reserved archive directory", async () => {
  const root = await makeProject();
  await mkdir(join(root, "openspec/changes/archive"));
  await writeFile(join(root, "openspec/roadmap.md"), ACTIVE.replace("linked-change", "archive"));
  const result = doctor(root);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /RM-001: active item is linked to invalid OpenSpec change archive\. The name archive is reserved/);
});

test("doctor asks for a manual repair exactly where update refuses the config", async () => {
  const cases: [config: string, problem: string][] = [
    ["rules:\n  proposal: text\n", "rules.proposal must be a sequence"],
    ["rules:\n  proposal:\n", "rules.proposal must be a sequence"],
    ["rules: text\n", "rules must be a mapping"],
    ["rules:\n", "rules must be a mapping"],
    ["operations:\n  archive: []\n", "operations.archive must be a mapping"],
    ["context: [text]\n", "context must be a string"],
    ["- text\n", "root must be a mapping"]
  ];
  for (const [config, problem] of cases) {
    const root = await makeProject();
    await writeFile(join(root, "openspec/config.yaml"), config);
    const result = doctor(root);
    assert.equal(result.status, 1);
    assert.ok(result.stderr.includes(`openspec/config.yaml: ${problem}; correct it by hand`), `${config}${result.stderr}`);
    const location = problem.split(" ")[0];
    assert.ok(!result.stderr.includes(`missing from ${location}`), result.stderr);
    await assert.rejects(install(root), config);
  }
});

test("update repairs a config with an empty context and sequence", async () => {
  const root = await makeProject();
  await writeFile(join(root, "openspec/config.yaml"), "context:\nrules:\n  proposal: []\n");
  assert.match(doctor(root).stderr, /guidance is missing from rules\.proposal; run `openroad update`/);
  await install(root);
  assert.equal(doctor(root).status, 0);
});

test("doctor reports missing agents together with config and roadmap problems", async () => {
  const root = await makeProject();
  const manifestPath = join(root, ".openroad.json");
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  await writeFile(manifestPath, JSON.stringify({ ...manifest, consumers: [], files: ["openspec/roadmap.md"] }));
  await makeOpenSpec(root);
  await writeFile(join(root, "openspec/roadmap.md"), ACTIVE);
  const result = doctor(root);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /- No agents selected or detected.*openroad update --tools <list>/);
  assert.match(result.stderr, /guidance is missing from context/);
  assert.match(result.stderr, /RM-001: active item is linked to missing OpenSpec change linked-change/);
});
