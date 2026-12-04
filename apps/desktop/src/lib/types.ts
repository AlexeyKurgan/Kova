export const SECTIONS = [
  "Обзор",
  "Проекты",
  "Задачи",
  "Чат",
  "Команда проекта",
  "Review",
  "Ассеты",
  "Скиллы",
  "Снапшоты",
  "Память",
  "Дневник",
  "Ночная смена",
  "Автоматизация",
  "Пакеты",
  "Агенты",
  "Doctor",
  "Редактор",
] as const;

export type Section = (typeof SECTIONS)[number] | "Настройки";

export type CoreStatus = "checking" | "ok" | "offline";

export type Engine =
  | "generic"
  | "blender"
  | "roblox"
  | "godot"
  | "unity"
  | "unreal"
  | "rpgmaker"
  | "web";

export type TaskStatus =
  | "draft"
  | "ready"
  | "working"
  | "checking"
  | "review"
  | "done"
  | "blocked"
  | "archived";

export type TaskType =
  | "model"
  | "animation"
  | "effect"
  | "texture"
  | "code"
  | "level"
  | "export"
  | "design"
  | "document";

export type AgentMode = "clipboard" | "cli" | "api" | "local" | "mcp";

export type IsolationMode = "direct" | "worktree" | "sandbox";

export type RoutingRule = { id: string; tag: string; provider_id: string };

export type AgentRole = {
  id: string;
  name: string;
  prompt: string;
  provider_id: string;
  description?: string;
  builtin?: boolean;
};

export type ProviderCatalogItem = {
  id: string;
  name: string;
  style: string;
  api_url: string;
  description: string;
  brand: string;
  available: boolean;
  connected: boolean;
  configured: boolean;
  provider_id: string;
  models_count: number;
};

export type AgentRouting = { rules: RoutingRule[]; roles: AgentRole[] };

export type AgentRecommendation = {
  provider_id: string;
  provider_name: string;
  reason: string;
};

export type AgentUsage = {
  budget: number;
  used: number;
  known_runs: number;
  unknown_runs: number;
  remaining: number | null;
  exhausted: boolean;
  providers: Array<{
    id: string;
    name: string;
    used: number;
    known_runs: number;
    unknown_runs: number;
  }>;
};

export type ProviderLimits = {
  provider: {
    id: string;
    name: string;
    kind: string;
    catalog_id: string;
  };
  model: string;
  local: {
    used: number;
    chat_tokens: number;
    run_tokens: number;
    chats: number;
    runs: number;
  };
  project: {
    budget: number;
    used: number;
    remaining: number | null;
    exhausted: boolean;
  };
  windows?: {
    hour: { tokens: number; chats: number; runs: number };
    day: { tokens: number; chats: number; runs: number };
    month: { tokens: number; chats: number; runs: number };
  };
};

export type Project = {
  schema_version: number;
  name: string;
  engine: Engine;
  max_parallel_runs: number;
  isolation: IsolationMode;
  token_budget: number;
  local_only: boolean;
  egress_guard: boolean;
  remote_consents: string[];
  created_at: string;
  updated_at: string;
};

export type ProjectResponse = {
  project: Project;
  path: string;
  git_repo: boolean;
};

export type ReadinessTool = {
  id: string;
  name: string;
  required: boolean;
  installed: boolean;
  path: string;
  version: string;
  url: string;
  install_hint: string;
  purpose: string;
};

export type ReadinessCommand = {
  id: string;
  label: string;
  command: string;
  kind: "setup" | "run" | "open" | string;
};

export type ReadinessStack = {
  id: string;
  label: string;
  engine: Engine;
  language: string;
  framework: string;
  version: string;
  markers: string[];
  tools: string[];
  commands: ReadinessCommand[];
  manager: string;
};

export type ProjectReadiness = {
  path: string;
  name: string;
  stack: ReadinessStack;
  tools: ReadinessTool[];
  missing_tools: string[];
  dependencies: {
    installed: boolean | null;
    marker: string;
    lockfile: string;
    hint: string;
  };
  commands: ReadinessCommand[];
  warnings: string[];
  status: "ready" | "setup" | "blocked" | string;
  summary: string;
  kova_ready: boolean;
  kova_note: string;
  docs: { title: string; url: string }[];
};

export type ProjectCard = {
  id: string;
  name: string;
  engine: Engine;
  path: string;
  cover_url: string;
  cover_x: number;
  cover_y: number;
  active: boolean;
  exists: boolean;
  created_at: string;
  last_opened_at: string;
  updated_at: string;
  tasks_total: number;
  tasks_active: number;
  tasks_done: number;
  assets_total: number;
};

export type ExportProjectResult = {
  path: string;
  files: number;
  bytes: number;
  name: string;
  engine: Engine;
};

export type ProjectsResponse = {
  projects: ProjectCard[];
  default_parent: string;
};

export type TrashProject = {
  id: string;
  name: string;
  engine: string;
  original_path: string;
  deleted_at: string;
  path: string;
};

export type TrashProjectsResponse = {
  items: TrashProject[];
};

export type CreateProjectInput = {
  name: string;
  engine: Engine;
  parent?: string;
};

export type DuplicateProjectInput = {
  name: string;
  parent?: string;
};

export type DefinitionItem = {
  id: string;
  text: string;
  done: boolean;
  template: string;
};

