#!/usr/bin/env node
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { diagnose } from "./doctor.js";
import { install, readManifest, remove } from "./installer.js";
import type { Consumer, StatusDiagnostic } from "./types.js";
import { finishRoadmapItem, nextRoadmapItem, startRoadmapItem, WorkflowError } from "./workflow.js";

const VALID_TOOLS = new Set<Consumer>(["codex", "pi", "claude", "cursor"]);
const JSON_MODE = process.argv.includes("--json");

function requestedRoot(): string {
  const index = process.argv.indexOf("--root");
  return resolve(index >= 0 && process.argv[index + 1] ? process.argv[index + 1] : process.cwd());
}

function usage() {
  console.log(`openroad <command> [options]

Commands:
  init                 Install roadmap integration
  update               Refresh managed integration files
  doctor               Validate installation and roadmap
  remove               Remove integration (preserves roadmap.md)
  next [--json]        Select the next eligible ready roadmap item
  start <id> --change  Link an existing OpenSpec change and start an item
  finish <id>          Mark an active item done once its change is archived

Options:
  --root <path>        Project root (default: current directory)
  --tools <list>       Comma-separated: codex,pi,claude,cursor; or none for no skills
  --change <name>      Existing OpenSpec change name (start only)
  --json               Emit one JSON document (next, start, and finish only)`);
}

function assertOptions(command: string, values: Record<string, unknown>, allowed: string[]) {
  const used = Object.entries(values).filter(([, value]) => value !== undefined && value !== false).map(([name]) => name);
  const invalid = used.filter(name => !allowed.includes(name) && name !== "help");
  if (invalid.length) throw new Error(`${command} does not accept --${invalid[0]}`);
}

function printJson(value: unknown) {
  process.stdout.write(JSON.stringify(value, null, 2) + "\n");
}

async function requireInstalled(root: string) {
  if (!await readManifest(root)) throw new Error("Manifest is missing; run `openroad init`");
}

async function main() {
  const { values, positionals } = parseArgs({
    args: process.argv.slice(2),
    allowPositionals: true,
    strict: true,
    options: {
      root: { type: "string" },
      tools: { type: "string" },
      change: { type: "string" },
      json: { type: "boolean" },
      help: { type: "boolean", short: "h" }
    }
  });
  const command = positionals[0];
  if (!command || values.help) return usage();
  const root = resolve(values.root ?? process.cwd());
  const names = values.tools?.split(",").map(value => value.trim());
  if (names && names.length > 1 && names.includes("none")) throw new Error("--tools none cannot be combined with other tools");
  const tools = (names?.[0] === "none" ? [] : names) as Consumer[] | undefined;
  if (tools?.some(tool => !VALID_TOOLS.has(tool))) throw new Error("Unknown tool in --tools; use codex, pi, claude, cursor, or none");

  if (command === "init" || command === "update") {
    assertOptions(command, values, ["root", "tools"]);
    if (positionals.length !== 1) throw new Error(`${command} does not accept positional arguments`);
    if (command === "update" && !await readManifest(root)) throw new Error("Not installed; run `openroad init` first");
    const manifest = await install(root, tools);
    console.log(`${command === "init" ? "Installed" : "Updated"} OpenRoad ${manifest.roadmapOnly ? "without skills" : `for ${manifest.consumers.join(", ")}`}.`);
  } else if (command === "doctor") {
    assertOptions(command, values, ["root"]);
    if (positionals.length !== 1) throw new Error("doctor does not accept positional arguments");
    const manifest = await readManifest(root);
    if (!manifest) throw new Error("Manifest is missing; run `openroad init`");
    const result = await diagnose(root, manifest);
    const failures: string[] = [];
    if (result.installation.length) failures.push(`Installation validation failed:\n- ${result.installation.join("\n- ")}`);
    if (result.roadmap.length) failures.push(`Roadmap validation failed:\n- ${result.roadmap.join("\n- ")}`);
    if (failures.length) throw new Error(failures.join("\n"));
    console.log(`Healthy: ${result.items.length} roadmap item(s), ${manifest.consumers.length} skill consumer(s).`);
  } else if (command === "remove") {
    assertOptions(command, values, ["root"]);
    if (positionals.length !== 1) throw new Error("remove does not accept positional arguments");
    await remove(root);
    console.log("Removed OpenRoad integration. openspec/roadmap.md was preserved.");
  } else if (command === "next") {
    assertOptions(command, values, ["root", "json"]);
    if (positionals.length !== 1) throw new Error("next does not accept positional arguments");
    await requireInstalled(root);
    const result = await nextRoadmapItem(root);
    if (values.json) printJson(result);
    else if (result.item) console.log(`${result.item.id} — ${result.item.title} (priority ${result.item.priority})`);
    else {
      console.log("No eligible ready roadmap item.");
      for (const diagnostic of result.status) console.log(`- ${diagnostic.message}`);
    }
  } else if (command === "start") {
    assertOptions(command, values, ["root", "change", "json"]);
    if (positionals.length !== 2) throw new Error("Usage: openroad start <roadmap-id> --change <name> [--json]");
    if (!values.change) throw new Error("start requires --change <name>");
    await requireInstalled(root);
    const result = await startRoadmapItem(root, positionals[1], values.change);
    if (values.json) printJson(result);
    else console.log(result.changed
      ? `Started ${result.item?.id} with OpenSpec change ${values.change}.`
      : `${result.item?.id} is already active with OpenSpec change ${values.change}.`);
  } else if (command === "finish") {
    assertOptions(command, values, ["root", "json"]);
    if (positionals.length !== 2) throw new Error("Usage: openroad finish <roadmap-id> [--json]");
    await requireInstalled(root);
    const result = await finishRoadmapItem(root, positionals[1]);
    if (values.json) printJson(result);
    else console.log(result.changed
      ? `Finished ${result.item?.id} with archived OpenSpec change ${result.change?.name}.`
      : `${result.item?.id} is already done.`);
  } else throw new Error(`Unknown command: ${command}`);
}

main().catch(error => {
  if (JSON_MODE) {
    const status: StatusDiagnostic[] = error instanceof WorkflowError
      ? error.status
      : [{ severity: "error", code: "command_failed", message: error instanceof Error ? error.message : String(error) }];
    const mutation = process.argv.includes("start") || process.argv.includes("finish");
    printJson({
      schemaVersion: 1,
      root: requestedRoot(),
      item: null,
      ...(mutation ? { change: null, changed: false } : {}),
      status
    });
  } else console.error(`Error: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
