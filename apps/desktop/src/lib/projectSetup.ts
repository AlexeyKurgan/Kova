import type { Engine, ProjectBrief, TaskType } from "./types";

export type ProjectSetupFeature = {
  title: string;
  description: string;
  priority: "mvp" | "later" | "never";
};

export type ProjectSetupTask = {
  title: string;
  goal: string;
  criteria: string[];
  type?: TaskType;
};

export type ProjectSetupPayload = {
  brief?: Partial<ProjectBrief>;
  profile?: {
    kind?: string;
    summary?: string;
    stack?: Record<string, string>;
    validation?: Record<string, string>;
    packs?: string[];
    notes?: string;
  };
  features?: ProjectSetupFeature[];
  tasks?: ProjectSetupTask[];
  engine?: Engine;
};

function asObject(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function asStringMap(value: unknown): Record<string, string> | undefined {
  const row = asObject(value);
  if (!row) return undefined;
  const result: Record<string, string> = {};
  for (const [key, item] of Object.entries(row)) {
    if (typeof item === "string" && key.trim()) result[key.trim()] = item.trim();
  }
  return result;
}

function asStringList(value: unknown): string[] {
  return Array.isArray(value)
    ? value.map((item) => String(item ?? "").trim()).filter(Boolean)
    : [];
}

function normalizeFeatures(value: unknown): ProjectSetupFeature[] {
  if (!Array.isArray(value)) return [];
  const rows: ProjectSetupFeature[] = [];
  for (const item of value) {
    const row = asObject(item);
    if (!row) continue;
    const title = String(row.title ?? "").trim();
    if (!title) continue;
    const priority = String(row.priority ?? "mvp").toLowerCase();
    rows.push({
      title,
      description: String(row.description ?? "").trim(),
      priority: priority === "later" || priority === "never" ? priority : "mvp",
    });
  }
  return rows;
}

function normalizeTasks(value: unknown): ProjectSetupTask[] {
  if (!Array.isArray(value)) return [];
  const rows: ProjectSetupTask[] = [];
  for (const item of value) {
    const row = asObject(item);
    if (!row) continue;
    const title = String(row.title ?? "").trim();
    if (!title) continue;
    const type = String(row.type ?? "").trim();
    rows.push({
      title,
      goal: String(row.goal ?? "").trim(),
      criteria: asStringList(row.criteria),
      type: type ? (type as TaskType) : undefined,
    });
  }
  return rows;
}

export function stripProjectSetup(text: string): string {
  return text.replace(/```kova-project\s*[\s\S]*?```/gi, "").trim();
}

export function extractProjectSetup(text: string): ProjectSetupPayload | null {
  const blocks = text.matchAll(/```kova-project\s*([\s\S]*?)```/gi);
  let result: ProjectSetupPayload | null = null;
  for (const match of blocks) {
    try {
      const raw = JSON.parse(match[1]) as unknown;
      const row = asObject(raw);
      if (!row) continue;
      result = {
        brief: asObject(row.brief) as Partial<ProjectBrief> | undefined,
        profile: asObject(row.profile)
          ? {
              kind: String((row.profile as Record<string, unknown>).kind ?? "").trim(),
              summary: String(
                (row.profile as Record<string, unknown>).summary ?? "",
              ).trim(),
              stack: asStringMap((row.profile as Record<string, unknown>).stack),
              validation: asStringMap(
                (row.profile as Record<string, unknown>).validation,
              ),
              packs: asStringList((row.profile as Record<string, unknown>).packs),
              notes: String((row.profile as Record<string, unknown>).notes ?? "").trim(),
            }
          : undefined,
        features: normalizeFeatures(row.features),
        tasks: normalizeTasks(row.tasks),
        engine: typeof row.engine === "string" ? (row.engine as Engine) : undefined,
      };
    } catch {
      // Ignore a malformed proposal; the message remains readable.
    }
  }
  return result;
}
