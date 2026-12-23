import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, access, mkdir, readdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { install, isRoadmapEntry, readManifest, remove } from "../src/installer.js";
import { ARCHIVE_GUIDANCE, CONTEXT_LINE, PROPOSAL_RULE } from "../src/config.js";
import { makeOpenSpec } from "./helpers.js";

test("installs roadmap, requested skills, manifest, and merges config", async () => {
  const root = await mkdtemp(join(tmpdir(), "openroad-"));
  await makeOpenSpec(root);
  const manifest = await install(root, ["codex", "pi"]);
  const packageJson = JSON.parse(await readFile(join(process.cwd(), "package.json"), "utf8")) as { version: string };
  assert.deepEqual(manifest.consumers, ["codex", "pi"]);
  assert.equal(manifest.packageVersion, packageJson.version);
  await access(join(root, "openspec/roadmap.md"));
  await access(join(root, ".agents/skills/openroad-next/SKILL.md"));
  const config = await readFile(join(root, "openspec/config.yaml"), "utf8");
  assert.match(config, /Existing project context/);
  assert.ok(config.includes(CONTEXT_LINE));
  assert.ok(config.includes(PROPOSAL_RULE));
  assert.ok(config.includes(ARCHIVE_GUIDANCE));
});

test("install and update are idempotent and preserve roadmap edits", async () => {
  const root = await mkdtemp(join(tmpdir(), "openroad-"));
  await makeOpenSpec(root);
  await install(root, ["claude"]);
  const roadmapPath = join(root, "openspec/roadmap.md");
  const edited = (await readFile(roadmapPath, "utf8")) + "\nUser content\n";
  const { writeFile } = await import("node:fs/promises");
  await writeFile(roadmapPath, edited);
  await install(root, ["claude"]);
  assert.equal(await readFile(roadmapPath, "utf8"), edited);
  const config = await readFile(join(root, "openspec/config.yaml"), "utf8");
  assert.equal(config.split(CONTEXT_LINE).length - 1, 1);
  assert.equal(config.split(PROPOSAL_RULE).length - 1, 1);
});

test("remove preserves roadmap and user config", async () => {
  const root = await mkdtemp(join(tmpdir(), "openroad-"));
  await makeOpenSpec(root);
  await install(root, ["cursor"]);
  await remove(root);
  await access(join(root, "openspec/roadmap.md"));
  assert.equal(await readManifest(root), undefined);
  const config = await readFile(join(root, "openspec/config.yaml"), "utf8");
  assert.match(config, /Existing project context/);
  assert.ok(!config.includes(CONTEXT_LINE));
  // Removal must not leave behind the empty containers install created.
  assert.ok(!config.includes("rules:"));
  assert.ok(!config.includes("operations:"));
});

test("manifest records portable POSIX paths", async () => {
  const root = await mkdtemp(join(tmpdir(), "openroad-"));
  await makeOpenSpec(root);
  const manifest = await install(root, ["claude"]);
  for (const file of manifest.files) assert.ok(!file.includes("\\"), `manifest path is not POSIX: ${file}`);
  assert.ok(manifest.files.includes("openspec/roadmap.md"));
});

test("the roadmap guard matches both separator styles", () => {
  // relative() yields backslashes on Windows; an unnormalised guard deleted the
  // one file remove() promises to preserve.
  assert.ok(isRoadmapEntry("openspec/roadmap.md"));
  assert.ok(isRoadmapEntry("openspec\\roadmap.md"));
  assert.ok(!isRoadmapEntry("openspec/specs/roadmap.md"));
  assert.ok(!isRoadmapEntry(".claude/skills/openroad/SKILL.md"));
});

