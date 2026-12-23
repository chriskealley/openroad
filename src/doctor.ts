import { readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { checkGuidance } from "./config.js";
import { expectedSkillFiles, noAgentsMessage } from "./installer.js";
import { parseRoadmap } from "./roadmap.js";
import type { Manifest, RoadmapItem } from "./types.js";
import { changeNameProblem, findChange } from "./workflow.js";

export interface Diagnosis {
  items: RoadmapItem[];
  installation: string[];
  roadmap: string[];
}

async function isFile(path: string): Promise<boolean> {
  try { return (await stat(path)).isFile(); } catch { return false; }
}

async function checkInstallation(root: string, manifest: Manifest): Promise<string[]> {
  const problems: string[] = [];
  if (!manifest.consumers.length && !manifest.roadmapOnly) problems.push(noAgentsMessage("update"));
  for (const file of expectedSkillFiles(manifest)) {
    if (!await isFile(join(root, file))) problems.push(`${file}: installed skill is missing; run \`openroad update\``);
  }
  try {
    const { missing, invalid } = await checkGuidance(join(root, "openspec/config.yaml"));
    for (const problem of invalid) {
      problems.push(`openspec/config.yaml: ${problem}; correct it by hand, then run \`openroad update\``);
    }
    for (const location of missing) {
      problems.push(`openspec/config.yaml: OpenRoad guidance is missing from ${location}; run \`openroad update\``);
    }
  } catch (error) {
    problems.push(`openspec/config.yaml: ${error instanceof Error ? error.message : String(error)}`);
  }
  return problems;
}

async function checkRoadmap(root: string): Promise<{ items: RoadmapItem[]; errors: string[] }> {
  let source: string;
  try {
    source = await readFile(join(root, "openspec/roadmap.md"), "utf8");
  } catch {
    return { items: [], errors: ["Could not read openspec/roadmap.md"] };
  }
  const { items, errors } = parseRoadmap(source);
  for (const item of items) {
    if (item.status !== "active" || !item.change) continue;
    const nameProblem = changeNameProblem(item.change);
    if (nameProblem) errors.push(`${item.id}: active item is linked to invalid OpenSpec change ${item.change}. ${nameProblem}`);
    else if (!await findChange(root, item.change)) {
      errors.push(`${item.id}: active item is linked to missing OpenSpec change ${item.change} (expected openspec/changes/${item.change})`);
    }
  }
  return { items, errors };
}

// Collects every problem instead of stopping at the first, and never modifies the project.
export async function diagnose(root: string, manifest: Manifest): Promise<Diagnosis> {
  const installation = await checkInstallation(root, manifest);
  const { items, errors } = await checkRoadmap(root);
  return { items, installation, roadmap: errors };
}
