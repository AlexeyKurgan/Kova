import { getLanguage } from "./i18n";
import type {
  AiRun,
  AgentSession,
  AssetPassport,
  BlenderInspectResult,
  ChatSession,
  ChatSummary,
  ModelCatalogGroup,
  AutopilotModule,
  AutopilotModuleGraph,
  AutopilotPlan,
  AutopilotState,
  NightShiftState,
  BlenderStatus,
  BlenderWorkspace,
  CapsuleResponse,
  CheckResult,
  CreateProjectInput,
  ContractReport,
  CreateTaskInput,
  DiaryResponse,
  DuplicateProjectInput,
  ExportProjectResult,
  Engine,
  EngineInfo,
  ImportAssetInput,
  ImportResponseResult,
  KovaPackage,
  PackageMarketplace,
  PackageTaskTemplate,
  LedgerEvent,
  MemoryResponse,
  ProjectCard,
  ProjectReadiness,
  ProjectResponse,
  ProjectsResponse,
  ProjectStats,
  TrashProject,
  TrashProjectsResponse,
  ProviderInfo,
  ProvidersResponse,
  QualityReport,
  ReviewComment,
  ReviewItem,
  RobloxStatus,
  Skill,
  SkillDetail,
  Snapshot,
  SandboxStatus,
  SnapshotDiff,
  StyleBible,
  StyleViolation,
  MemoryImpactItem,
  ContextPack,
  ProjectFileContent,
  ProjectFileTree,
  PipelineInfo,
  ProjectIndex,
  ProjectMemory,
  Task,
  TeamApplyResult,
  TeamBundle,
  TeamHistory,
  TeamIdentity,
  TeamPreview,
  TeamSpaceKind,
  TeamStatus,
  UpdateTaskInput,
  ValidationResult,
  ValidationSuggestion,
  Workflow,
  WorkflowInput,
} from "./types";

export const CORE_URL = import.meta.env.VITE_CORE_URL ?? "http://127.0.0.1:8765";
let TOKEN = import.meta.env.VITE_CORE_TOKEN ?? "";
let tokenPromise: Promise<void> | null = null;

export type HealthResponse = {
  status: string;
  version: string;
};

export async function ensureCoreToken(): Promise<void> {
  return ensureToken();
}

async function ensureToken(): Promise<void> {
  if (TOKEN) return;
  if (!tokenPromise) {
    tokenPromise = (async () => {
      try {
        const { invoke } = await import("@tauri-apps/api/core");
        const value = await invoke<string>("core_token");
        if (value) TOKEN = value;
      } catch {
        // Browser/dev mode: the core may run without an owner token.
      }
    })();
  }
  await tokenPromise;
}