test("installs Codex skills in the current shared agent directory", async () => {
  const root = await mkdtemp(join(tmpdir(), "openroad-"));
  await makeOpenSpec(root);
  await mkdir(join(root, ".agents/skills/openspec-propose"), { recursive: true });
  const sibling = join(root, ".agents/skills/openspec-propose/SKILL.md");
  await writeFile(sibling, "OpenSpec owned\n");

  const manifest = await install(root, ["codex"]);

  await access(join(root, ".agents/skills/openroad/SKILL.md"));
  await access(join(root, ".agents/skills/openroad-next/SKILL.md"));
  assert.equal(await readFile(sibling, "utf8"), "OpenSpec owned\n");
  assert.ok(manifest.files.includes(".agents/skills/openroad/SKILL.md"));
  assert.ok(!manifest.files.some(file => file.startsWith(".codex/skills/")));

  await remove(root);
  assert.equal(await readFile(sibling, "utf8"), "OpenSpec owned\n");
  await assert.rejects(access(join(root, ".agents/skills/openroad/SKILL.md")));
});

test("migrates only manifest-owned legacy Codex skills after replacements exist", async () => {
  const root = await mkdtemp(join(tmpdir(), "openroad-"));
  await makeOpenSpec(root);
  for (const skill of ["openroad", "openroad-next"]) {
    const path = join(root, ".codex/skills", skill, "SKILL.md");
    await mkdir(join(path, ".."), { recursive: true });
    await writeFile(path, "legacy\n");
  }
  const unrelated = join(root, ".codex/skills/user-owned/SKILL.md");
  await mkdir(join(unrelated, ".."), { recursive: true });
  await writeFile(unrelated, "keep\n");
  await writeFile(join(root, ".openroad.json"), JSON.stringify({
    schemaVersion: 1,
    packageVersion: "0.1.1",
    installedAt: "2026-09-19T00:00:00.000Z",
    consumers: ["codex"],
    files: [
      "openspec/roadmap.md",
      ".codex/skills/openroad/SKILL.md",
      ".codex/skills/openroad-next/SKILL.md"
    ]
  }));

  const manifest = await install(root);

  await assert.rejects(access(join(root, ".codex/skills/openroad/SKILL.md")));
  await assert.rejects(access(join(root, ".codex/skills/openroad-next/SKILL.md")));
  assert.equal(await readFile(unrelated, "utf8"), "keep\n");
  await access(join(root, ".agents/skills/openroad/SKILL.md"));
  assert.ok(!manifest.files.some(file => file.startsWith(".codex/skills/")));
});

test("keeps legacy Codex skills when writing replacements fails", async () => {
  const root = await mkdtemp(join(tmpdir(), "openroad-"));
  await makeOpenSpec(root);
  const legacy = join(root, ".codex/skills/openroad/SKILL.md");
  await mkdir(join(legacy, ".."), { recursive: true });
  await writeFile(legacy, "legacy\n");
  await writeFile(join(root, ".agents"), "blocks directory creation\n");
  await writeFile(join(root, ".openroad.json"), JSON.stringify({
    schemaVersion: 1,
    packageVersion: "0.1.1",
    installedAt: "2026-09-19T00:00:00.000Z",
    consumers: ["codex"],
    files: ["openspec/roadmap.md", ".codex/skills/openroad/SKILL.md"]
  }));

  await assert.rejects(install(root));
  assert.equal(await readFile(legacy, "utf8"), "legacy\n");
});

test("refuses to install without agents and leaves the project untouched", async () => {
  const root = await mkdtemp(join(tmpdir(), "openroad-"));
  await makeOpenSpec(root);
  const configPath = join(root, "openspec/config.yaml");
  const before = await readFile(configPath, "utf8");

  await assert.rejects(install(root), /openroad init --tools <list>.*codex, pi, claude, cursor/);

  assert.equal(await readFile(configPath, "utf8"), before);
  assert.deepEqual(await readdir(root), ["openspec"]);
  await assert.rejects(access(join(root, "openspec/roadmap.md")));
});

test("installs for every agent detected in the project", async () => {
  const root = await mkdtemp(join(tmpdir(), "openroad-"));
  await makeOpenSpec(root);
  await mkdir(join(root, ".agents"));
  await mkdir(join(root, ".claude"));
  assert.deepEqual((await install(root)).consumers, ["codex", "claude"]);
  await access(join(root, ".agents/skills/openroad/SKILL.md"));
  await access(join(root, ".claude/skills/openroad-next/SKILL.md"));
});