export type Criterion = {
  id: string;
  text: string;
  done: boolean;
  check_id: string | null;
};

export type ArtifactRef = {
  id: string;
  kind: string;
  path: string;
  created_at: string;
};

export type ValidationMode = "ask" | "always" | "never";

export type WorkflowStepStatus = "pending" | "active" | "done" | "failed" | "skipped";

export type WorkflowStep = {
  id: string;
  title: string;
  prompt: string;
  status: WorkflowStepStatus;
  run_id: string;
};

export type ValidationCommand = {
  id: string;
  label: string;
  command: string;
  timeout: number;
  created_at: string;
};

export type ValidationSuggestion = {
  label: string;
  command: string;
  source: string;
};

export type ValidationResult = {
  id: string;
  task_id: string;
  command_id: string;
  label: string;
  command: string;
  status: "passed" | "failed" | "timeout" | "error";
  exit_code: number | null;
  duration_ms: number;
  output: string;
  error: string;
  log_path: string;
  created_at: string;
  agent_run_id: string;
  agent_session_id: string;
  agent_run_status: string;
  environment: Record<string, string>;
};

export type Task = {
  id: string;
  title: string;
  status: TaskStatus;
  type: TaskType;
  engine: Engine;
  goal: string;
  criteria: Criterion[];
  definition: DefinitionItem[];
  constraints: string[];
  allowed_paths: string[];
  forbidden_paths: string[];
  assigned_agent: string | null;
  mode: AgentMode;
  skills: string[];
  validation: ValidationCommand[];
  validation_mode: ValidationMode;
  role_id: string;
  module: string;
  run_provider: string;
  run_model: string;
  run_effort: string;
  run_timeout: number;
  run_token_budget: number;
  parent_task_id: string;
  depends_on: string[];
  source_artifact_path: string;
  workflow: WorkflowStep[];
  asset_ids: string[];
  created_at: string;
  updated_at: string;
  next_step: string;
  tags: string[];
  artifacts: ArtifactRef[];
  deleted_at: string | null;
};

export type CreateTaskInput = {
  title: string;
  type: TaskType;
  engine: Engine;
  goal: string;
  criteria: string[];
  asset_ids?: string[];
  allowed_paths?: string[];
  forbidden_paths?: string[];
  module?: string;
  run_provider?: string;
  run_model?: string;
  run_effort?: string;
  run_timeout?: number;
  run_token_budget?: number;
  parent_task_id?: string;
  depends_on?: string[];
  source_artifact_path?: string;
};

export type UpdateTaskInput = {
  title?: string;
  status?: TaskStatus;
  goal?: string;
  next_step?: string;
  criteria?: string[];
  criteria_done?: string[];
  allowed_paths?: string[];
  forbidden_paths?: string[];
  module?: string;
  run_provider?: string;
  run_model?: string;
  run_effort?: string;
  skills?: string[];
  depends_on?: string[];
  validation_mode?: ValidationMode;
  role_id?: string;
};

export type AssetVersionStatus = "draft" | "review" | "accepted" | "archived";

export type AssetPreviewFrame = {
  frame: number;
  path: string;
};

export type AssetVersion = {
  id: string;
  label: string;
  status: AssetVersionStatus;
  reason: string;
  path: string;
  file_hash: string;
  file_size: number;
  preview: string;
  preview_frames: AssetPreviewFrame[];
  frame_start: number;
  frame_end: number;
  fps: number;
  metrics: AssetMetrics | null;
  scene: SceneObject[];
  created_at: string;
};

export type SceneObject = {
  name: string;
  type: string;
  parent: string;
  vertices: number;
  triangles: number;
  materials: string[];
  location: number[];
  rotation: number[];
  scale: number[];
  dimensions: number[];
};

export type AssetMetrics = {
  objects?: number | null;
  triangles: number | null;
  vertices: number | null;
  materials: number | null;
  textures: number | null;
  bones: number | null;
  animations: number | null;
};

export type ChatAction = {
  id: string;
  type:
    | "create_task"
    | "update_task"
    | "start_agent_run"
    | "update_project_settings"
    | "start_autopilot"
    | "schedule_autopilot"
    | "plan_module"
    | "update_project_profile";
  payload: Record<string, unknown>;
  preview?: Record<string, unknown>;
  status: "pending" | "approved" | "rejected" | "failed" | "undone";
  result: Record<string, unknown>;
  error: string;
};

export type ChatActivity = {
  id: string;
  kind: "thought" | "tool" | "command" | "file" | "network" | "step";
  label: string;
  detail: string;
  status: "running" | "done" | "error";
  duration_ms: number;
  output: string;
  tool?: string;
  flags?: ChatActivityFlag[];
};

export type ChatActivityFlag = "external" | "sensitive" | "network";

export type ChatAttachment = {
  id: string;
  name: string;
  mime: string;
  kind: "image" | "video" | "text" | "file";
  size: number;
  path: string;
  text?: string;
  source_url?: string;
};

export type ChatEgressFile = {
  path: string;
  bytes: number;
};

export type ChatEgress = {
  provider_id: string;
  provider_name: string;
  remote: boolean;
  files: ChatEgressFile[];
  file_bytes: number;
  attachments: number;
  attachment_bytes: number;
  request_bytes: number;
  network?: { host: string; count: number; allowed: boolean }[];
};