function withAuth(headers?: HeadersInit): Headers {
  const result = new Headers(headers);
  result.set("X-Kova-Language", getLanguage());
  if (TOKEN) result.set("X-Kova-Token", TOKEN);
  return result;
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  await ensureToken();
  const headers = withAuth(init.headers);
  if (init.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  const response = await fetch(`${CORE_URL}${path}`, {
    cache: "no-store",
    ...init,
    headers,
  });
  if (!response.ok) {
    let detail = `${init.method ?? "GET"} ${path}: ${response.status}`;
    try {
      const data = (await response.json()) as { detail?: unknown };
      if (typeof data.detail === "string") {
        detail = data.detail;
      } else if (Array.isArray(data.detail)) {
        const rows = data.detail
          .map((item) => {
            if (!item || typeof item !== "object") return "";
            const row = item as { loc?: unknown; msg?: unknown };
            const loc = Array.isArray(row.loc) ? row.loc.slice(1).join(".") : "";
            const message = typeof row.msg === "string" ? row.msg : "";
            return loc && message ? `${loc}: ${message}` : message;
          })
          .filter(Boolean);
        if (rows.length) detail = rows.join("; ");
      }
    } catch {
      detail = `${init.method ?? "GET"} ${path}: ${response.status}`;
    }
    throw new Error(detail);
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

export async function coreHealth(): Promise<HealthResponse> {
  await ensureToken();
  const response = await fetch(`${CORE_URL}/health`, { headers: withAuth() });
  if (!response.ok) {
    throw new Error(`Core health check failed: ${response.status}`);
  }
  return response.json() as Promise<HealthResponse>;
}

export async function listProjectTrash(): Promise<TrashProjectsResponse> {
  return request<TrashProjectsResponse>("/projects/trash");
}

export async function cleanupProjectTrash(days = 30): Promise<{ removed: number }> {
  return request<{ removed: number }>(`/projects/trash/cleanup?days=${days}`, {
    method: "POST",
  });
}

export async function restoreProjectTrash(trashId: string): Promise<TrashProject> {
  return request<TrashProject>(`/projects/trash/${encodeURIComponent(trashId)}/restore`, {
    method: "POST",
  });
}

export async function purgeProjectTrash(trashId: string): Promise<void> {
  await request<void>(`/projects/trash/${encodeURIComponent(trashId)}`, {
    method: "DELETE",
  });
}

export async function searchMemory(
  query: string,
  granularity: "hour" | "day" | "month" | "year" = "day",
): Promise<MemoryResponse> {
  return request<MemoryResponse>(
    `/memory/search?q=${encodeURIComponent(query)}&limit=60&granularity=${granularity}`,
  );
}

export async function listPackages(): Promise<KovaPackage[]> {
  return request<KovaPackage[]>("/packages");
}

export async function getPackage(packageId: string): Promise<KovaPackage> {
  return request<KovaPackage>(`/packages/${encodeURIComponent(packageId)}`);
}

export async function importPackage(path: string): Promise<KovaPackage> {
  return request<KovaPackage>("/packages/import", {
    method: "POST",
    body: JSON.stringify({ path }),
  });
}

export async function getPackageMarketplace(url = ""): Promise<PackageMarketplace> {
  const query = url.trim() ? `?url=${encodeURIComponent(url.trim())}` : "";
  return request<PackageMarketplace>(`/packages/marketplace${query}`);
}

export async function installRemotePackage(input: {
  packageId: string;
  url: string;
  sha256: string;
  version?: string;
}): Promise<KovaPackage> {
  return request<KovaPackage>("/packages/marketplace/install", {
    method: "POST",
    body: JSON.stringify({
      package_id: input.packageId,
      url: input.url,
      sha256: input.sha256,
      version: input.version ?? "",
    }),
  });
}

export async function listPackageTaskTemplates(): Promise<PackageTaskTemplate[]> {
  return request<PackageTaskTemplate[]>("/packages/templates");
}

export async function installPackage(packageId: string): Promise<KovaPackage> {
  return request<KovaPackage>(`/packages/${encodeURIComponent(packageId)}/install`, {
    method: "POST",
  });
}

export async function uninstallPackage(packageId: string): Promise<{ ok: boolean }> {
  return request(`/packages/${encodeURIComponent(packageId)}/uninstall`, {
    method: "POST",
  });
}

export async function setPackageEnabled(
  packageId: string,
  enabled: boolean,
): Promise<KovaPackage> {
  return request<KovaPackage>(`/packages/${encodeURIComponent(packageId)}`, {
    method: "PATCH",
    body: JSON.stringify({ enabled }),
  });
}

export async function getRobloxStatus(): Promise<RobloxStatus> {
  return request<RobloxStatus>("/roblox/status");
}

export async function installRobloxPlugin(): Promise<{
  ok: boolean;
  path: string;
  version: string;
  message: string;
}> {
  return request("/roblox/install-plugin", { method: "POST" });
}

export async function buildRobloxPlace(
  projectPath: string,
  launch = false,
): Promise<{
  ok: boolean;
  path: string;
  asset_id: string;
  bytes: number;
  launch?: { ok: boolean; pid: number; studio: string; place: string };
}> {
  return request("/roblox/build-place", {
    method: "POST",
    body: JSON.stringify({ project_path: projectPath, launch }),
  });
}

export async function launchRobloxStudio(
  placePath?: string,
): Promise<{ ok: boolean; pid: number; studio: string; place: string }> {
  return request("/roblox/launch", {
    method: "POST",
    body: JSON.stringify({ place_path: placePath ?? null }),
  });
}

export async function executeRobloxCommand(
  command: Record<string, unknown>,
): Promise<{ ok: boolean; id: string; command: Record<string, unknown> }> {
  return request("/roblox/execute", {
    method: "POST",
    body: JSON.stringify({ command }),
  });
}

export async function getProject(): Promise<ProjectResponse | null> {
  await ensureToken();
  const response = await fetch(`${CORE_URL}/project`, { headers: withAuth() });
  if (response.status === 404) return null;
  if (!response.ok) {
    throw new Error(`GET /project: ${response.status}`);
  }
  return response.json() as Promise<ProjectResponse>;
}

export async function backupProject(target: string): Promise<{
  path: string;
  files: number;
  bytes: number;
  name: string;
  engine: string;
}> {
  return request<{ path: string; files: number; bytes: number; name: string; engine: string }>(
    "/project/backup",
    { method: "POST", body: JSON.stringify({ target }) },
  );
}

export async function updateProject(input: {
  max_parallel_runs?: number;
  isolation?: "direct" | "worktree" | "sandbox";
  token_budget?: number;
  local_only?: boolean;
  egress_guard?: boolean;
  remote_consents?: string[];
}): Promise<ProjectResponse> {
  return request<ProjectResponse>("/project", {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

export async function openProject(
  path: string,
  name?: string,
  engine?: Engine,
): Promise<ProjectResponse> {
  return request<ProjectResponse>("/project/open", {
    method: "POST",
    body: JSON.stringify({ path, name, engine }),
  });
}

export async function openDemoProject(): Promise<ProjectResponse> {
  return request<ProjectResponse>("/project/demo", { method: "POST" });
}

export async function listProjects(): Promise<ProjectsResponse> {
  return request<ProjectsResponse>("/projects");
}

export async function createProject(input: CreateProjectInput): Promise<ProjectCard> {
  return request<ProjectCard>("/projects", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function exportProjectCard(
  projectId: string,
  target: string,
): Promise<ExportProjectResult> {
  return request<ExportProjectResult>(
    `/projects/${encodeURIComponent(projectId)}/export`,
    {
      method: "POST",
      body: JSON.stringify({ target }),
    },
  );
}

export async function importProjectCard(
  path: string,
  parent: string,
): Promise<ProjectCard> {
  return request<ProjectCard>("/projects/import", {
    method: "POST",
    body: JSON.stringify({ path, parent }),
  });
}

export async function openProjectCard(projectId: string): Promise<ProjectCard> {
  return request<ProjectCard>(`/projects/${encodeURIComponent(projectId)}/open`, {
    method: "POST",
  });
}

export async function updateProjectCard(
  projectId: string,
  input: { name?: string; engine?: Engine },
): Promise<ProjectCard> {
  return request<ProjectCard>(`/projects/${encodeURIComponent(projectId)}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

export async function deleteProjectCard(
  projectId: string,
  deleteFiles: boolean,
): Promise<void> {
  return request<void>(
    `/projects/${encodeURIComponent(projectId)}?delete_files=${deleteFiles ? "true" : "false"}`,
    { method: "DELETE" },
  );
}

export async function duplicateProjectCard(
  projectId: string,
  input: DuplicateProjectInput,
): Promise<ProjectCard> {
  return request<ProjectCard>(
    `/projects/${encodeURIComponent(projectId)}/duplicate`,
    { method: "POST", body: JSON.stringify(input) },
  );
}

export async function setProjectCover(
  projectId: string,
  path: string,
): Promise<ProjectCard> {
  return request<ProjectCard>(`/projects/${encodeURIComponent(projectId)}/cover`, {
    method: "POST",
    body: JSON.stringify({ path }),
  });
}

export async function setProjectCoverPosition(
  projectId: string,
  x: number,
  y: number,
): Promise<ProjectCard> {
  return request<ProjectCard>(
    `/projects/${encodeURIComponent(projectId)}/cover-position`,
    {
      method: "PATCH",
      body: JSON.stringify({ x, y }),
    },
  );
}

export async function listTasks(): Promise<Task[]> {
  return request<Task[]>("/tasks");
}

export async function createTask(input: CreateTaskInput): Promise<Task> {
  return request<Task>("/tasks", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function addWorkflowStep(
  taskId: string,
  input: { title: string; prompt?: string },
): Promise<Task> {
  return request<Task>(`/tasks/${encodeURIComponent(taskId)}/workflow`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function updateWorkflowStep(
  taskId: string,
  stepId: string,
  input: { title?: string; prompt?: string; status?: string },
): Promise<Task> {
  return request<Task>(
    `/tasks/${encodeURIComponent(taskId)}/workflow/${encodeURIComponent(stepId)}`,
    { method: "PATCH", body: JSON.stringify(input) },
  );
}

export async function deleteWorkflowStep(taskId: string, stepId: string): Promise<Task> {
  return request<Task>(
    `/tasks/${encodeURIComponent(taskId)}/workflow/${encodeURIComponent(stepId)}`,
    { method: "DELETE" },
  );
}

export async function toggleTaskDefinition(
  taskId: string,
  itemId: string,
  done: boolean,
): Promise<Task> {
  return request<Task>(
    `/tasks/${encodeURIComponent(taskId)}/definition/${encodeURIComponent(itemId)}`,
    {
      method: "PATCH",
      body: JSON.stringify({ done }),
    },
  );
}

export async function applyTaskDefinition(
  taskId: string,
  template?: string,
): Promise<Task> {
  return request<Task>(`/tasks/${encodeURIComponent(taskId)}/definition/apply`, {
    method: "POST",
    body: JSON.stringify({ template: template ?? null }),
  });
}

export async function updateTask(
  taskId: string,
  input: UpdateTaskInput,
): Promise<Task> {
  return request<Task>(`/tasks/${encodeURIComponent(taskId)}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

export async function deleteTask(taskId: string): Promise<void> {
  return request<void>(`/tasks/${encodeURIComponent(taskId)}`, { method: "DELETE" });
}

export async function listTrashTasks(): Promise<Task[]> {
  return request<Task[]>("/tasks/trash");
}

export async function restoreTask(taskId: string): Promise<Task> {
  return request<Task>(`/tasks/${encodeURIComponent(taskId)}/restore`, {
    method: "POST",
  });
}

export async function purgeTask(taskId: string): Promise<void> {
  return request<void>(`/tasks/${encodeURIComponent(taskId)}/purge`, {
    method: "DELETE",
  });
}

export async function listAssets(): Promise<AssetPassport[]> {
  return request<AssetPassport[]>("/assets");
}

export async function getSandboxStatus(): Promise<SandboxStatus> {
  return request<SandboxStatus>("/sandbox");
}

export async function getEngineInfo(engine: Engine): Promise<EngineInfo> {
  return request<EngineInfo>(`/engines/${encodeURIComponent(engine)}`);
}

export async function reimportEngine(
  engine: Engine,
  timeout = 180,
): Promise<{
  engine: string;
  status: string;
  exit_code: number | null;
  duration_ms: number;
  output: string;
  command: string;
}> {
  return request<{
    engine: string;
    status: string;
    exit_code: number | null;
    duration_ms: number;
    output: string;
    command: string;
  }>(`/engines/${encodeURIComponent(engine)}/reimport`, {
    method: "POST",
    body: JSON.stringify({ timeout }),
  });
}

export async function importAssetToEngine(
  engine: Engine,
  assetId: string,
): Promise<{ engine: string; target: string; relative: string; size: number }> {
  return request<{ engine: string; target: string; relative: string; size: number }>(
    `/engines/${encodeURIComponent(engine)}/import/${encodeURIComponent(assetId)}`,
    { method: "POST" },
  );
}

export async function getStyle(): Promise<StyleBible> {
  return request<StyleBible>("/style");
}

export async function updateStyle(input: Partial<StyleBible>): Promise<StyleBible> {
  return request<StyleBible>("/style", {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

export async function listStyleViolations(): Promise<StyleViolation[]> {
  return request<StyleViolation[]>("/style/violations");
}

export async function getNightShift(): Promise<NightShiftState> {
  return request<NightShiftState>("/night");
}

export async function updateNightShift(input: {
  enabled?: boolean;
  start_at?: string;
  provider_id?: string;
  task_ids?: string[];
  max_tasks?: number;
  stop_on_error?: boolean;
}): Promise<NightShiftState> {
  return request<NightShiftState>("/night", {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

export async function startNightShift(input: {
  provider_id?: string;
  task_ids?: string[];
}): Promise<NightShiftState> {
  return request<NightShiftState>("/night/start", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function stopNightShift(): Promise<NightShiftState> {
  return request<NightShiftState>("/night/stop", { method: "POST" });
}

export async function getAutopilot(): Promise<AutopilotState> {
  return request<AutopilotState>("/autopilot");
}

export async function listAutopilotModules(): Promise<AutopilotModule[]> {
  return request<AutopilotModule[]>("/autopilot/modules");
}

export async function getAutopilotModule(
  module: string,
): Promise<AutopilotModuleGraph> {
  return request<AutopilotModuleGraph>(
    `/autopilot/modules/${encodeURIComponent(module)}`,
  );
}

export async function planAutopilotModule(input: {
  module: string;
  goal: string;
  planner_provider: string;
  planner_model?: string;
  max_tasks?: number;
}): Promise<AutopilotPlan> {
  return request<AutopilotPlan>("/autopilot/plan", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function updateAutopilot(input: {
  enabled?: boolean;
  start_at?: string;
  module?: string;
  implementer_provider?: string;
  implementer_model?: string;
  reviewer_provider?: string;
  reviewer_model?: string;
  planner_provider?: string;
  planner_model?: string;
  max_rounds?: number;
}): Promise<AutopilotState> {
  return request<AutopilotState>("/autopilot", {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

export async function startAutopilot(input: {
  module: string;
  implementer_provider: string;
  implementer_model?: string;
  reviewer_provider: string;
  reviewer_model?: string;
  max_rounds: number;
}): Promise<AutopilotState> {
  return request<AutopilotState>("/autopilot/start", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function stopAutopilot(): Promise<AutopilotState> {
  return request<AutopilotState>("/autopilot/stop", { method: "POST" });
}

export async function getDiary(days = 14): Promise<DiaryResponse> {
  return request<DiaryResponse>(`/diary?days=${days}`);
}

export async function downloadUpdate(
  url: string,
  expectedSha256 = "",
): Promise<{ path: string; name: string; size: number; sha256: string }> {
  return request<{ path: string; name: string; size: number; sha256: string }>(
    "/updates/download",
    {
      method: "POST",
      body: JSON.stringify({ url, expected_sha256: expectedSha256 }),
    },
  );
}

export async function checkForUpdates(): Promise<{
  current: string;
  latest: string;
  update_available: boolean;
  url: string;
  notes: string;
  published_at: string;
  assets: Array<{ name: string; url: string; size: number }>;
  checked_at: string;
  error: string;
}> {
  return request("/updates/check");
}

export async function repairDoctor(): Promise<{
  actions: string[];
  checks: CheckResult[];
}> {
  return request<{ actions: string[]; checks: CheckResult[] }>("/doctor/repair", {
    method: "POST",
  });
}

export async function getStats(): Promise<ProjectStats> {
  return request<ProjectStats>("/stats");
}

export function coreUrl(path: string): string {
  return `${CORE_URL}${path}`;
}

export async function getProjectIndex(
  refresh = false,
  limit = 100,
): Promise<ProjectIndex> {
  return request<ProjectIndex>(`/memory/index?refresh=${refresh ? "true" : "false"}&limit=${limit}`);
}

export async function getQualityReport(
  taskId: string,
  refresh = false,
): Promise<QualityReport> {
  return request<QualityReport>(
    `/quality?task_id=${encodeURIComponent(taskId)}&refresh=${refresh ? "true" : "false"}`,
  );
}

export async function runQualityGates(taskId: string): Promise<QualityReport> {
  return request<QualityReport>(
    `/quality/run?task_id=${encodeURIComponent(taskId)}`,
    { method: "POST" },
  );
}

export async function scanTaskArtifacts(taskId: string): Promise<QualityReport["artifacts"]> {
  return request<QualityReport["artifacts"]>(
    `/quality/artifacts/scan?task_id=${encodeURIComponent(taskId)}`,
    { method: "POST" },
  );
}

export async function getTaskPipeline(taskId: string): Promise<PipelineInfo> {
  return request<PipelineInfo>(`/engines/pipeline?task_id=${encodeURIComponent(taskId)}`);
}

export async function getContextPack(taskId: string, limit = 12): Promise<ContextPack> {
  return request<ContextPack>(
    `/memory/context?task_id=${encodeURIComponent(taskId)}&limit=${limit}`,
  );
}

export async function getProjectMemory(): Promise<ProjectMemory> {
  return request<ProjectMemory>("/memory/project");
}

export async function getProjectRecap(days = 30): Promise<{ days: number; text: string }> {
  return request<{ days: number; text: string }>(`/memory/recap?days=${days}`);
}

export async function getMemoryImpact(taskId: string): Promise<MemoryImpactItem[]> {
  const response = await request<{ task_id: string; items: MemoryImpactItem[] }>(
    `/memory/impact?task_id=${encodeURIComponent(taskId)}`,
  );
  return response.items;
}

export async function listProjectFiles(path = ""): Promise<ProjectFileTree> {
  const search = new URLSearchParams();
  if (path) search.set("path", path);
  return request<ProjectFileTree>(`/files/tree?${search.toString()}`);
}

export async function readProjectFile(path: string): Promise<ProjectFileContent> {
  const search = new URLSearchParams({ path });
  return request<ProjectFileContent>(`/files/content?${search.toString()}`);
}

export function projectFileUrl(path: string, version = ""): string {
  return mediaUrl("/files/raw", { path, v: version });
}

export function mediaUrl(
  path: string,
  params: Record<string, string | number | undefined> = {},
): string {
  const [basePath, existingQuery = ""] = path.split("?", 2);
  const search = new URLSearchParams(existingQuery);
  if (TOKEN) search.set("token", TOKEN);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") search.set(key, String(value));
  }
  const query = search.toString();
  return `${CORE_URL}${basePath}${query ? `?${query}` : ""}`;
}

export async function getBlenderStatus(): Promise<BlenderStatus> {
  return request<BlenderStatus>("/blender/status");
}

export async function setupBlender(): Promise<BlenderStatus> {
  return request<BlenderStatus>("/blender/setup", { method: "POST" });
}

export async function connectBlender(): Promise<BlenderStatus> {
  return request<BlenderStatus>("/blender/connect", { method: "POST" });
}

export async function getBlenderWorkspace(): Promise<BlenderWorkspace> {
  return request<BlenderWorkspace>("/blender/workspace");
}

export async function ensureBlenderWorkspace(): Promise<BlenderWorkspace> {
  return request<BlenderWorkspace>("/blender/workspace", { method: "POST" });
}

export async function listChats(): Promise<ChatSummary[]> {
  return request<ChatSummary[]>("/chats");
}

export async function getChat(chatId: string): Promise<ChatSession> {
  return request<ChatSession>(`/chats/${encodeURIComponent(chatId)}`);
}

export async function createChat(input: {
  title?: string;
  scope?: "project" | "task";
  task_id?: string;
  task_ids?: string[];
  provider_id?: string;
  model?: string;
  effort?: string;
}): Promise<ChatSession> {
  return request<ChatSession>("/chats", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function updateChat(
  chatId: string,
  input: {
    title?: string;
    provider_id?: string;
    model?: string;
    scope?: "project" | "task";
    task_id?: string;
    task_ids?: string[];
    effort?: string;
    external_paths?: string[];
  },
): Promise<ChatSession> {
  return request<ChatSession>(`/chats/${encodeURIComponent(chatId)}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

export async function deleteChat(chatId: string): Promise<void> {
  await request<void>(`/chats/${encodeURIComponent(chatId)}`, { method: "DELETE" });
}

export type ChatAttachmentInput = {
  name: string;
  mime: string;
  data: string;
};

export type ChatContextRefInput = {
  kind: "task" | "asset" | "file";
  id: string;
};

export async function sendChatMessage(
  chatId: string,
  text: string,
  attachments: ChatAttachmentInput[] = [],
  skills: string[] = [],
  contextRefs: ChatContextRefInput[] = [],
): Promise<ChatSession> {
  return request<ChatSession>(`/chats/${encodeURIComponent(chatId)}/messages`, {
    method: "POST",
    body: JSON.stringify({ text, attachments, skills, context_refs: contextRefs }),
  });
}

export async function getModelCatalog(providerId: string): Promise<ModelCatalogGroup[]> {
  const data = await request<{ groups: ModelCatalogGroup[] }>(
    `/providers/${encodeURIComponent(providerId)}/catalog`,
  );
  return data.groups ?? [];
}

function tokenizedUrl(url: string): string {
  if (!TOKEN) return url;
  const separator = url.includes("?") ? "&" : "?";
  return `${url}${separator}token=${encodeURIComponent(TOKEN)}`;
}

export function chatAttachmentUrl(chatId: string, attachmentId: string): string {
  return tokenizedUrl(
    `${CORE_URL}/chats/${encodeURIComponent(chatId)}/attachments/${encodeURIComponent(attachmentId)}`,
  );
}

export async function cancelChat(chatId: string): Promise<ChatSession> {
  return request<ChatSession>(`/chats/${encodeURIComponent(chatId)}/cancel`, {
    method: "POST",
  });
}

export async function decideChatAction(
  chatId: string,
  actionId: string,
  decision: "approve" | "reject",
  payload?: Record<string, unknown>,
): Promise<ChatSession> {
  return request<ChatSession>(
    `/chats/${encodeURIComponent(chatId)}/actions/${encodeURIComponent(actionId)}`,
    {
      method: "POST",
      body: JSON.stringify({ decision, payload }),
    },
  );
}

export async function undoChatAction(
  chatId: string,
  actionId: string,
): Promise<ChatSession> {
  return request<ChatSession>(
    `/chats/${encodeURIComponent(chatId)}/actions/${encodeURIComponent(actionId)}/undo`,
    { method: "POST" },
  );
}

export async function chatEventsUrl(chatId?: string): Promise<string> {
  await ensureToken();
  const base = chatId
    ? `${CORE_URL}/chats/${encodeURIComponent(chatId)}/events`
    : `${CORE_URL}/chats/events`;
  return tokenizedUrl(base);
}

export async function runEventsUrl(runId: string): Promise<string> {
  await ensureToken();
  return tokenizedUrl(`${CORE_URL}/ai/runs/${encodeURIComponent(runId)}/events`);
}

export async function listSkills(): Promise<Skill[]> {
  const rows = await request<Skill[]>("/skills");
  return rows.filter((skill) => skill.category !== "unreal");
}

export async function getSkill(skillId: string): Promise<SkillDetail> {
  return request<SkillDetail>(`/skills/${encodeURIComponent(skillId)}`);
}

export type SkillImportPreview = {
  url: string;
  name: string;
  description: string;
  license: string;
  warnings: string[];
  content_preview: string;
  chars: number;
};

export async function previewSkillImport(url: string): Promise<SkillImportPreview> {
  return request<SkillImportPreview>("/skills/import/preview", {
    method: "POST",
    body: JSON.stringify({ url }),
  });
}

export async function importSkillFromUrl(
  url: string,
  name: string,
  confirm: boolean,
): Promise<SkillDetail> {
  return request<SkillDetail>("/skills/import", {
    method: "POST",
    body: JSON.stringify({ url, name, confirm }),
  });
}

export async function createSkill(input: {
  name: string;
  description?: string;
  category?: string;
  content?: string;
  locked?: boolean;
}): Promise<SkillDetail> {
  return request<SkillDetail>("/skills", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function updateSkill(
  skillId: string,
  input: {
    name?: string;
    description?: string;
    category?: string;
    content?: string;
    locked?: boolean;
  },
  unlock = false,
): Promise<SkillDetail> {
  return request<SkillDetail>(
    `/skills/${encodeURIComponent(skillId)}${unlock ? "?unlock=true" : ""}`,
    { method: "PATCH", body: JSON.stringify(input) },
  );
}

export async function deleteSkill(skillId: string, unlock = false): Promise<void> {
  await request<void>(
    `/skills/${encodeURIComponent(skillId)}${unlock ? "?unlock=true" : ""}`,
    { method: "DELETE" },
  );
}

export async function listBlenderSkills(): Promise<Skill[]> {
  return listSkills();
}

export async function getBlenderSkill(name: string): Promise<SkillDetail> {
  return getSkill(name);
}

export async function captureBlenderScreenshot(): Promise<string> {
  await request<{ path: string }>("/blender/screenshot", { method: "POST" });
  return tokenizedUrl(`${CORE_URL}/blender/screenshot?v=${Date.now()}`);
}

export async function inspectAssetWithBlender(
  assetId: string,
): Promise<BlenderInspectResult> {
  return request<BlenderInspectResult>(
    `/assets/${encodeURIComponent(assetId)}/blender`,
    { method: "POST" },
  );
}

export async function importAsset(input: ImportAssetInput): Promise<AssetPassport> {
  return request<AssetPassport>("/assets/import", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function updateAsset(
  assetId: string,
  input: {
    task_ids?: string[];
    task_id?: string | null;
    description?: string;
    license?: string;
    export_profiles?: Array<{
      engine: Engine;
      format: string;
      options?: Record<string, string>;
    }>;
    dependencies?: Array<{
      kind: string;
      target_id: string;
      label?: string;
    }>;
  },
): Promise<AssetPassport> {
  return request<AssetPassport>(`/assets/${encodeURIComponent(assetId)}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

export async function getAssetContract(assetId: string): Promise<ContractReport> {
  return request<ContractReport>(`/assets/${encodeURIComponent(assetId)}/contract`);
}

export async function getAsset(assetId: string): Promise<AssetPassport> {
  return request<AssetPassport>(`/assets/${encodeURIComponent(assetId)}`);
}

export async function syncValidationFromProfile(taskId: string): Promise<Task> {
  return request<Task>(
    `/tasks/${encodeURIComponent(taskId)}/validation/from-profile`,
    { method: "POST" },
  );
}

export async function addValidationCommand(
  taskId: string,
  input: { label: string; command: string; timeout?: number },
): Promise<Task> {
  return request<Task>(`/tasks/${encodeURIComponent(taskId)}/validation`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function deleteValidationCommand(
  taskId: string,
  commandId: string,
): Promise<Task> {
  return request<Task>(
    `/tasks/${encodeURIComponent(taskId)}/validation/${encodeURIComponent(commandId)}`,
    { method: "DELETE" },
  );
}

export async function getValidationSuggestions(
  taskId: string,
): Promise<ValidationSuggestion[]> {
  return request<ValidationSuggestion[]>(
    `/tasks/${encodeURIComponent(taskId)}/validation/suggestions`,
  );
}

export async function listValidationResults(taskId: string): Promise<ValidationResult[]> {
  return request<ValidationResult[]>(
    `/tasks/${encodeURIComponent(taskId)}/validation/results`,
  );
}

export async function replayTaskValidation(
  taskId: string,
  resultId: string,
): Promise<{
  previous: ValidationResult;
  current: ValidationResult;
  same_status: boolean;
  output_changed: boolean;
}> {
  return request<{
    previous: ValidationResult;
    current: ValidationResult;
    same_status: boolean;
    output_changed: boolean;
  }>(`/tasks/${encodeURIComponent(taskId)}/validation/replay/${encodeURIComponent(resultId)}`, {
    method: "POST",
  });
}

export async function runTaskValidation(
  taskId: string,
  commandId?: string,
  runId?: string,
): Promise<ValidationResult[]> {
  return request<ValidationResult[]>(
    `/tasks/${encodeURIComponent(taskId)}/validation/run`,
    {
      method: "POST",
      body: JSON.stringify({
        ...(commandId ? { command_id: commandId } : {}),
        ...(runId ? { run_id: runId } : {}),
      }),
    },
  );
}

export async function getAssetChecks(
  assetId: string,
  versionId?: string,
): Promise<CheckResult[]> {
  const query = versionId ? `?version_id=${encodeURIComponent(versionId)}` : "";
  return request<CheckResult[]>(
    `/assets/${encodeURIComponent(assetId)}/checks${query}`,
  );
}

export async function runAssetChecks(assetId: string): Promise<CheckResult[]> {
  return request<CheckResult[]>(
    `/assets/${encodeURIComponent(assetId)}/checks`,
    { method: "POST" },
  );
}

export async function prepareCapsule(taskId: string): Promise<CapsuleResponse> {
  return request<CapsuleResponse>(`/tasks/${encodeURIComponent(taskId)}/capsule`, {
    method: "POST",
  });
}

export async function importResponse(
  taskId: string,
  text: string,
): Promise<ImportResponseResult> {
  return request<ImportResponseResult>(`/tasks/${encodeURIComponent(taskId)}/response`, {
    method: "POST",
    body: JSON.stringify({ text }),
  });
}

export async function listReview(): Promise<ReviewItem[]> {
  return request<ReviewItem[]>("/review");
}

export async function listReviewArchive(): Promise<ReviewItem[]> {
  return request<ReviewItem[]>("/review/archive");
}

export async function reviewResponse(reviewId: string): Promise<string> {
  const result = await request<{ text: string }>(
    `/review/${encodeURIComponent(reviewId)}/response`,
  );
  return result.text;
}

export async function listReviewComments(reviewId: string): Promise<ReviewComment[]> {
  return request<ReviewComment[]>(`/review/${encodeURIComponent(reviewId)}/comments`);
}

export async function addReviewComment(
  reviewId: string,
  input: {
    body: string;
    asset_id?: string;
    version_id?: string;
    x?: number;
    y?: number;
    timestamp?: number | null;
    frame?: number | null;
    path?: string;
    side?: string;
    line?: number | null;
  },
): Promise<ReviewComment> {
  return request<ReviewComment>(`/review/${encodeURIComponent(reviewId)}/comments`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function updateReviewComment(
  reviewId: string,
  commentId: string,
  input: { body?: string; resolved?: boolean },
): Promise<ReviewComment> {
  return request<ReviewComment>(
    `/review/${encodeURIComponent(reviewId)}/comments/${encodeURIComponent(commentId)}`,
    { method: "PATCH", body: JSON.stringify(input) },
  );
}

export async function deleteReviewComment(
  reviewId: string,
  commentId: string,
): Promise<void> {
  await request<void>(
    `/review/${encodeURIComponent(reviewId)}/comments/${encodeURIComponent(commentId)}`,
    { method: "DELETE" },
  );
}

export async function getTaskExplanation(taskId: string): Promise<string> {
  const result = await request<{ text: string }>(
    `/tasks/${encodeURIComponent(taskId)}/explain`,
    { method: "POST" },
  );
  return result.text;
}

export async function getSecondOpinion(reviewId: string): Promise<string> {
  const result = await request<{ text: string }>(
    `/review/${encodeURIComponent(reviewId)}/second-opinion`,
    { method: "POST" },
  );
  return result.text;
}

export async function acceptReview(
  reviewId: string,
  force = false,
): Promise<ReviewItem> {
  return request<ReviewItem>(
    `/review/${encodeURIComponent(reviewId)}/accept?force=${force ? "true" : "false"}`,
    { method: "POST" },
  );
}

export async function reworkReview(reviewId: string): Promise<ReviewItem> {
  return request<ReviewItem>(`/review/${encodeURIComponent(reviewId)}/rework`, {
    method: "POST",
  });
}

export async function listLedger(limit = 30): Promise<LedgerEvent[]> {
  return request<LedgerEvent[]>(`/ledger?limit=${limit}`);
}

export async function listSnapshots(): Promise<Snapshot[]> {
  return request<Snapshot[]>("/snapshots");
}

export async function snapshotDiff(snapshotId: string): Promise<SnapshotDiff> {
  return request<SnapshotDiff>(
    `/snapshots/${encodeURIComponent(snapshotId)}/diff`,
  );
}

export async function createSnapshot(reason: string): Promise<Snapshot> {
  return request<Snapshot>("/snapshots", {
    method: "POST",
    body: JSON.stringify({ reason }),
  });
}

export async function deleteSnapshot(snapshotId: string): Promise<void> {
  await request<void>(`/snapshots/${encodeURIComponent(snapshotId)}`, { method: "DELETE" });
}

export async function cleanupSnapshots(keep = 10, days = 30): Promise<{ removed: number }> {
  return request<{ removed: number }>(`/snapshots/cleanup?keep=${keep}&days=${days}`, {
    method: "POST",
  });
}

export async function restoreSnapshot(snapshotId: string): Promise<Snapshot> {
  return request<Snapshot>(`/snapshots/${encodeURIComponent(snapshotId)}/restore`, {
    method: "POST",
  });
}

export async function getDoctor(): Promise<CheckResult[]> {
  return request<CheckResult[]>("/doctor");
}

export async function getProjectReadiness(): Promise<ProjectReadiness> {
  return request<ProjectReadiness>("/project/readiness");
}

export async function listProviders(): Promise<ProvidersResponse> {
  return request<ProvidersResponse>("/providers");
}

export async function updateProvider(
  providerId: string,
  input: {
    name?: string;
    description?: string;
    command?: string;
    args?: string[];
    enabled?: boolean;
    timeout?: number;
    token_budget?: number;
    models?: string[];
    default_model?: string;
    default_effort?: string;
    models_args?: string[];
    read_only_args?: string[];
    resume_args?: string[];
    session_regex?: string;
    output_mode?: string;
    kind?: string;
    api_url?: string;
    api_model?: string;
    api_style?: string;
    api_max_tokens?: number;
    catalog_id?: string;
    gcp_project?: string;
    gcp_region?: string;
    aws_region?: string;
    api_key?: string;
    delete_key?: boolean;
    set_default?: boolean;
  },
): Promise<ProviderInfo> {
  return request<ProviderInfo>(`/providers/${encodeURIComponent(providerId)}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
}

export async function createProvider(input: {
  name: string;
  command: string;
  args?: string[];
  description?: string;
  timeout?: number;
  token_budget?: number;
  models?: string[];
  default_model?: string;
  default_effort?: string;
  models_args?: string[];
  read_only_args?: string[];
  resume_args?: string[];
  session_regex?: string;
  output_mode?: string;
  kind?: "cli" | "api";
  api_url?: string;
  api_model?: string;
  api_style?: "openai" | "anthropic" | "google" | "azure" | "vertex" | "bedrock";
  api_max_tokens?: number;
  catalog_id?: string;
  gcp_project?: string;
  gcp_region?: string;
  aws_region?: string;
  api_key?: string;
  delete_key?: boolean;
  set_default?: boolean;
}): Promise<ProviderInfo> {
  return request<ProviderInfo>("/providers", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function checkProvider(providerId: string): Promise<ProviderInfo> {
  return request<ProviderInfo>(`/providers/${encodeURIComponent(providerId)}/check`, {
    method: "POST",
  });
}

export async function startAiRun(input: {
  task_id: string;
  provider?: string;
  snapshot: boolean;
  message?: string;
  model?: string;
  effort?: string;
  timeout?: number;
  token_budget?: number;
  handoff_from_session?: string;
  read_only?: boolean;
  workflow_step_id?: string;
  role_id?: string;
  tool_policy?: "read-only" | "workspace" | "auto";
}): Promise<AiRun> {
  return request<AiRun>("/ai/runs", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function resumeAiSession(
  sessionId: string,
  input: { message?: string; model?: string; snapshot?: boolean; read_only?: boolean },
): Promise<AiRun> {
  return request<AiRun>(`/ai/sessions/${encodeURIComponent(sessionId)}/resume`, {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function getAiRun(runId: string): Promise<AiRun> {
  return request<AiRun>(`/ai/runs/${encodeURIComponent(runId)}`);
}

export async function listRecentAiRuns(limit = 8): Promise<AiRun[]> {
  return request<AiRun[]>(`/ai/runs?limit=${limit}`);
}

export type HandoffPreview = {
  id: string;
  from_session_id: string;
  from_provider_id: string;
  from_provider_name: string;
  from_session_status: string;
  from_run_id: string;
  from_run_status: string;
  snapshot_id: string;
  to_provider_id: string;
  to_provider_name: string;
  summary: string;
  created_at: string;
  text: string;
};

export async function previewAiHandoff(input: {
  task_id: string;
  from_session_id: string;
  to_provider: string;
}): Promise<HandoffPreview> {
  return request<HandoffPreview>("/ai/handoffs/preview", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function getAgentRolePresets(): Promise<
  import("./types").AgentRole[]
> {
  return request<import("./types").AgentRole[]>("/ai/role-presets");
}

export async function getAgentRouting(): Promise<import("./types").AgentRouting> {
  return request<import("./types").AgentRouting>("/ai/routing");
}

export async function saveAgentRouting(
  input: import("./types").AgentRouting,
): Promise<import("./types").AgentRouting> {
  return request<import("./types").AgentRouting>("/ai/routing", {
    method: "PUT",
    body: JSON.stringify(input),
  });
}

export async function recommendProvider(
  taskId: string,
): Promise<import("./types").AgentRecommendation> {
  return request<import("./types").AgentRecommendation>(
    `/ai/routing/recommend?task_id=${encodeURIComponent(taskId)}`,
  );
}

export async function getAgentUsage(): Promise<import("./types").AgentUsage> {
  return request<import("./types").AgentUsage>("/ai/usage");
}

export async function getProviderLimits(
  providerId: string,
  model = "",
): Promise<import("./types").ProviderLimits> {
  const query = model ? `?model=${encodeURIComponent(model)}` : "";
  return request<import("./types").ProviderLimits>(
    `/providers/${encodeURIComponent(providerId)}/limits${query}`,
  );
}

export async function applyWorktreeRun(
  runId: string,
  input?: { paths?: string[]; rejected?: string[]; reject_only?: boolean },
): Promise<AiRun> {
  return request<AiRun>(`/ai/runs/${encodeURIComponent(runId)}/apply-worktree`, {
    method: "POST",
    body: JSON.stringify(input ?? {}),
  });
}

export async function getGodotScenes(): Promise<import("./types").GodotSceneIndex> {
  return request<import("./types").GodotSceneIndex>("/engines/godot/scenes");
}

export async function getEnginePaths(): Promise<
  import("./types").EnginePathsResponse
> {
  return request<import("./types").EnginePathsResponse>("/engines/paths");
}

export async function saveEnginePath(
  engine: string,
  path: string,
): Promise<import("./types").EnginePathsResponse> {
  return request<import("./types").EnginePathsResponse>("/engines/paths", {
    method: "PUT",
    body: JSON.stringify({ [engine]: path }),
  });
}

export async function exportGodotProject(
  preset: string,
  output: string,
): Promise<import("./types").GodotExportResult> {
  return request<import("./types").GodotExportResult>("/engines/godot/export", {
    method: "POST",
    body: JSON.stringify({ preset, output, timeout: 600 }),
  });
}

export async function getUnityBridge(): Promise<
  import("./types").UnityBridgeStatus
> {
  return request<import("./types").UnityBridgeStatus>("/engines/unity/bridge");
}

export async function installUnityBridge(): Promise<{
  ok: boolean;
  path: string;
  version: string;
  message: string;
}> {
  return request("/engines/unity/bridge/install", { method: "POST" });
}

export async function getUnrealBridge(): Promise<
  import("./types").UnityBridgeStatus
> {
  return request<import("./types").UnityBridgeStatus>("/engines/unreal/bridge");
}

export async function installUnrealBridge(): Promise<{
  ok: boolean;
  path: string;
  version: string;
  message: string;
}> {
  return request("/engines/unreal/bridge/install", { method: "POST" });
}

export async function runUnrealBridge(
  command: "project_info" | "level_actors" | "assets",
): Promise<import("./types").UnityBridgeResult> {
  return request<import("./types").UnityBridgeResult>(
    `/engines/unreal/bridge/${command}`,
    {
      method: "POST",
      body: JSON.stringify({ timeout: 180 }),
    },
  );
}

export async function runUnityBridge(
  command: "project" | "scene" | "prefab",
  path = "",
): Promise<import("./types").UnityBridgeResult> {
  return request<import("./types").UnityBridgeResult>(
    `/engines/unity/bridge/${command}`,
    {
      method: "POST",
      body: JSON.stringify({ path, timeout: 180 }),
    },
  );
}

export async function getGodotSceneDiff(
  runId: string,
  path: string,
): Promise<import("./types").GodotSceneDiff> {
  return request<import("./types").GodotSceneDiff>(
    `/engines/godot/scenes/diff?run_id=${encodeURIComponent(runId)}&path=${encodeURIComponent(path)}`,
  );
}

export async function getGodotScene(path: string): Promise<import("./types").GodotScene> {
  return request<import("./types").GodotScene>(
    `/engines/godot/scenes/detail?path=${encodeURIComponent(path)}`,
  );
}

export async function listPacks(): Promise<import("./types").PackInfo[]> {
  return request<import("./types").PackInfo[]>("/packs");
}

export async function listPackTaskTemplates(): Promise<
  import("./types").PackTaskTemplate[]
> {
  return request<import("./types").PackTaskTemplate[]>("/packs/templates/tasks");
}

export async function listPackWorkflowTemplates(): Promise<
  import("./types").PackWorkflowTemplate[]
> {
  return request<import("./types").PackWorkflowTemplate[]>(
    "/packs/templates/workflows",
  );
}

export async function getPack(packId: string): Promise<import("./types").PackInfo> {
  return request<import("./types").PackInfo>(`/packs/${encodeURIComponent(packId)}`);
}

export async function setPackEnabled(
  packId: string,
  enabled: boolean,
): Promise<import("./types").PackInfo> {
  return request<import("./types").PackInfo>(
    `/packs/${encodeURIComponent(packId)}/${enabled ? "enable" : "disable"}`,
    { method: "POST" },
  );
}

export async function getDependencies(): Promise<
  import("./types").DependencyReport
> {
  return request<import("./types").DependencyReport>("/dependencies");
}

export async function auditDependencies(): Promise<
  import("./types").DependencyAudit
> {
  return request<import("./types").DependencyAudit>("/dependencies/audit", {
    method: "POST",
    body: JSON.stringify({ timeout: 60 }),
  });
}

export async function getExternalChanges(): Promise<
  import("./types").ExternalChanges
> {
  return request<import("./types").ExternalChanges>("/changes");
}

export async function acknowledgeChanges(): Promise<{
  acknowledged_at: string;
  files: number;
  updated_at: string;
}> {
  return request("/changes/ack", { method: "POST" });
}

export async function getArchitecture(): Promise<
  import("./types").ArchitectureResponse
> {
  return request<import("./types").ArchitectureResponse>("/architecture");
}

export async function saveArchitecture(
  rules: Record<string, unknown>,
): Promise<import("./types").ArchitectureResponse> {
  return request<import("./types").ArchitectureResponse>("/architecture", {
    method: "PUT",
    body: JSON.stringify(rules),
  });
}

export async function checkArchitecture(): Promise<
  import("./types").ArchitectureCheck
> {
  return request<import("./types").ArchitectureCheck>("/architecture/check");
}

export async function getHandoff(): Promise<import("./types").HandoffReport> {
  return request<import("./types").HandoffReport>("/handoff");
}

export async function markHandoffSeen(): Promise<{ last_seen_at: string }> {
  return request("/handoff/seen", { method: "POST" });
}

export async function getDecisions(): Promise<{
  path: string;
  exists: boolean;
  decisions: import("./types").ProjectDecision[];
  text: string;
}> {
  return request("/decisions");
}

export async function createDecision(input: {
  title: string;
  context?: string;
  decision?: string;
  consequences?: string;
  task_id?: string;
}): Promise<{
  date: string;
  title: string;
  path: string;
}> {
  return request("/decisions", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function getCodeGraph(): Promise<
  import("./types").CodeGraphSummary
> {
  return request<import("./types").CodeGraphSummary>("/code-graph");
}

export async function getProjectHealth(): Promise<import("./types").ProjectHealth> {
  return request<import("./types").ProjectHealth>("/project-health");
}

export async function getProjectProfile(): Promise<
  import("./types").ProjectProfileResponse
> {
  return request<import("./types").ProjectProfileResponse>("/project-profile");
}

export async function saveProjectProfile(
  profile: Record<string, unknown>,
): Promise<import("./types").ProjectProfileResponse> {
  return request<import("./types").ProjectProfileResponse>("/project-profile", {
    method: "PUT",
    body: JSON.stringify(profile),
  });
}

export async function getProjectBrief(): Promise<
  import("./types").ProjectBriefResponse
> {
  return request<import("./types").ProjectBriefResponse>("/project/brief");
}

export async function saveProjectBrief(
  brief: Record<string, unknown>,
): Promise<import("./types").ProjectBriefResponse> {
  return request<import("./types").ProjectBriefResponse>("/project/brief", {
    method: "PUT",
    body: JSON.stringify(brief),
  });
}

export async function getQualityGateRules(): Promise<
  import("./types").QualityRulesResponse
> {
  return request<import("./types").QualityRulesResponse>("/quality-gate/rules");
}

export async function saveQualityGateRules(
  rules: Record<string, unknown>,
): Promise<import("./types").QualityRulesResponse> {
  return request<import("./types").QualityRulesResponse>("/quality-gate/rules", {
    method: "PUT",
    body: JSON.stringify(rules),
  });
}

export async function getRunQuality(
  runId: string,
): Promise<import("./types").QualityGateReport> {
  return request<import("./types").QualityGateReport>(
    `/quality-gate/run/${encodeURIComponent(runId)}`,
  );
}

export async function scanProjectHygiene(
  includeUnused = true,
): Promise<import("./types").HygieneReport> {
  return request<import("./types").HygieneReport>(
    `/quality-gate/scan?include_unused=${includeUnused ? "true" : "false"}`,
    { method: "POST" },
  );
}

export async function trashProjectPaths(
  paths: string[],
): Promise<{ moved: number; failed: number; results: Array<Record<string, unknown>> }> {
  return request("/quality-gate/trash", {
    method: "POST",
    body: JSON.stringify({ paths }),
  });
}

export async function cleanupAgentHistory(
  keep = 50,
): Promise<{ runs_removed: number; sessions_removed: number; logs_removed: number; diffs_removed: number }> {
  return request(`/ai/cleanup`, {
    method: "POST",
    body: JSON.stringify({ keep }),
  });
}

export type RunChangeContent = {
  path: string;
  status: string;
  binary: boolean;
  before: string;
  after: string;
  before_size: number;
  after_size: number;
  truncated: boolean;
  language: string;
};

export async function getRunChangeContent(
  runId: string,
  index: number,
): Promise<RunChangeContent> {
  return request<RunChangeContent>(
    `/ai/runs/${encodeURIComponent(runId)}/changes/${index}/content`,
  );
}

export function runChangeFileUrl(
  runId: string,
  index: number,
  side: "before" | "after",
): string {
  return tokenizedUrl(
    `${CORE_URL}/ai/runs/${encodeURIComponent(runId)}/changes/${index}/file?side=${side}`,
  );
}

export async function getRunChangePatch(runId: string, index: number): Promise<string> {
  await ensureToken();
  const response = await fetch(
    `${CORE_URL}/ai/runs/${encodeURIComponent(runId)}/changes/${index}`,
    { headers: withAuth() },
  );
  if (!response.ok) {
    throw new Error(`Request failed: ${response.status}`);
  }
  return response.text();
}

export async function listAiSessions(taskId: string, limit = 20): Promise<AgentSession[]> {
  return request<AgentSession[]>(
    `/ai/sessions?task_id=${encodeURIComponent(taskId)}&limit=${limit}`,
  );
}

export async function listAiRuns(taskId: string): Promise<AiRun[]> {
  return request<AiRun[]>(`/ai/runs?task_id=${encodeURIComponent(taskId)}`);
}

export async function approveAiRun(
  runId: string,
  decision: "allow" | "deny" | "allow_all",
): Promise<AiRun> {
  return request<AiRun>(`/ai/runs/${encodeURIComponent(runId)}/approval`, {
    method: "POST",
    body: JSON.stringify({ decision }),
  });
}

export async function cancelAiRun(runId: string): Promise<AiRun> {
  return request<AiRun>(`/ai/runs/${encodeURIComponent(runId)}/cancel`, {
    method: "POST",
  });
}

export async function getProviderCatalog(): Promise<{
  providers: import("./types").ProviderCatalogItem[];
}> {
  return request<{ providers: import("./types").ProviderCatalogItem[] }>("/providers/catalog");
}

export async function discoverProviderModels(
  providerId: string,
): Promise<{ models: string[]; source: string }> {
  return request(`/providers/${encodeURIComponent(providerId)}/models`, {
    method: "POST",
  });
}

export async function deleteProvider(providerId: string): Promise<void> {
  return request<void>(`/providers/${encodeURIComponent(providerId)}`, {
    method: "DELETE",
  });
}

export async function addAssetVersion(
  assetId: string,
  path: string,
  reason: string,
  makeCurrent: boolean,
): Promise<AssetPassport> {
  return request<AssetPassport>(`/assets/${encodeURIComponent(assetId)}/versions`, {
    method: "POST",
    body: JSON.stringify({ path, reason, make_current: makeCurrent }),
  });
}

export async function activateAssetVersion(
  assetId: string,
  versionId: string,
): Promise<AssetPassport> {
  return request<AssetPassport>(
    `/assets/${encodeURIComponent(assetId)}/versions/${encodeURIComponent(versionId)}/activate`,
    { method: "POST" },
  );
}


export async function deleteAsset(assetId: string): Promise<void> {
  await request<void>(`/assets/${encodeURIComponent(assetId)}`, { method: "DELETE" });
}

export async function duplicateAsset(assetId: string): Promise<AssetPassport> {
  return request<AssetPassport>(`/assets/${encodeURIComponent(assetId)}/duplicate`, {
    method: "POST",
  });
}

export async function getTeam(): Promise<TeamStatus> {
  return request<TeamStatus>("/team");
}

export async function connectTeam(input: {
  kind: TeamSpaceKind;
  location: string;
  name?: string;
  branch?: string;
  token?: string;
  member?: string;
}): Promise<TeamStatus> {
  return request<TeamStatus>("/team/connect", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function leaveTeam(): Promise<{ ok: boolean; space: null }> {
  return request<{ ok: boolean; space: null }>("/team/leave", { method: "POST" });
}

export async function setTeamMember(member: string): Promise<TeamStatus> {
  const response = await request<{ identity: TeamIdentity; space: TeamStatus }>(
    "/team/identity",
    { method: "POST", body: JSON.stringify({ member }) },
  );
  return response.space;
}

export async function publishTeam(message: string): Promise<{
  bundle: TeamBundle;
  space: TeamStatus;
}> {
  return request<{ bundle: TeamBundle; space: TeamStatus }>("/team/publish", {
    method: "POST",
    body: JSON.stringify({ message }),
  });
}

export async function listTeamIncoming(): Promise<{
  space: TeamStatus;
  bundles: TeamBundle[];
}> {
  return request<{ space: TeamStatus; bundles: TeamBundle[] }>("/team/incoming");
}

export async function previewTeamBundle(bundleId: string): Promise<TeamPreview> {
  return request<TeamPreview>(`/team/incoming/${encodeURIComponent(bundleId)}`);
}

export async function applyTeamBundle(
  bundleId: string,
  resolutions: Record<string, "local" | "remote"> = {},
  force = false,
): Promise<TeamApplyResult> {
  return request<TeamApplyResult>(
    `/team/incoming/${encodeURIComponent(bundleId)}/apply`,
    { method: "POST", body: JSON.stringify({ resolutions, force }) },
  );
}

export async function rollbackTeam(): Promise<{
  ok: boolean;
  bundle_id: string;
  restored: number;
  removed: number;
  space: TeamStatus;
}> {
  return request<{
    ok: boolean;
    bundle_id: string;
    restored: number;
    removed: number;
    space: TeamStatus;
  }>("/team/rollback", { method: "POST" });
}

export async function getTeamHistory(): Promise<TeamHistory> {
  return request<TeamHistory>("/team/history");
}


export async function listWorkflows(): Promise<Workflow[]> {
  return request<Workflow[]>("/workflows");
}

export async function createWorkflow(input: WorkflowInput): Promise<Workflow> {
  return request<Workflow>("/workflows", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function updateWorkflow(
  workflowId: string,
  input: WorkflowInput,
): Promise<Workflow> {
  return request<Workflow>(`/workflows/${encodeURIComponent(workflowId)}`, {
    method: "PUT",
    body: JSON.stringify(input),
  });
}

export async function deleteWorkflow(workflowId: string): Promise<void> {
  await request<void>(`/workflows/${encodeURIComponent(workflowId)}`, {
    method: "DELETE",
  });
}

export async function duplicateWorkflow(workflowId: string): Promise<Workflow> {
  return request<Workflow>(`/workflows/${encodeURIComponent(workflowId)}/duplicate`, {
    method: "POST",
  });
}

export async function createTaskFromWorkflow(
  workflowId: string,
  title = "",
): Promise<Task> {
  return request<Task>(`/workflows/${encodeURIComponent(workflowId)}/task`, {
    method: "POST",
    body: JSON.stringify({ title }),
  });
}

export async function listMcpServers(): Promise<import("./types").McpServerInfo[]> {
  const data = await request<{ servers: import("./types").McpServerInfo[] }>("/mcp/servers");
  return data.servers;
}

export async function createMcpServer(input: {
  name: string;
  command: string;
  args?: string[];
  env?: Record<string, string>;
  enabled?: boolean;
  timeout?: number;
}): Promise<import("./types").McpServerInfo> {
  return request<import("./types").McpServerInfo>("/mcp/servers", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export async function updateMcpServer(
  serverId: string,
  input: Partial<{
    name: string;
    command: string;
    args: string[];
    env: Record<string, string>;
    enabled: boolean;
    timeout: number;
  }>,
): Promise<import("./types").McpServerInfo> {
  return request<import("./types").McpServerInfo>(
    `/mcp/servers/${encodeURIComponent(serverId)}`,
    { method: "PATCH", body: JSON.stringify(input) },
  );
}

export async function deleteMcpServer(serverId: string): Promise<void> {
  await request<void>(`/mcp/servers/${encodeURIComponent(serverId)}`, {
    method: "DELETE",
  });
}

export async function testMcpServer(serverId: string): Promise<{
  server: import("./types").McpServerInfo;
  tools: import("./types").McpToolInfo[];
  protocol: Record<string, unknown>;
}> {
  return request(`/mcp/servers/${encodeURIComponent(serverId)}/test`, {
    method: "POST",
  });
}

export async function callMcpTool(
  serverId: string,
  toolName: string,
  args: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  return request(
    `/mcp/servers/${encodeURIComponent(serverId)}/tools/${encodeURIComponent(toolName)}`,
    {
      method: "POST",
      body: JSON.stringify({ arguments: args }),
    },
  );
}
