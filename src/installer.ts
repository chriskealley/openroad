import { access, copyFile, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { mergeConfig, removeConfig } from "./config.js";
import { MANIFEST_NAME, type Consumer, type Manifest } from "./types.js";

const CONSUMER_DIRS: Record<Consumer, string> = {
  codex: ".agents/skills",
  pi: ".pi/skills",
  claude: ".claude/skills",
  cursor: ".cursor/skills"
};

const SKILLS = ["openroad", "openroad-next"];

const LEGACY_CODEX_SKILLS = new Set([
  ".codex/skills/openroad/SKILL.md",
  ".codex/skills/openroad-next/SKILL.md"
]);

// An empty consumers list is only valid when the user asked for it with `--tools none`.
export function noAgentsMessage(command: "init" | "update"): string {
  return `No agents selected or detected, so there is nowhere to install skills. Run \`openroad ${command} --tools <list>\` with any of: ${Object.keys(CONSUMER_DIRS).join(", ")}. Use \`--tools none\` to install the roadmap without skills.`;
}

async function exists(path: string) { try { await access(path); return true; } catch { return false; } }

const ROADMAP_FILE = "openspec/roadmap.md";

// Manifests are recorded with POSIX separators so they stay portable and so the
// roadmap guard in remove() matches on Windows, where relative() yields backslashes.
function manifestPath(root: string, target: string): string {
  return relative(root, target).split(sep).join("/");
}

function toPosix(file: string): string {
  return file.split("\\").join("/");
}

// Exported for tests: the guard that keeps remove() from deleting the roadmap.
export function isRoadmapEntry(file: string): boolean {
  return file.split("\\").join("/") === ROADMAP_FILE;
}

function assetRoot(): string {
  const here = dirname(fileURLToPath(import.meta.url));
  const built = basename(here) === "src" && basename(dirname(here)) === "dist";
  return built ? resolve(here, "../..") : resolve(here, "..");
}

async function packageVersion(): Promise<string> {
  const packageJson = JSON.parse(await readFile(join(assetRoot(), "package.json"), "utf8")) as { version?: unknown };
  if (typeof packageJson.version !== "string") throw new Error("Package version is missing from package.json");
  return packageJson.version;
}

// Skill files a healthy installation must contain: everything the manifest claims,
// plus the current location for each consumer in case the manifest predates it.
export function expectedSkillFiles(manifest: Manifest): string[] {
  const recorded = manifest.files.map(toPosix).filter(file => !isRoadmapEntry(file));
  const current = manifest.consumers.flatMap(consumer => SKILLS.map(skill => `${CONSUMER_DIRS[consumer]}/${skill}/SKILL.md`));
  return [...new Set([...recorded, ...current])].sort();
}

export async function detectConsumers(root: string): Promise<Consumer[]> {
  const found: Consumer[] = [];
  for (const [consumer, dir] of Object.entries(CONSUMER_DIRS) as [Consumer, string][]) {
    if (await exists(join(root, dir.split("/")[0]))) found.push(consumer);
  }
  return found;
}

// Omitting `requested` detects agents; an empty list installs the roadmap without skills.
export async function install(root: string, requested?: Consumer[]): Promise<Manifest> {
  const openspec = join(root, "openspec");
  const config = join(openspec, "config.yaml");
  if (!await exists(config) || !await exists(join(openspec, "changes")) || !await exists(join(openspec, "specs"))) {
    throw new Error("OpenSpec is not initialized (expected openspec/config.yaml, specs/, and changes/). Run `openspec init` first.");
  }
  const prior = await readManifest(root);
  if (requested?.length === 0 && prior?.consumers.length) {
    throw new Error(`Skills are already installed for ${prior.consumers.join(", ")}. Run \`openroad remove\` before using \`--tools none\`.`);
  }
  const detected = requested ?? (prior?.roadmapOnly ? [] : await detectConsumers(root));
  const consumers = [...new Set([...(prior?.consumers ?? []), ...detected])];
  const roadmapOnly = !consumers.length && (requested !== undefined || prior?.roadmapOnly === true);
  if (!consumers.length && !roadmapOnly) throw new Error(noAgentsMessage(prior ? "update" : "init"));
  const files = new Set<string>(prior?.files ?? []);
  const roadmap = join(openspec, "roadmap.md");
  if (!await exists(roadmap)) {
    await copyFile(join(assetRoot(), "templates/roadmap.md"), roadmap);
  }
  files.add(manifestPath(root, roadmap));
  for (const consumer of consumers) for (const skill of SKILLS) {
    const destination = join(root, CONSUMER_DIRS[consumer], skill, "SKILL.md");
    await mkdir(dirname(destination), { recursive: true });
    await copyFile(join(assetRoot(), "skills", skill, "SKILL.md"), destination);
    files.add(manifestPath(root, destination));
  }
  // Current Codex discovers project skills through .agents/skills. Remove only
  // legacy files that an earlier OpenRoad manifest explicitly claimed, and do
  // so only after their current replacements have been written successfully.
  for (const file of prior?.files ?? []) {
    const normalized = toPosix(file);
    if (!LEGACY_CODEX_SKILLS.has(normalized)) continue;
    await rm(join(root, ...normalized.split("/")), { force: true });
    files.delete(file);
    files.delete(normalized);
  }
  await mergeConfig(config);
  const manifest: Manifest = { schemaVersion: 1, packageVersion: await packageVersion(), installedAt: prior?.installedAt ?? new Date().toISOString(), consumers, files: [...files].sort(), ...(roadmapOnly ? { roadmapOnly } : {}) };
  await writeFile(join(root, MANIFEST_NAME), JSON.stringify(manifest, null, 2) + "\n");
  return manifest;
}

export async function readManifest(root: string): Promise<Manifest | undefined> {
  try { return JSON.parse(await readFile(join(root, MANIFEST_NAME), "utf8")) as Manifest; } catch { return undefined; }
}

export async function remove(root: string): Promise<void> {
  const manifest = await readManifest(root);
  if (!manifest) throw new Error("OpenRoad is not installed (manifest not found)");
  // toPosix also normalises manifests written by earlier versions on Windows.
  for (const file of manifest.files) if (!isRoadmapEntry(file)) await rm(join(root, file), { force: true });
  await removeConfig(join(root, "openspec/config.yaml"));
  await rm(join(root, MANIFEST_NAME), { force: true });
}