export type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  raw_content?: string;
  actions?: ChatAction[];
  activity?: ChatActivity[];
  egress?: ChatEgress;
  attachments?: ChatAttachment[];
  skills?: string[];
  context_refs?: Array<{ kind: "task" | "asset" | "file"; id: string }>;
  duration_ms?: number;
  created_at: string;
};

export type ChatEffort = string;

export type ModelCatalogModel = {
  id: string;
  name: string;
  free: boolean;
  efforts: string[];
  modalities: string[];
  attachment: boolean;
};

export type ModelCatalogGroup = {
  id: string;
  label: string;
  count: number;
  models: ModelCatalogModel[];
};

export type ChatSummary = {
  id: string;
  title: string;
  scope: "project" | "task";
  task_id: string;
  task_ids?: string[];
  provider_id: string;
  model: string;
  effort?: ChatEffort;
  status: "idle" | "running" | "failed";
  updated_at: string;
  message_count: number;
  last_message: string;
};

export type ChatSession = {
  id: string;
  title: string;
  scope: "project" | "task";
  task_id: string;
  task_ids?: string[];
  provider_id: string;
  model: string;
  effort?: ChatEffort;
  status: "idle" | "running" | "failed";
  streaming_output: string;
  activity?: ChatActivity[];
  run_started_at?: string;
  external_paths?: string[];
  error: string;
  messages: ChatMessage[];
  created_at: string;
  updated_at: string;
};

export type AssetDependency = {
  kind: string;
  target_id: string;
  label: string;
};

export type ExportProfile = {
  engine: Engine;
  format: string;
  options: Record<string, string>;
};

export type AssetPassport = {
  id: string;
  name: string;
  type: string;
  engine: Engine;
  path: string;
  file_hash: string;
  file_size: number;
  preview: string;
  preview_frames: AssetPreviewFrame[];
  frame_start: number;
  frame_end: number;
  fps: number;
  current_version_id: string | null;
  origin: string;
  task_id: string | null;
  task_ids: string[];
  description: string;
  agent: string | null;
  human_author: string | null;
  license: string;
  metrics: AssetMetrics;
  scene: SceneObject[];
  versions: AssetVersion[];
  dependencies: AssetDependency[];
  export_profiles: ExportProfile[];
  checks: string[];
  created_at: string;
  updated_at: string;
};

export type ProviderCapabilities = {
  checked: boolean;
  checked_at: string;
  source: string;
  version: string;
  supports_model: boolean;
  supports_resume: boolean;
  supports_json: boolean;
  supports_permissions: boolean;
  supports_non_interactive: boolean;
  flags: string[];
  note: string;
};

export type ProviderInfo = {
  id: string;
  name: string;
  kind: string;
  command: string;
  args: string[];
  enabled: boolean;
  installed: boolean;
  path: string;
  version: string;
  builtin: boolean;
  description: string;
  url: string;
  install_command: string;
  auth_command: string;
  timeout: number;
  token_budget: number;
  models: string[];
  default_model: string;
  default_effort: string;
  models_args: string[];
  read_only_args: string[];
  chat_args: string[];
  prompt_via_stdin: boolean;
  resume_args: string[];
  api_url: string;
  api_model: string;
  api_style: "openai" | "anthropic" | "google" | "azure" | "vertex" | "bedrock";
  api_max_tokens: number;
  catalog_id: string;
  gcp_project: string;
  gcp_region: string;
  aws_region: string;
  has_key: boolean;
  local_api: boolean;
  session_regex: string;
  output_mode: string;
  capabilities: ProviderCapabilities;
  default: boolean;
};

export type ProvidersResponse = {
  providers: ProviderInfo[];
  default_provider: string;
};

export type AiRunStatus =
  | "queued"
  | "running"
  | "waiting_approval"
  | "succeeded"
  | "failed"
  | "cancelled"
  | "interrupted";

export type ToolApproval = {
  id: string;
  tool: string;
  args: {
    tool: string;
    path?: string;
    command?: string;
    bytes?: number;
    preview?: string;
  };
  status: "pending" | "allowed" | "denied" | "allowed_all" | "timeout";
  created_at: string;
};

export type AgentAction = {
  kind: "command" | "file" | string;
  value: string;
  exit_code?: number | null;
  change?: string;
};

export type QualityGateViolation = {
  path: string;
  kind: string;
  severity: "blocked" | "attention" | "info";
  message: string;
};

export type QualityGateFile = {
  path: string;
  status: "added" | "modified" | "deleted";
  kind: string;
  size: number;
  previous_size: number;
  additions: number;
  deletions: number;
  binary: boolean;
  boundary: "allowed" | "outside" | "forbidden" | "unscoped";
  location: "allowed" | "forbidden" | "unlisted";
  severity: "ok" | "attention" | "blocked";
  reasons: string[];
  naming: string;
  duplicate_of: string;
  violations: QualityGateViolation[];
};

export type QualityGateReport = {
  version: number;
  generated_at: string;
  task_id: string;
  run_id: string;
  rules_path: string;
  rules_exists: boolean;
  enabled: boolean;
  status: "ok" | "attention" | "blocked";
  summary: {
    files: number;
    junk: number;
    empty: number;
    duplicates: number;
    naming: number;
    boundaries: number;
    structure: number;
    binary: number;
    blocked: number;
    attention: number;
    budget_exceeded: boolean;
  };
  budget: {
    files: number;
    max_files: number;
    lines: number;
    max_lines: number;
    binary_mb: number;
    max_binary_mb: number;
    exceeded: boolean;
  };
  duplicates: Array<{ hash: string; paths: string[] }>;
  files: QualityGateFile[];
  violations: QualityGateViolation[];
};

