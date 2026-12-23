import { readFile } from "node:fs/promises";
import type { RoadmapItem } from "./types.js";

const STATUSES = new Set(["planned", "ready", "active", "done", "cancelled"]);
const WORK_STATES = new Set(["available", "blocked", "paused"]);

function maskComments(source: string): string {
  return source.replace(/<!--[\s\S]*?-->/g, comment => comment.replace(/[^\r\n]/g, " "));
}

export function parseRoadmap(source: string): { items: RoadmapItem[]; errors: string[] } {
  const errors: string[] = [];
  const items: RoadmapItem[] = [];
  // Preserve string length so heading offsets still address the original source.
  const markdown = maskComments(source);
  const headings = [...markdown.matchAll(/^###\s+([A-Za-z][A-Za-z0-9_-]*-\d+)\s+[—-]\s+(.+)$/gm)];
  const seen = new Set<string>();

  for (let index = 0; index < headings.length; index++) {
    const match = headings[index];
    const id = match[1];
    const bodyStart = (match.index ?? 0) + match[0].length;
    const bodyEnd = headings[index + 1]?.index ?? markdown.length;
    const body = markdown.slice(bodyStart, bodyEnd);
    const fields = new Map<string, string>();
    for (const field of body.matchAll(/^\*\*([^*]+):\*\*[ \t]*(.*?)[ \t]*$/gm)) {
      const name = field[1].trim().toLowerCase();
      if (fields.has(name)) errors.push(`${id}: duplicate ${field[1].trim()} field`);
      else fields.set(name, field[2].trim());
    }
    if (seen.has(id)) errors.push(`${id}: duplicate roadmap id`);
    seen.add(id);
    const status = fields.get("status") ?? "";
    const workState = fields.get("work state") || undefined;
    const priorityText = fields.get("priority") ?? "";
    const priority = Number(priorityText);
    if (!STATUSES.has(status)) errors.push(`${id}: invalid or missing Status`);
    if (!Number.isInteger(priority) || priority < 0) errors.push(`${id}: Priority must be a non-negative integer`);
    if (status === "active" && !WORK_STATES.has(workState ?? "")) {
      errors.push(`${id}: active items require Work state: available, blocked, or paused`);
    }
    if (status !== "active" && workState) errors.push(`${id}: Work state is only valid for active items`);
    if (status === "active" && !fields.get("change")) errors.push(`${id}: active items require Change`);
    if (fields.get("change") && !["active", "done"].includes(status)) {
      errors.push(`${id}: Change is only valid for active or done items`);
    }
    items.push({
      id,
      title: match[2].trim(),
      status: (STATUSES.has(status) ? status : "planned") as RoadmapItem["status"],
      workState: WORK_STATES.has(workState ?? "") ? workState as RoadmapItem["workState"] : undefined,
      priority: Number.isInteger(priority) ? priority : 0,
      change: fields.get("change") || undefined,
      dependsOn: (fields.get("depends on") ?? "").split(",").map(v => v.trim()).filter(Boolean),
      blockedBy: fields.get("blocked by") || undefined
    });
  }
  if (headings.length === 0) errors.push("No roadmap items found (expected headings like `### RM-001 — Title`)");
  const ids = new Set(items.map(item => item.id));
  const changes = new Map<string, string>();
  for (const item of items) for (const dependency of item.dependsOn) {
    if (!ids.has(dependency)) errors.push(`${item.id}: unknown dependency ${dependency}`);
    if (dependency === item.id) errors.push(`${item.id}: item cannot depend on itself`);
  }
  for (const item of items) if (item.change) {
    const owner = changes.get(item.change);
    if (owner) errors.push(`${item.id}: Change ${item.change} is already linked to ${owner}`);
    else changes.set(item.change, item.id);
  }
  return { items, errors };
}

export async function validateRoadmap(path: string) {
  return parseRoadmap(await readFile(path, "utf8"));
}

export function eligibleReadyItems(items: RoadmapItem[]): RoadmapItem[] {
  const byId = new Map(items.map(item => [item.id, item]));
  return items
    .filter(item => item.status === "ready")
    .filter(item => !item.change)
    .filter(item => item.dependsOn.every(id => byId.get(id)?.status === "done"))
    .sort((a, b) => a.priority - b.priority || a.id.localeCompare(b.id));
}

function itemBlock(source: string, id: string): { start: number; end: number; lines: string[]; masked: string[] } {
  const markdown = maskComments(source);
  const headings = [...markdown.matchAll(/^###\s+([A-Za-z][A-Za-z0-9_-]*-\d+)\s+[—-]\s+(.+)$/gm)];
  const index = headings.findIndex(match => match[1] === id);
  if (index < 0) throw new Error(`${id}: roadmap item not found`);
  const start = headings[index].index ?? 0;
  const end = headings[index + 1]?.index ?? source.length;
  const split = (text: string) => text.slice(start, end).match(/.*(?:\r?\n|$)/g)?.filter(Boolean) ?? [];
  return { start, end, lines: split(source), masked: split(markdown) };
}

export function activateRoadmapItem(source: string, id: string, change: string): string {
  const { start, end, lines } = itemBlock(source, id);
  const defaultEnding = source.slice(start, end).includes("\r\n") ? "\r\n" : "\n";
  const content = (line: string) => line.replace(/\r?\n$/, "");
  const ending = (line: string) => line.match(/\r?\n$/)?.[0] ?? defaultEnding;

  const statusIndex = lines.findIndex(line => /^\*\*Status:\*\*[ \t]*ready[ \t]*$/i.test(content(line)));
  if (statusIndex < 0) throw new Error(`${id}: ready Status field not found`);
  const statusEnding = ending(lines[statusIndex]);
  lines[statusIndex] = content(lines[statusIndex]).replace(/ready[ \t]*$/i, "active") + statusEnding;
  lines.splice(statusIndex + 1, 0, `**Work state:** available${statusEnding}`);

  const priorityIndex = lines.findIndex(line => /^\*\*Priority:\*\*/i.test(content(line)));
  if (priorityIndex < 0) throw new Error(`${id}: Priority field not found`);
  lines.splice(priorityIndex + 1, 0, `**Change:** ${change}${ending(lines[priorityIndex])}`);
  return source.slice(0, start) + lines.join("") + source.slice(end);
}

export function finishRoadmapItem(source: string, id: string): string {
  const { start, end, lines, masked } = itemBlock(source, id);
  // Match against masked lines so commented-out fields are never edited.
  const field = (name: string) => masked.findIndex(line =>
    line.match(/^\*\*([^*]+):\*\*/)?.[1].trim().toLowerCase() === name);

  const statusIndex = field("status");
  if (statusIndex < 0) throw new Error(`${id}: Status field not found`);
  lines[statusIndex] = lines[statusIndex].replace(/^(\*\*[^*]+:\*\*[ \t]*)active/, "$1done");

  const workStateIndex = field("work state");
  if (workStateIndex < 0) throw new Error(`${id}: Work state field not found`);
  // Drop the field but keep any comment that shares its line.
  const rest = lines[workStateIndex].slice(masked[workStateIndex].trimEnd().length);
  lines[workStateIndex] = rest.trim() ? rest.trimStart() : "";
  return source.slice(0, start) + lines.join("") + source.slice(end);
}
