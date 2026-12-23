import { readFile, writeFile } from "node:fs/promises";
import { parseDocument, YAMLMap, YAMLSeq, Scalar } from "yaml";

export const CONTEXT_LINE = "Roadmap coordination: read openspec/roadmap.md before proposing, applying, or archiving changes. Multiple changes may be active concurrently; lifecycle Status and active Work state are separate.";
export const PROPOSAL_RULE = "Link the proposal to exactly one roadmap item and record the OpenSpec change name on that item when work becomes active.";
export const TASKS_RULE = "Respect roadmap dependencies and blocked or paused work states; do not treat another active change as preventing concurrent work.";
export const ARCHIVE_GUIDANCE = "After a successful archive, mark the linked roadmap item done and clear its active Work state; do not change unrelated roadmap items.";

function sequence(doc: ReturnType<typeof parseDocument>, values: string[]) {
  const seq = new YAMLSeq();
  seq.items = values.map(value => new Scalar(value));
  return seq;
}

function addUnique(doc: ReturnType<typeof parseDocument>, path: string[], value: string) {
  const current = doc.getIn(path, true);
  if (current instanceof YAMLSeq) {
    if (!current.items.some(item => String((item as Scalar).value) === value)) current.add(value);
  } else if (current == null) doc.setIn(path, sequence(doc, [value]));
  else throw new Error(`Cannot merge config: ${path.join(".")} must be a sequence`);
}

export async function mergeConfig(path: string): Promise<void> {
  const source = await readFile(path, "utf8");
  const doc = parseDocument(source);
  if (doc.errors.length) throw new Error(`Invalid YAML in ${path}: ${doc.errors[0].message}`);
  if (!(doc.contents instanceof YAMLMap)) throw new Error(`Invalid YAML in ${path}: root must be a mapping`);
  const context = doc.get("context");
  if (context == null) doc.set("context", CONTEXT_LINE);
  else if (typeof context === "string" && !context.includes(CONTEXT_LINE)) doc.set("context", `${context.trimEnd()}\n${CONTEXT_LINE}${context.endsWith("\n") ? "\n" : ""}`);
  else if (typeof context !== "string") throw new Error("Cannot merge config: context must be a string");
  addUnique(doc, ["rules", "proposal"], PROPOSAL_RULE);
  addUnique(doc, ["rules", "tasks"], TASKS_RULE);
  addUnique(doc, ["operations", "archive", "guidance"], ARCHIVE_GUIDANCE);
  await writeFile(path, doc.toString({ lineWidth: 0 }), "utf8");
}

export interface GuidanceCheck {
  /** Locations whose managed guidance is absent; an update restores these. */
  missing: string[];
  /** Fields whose type an update refuses to merge into; these need a manual repair. */
  invalid: string[];
}

function checkEntry(root: YAMLMap, path: string[], value: string, result: GuidanceCheck) {
  let node: unknown = root;
  for (const [depth, key] of path.entries()) {
    if (!(node instanceof YAMLMap)) {
      const problem = `${path.slice(0, depth).join(".")} must be a mapping`;
      if (!result.invalid.includes(problem)) result.invalid.push(problem);
      return;
    }
    node = node.get(key, true);
    if (node === undefined) {
      result.missing.push(path.join("."));
      return;
    }
  }
  if (node instanceof YAMLSeq) {
    if (!node.items.some(item => String((item as Scalar).value) === value)) result.missing.push(path.join("."));
  } else result.invalid.push(`${path.join(".")} must be a sequence`);
}

// Uses the same matching as mergeConfig, so an update restores everything reported
// as missing and rejects everything reported as invalid.
export async function checkGuidance(path: string): Promise<GuidanceCheck> {
  const doc = parseDocument(await readFile(path, "utf8"));
  if (doc.errors.length) throw new Error(`Invalid YAML: ${doc.errors[0].message}`);
  if (!(doc.contents instanceof YAMLMap)) return { missing: [], invalid: ["root must be a mapping"] };
  const result: GuidanceCheck = { missing: [], invalid: [] };
  const context = doc.get("context");
  if (context == null || (typeof context === "string" && !context.includes(CONTEXT_LINE))) result.missing.push("context");
  else if (typeof context !== "string") result.invalid.push("context must be a string");
  checkEntry(doc.contents, ["rules", "proposal"], PROPOSAL_RULE, result);
  checkEntry(doc.contents, ["rules", "tasks"], TASKS_RULE, result);
  checkEntry(doc.contents, ["operations", "archive", "guidance"], ARCHIVE_GUIDANCE, result);
  return result;
}

function removeFromSequence(doc: ReturnType<typeof parseDocument>, path: string[], value: string) {
  const current = doc.getIn(path, true);
  if (current instanceof YAMLSeq) current.items = current.items.filter(item => String((item as Scalar).value) !== value);
}

function pruneEmpty(doc: ReturnType<typeof parseDocument>, path: string[]) {
  const node = doc.getIn(path, true);
  if ((node instanceof YAMLSeq || node instanceof YAMLMap) && node.items.length === 0) doc.deleteIn(path);
}

export async function removeConfig(path: string): Promise<void> {
  const doc = parseDocument(await readFile(path, "utf8"));
  const context = doc.get("context");
  if (typeof context === "string") {
    const kept = context.split("\n").filter(line => line.trim() !== CONTEXT_LINE).join("\n").trimEnd();
    // Restore the block scalar exactly as install found it, trailing newline included.
    if (kept) doc.set("context", context.endsWith("\n") ? `${kept}\n` : kept);
    else doc.delete("context");
  }
  removeFromSequence(doc, ["rules", "proposal"], PROPOSAL_RULE);
  removeFromSequence(doc, ["rules", "tasks"], TASKS_RULE);
  removeFromSequence(doc, ["operations", "archive", "guidance"], ARCHIVE_GUIDANCE);
  // Drop containers left empty so removal restores the config install found, deepest first.
  pruneEmpty(doc, ["rules", "proposal"]);
  pruneEmpty(doc, ["rules", "tasks"]);
  pruneEmpty(doc, ["rules"]);
  pruneEmpty(doc, ["operations", "archive", "guidance"]);
  pruneEmpty(doc, ["operations", "archive"]);
  pruneEmpty(doc, ["operations"]);
  await writeFile(path, doc.toString({ lineWidth: 0 }), "utf8");
}