export type HygieneFinding = {
  kind: string;
  severity: "blocked" | "attention" | "info";
  path: string;
  message: string;
};

export type HygieneReport = {
  version: number;
  generated_at: string;
  status: "ok" | "attention" | "blocked";
  summary: Record<string, number>;
  findings: HygieneFinding[];
  duplicates: Array<{ hash: string; paths: string[] }>;
  empty_dirs: string[];
  unmanaged_assets: string[];
  possibly_unused: string[];
  rules_path: string;
  rules_exists: boolean;
};

export type GodotSceneNode = {
  name: string;
  path: string;
  type: string;
  parent: string;
  instance: { kind?: string; id?: string };
  script: { kind?: string; id?: string };
  groups: string[];
  properties: Record<string, string>;
};

export type GodotScene = {
  path: string;
  format: number;
  nodes: GodotSceneNode[];
  connections: Array<{
    signal: string;
    from: string;
    to: string;
    method: string;
    flags: string;
  }>;
  ext_resources: Array<{ id: string; type: string; path: string; uid: string }>;
  sub_resources: Array<{ id: string; type: string }>;
  scripts: string[];
  instanced_scenes: string[];
};

export type EnginePathsResponse = {
  path: string;
  paths: Record<string, string>;
};

export type GodotExportResult = {
  ok: boolean;
  exit_code: number;
  duration_ms: number;
  preset: string;
  output: string;
  exists: boolean;
  size: number;
  log_tail: string;
};

export type UnityBridgeStatus = {
  beta: boolean;
  bridge_version: string;
  installed: boolean;
  path: string;
  message: string;
};

export type UnityBridgeResult = {
  ok: boolean;
  beta: boolean;
  command: string;
  duration_ms: number;
  data: unknown;
  log_tail: string;
};

export type GodotSceneDiff = {
  path: string;
  nodes: {
    added: GodotSceneNode[];
    removed: GodotSceneNode[];
    changed: Array<{
      path: string;
      fields: Array<{ field: string; before: unknown; after: unknown }>;
      properties: Array<{ name: string; before: string | null; after: string | null }>;
    }>;
  };
  connections: {
    added: Array<{ signal: string; from: string; to: string; method: string }>;
    removed: Array<{ signal: string; from: string; to: string; method: string }>;
  };
  resources: { added: string[]; removed: string[] };
  summary: {
    added: number;
    removed: number;
    changed: number;
    connections_added: number;
    connections_removed: number;
    resources_added: number;
    resources_removed: number;
  };
};

export type GodotSceneIndex = {
  root: string;
  scenes: GodotScene[];
  total: number;
  truncated: boolean;
};

export type HandoffReport = {
  generated_at: string;
  project: {
    name: string;
    engine: string;
    kind: string;
    summary: string;
    stack: Record<string, string>;
    packs: string[];
  };
  counts: {
    open_tasks: number;
    review_tasks: number;
    failed_runs: number;
    done_tasks: number;
    decisions: number;
  };
  open_tasks: Array<{
    id: string;
    title: string;
    status: string;
    module: string;
    next_step: string;
    criteria: { done: number; total: number };
  }>;
  review_tasks: Array<{ id: string; title: string }>;
  recent_done: Array<{ id: string; title: string; updated_at: string }>;
  recent_runs: Array<Record<string, unknown>>;
  failures: Array<Record<string, unknown>>;
  decisions: ProjectDecision[];
  open_questions: string[];
  next_steps: string[];
  since_last_visit: {
    last_seen_at: string;
    tasks_changed: number;
    runs_finished: number;
    decisions_added: number;
    task_titles: string[];
    run_titles: string[];
  };
  text: string;
};

export type ProjectDecision = {
  date: string;
  title: string;
  body: string;
  text: string;
};

export type CodeGraphComponent = {
  path: string;
  name: string;
  exports: string[];
  used_by: string[];
  lines: number;
};

export type CodeGraphSummary = {
  root: string;
  files: number;
  edges: number;
  components: CodeGraphComponent[];
  cycles: string[][];
  duplicate_components: Array<{ name: string; paths: string[] }>;
  unresolved: Array<{ path: string; spec: string }>;
};

export type ProjectHealthCategory = {
  status: "ok" | "attention" | "blocked";
  [key: string]: unknown;
};

export type ExternalChange = {
  path: string;
  size: number;
  modified_at?: string;
};

export type ExternalChanges = {
  generated_at: string;
  initialized: boolean;
  total: number;
  added: ExternalChange[];
  modified: ExternalChange[];
  deleted: ExternalChange[];
  counts: { added: number; modified: number; deleted: number };
};

export type DependencyRow = {
  name: string;
  declared: string;
  installed: boolean;
  version: string;
  license: string;
  license_status: string;
  dev: boolean;
  used: boolean | null;
  size_bytes: number;
};

