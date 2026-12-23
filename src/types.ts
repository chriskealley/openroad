export const MANIFEST_NAME = ".openroad.json";

export type Consumer = "codex" | "pi" | "claude" | "cursor";

export interface Manifest {
  schemaVersion: 1;
  packageVersion: string;
  installedAt: string;
  consumers: Consumer[];
  files: string[];
  // Set when the user chose `--tools none`, so an empty consumers list is intentional.
  roadmapOnly?: true;
}

export interface RoadmapItem {
  id: string;
  title: string;
  status: "planned" | "ready" | "active" | "done" | "cancelled";
  workState?: "available" | "blocked" | "paused";
  priority: number;
  change?: string;
  dependsOn: string[];
  blockedBy?: string;
}

export interface StatusDiagnostic {
  severity: "info" | "error";
  code: string;
  message: string;
  target?: string;
}

export interface NextResult {
  schemaVersion: 1;
  root: string;
  item: RoadmapItem | null;
  status: StatusDiagnostic[];
}

export interface StartResult extends NextResult {
  change: { name: string; path: string } | null;
  changed: boolean;
}

/** `change.path` is the archived change directory; `change` is null when a done item has none. */
export type FinishResult = StartResult;
