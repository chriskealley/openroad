import { readFile } from "node:fs/promises";
import type { RoadmapItem } from "./types.js";

const STATUSES = new Set(["planned", "ready", "active", "done", "cancelled"]);
const WORK_STATES = new Set(["available", "blocked", "paused"]);

const COMMENT = /<!--[\s\S]*?-->/g;
const FIELD = /^\*\*([^*]+):\*\*[ \t]*(.*?)[ \t]*$/gm;

function maskComments(source: string): string {
  return source.replace(COMMENT, comment => comment.replace(/[^\r\n]/g, " "));
}

// Returns each cycle found as a closed path, such as [RM-001, RM-002, RM-001].
// Self-dependencies and unknown ids are reported separately by parseRoadmap.
function dependencyCycles(items: RoadmapItem[]): string[][] {
  const byId = new Map(items.map(item => [item.id, item]));
  const finished = new Set<string>();
  const path: string[] = [];
  const cycles: string[][] = [];
  const visit = (id: string) => {
    const start = path.indexOf(id);
    if (start >= 0) {
      cycles.push([...path.slice(start), id]);
      return;
    }
    const item = byId.get(id);
    if (!item || finished.has(id)) return;
    path.push(id);
    for (const dependency of new Set(item.dependsOn)) if (dependency !== id) visit(dependency);
    path.pop();
    finished.add(id);
  };
  for (const item of items) visit(item.id);
  return cycles;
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
    for (const field of body.matchAll(FIELD)) {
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
  for (const cycle of dependencyCycles(items)) errors.push(`${cycle[0]}: dependency cycle ${cycle.join(" -> ")}`);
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

function itemRange(source: string, markdown: string, id: string): { start: number; end: number } {
  const headings = [...markdown.matchAll(/^###\s+([A-Za-z][A-Za-z0-9_-]*-\d+)\s+[—-]\s+(.+)$/gm)];
  const index = headings.findIndex(match => match[1] === id);
  if (index < 0) throw new Error(`${id}: roadmap item not found`);
  return { start: headings[index].index ?? 0, end: headings[index + 1]?.index ?? source.length };
}

export function activateRoadmapItem(source: string, id: string, change: string): string {
  const { start, end } = itemRange(source, maskComments(source), id);
  const block = source.slice(start, end);
  const lines = block.match(/.*(?:\r?\n|$)/g)?.filter(Boolean) ?? [];
  const defaultEnding = block.includes("\r\n") ? "\r\n" : "\n";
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
  // Locate fields in the masked text, exactly as the parser does, then edit the source at the same offsets.
  const markdown = maskComments(source);
  const { start, end } = itemRange(source, markdown, id);
  const fields = [...markdown.slice(start, end).matchAll(FIELD)];
  const find = (name: string) => {
    const match = fields.find(field => field[1].trim().toLowerCase() === name);
    if (!match) throw new Error(`${id}: ${name} field not found`);
    const from = start + (match.index ?? 0);
    return { from, to: from + match[0].length, text: match[0], value: match[2].trim() };
  };

  const status = find("status");
  const valueStart = status.from + status.text.trimEnd().length - status.value.length;
  const workState = find("work state");
  const comments = [...source.matchAll(COMMENT)]
    .map(comment => source.slice(
      Math.max(comment.index ?? 0, workState.from),
      Math.min((comment.index ?? 0) + comment[0].length, workState.to)))
    .filter(Boolean)
    .join(" ");
  // Remove the whole line unless comments on it have to stay.
  const lineEnding = comments ? "" : source.slice(workState.to).match(/^\r?\n/)?.[0] ?? "";

  const edits = [
    { from: valueStart, to: valueStart + status.value.length, text: "done" },
    { from: workState.from, to: workState.to + lineEnding.length, text: comments }
  ].sort((a, b) => b.from - a.from);
  return edits.reduce((text, edit) => text.slice(0, edit.from) + edit.text + text.slice(edit.to), source);
}