export type DependencyReport = {
  enabled: boolean;
  status: string;
  reason?: string;
  manifest: string;
  lockfile: string;
  missing_lockfile: boolean;
  counts: {
    production: number;
    dev: number;
    installed: number;
    total_size_mb: number;
  };
  dependencies: DependencyRow[];
  risks: Array<{ kind: string; name: string; message: string }>;
  risk_count: number;
  audit: string;
};

export type DependencyAudit = {
  ok: boolean;
  error?: string;
  exit_code?: number;
  total?: number;
  vulnerabilities?: Record<string, number>;
};

export type ArchitectureRules = {
  version: number;
  layers: Record<string, string[]>;
  forbidden: Array<{ from: string; to: string; reason?: string }>;
  public_api: Record<string, string[]>;
  ownership: Record<string, string>;
  ignore: string[];
  updated_at: string;
};

export type ArchitectureResponse = {
  path: string;
  exists: boolean;
  rules: ArchitectureRules;
};

export type ArchitectureCheck = {
  enabled: boolean;
  layers: Record<string, string[]>;
  forbidden: Array<{ from: string; to: string; reason?: string }>;
  public_api: Record<string, string[]>;
  ownership: Record<string, string>;
  unowned: string[];
  violations: Array<{
    path: string;
    source_layer: string;
    target: string;
    target_layer: string;
    reason: string;
  }>;
  count: number;
  files: number;
  edges: number;
  checked_at: string;
};

export type ProjectHealth = {
  generated_at: string;
  status: "ok" | "attention" | "blocked";
  project: { name: string; kind: string; packs: string[] };
  categories: Record<string, ProjectHealthCategory>;
  next_actions: Array<{ code: string; count: number }>;
  score: number;
};

export type PackWorkflowTemplate = {
  pack_id: string;
  pack_name: string;
  engines: string[];
  boundaries: string[];
  path: string;
  title: string;
  text: string;
};

export type PackTaskTemplate = {
  pack_id: string;
  pack_name: string;
  engines: string[];
  boundaries: string[];
  path: string;
  title: string;
  text: string;
};

export type PackInfo = {
  id: string;
  name: string;
  version: string;
  description: string;
  engines: string[];
  tags: string[];
  stacks: string[];
  beta: boolean;
  official: boolean;
  path: string;
  files: Record<string, string[]>;
  enabled: boolean;
  readme?: string;
};

export type ProjectProfile = {
  version: number;
  kind: string;
  summary: string;
  stack: Record<string, string>;
  packs: string[];
  validation: Record<string, string>;
  notes: string;
  updated_at: string;
};

export type ProjectProfileResponse = {
  path: string;
  exists: boolean;
  profile: ProjectProfile;
  kinds: string[];
};

export type ProjectBriefFeature = {
  title: string;
  description: string;
  priority: "mvp" | "later" | "never";
};

export type ProjectBrief = {
  version: number;
  vision: string;
  audience: string;
  problem: string;
  mvp: string[];
  later: string[];
  never: string[];
  success: string[];
  features: ProjectBriefFeature[];
  updated_at: string;
};

export type ProjectBriefResponse = {
  path: string;
  exists: boolean;
  brief: ProjectBrief;
};

export type QualityRulesResponse = {
  path: string;
  exists: boolean;
  rules: Record<string, unknown>;
};

export type AiRun = {
  id: string;
  task_id: string;
  task_title: string;
  session_id: string;
  provider_id: string;
  provider_name: string;
  status: AiRunStatus;
  revision?: number;
  created_at: string;
  started_at: string;
  finished_at: string;
  exit_code: number | null;
  output: string;
  error: string;
  log_path: string;
  artifact_path: string;
  review_id: string;
  snapshot_id: string;
  snapshot_error: string;
  command: string;
  args: string[];
  cancel_requested: boolean;
  pid: number | null;
  interrupted_reason: string;
  model: string;
  effort?: string;
  timeout?: number;
  token_budget?: number;
  handoff_id: string;
  changes: Array<{
    path: string;
    status: "added" | "modified" | "deleted";
    size: number;
    previous_size: number;
    patch_path: string;
    binary: boolean;
    patch_truncated: boolean;
    additions: number;
    deletions: number;
  }>;
  changes_total: number;
  changes_truncated: boolean;
  changes_error: string;
  queue_position: number;
  max_parallel_runs: number;
  isolation: "direct" | "worktree" | "sandbox";
  network?: { host: string; count: number; allowed: boolean }[];
  worktree_path: string;
  worktree_applied_at: string;
  worktree_applied: number;
  worktree_deleted: number;
  worktree_applied_paths: string[];
  worktree_rejected_paths: string[];
  worktree_pending: number;
  quality: QualityGateReport | null;
  read_only: boolean;
  resumed: boolean;
  resumed_from_session: string;
  resumed_from_run: string;
  workflow_step_id: string;
  role_id: string;
  role_name: string;
  tool_policy: string;
  approval: ToolApproval | null;
  auto_approve: boolean;
  cli_session_id: string;
  usage: Record<string, unknown> | null;
  actions: AgentAction[];
  activity?: ChatActivity[];
};

export type AgentSession = {
  id: string;
  task_id: string;
  task_title: string;
  provider_id: string;
  provider_name: string;
  status: "active" | "completed" | "failed" | "cancelled" | "interrupted";
  created_at: string;
  updated_at: string;
  finished_at: string;
  snapshot_before: string;
  handoff_id: string;
  cli_session_id: string;
  run_ids: string[];
  runs: AiRun[];
};

export type BlenderScene = {
  name: string;
  object_count: number;
  file: string;
};

export type MemoryResult = {
  kind: "task" | "asset" | "chat" | "event" | "decision";
  id: string;
  title: string;
  snippet: string;
  meta: string;
  link: string;
  updated_at: string;
};

export type MemoryTimelineBucket = {
  label: string;
  total: number;
  task: number;
  asset: number;
  chat: number;
  event: number;
  decision: number;
};

export type MemoryTimeline = {
  granularity: "hour" | "day" | "month" | "year";
  buckets: MemoryTimelineBucket[];
  total: number;
  max: number;
};

export type MemoryResponse = {
  query: string;
  total: number;
  timeline: MemoryTimeline;
  groups: {
    tasks: MemoryResult[];
    assets: MemoryResult[];
    chats: MemoryResult[];
    events: MemoryResult[];
    decisions: MemoryResult[];
  };
  counts: {
    tasks: number;
    assets: number;
    chats: number;
    events: number;
    decisions: number;
  };
};

export type SandboxBackend = {
  id: string;
  label: string;
  available: boolean;
  detail: string;
};

export type SandboxStatus = {
  backends: SandboxBackend[];
  default: string;
  fallback: string;
  message: string;
};

export type EngineInfo = {
  engine: Engine;
  name: string;
  installed: boolean;
  executable: string;
  version: string;
  project_detected: boolean;
  project_file: string;
  import_dir: string;
  formats: string[];
  message: string;
  beta: boolean;
};

export type KovaPackage = {
  id: string;
  name: string;
  version: string;
  type: string;
  author: string;
  engines: Engine[];
  permissions: string[];
  tools: string[];
  checks: string[];
  templates: string[];
  ui: string[];
  trust: "official" | "verified" | "community" | "local" | "remote";
  description: string;
  custom?: boolean;
  task_templates?: PackageTaskTemplate[];
  installed_by_default: boolean;
  available: boolean;
  installed: boolean;
  enabled: boolean;
  status: "installed" | "available" | "disabled" | "coming_soon";
  installed_version: string;
  update_available: boolean;
  engine_info?: EngineInfo | null;
};

export type PackageTaskTemplate = {
  id: string;
  label: string;
  title: string;
  type: TaskType;
  engine: Engine;
  goal: string;
  criteria: string[];
};

export type RemotePackage = {
  id: string;
  name: string;
  version: string;
  type: string;
  author: string;
  engines: Engine[];
  permissions: string[];
  tools: string[];
  checks: string[];
  templates: string[];
  ui: string[];
  description: string;
  homepage: string;
  download_url: string;
  sha256: string;
  size: number;
  trust: "remote";
  installed: boolean;
  installed_version: string;
  update_available: boolean;
  status: KovaPackage["status"];
  builtin: boolean;
};

export type PackageMarketplace = {
  index_url: string;
  name: string;
  updated_at: string;
  packages: RemotePackage[];
};

export type RobloxStatus = {
  connected: boolean;
  last_seen_seconds: number | null;
  plugin_version: string;
  protocol?: number;
  pending: number;
  last_error: string;
  token_configured: boolean;
  capabilities?: string[];
  studio_installed?: boolean;
  studio_path?: string;
  plugin_installed?: boolean;
  plugin_path?: string;
  recent_events?: Array<{
    kind: string;
    ok: boolean;
    result: string;
    plugin_version: string;
    at: number;
  }>;
};

export type BlenderStatus = {
  installed: boolean;
  path: string;
  version: string;
  addon_installed: boolean;
  addon_version: string;
  addon_path: string;
  connected: boolean;
  host: string;
  port: number | null;
  scene: BlenderScene | null;
  workspace: string;
  message: string;
};

export type BlenderWorkspace = {
  exists: boolean;
  root: string;
  path: string;
  models: string[];
  scripts: { name: string; script: string; updated_at: string }[];
  checks: string[];
};

export type SkillCategory =
  | "blender"
  | "code"
  | "roblox"
  | "unity"
  | "godot"
  | "unreal"
  | "general";

export type Skill = {
  id: string;
  name: string;
  description: string;
  category: SkillCategory;
  category_label: string;
  group: string;
  group_label: string;
  path: string;
  source: "builtin" | "user" | "pack";
  locked: boolean;
  pack_id?: string;
  scripts: string[];
  files: string[];
  updated_at?: string;
};

export type SkillDetail = Skill & {
  content: string;
};

export type BlenderSkill = Skill;
export type BlenderSkillDetail = SkillDetail;

export type BlenderInspectResult = {
  asset: AssetPassport;
  checks: CheckResult[];
};

export type ImportAssetInput = {
  path: string;
  name?: string;
  engine?: Engine;
  license?: string;
  task_id?: string;
};

export type ProjectStats = {
  assets_total: number;
  assets_review: number;
  assets_accepted: number;
  assets_problems: number;
  tasks_total: number;
  tasks_active: number;
  tasks_review: number;
  tasks_done: number;
};

export type Capsule = {
  id: string;
  task_id: string;
  project_context: string;
  engine: Engine;
  rules: string[];
  done: string[];
  problems: string[];
  files: string[];
  constraints: string[];
  next_step: string[];
  output_format: string;
  forbidden: string[];
  references: string[];
  created_at: string;
};

export type CapsuleResponse = {
  capsule: Capsule;
  text: string;
};

export type ReviewStatus = "pending" | "accepted" | "rework" | "archived";

export type ReviewItem = {
  id: string;
  task_id: string;
  asset_id: string | null;
  status: ReviewStatus;
  summary: string;
  artifact_path: string | null;
  created_at: string;
  updated_at: string;
};

export type ReviewComment = {
  id: string;
  review_id: string;
  asset_id: string | null;
  version_id: string | null;
  x: number;
  y: number;
  timestamp: number | null;
  frame: number | null;
  path: string;
  side: string;
  line: number | null;
  body: string;
  author: string;
  resolved: boolean;
  created_at: string;
  updated_at: string;
};

export type ImportResponseResult = {
  task: Task;
  review: ReviewItem;
  artifact_path: string;
};

export type LedgerEvent = {
  id: string;
  type: string;
  at: string;
  actor: string;
  subject: string;
  data: Record<string, unknown>;
};

export type SnapshotFile = {
  path: string;
  hash: string;
  size: number;
};

export type EngineContract = {
  engine: Engine;
  title: string;
  formats: string[];
  up_axis: string;
  forward_axis: string;
  scale: string;
  pivot: string;
  max_triangles: number | null;
  max_materials: number | null;
  max_textures: number | null;
  required_sockets: string[];
  notes: string;
};

export type ContractReport = {
  contract: EngineContract;
  checks: CheckResult[];
};

export type StyleBible = {
  enabled: boolean;
  name: string;
  description: string;
  palette: string[];
  max_triangles: number | null;
  max_vertices: number | null;
  max_materials: number | null;
  max_textures: number | null;
  max_bones: number | null;
  require_license: boolean;
  naming_pattern: string;
  updated_at: string;
};

export type StyleViolation = {
  asset_id: string;
  asset_name: string;
  checks: CheckResult[];
};

export type NightEntry = {
  task_id: string;
  task_title: string;
  status: string;
  run_id: string;
  review_id: string;
  message: string;
};

export type NightShiftConfig = {
  enabled: boolean;
  start_at: string;
  provider_id: string;
  task_ids: string[];
  max_tasks: number;
  stop_on_error: boolean;
};

export type NightShiftRun = {
  id: string;
  status: string;
  started_at: string | null;
  finished_at: string | null;
  entries: NightEntry[];
  current_index: number;
  error: string;
};

export type NightShiftState = {
  config: NightShiftConfig;
  run: NightShiftRun | null;
  updated_at: string;
};

export type AutopilotConfig = {
  enabled: boolean;
  start_at: string;
  module: string;
  implementer_provider: string;
  implementer_model: string;
  reviewer_provider: string;
  reviewer_model: string;
  planner_provider: string;
  planner_model: string;
  max_rounds: number;
};

export type AutopilotEntry = {
  task_id: string;
  task_title: string;
  status: string;
  rounds: number;
  run_id: string;
  review_id: string;
  message: string;
};

export type AutopilotRun = {
  id: string;
  status: string;
  module: string;
  started_at: string | null;
  finished_at: string | null;
  entries: AutopilotEntry[];
  current_index: number;
  error: string;
};

export type AutopilotState = {
  config: AutopilotConfig;
  run: AutopilotRun | null;
  updated_at: string;
};

export type AutopilotModule = {
  module: string;
  open: number;
  done: number;
  total: number;
};

export type AutopilotModuleTask = {
  id: string;
  title: string;
  status: string;
  depends_on: string[];
  level: number;
};

export type AutopilotModuleGraph = {
  module: string;
  open: number;
  done: number;
  total: number;
  tasks: AutopilotModuleTask[];
};

export type AutopilotPlan = {
  module: string;
  tasks: Task[];
  graph: AutopilotModuleGraph | null;
};

export type DiaryDay = {
  date: string;
  events: number;
  tasks_created: number;
  tasks_done: number;
  assets: number;
  reviews: number;
  snapshots: number;
  highlights: string[];
};

export type DiaryResponse = {
  days: DiaryDay[];
  totals: Record<string, number>;
};

export type SnapshotChange = {
  path: string;
  status: "added" | "modified" | "deleted";
  size: number;
  previous_size: number;
};

export type SnapshotDiff = {
  snapshot_id: string;
  changes: SnapshotChange[];
  total: number;
  truncated: boolean;
};

export type Snapshot = {
  id: string;
  reason: string;
  scope: string;
  created_at: string;
  created_by: string;
  files: SnapshotFile[];
  restore_point: boolean;
  label: string;
};

export type CheckStatus =
  | "pending"
  | "passed"
  | "failed"
  | "warning"
  | "skipped"
  | "error";

export type CheckResult = {
  id: string;
  name: string;
  display_name?: string;
  display_message?: string;
  status: CheckStatus;
  message: string;
  details: Record<string, unknown>;
  created_at: string;
};

export type TeamSpaceKind = "folder" | "git";

export type TeamSpace = {
  id: string;
  kind: TeamSpaceKind;
  name: string;
  location: string;
  branch: string;
  connected_at: string;
  has_token: boolean;
};

export type TeamIdentity = {
  device_id: string;
  member: string;
};

export type TeamStatus = {
  connected: boolean;
  space: TeamSpace | null;
  identity: TeamIdentity;
  project_uid: string;
  head?: string;
  applied?: number;
  base_files?: number;
  last_apply_at?: string;
  can_rollback?: boolean;
};

export type TeamBundle = {
  id: string;
  project_uid: string;
  project: string;
  engine: string;
  author: string;
  device: string;
  message: string;
  created_at: string;
  sha256: string;
  bytes: number;
  files: number;
  base: string;
};

export type TeamFileState = {
  sha256: string;
  size: number;
} | null;

export type TeamChange = {
  path: string;
  status: "added" | "modified" | "deleted";
  conflict: boolean;
  local: TeamFileState;
  remote: TeamFileState;
  size: number;
};

export type TeamPreview = {
  bundle: TeamBundle;
  changes: TeamChange[];
  stats: {
    added: number;
    modified: number;
    deleted: number;
    conflicts: number;
  };
  can_apply: boolean;
  base_bundle: string;
};

export type TeamApplyResult = {
  ok: boolean;
  bundle: TeamBundle;
  written: number;
  deleted: number;
  conflicts: number;
  space: TeamStatus;
};

export type TeamHistoryRow = {
  id: string;
  action: "publish" | "apply" | string;
  at: string;
  author: string;
  message: string;
  files: number;
};

export type TeamHistory = {
  space: TeamStatus;
  history: TeamHistoryRow[];
};

export type WorkflowRecipeStep = {
  title: string;
  prompt: string;
};

export type Workflow = {
  id: string;
  name: string;
  description: string;
  engine: Engine;
  type: TaskType;
  goal: string;
  criteria: string[];
  constraints: string[];
  skills: string[];
  steps: WorkflowRecipeStep[];
  tags: string[];
  builtin: boolean;
  package_id: string;
  created_at: string;
  updated_at: string;
};

export type WorkflowInput = {
  name: string;
  description?: string;
  engine: Engine;
  type: TaskType;
  goal?: string;
  criteria?: string[];
  constraints?: string[];
  skills?: string[];
  steps?: WorkflowRecipeStep[];
  tags?: string[];
};

export type ProjectFileEntry = {
  name: string;
  path: string;
  kind: "file" | "dir";
  size: number;
  modified_at: string;
};

export type ProjectFileTree = {
  path: string;
  parent: string;
  entries: ProjectFileEntry[];
};

export type ProjectFileContent = {
  path: string;
  name: string;
  size: number;
  modified_at: string;
  kind: "markdown" | "text" | "image" | "binary";
  text: string;
};

export type MemoryTaskSummary = {
  id: string;
  title: string;
  status: string;
  module: string;
  agent: string;
  summary: string;
  criteria?: string;
  files: string[];
  at: string;
  parent_task_id: string;
  source_artifact_path: string;
  run_id: string;
  error: string;
};

export type MemoryModule = {
  name: string;
  updated_at: string;
  tasks: Array<{
    id: string;
    title: string;
    status: string;
    summary: string;
    at: string;
  }>;
  files: string[];
  agents: string[];
};

export type ProjectMemory = {
  version: number;
  updated_at: string;
  brief: string;
  modules: Record<string, MemoryModule>;
  tasks: Record<string, MemoryTaskSummary>;
};

export type MemoryImpactItem = {
  id: string;
  title: string;
  status: string;
  module: string;
  reason: string;
};

export type ProjectIndexFile = {
  path: string;
  kind: string;
  ext: string;
  size: number;
  modified_at: string;
};

export type ProjectIndex = {
  updated_at: string;
  total: number;
  counts: Record<string, number>;
  files: ProjectIndexFile[];
};

export type ContextPackFile = ProjectIndexFile & {
  score: number;
  snippet?: string;
};

export type ContextPack = {
  task_id: string;
  module: string;
  terms: string[];
  files: ContextPackFile[];
  estimated_tokens: number;
  total_indexed: number;
};

export type PipelineRecipe = {
  id: string;
  label: string;
  command: string;
};

export type PipelineInfo = {
  id: string;
  label: string;
  engine: string;
  source_roots: string[];
  generated_roots: string[];
  rules: string[];
  recipes: PipelineRecipe[];
  markers: string[];
};

export type QualityArtifact = {
  id: string;
  task_id: string;
  run_id: string;
  path: string;
  kind: string;
  origin: string;
  status: string;
  size: number;
  hash: string;
  exists: boolean;
  created_at: string;
};

export type QualityGate = {
  id: string;
  label: string;
  status: "passed" | "warning" | "failed" | "skipped";
  severity: "error" | "warning" | "info";
  detail: string;
  path: string;
};

export type QualityReport = {
  task_id: string;
  run_id: string;
  evaluated_at: string;
  status: "passed" | "warning" | "failed";
  gates: QualityGate[];
  artifacts: QualityArtifact[];
  counts: {
    passed: number;
    warnings: number;
    failed: number;
    artifacts: number;
  };
};

export type McpToolInfo = {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
};

export type McpServerInfo = {
  id: string;
  name: string;
  command: string;
  args: string[];
  env_keys: string[];
  enabled: boolean;
  timeout: number;
  installed: boolean;
  path: string;
  tools: McpToolInfo[];
  server: Record<string, unknown> | null;
  last_error: string;
  last_checked_at: string;
};
