import {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { ActionIcon, Badge, Button, Loader, Menu, Modal } from "@mantine/core";
import {
  AlertTriangle,
  Bot,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Clipboard,
  ClipboardCopy,
  ClipboardPaste,
  Circle,
  Eye,
  FileMinus2,
  FilePenLine,
  FilePlus2,
  FileText,
  Folder,
  GitBranch,
  Image as ImageIcon,
  ListChecks,
  Loader2,
  MessageSquare,
  MoreHorizontal,
  Pencil,
  Play,
  RotateCcw,
  Send,
  Settings2,
  ShieldCheck,
  Square,
  Star,
  Terminal,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  Workflow,
} from "lucide-react";
import { useConfirm } from "../components/ConfirmProvider";
import { renderMarkdown } from "../lib/markdown";
import { formatRunLog, friendlyRunError } from "./runLog";
import FollowUpModal from "./FollowUpModal";
import CriteriaEditor from "../components/CriteriaEditor";
import { STARTER_CRITERIA } from "../lib/taskCriteria";
import TaskTypeIcon from "./TaskTypeIcon";
import RunFlow from "./RunFlow";
import {
  acceptReview,
  addReviewComment,
  applyTaskDefinition,
  applyWorktreeRun,
  approveAiRun,
  cancelAiRun,
  createSnapshot,
  deleteTask,
  getAgentRolePresets,
  getAgentRouting,
  getGodotSceneDiff,
  getModelCatalog,
  getQualityReport,
  getTaskPipeline,
  importResponse,
  listAiRuns,
  listReview,
  listReviewArchive,
  listReviewComments,
  listSnapshots,
  listTasks,
  mediaUrl,
  prepareCapsule,
  readProjectFile,
  restoreSnapshot,
  reworkReview,
  runQualityGates,
  runEventsUrl,
  listValidationResults,
  runTaskValidation,
  startAiRun,
  syncValidationFromProfile,
  toggleTaskDefinition,
  updateProject,
  updateTask,
} from "../lib/coreClient";
import { formatDate, uiLocale } from "../lib/format";
import { qualityViolationLabel } from "../lib/qualityLabels";
import RunDiffViewer from "../features/review/RunDiffViewer";
import {
  ASSET_TYPE_LABELS,
  ENGINE_LABELS,
  TASK_STATUS_LABELS,
  TASK_TYPE_LABELS,
} from "../lib/labels";
import { getLanguage, t, tp } from "../lib/i18n";
import type {
  AgentRole,
  AiRun,
  AiRunStatus,
  AssetPassport,
  GodotSceneDiff,
  ProjectResponse,
  ProviderInfo,
  ReviewComment,
  ReviewItem,
  Section,
  ModelCatalogGroup,
  PipelineInfo,
  QualityReport,
  Snapshot,
  Task,
  ValidationResult,
} from "../lib/types";

const AssetViewer3D = lazy(() => import("../features/assets/AssetViewer3D"));

function supports3d(path: string) {
  return /\.(glb|gltf|blend|fbx|obj)$/i.test(path);
}

function parseScope(value: string): string[] {
  return Array.from(
    new Set(
      value
        .split(/[\n,]+/)
        .map((item) => item.trim().replace(/\\/g, "/").replace(/^\.?\//, ""))
        .filter(Boolean),
    ),
  );
}

type Props = {
  taskId: string;
  project: ProjectResponse;
  tasks: Task[];
  assets: AssetPassport[];
  providers: ProviderInfo[];
  defaultProvider: string;
  onClose: () => void;
  onChanged: () => void;
  onOpenFile?: (path: string) => void;
  onFollowUpCreated?: (taskId: string) => void;
  onOpenSection: (section: Section) => void;
};

type LoopState = "done" | "active" | "pending" | "failed";

const ACTIVE_RUN_STATUSES: AiRunStatus[] = ["queued", "running", "waiting_approval"];

const RUN_STATUS_LABELS: Record<AiRunStatus, string> = {
  queued: "В очереди",
  running: "Работает",
  waiting_approval: "Ждёт разрешения",
  succeeded: "Готово",
  failed: "Ошибка",
  cancelled: "Отменён",
  interrupted: "Прерван",
};

const STEP_STATUS_LABELS: Record<string, string> = {
  pending: "Ожидает",
  active: "В работе",
  done: "Готово",
  failed: "Ошибка",
  skipped: "Пропущен",
};

const GATE_LABEL_EN: Record<string, string> = {
  "Запуск": "Run",
  "Артефакты": "Artifacts",
  "Файлы": "Files",
  "Код": "Code",
  "Критерии": "Criteria",
  "Пайплайн": "Pipeline",
};

function gateLabel(value: string): string {
  return getLanguage() === "ru" ? value : GATE_LABEL_EN[value] ?? value;
}

const QUALITY_STATUS_LABELS: Record<string, string> = {
  passed: "Проверки пройдены",
  warning: "Есть замечания",
  failed: "Проверки не пройдены",
};

const QUALITY_GATE_LABELS: Record<string, string> = {
  passed: "Пройдено",
  warning: "Замечание",
  failed: "Ошибка",
  skipped: "Пропущено",
};

const REVIEW_STATUS_LABELS: Record<string, string> = {
  pending: "Ждёт",
  accepted: "Принято",
  rework: "На доработке",
  archived: "Архив",
};

function previewVersion(asset: AssetPassport) {
  return (
    asset.versions.find((item) => item.id === asset.current_version_id) ??
    asset.versions[asset.versions.length - 1] ??
    null
  );
}

function assetPreviewUrl(asset: AssetPassport): string {
  const version = previewVersion(asset);
  const preview = version?.preview || asset.preview;
  if (!preview) return "";
  return mediaUrl(`/assets/${asset.id}/preview`, {
    version_id: version?.id,
    v: preview,
  });
}

function assetViewerUrl(asset: AssetPassport): string {
  const version = previewVersion(asset);
  return mediaUrl(`/assets/${asset.id}/viewer`, {
    version_id: version?.id,
    v: version?.file_hash || asset.updated_at,
  });
}

function assetIs3d(asset: AssetPassport): boolean {
  const version = previewVersion(asset);
  return (
    (asset.type === "model" || asset.type === "scene") &&
    supports3d(version?.path || asset.path)
  );
}

function runState(value?: string): LoopState {
  if (!value) return "pending";
  if (["succeeded"].includes(value)) return "done";
  if (["queued", "running", "waiting_approval"].includes(value)) return "active";
  if (["failed", "cancelled", "interrupted"].includes(value)) return "failed";
  return "pending";
}

function LoopIcon({ state }: { state: LoopState }) {
  if (state === "done") return <Check size={11} strokeWidth={2.4} />;
  if (state === "active") return <Loader2 size={11} className="kh-spin" />;
  if (state === "failed") return <AlertTriangle size={11} />;
  return <Circle size={8} />;
}

function QualityGateIcon({ status }: { status: string }) {
  if (status === "passed") return <Check size={11} strokeWidth={2.6} />;
  if (status === "warning") return <AlertTriangle size={11} />;
  if (status === "failed") return <AlertTriangle size={11} />;
  return <Circle size={8} />;
}

function ChangeIcon({ status }: { status: string }) {
  if (status === "added") return <FilePlus2 size={13} />;
  if (status === "deleted") return <FileMinus2 size={13} />;
  return <FilePenLine size={13} />;
}

function formatRunTime(run: AiRun | null): string {
  if (!run) return "";
  const value = run.finished_at || run.started_at || run.created_at;
  return value ? formatDate(value) : "";
}

function formatElapsed(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return minutes ? `${minutes} ${t("мин")} ${seconds} ${t("с")}` : `${seconds} ${t("с")}`;
}

function runUsage(run: AiRun | null): string {
  const value = run?.usage as Record<string, unknown> | null | undefined;
  if (!value) return "";
  const input = Number(value.input_tokens ?? value.input ?? 0);
  const output = Number(value.output_tokens ?? value.output ?? 0);
  const reasoning = Number(value.reasoning_tokens ?? value.reasoning ?? 0);
  const total = Number(value.total_tokens ?? value.total ?? input + output + reasoning);
  if (!Number.isFinite(total) || total <= 0) return "";
  return `${t("токены")} ${Math.round(total).toLocaleString(uiLocale())}`;
}

function mergeRunRows(current: AiRun[], incoming: AiRun[]): AiRun[] {
  const previous = new Map(current.map((run) => [run.id, run]));
  const rows = incoming.map((next) => {
    const before = previous.get(next.id);
    if (!before) return next;
    // Polling and SSE can race. The runner increments revision on every
    // update, so an older snapshot can never roll the canvas back.
    if ((before.revision ?? 0) > (next.revision ?? 0)) return before;
    if (
      (before.revision ?? 0) === (next.revision ?? 0) &&
      before.status === next.status &&
      before.output.length > next.output.length
    ) {
      return { ...next, output: before.output };
    }
    return next;
  });
  const known = new Set(incoming.map((run) => run.id));
  // A poll can briefly return an empty list. Do not drop an active run we
  // already see; SSE keeps it current until the poll catches up.
  for (const run of current) {
    if (!known.has(run.id) && ACTIVE_RUN_STATUSES.includes(run.status)) {
      rows.push(run);
    }
  }
  rows.sort((left, right) =>
    (right.created_at || "").localeCompare(left.created_at || ""),
  );
  return rows;
}

export default function TaskCanvas({
  taskId,
  project,
  tasks,
  assets,
  providers,
  defaultProvider,
  onClose,
  onChanged,
  onOpenFile,
  onFollowUpCreated,
  onOpenSection,
}: Props) {
  const confirm = useConfirm();
  const [task, setTask] = useState<Task | null>(
    () => tasks.find((item) => item.id === taskId) ?? null,
  );
  const [runs, setRuns] = useState<AiRun[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState<
    "" | "start" | "cancel" | "snapshot" | "approval" | "restore"
  >("");
  const [manualSnapshot, setManualSnapshot] = useState("");
  const [live, setLive] = useState(false);
  const [review, setReview] = useState<ReviewItem | null>(null);
  const [reviewComments, setReviewComments] = useState<ReviewComment[]>([]);
  const [reviewCommentText, setReviewCommentText] = useState("");
  const [reviewBusy, setReviewBusy] = useState<"" | "accept" | "rework" | "comment">("");
  const [reviewError, setReviewError] = useState("");
  const [runView, setRunView] = useState<"flow" | "log">("flow");
  const [criterionBusy, setCriterionBusy] = useState("");
  const [flowExpanded, setFlowExpanded] = useState(false);
  const [logOpen, setLogOpen] = useState(false);
  const [capsuleOpen, setCapsuleOpen] = useState(false);
  const [criteriaOpen, setCriteriaOpen] = useState(false);
  const [criteriaDraft, setCriteriaDraft] = useState<string[]>([]);
  const [criteriaSaving, setCriteriaSaving] = useState(false);
  const [boundariesOpen, setBoundariesOpen] = useState(false);
  const [allowedDraft, setAllowedDraft] = useState("");
  const [forbiddenDraft, setForbiddenDraft] = useState("");
  const [boundariesSaving, setBoundariesSaving] = useState(false);
  const [definitionBusy, setDefinitionBusy] = useState("");
  const [validationBusy, setValidationBusy] = useState("");
  const [validationResults, setValidationResults] = useState<ValidationResult[]>([]);
  const [sceneDiff, setSceneDiff] = useState<GodotSceneDiff | null>(null);
  const [sceneDiffOpen, setSceneDiffOpen] = useState(false);
  const [sceneDiffBusy, setSceneDiffBusy] = useState("");
  const [capsuleText, setCapsuleText] = useState("");
  const [capsuleBusy, setCapsuleBusy] = useState(false);
  const [capsuleCopied, setCapsuleCopied] = useState(false);
  const [responseText, setResponseText] = useState("");
  const [responseBusy, setResponseBusy] = useState(false);
  const [followUpOpen, setFollowUpOpen] = useState(false);
  const [showRunDetails, setShowRunDetails] = useState(false);
  const [pipelineOpen, setPipelineOpen] = useState(false);
  const [pipeline, setPipeline] = useState<PipelineInfo | null>(null);
  const [quality, setQuality] = useState<QualityReport | null>(null);
  const [qualityBusy, setQualityBusy] = useState(false);
  const [qualityOpen, setQualityOpen] = useState(false);
  const [definitionOpen, setDefinitionOpen] = useState(false);
  const [runProviderId, setRunProviderId] = useState("");
  const [runModel, setRunModel] = useState("");
  const [runRoleId, setRunRoleId] = useState("");
  const [roles, setRoles] = useState<AgentRole[]>([]);
  const [runEffort, setRunEffort] = useState("auto");
  const [runTimeout, setRunTimeout] = useState(0);
  const [runTokenBudget, setRunTokenBudget] = useState(0);
  const [modelCatalog, setModelCatalog] = useState<ModelCatalogGroup[]>([]);
  const [clock, setClock] = useState(() => Date.now());
  const [snapshots, setSnapshots] = useState<Snapshot[]>([]);
  const [selectedAssetId, setSelectedAssetId] = useState("");
  const [previewMode, setPreviewMode] = useState<"asset" | "code" | "doc">("asset");
  const [diffIndex, setDiffIndex] = useState<number | null>(null);
  const [diffToken, setDiffToken] = useState(0);
  const [docText, setDocText] = useState("");
  const [docLoading, setDocLoading] = useState(false);
  const [asset3dMode, setAsset3dMode] = useState(false);
  const [selectedChanges, setSelectedChanges] = useState<Set<string>>(new Set());
  const [worktreeBusy, setWorktreeBusy] = useState<"" | "apply" | "discard">("");
  const selectionKey = useRef("");
  const taskAssets = useMemo(
    () =>
      assets
        .filter(
          (asset) => asset.task_id === taskId || asset.task_ids.includes(taskId),
        )
        .sort((left, right) => right.updated_at.localeCompare(left.updated_at)),
    [assets, taskId],
  );
  const selectedAsset =
    taskAssets.find((asset) => asset.id === selectedAssetId) ?? taskAssets[0] ?? null;
  const selectedVersion = selectedAsset ? previewVersion(selectedAsset) : null;
  const polling = useRef(false);
  const outputRef = useRef<HTMLPreElement | null>(null);

  const load = useCallback(
    async (showError = false) => {
      if (polling.current) return;
      polling.current = true;
      try {
        const [taskRows, runRows] = await Promise.all([listTasks(), listAiRuns(taskId)]);
        setTask(taskRows.find((item) => item.id === taskId) ?? null);
        setRuns((current) => mergeRunRows(current, runRows));
        if (showError) setError("");
      } catch (err) {
        if (showError) {
          setError(err instanceof Error ? err.message : t("Не удалось загрузить задачу"));
        }
      } finally {
        polling.current = false;
        setLoading(false);
      }
    },
    [taskId],
  );

  useEffect(() => {
    setLoading(true);
    void load(true);
    const timer = window.setInterval(() => void load(false), 4000);
    return () => window.clearInterval(timer);
  }, [load]);

  const loadReview = useCallback(async () => {
    try {
      const [pending, archive] = await Promise.all([listReview(), listReviewArchive()]);
      const item =
        [...pending, ...archive]
          .filter((row) => row.task_id === taskId)
          .sort((left, right) => right.updated_at.localeCompare(left.updated_at))[0] ??
        null;
      setReview(item);
      if (item) {
        setReviewComments(await listReviewComments(item.id));
      } else {
        setReviewComments([]);
      }
    } catch {
      // keep the current review state
    }
  }, [taskId]);

  const loadSnapshots = useCallback(async () => {
    try {
      const rows = await listSnapshots();
      setSnapshots(
        [...rows].sort((left, right) =>
          right.created_at.localeCompare(left.created_at),
        ),
      );
    } catch {
      // keep the current snapshot list
    }
  }, []);

  useEffect(() => {
    void loadReview();
    const timer = window.setInterval(() => void loadReview(), 5000);
    return () => window.clearInterval(timer);
  }, [loadReview]);

  useEffect(() => {
    void loadSnapshots();
  }, [loadSnapshots]);

  const loadQuality = useCallback(
    async (refresh = false) => {
      try {
        setQuality(await getQualityReport(taskId, refresh));
      } catch {
        // quality is auxiliary: keep the last report
      }
    },
    [taskId],
  );

  useEffect(() => {
    void loadQuality(false);
  }, [loadQuality]);

  const refreshQuality = async () => {
    if (qualityBusy) return;
    setQualityBusy(true);
    try {
      setQuality(await runQualityGates(taskId));
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось выполнить проверки"));
    } finally {
      setQualityBusy(false);
    }
  };

  useEffect(() => {
    if (selectedAssetId && taskAssets.some((asset) => asset.id === selectedAssetId)) {
      return;
    }
    setSelectedAssetId(taskAssets[0]?.id ?? "");
  }, [selectedAssetId, taskAssets]);

  useEffect(() => {
    if (!selectedAsset) {
      setAsset3dMode(false);
      return;
    }
    setAsset3dMode(assetIs3d(selectedAsset) && !assetPreviewUrl(selectedAsset));
  }, [selectedAsset?.id]);

  useEffect(() => {
    if (!outputRef.current) return;
    outputRef.current.scrollTop = outputRef.current.scrollHeight;
  }, [runs[0]?.output, runs[0]?.status]);

  const activeRun = runs.find((run) => ACTIVE_RUN_STATUSES.includes(run.status)) ?? null;
  const run = activeRun ?? runs[0] ?? null;
  const running = run?.status === "running" || run?.status === "queued";
  const elapsed =
    running && run?.started_at
      ? formatElapsed(clock - new Date(run.started_at).getTime())
      : "";

  useEffect(() => {
    if (!run || running) return;
    void loadQuality(true);
  }, [run?.id, run?.status, running, loadQuality]);

  useEffect(() => {
    if (!running) return;
    setClock(Date.now());
    const timer = window.setInterval(() => setClock(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [running]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(""), 6500);
    return () => window.clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    setShowRunDetails(Boolean(running));
  }, [run?.id, running]);

  useEffect(() => {
    if (!run || !ACTIVE_RUN_STATUSES.includes(run.status)) {
      setLive(false);
      return;
    }
    let alive = true;
    let source: EventSource | null = null;
    setLive(false);
    void runEventsUrl(run.id).then((url) => {
      if (!alive) return;
      source = new EventSource(url);
      source.onopen = () => {
        if (alive) setLive(true);
      };
      source.onerror = () => {
        if (alive) setLive(false);
      };
      source.onmessage = (event) => {
        try {
          const payload = JSON.parse(event.data) as { type?: string; run?: AiRun };
          if (payload.type !== "run" || !payload.run) return;
          const next = payload.run;
          setRuns((current) =>
            current.map((item) => (item.id === next.id ? next : item)),
          );
          if (!ACTIVE_RUN_STATUSES.includes(next.status)) {
            source?.close();
            setLive(false);
            void load(false);
            void loadReview();
            void loadSnapshots();
            onChanged();
          }
        } catch {
          // ignore malformed events
        }
      };
    });
    return () => {
      alive = false;
      source?.close();
      setLive(false);
    };
    // The run id is the stream identity; status changes reconnect only when needed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run?.id, run?.status, load]);
  const formattedLog = useMemo(() => formatRunLog(run?.output ?? ""), [run?.output]);
  const outputTail = useMemo(() => {
    if (!formattedLog) return "";
    return formattedLog.split(/\r?\n/).slice(-80).join("\n");
  }, [formattedLog]);
  const displayError = run ? friendlyRunError(run.error, run.output) : "";

  const changes = run?.changes ?? [];
  const docChange =
    [...changes]
      .reverse()
      .find((change) => /\.(md|markdown)$/i.test(change.path)) ?? null;
  const docPath =
    docChange?.path ||
    (task?.type === "document" || task?.type === "design" ? "docs/GDD.md" : "");
  const sourcePath =
    docPath ||
    changes[0]?.path ||
    task?.artifacts[task.artifacts.length - 1]?.path ||
    "";
  const taskSnapshot =
    snapshots.find((item) => task && item.reason.includes(task.id)) ?? null;
  const latestSnapshotId =
    manualSnapshot || run?.snapshot_id || taskSnapshot?.id || "";
  const latestSnapshot =
    snapshots.find((item) => item.id === latestSnapshotId) ?? null;
  const appliedPaths = new Set(run?.worktree_applied_paths ?? []);
  const rejectedPaths = new Set(run?.worktree_rejected_paths ?? []);
  const qualityFiles = new Map(
    (run?.quality?.files ?? []).map((file) => [file.path, file]),
  );
  const qualityGates = (quality?.gates ?? []).filter(
    (gate) => gate.status !== "skipped",
  );
  const qualityProblems = qualityGates.filter(
    (gate) => gate.status === "failed" || gate.status === "warning",
  );
  const qualityPassed = qualityGates.filter(
    (gate) => gate.status === "passed",
  ).length;
  const visibleQualityGates = qualityOpen ? qualityGates : qualityProblems;
  const pendingChanges = changes.filter(
    (change) => !appliedPaths.has(change.path) && !rejectedPaths.has(change.path),
  );
  const selectedPending = pendingChanges.filter((change) =>
    selectedChanges.has(change.path),
  );
  const isolatedRun = Boolean(run && run.isolation !== "direct");
  const validationStatus = (commandId: string): ValidationResult | null => {
    for (let index = validationResults.length - 1; index >= 0; index -= 1) {
      if (validationResults[index].command_id === commandId) {
        return validationResults[index];
      }
    }
    return null;
  };
  const selectionKeyValue = run
    ? `${run.id}:${(run.worktree_applied_paths ?? []).length}:${
        (run.worktree_rejected_paths ?? []).length
      }:${run.quality?.generated_at ?? ""}`
    : "";

  useEffect(() => {
    if (!run) {
      selectionKey.current = "";
      setSelectedChanges(new Set());
      return;
    }
    if (selectionKey.current === selectionKeyValue) return;
    selectionKey.current = selectionKeyValue;
    const applied = new Set(run.worktree_applied_paths ?? []);
    const rejected = new Set(run.worktree_rejected_paths ?? []);
    const quality = new Map(
      (run.quality?.files ?? []).map((file) => [file.path, file]),
    );
    const next = new Set<string>();
    for (const change of run.changes) {
      if (applied.has(change.path) || rejected.has(change.path)) continue;
      if (quality.get(change.path)?.severity === "blocked") continue;
      next.add(change.path);
    }
    setSelectedChanges(next);
  }, [run, selectionKeyValue]);

  const toggleChangeSelection = (path: string) => {
    setSelectedChanges((current) => {
      const next = new Set(current);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  };

  const applyChanges = async (
    mode: "apply" | "discard" | "all",
    explicitPaths?: string[],
  ) => {
    if (!run || worktreeBusy) return;
    const paths =
      explicitPaths ??
      pendingChanges
        .filter((change) => selectedChanges.has(change.path))
        .map((change) => change.path);
    const count =
      mode === "all" ? pendingChanges.length : paths.length;
    if (!count) return;
    const allowed = await confirm({
      title:
        mode === "discard"
          ? t("Выбросить выбранные файлы?")
          : mode === "all"
            ? t("Применить все файлы?")
            : t("Применить выбранные файлы?"),
      message:
        mode === "discard"
          ? t("Эти файлы не попадут в проект. Остальные останутся в worktree.")
          : t("Kova создаст снапшот и перенесёт {count} файлов в проект.", { count }),
      details:
        mode === "discard"
          ? [t("Действие нельзя отменить после закрытия worktree.")]
          : [
              t("Файлы не из выбора останутся в worktree."),
              t("Конфликты блокируют перенос до разрешения."),
            ],
      confirmLabel:
        mode === "discard" ? t("Выбросить") : t("Применить"),
      danger: mode === "discard",
    });
    if (!allowed) return;
    setWorktreeBusy(mode === "discard" ? "discard" : "apply");
    setError("");
    setNotice("");
    try {
      const next = await applyWorktreeRun(
        run.id,
        mode === "all"
          ? undefined
          : mode === "discard"
            ? { rejected: paths, reject_only: true }
            : { paths },
      );
      setRuns((current) =>
        current.map((item) => (item.id === next.id ? next : item)),
      );
      setNotice(
        mode === "discard"
          ? t("Выбранные файлы выброшены.")
          : t("Файлы применены: {count}.", { count: next.worktree_applied }),
      );
      onChanged();
      await load();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t("Не удалось применить worktree"),
      );
    } finally {
      setWorktreeBusy("");
    }
  };

  useEffect(() => {
    setDiffIndex(null);
    setDiffToken(0);
  }, [run?.id]);

  useEffect(() => {
    if (!docPath) {
      setDocText("");
      return;
    }
    let alive = true;
    setDocLoading(true);
    void readProjectFile(docPath)
      .then((file) => {
        if (alive) setDocText(file.text);
      })
      .catch(() => {
        if (alive) setDocText("");
      })
      .finally(() => {
        if (alive) setDocLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [docPath, run?.id]);

  useEffect(() => {
    if (docPath && (task?.type === "document" || task?.type === "design")) {
      setPreviewMode("doc");
    } else if (!selectedAsset && changes.length > 0) {
      setPreviewMode("code");
    } else if (selectedAsset) {
      setPreviewMode("asset");
    }
  }, [selectedAsset?.id, changes.length > 0, docPath, task?.type]);

  const planDone = Boolean(
    task && (task.goal.trim() || task.workflow.length || task.criteria.length),
  );
  const workState: LoopState = activeRun
    ? "active"
    : run?.status === "succeeded" || task?.status === "review" || task?.status === "done"
      ? "done"
      : run
        ? runState(run.status)
        : "pending";
  const checkState: LoopState =
    task?.status === "checking"
      ? "active"
      : task?.status === "review" || task?.status === "done"
        ? "done"
        : run?.status === "succeeded"
          ? "active"
          : "pending";
  const reviewState: LoopState =
    task?.status === "review"
      ? "active"
      : task?.status === "done"
        ? "done"
        : "pending";
  const snapshotState: LoopState = latestSnapshotId ? "done" : "pending";

  const loop: { label: string; state: LoopState }[] = [
    { label: t("План"), state: planDone ? "done" : "pending" },
    { label: t("Работа"), state: workState },
    { label: t("Проверка"), state: checkState },
    { label: "Review", state: reviewState },
    { label: "Snapshot", state: snapshotState },
  ];

  const availableProviders = useMemo(
    () =>
      providers.filter(
        (provider) =>
          provider.installed &&
          provider.enabled &&
          (!project.project.local_only ||
            (provider.kind === "api" && provider.local_api)),
      ),
    [providers, project.project.local_only],
  );
  const provider =
    availableProviders.find((item) => item.id === runProviderId) ??
    availableProviders.find((item) => item.id === defaultProvider) ??
    availableProviders[0] ??
    null;
  const providerIsRemote = provider
    ? provider.kind === "api"
      ? !provider.local_api
      : true
    : false;

  useEffect(() => {
    if (!task) return;
    const chosen =
      availableProviders.find((item) => item.id === task.run_provider) ??
      availableProviders.find((item) => item.id === defaultProvider) ??
      availableProviders[0] ??
      null;
    if (!chosen) return;
    const hasProfile = Boolean(task.run_provider);
    setRunProviderId(chosen.id);
    setRunModel(
      (hasProfile ? task.run_model : "") ||
        chosen.default_model ||
        chosen.models[0] ||
        "",
    );
    setRunEffort(
      (hasProfile ? task.run_effort : "") ||
        chosen.default_effort ||
        "auto",
    );
    setRunTimeout(hasProfile ? Number(task.run_timeout || 0) : 0);
    setRunTokenBudget(hasProfile ? Number(task.run_token_budget || 0) : 0);
  }, [task?.id, availableProviders, defaultProvider]);

  useEffect(() => {
    let alive = true;
    Promise.all([
      getAgentRolePresets().catch(() => [] as AgentRole[]),
      getAgentRouting().catch(() => ({ rules: [], roles: [] })),
    ])
      .then(([presets, routing]) => {
        if (!alive) return;
        const custom = routing.roles.filter(
          (role) => !presets.some((preset) => preset.id === role.id),
        );
        setRoles([...presets, ...custom]);
      })
      .catch(() => {
        if (alive) setRoles([]);
      });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (!task) return;
    let alive = true;
    void listValidationResults(task.id)
      .then((rows) => {
        if (alive) setValidationResults(rows);
      })
      .catch(() => {
        if (alive) setValidationResults([]);
      });
    return () => {
      alive = false;
    };
  }, [task?.id]);

  useEffect(() => {
    if (!task) return;
    setRunRoleId(task.role_id || "");
    // The role belongs to the task, not to the polling response.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [task?.id]);

  useEffect(() => {
    if (!runProviderId) {
      setModelCatalog([]);
      return;
    }
    let alive = true;
    void getModelCatalog(runProviderId)
      .then((groups) => {
        if (alive) setModelCatalog(groups);
      })
      .catch(() => {
        if (alive) setModelCatalog([]);
      });
    return () => {
      alive = false;
    };
  }, [runProviderId]);

  useEffect(() => {
    if (!task) return;
    let alive = true;
    void getTaskPipeline(task.id)
      .then((info) => {
        if (alive) setPipeline(info);
      })
      .catch(() => {
        if (alive) setPipeline(null);
      });
    return () => {
      alive = false;
    };
  }, [task?.id]);

  const effortOptions = useMemo(() => {
    const model = modelCatalog
      .flatMap((group) => group.models)
      .find((item) => item.id === runModel);
    const values = model?.efforts?.length
      ? model.efforts
      : runProviderId === "codex"
        ? ["low", "medium", "high", "xhigh"]
        : runProviderId === "claude"
          ? ["low", "medium", "high", "xhigh", "max"]
          : [];
    return ["auto", ...values];
  }, [modelCatalog, runModel, runProviderId]);

  const persistProfile = (next: {
    run_provider: string;
    run_model: string;
    run_effort: string;
    run_timeout: number;
    run_token_budget: number;
  }) => {
    if (!task) return;
    setTask((current) => (current ? { ...current, ...next } : current));
    void updateTask(task.id, next).catch((err) => {
      setError(err instanceof Error ? err.message : t("Не удалось сохранить профиль запуска"));
    });
  };

  const changeProvider = (id: string) => {
    const next = availableProviders.find((item) => item.id === id);
    if (!next) return;
    const model = next.default_model || next.models[0] || "";
    const effort = next.default_effort || "auto";
    setRunProviderId(id);
    setRunModel(model);
    setRunEffort(effort);
    persistProfile({
      run_provider: id,
      run_model: model,
      run_effort: effort,
      run_timeout: runTimeout,
      run_token_budget: runTokenBudget,
    });
  };

  const changeModel = (model: string) => {
    const found = modelCatalog
      .flatMap((group) => group.models)
      .find((item) => item.id === model);
    const values = found?.efforts?.length ? found.efforts : [];
    const effort =
      runEffort === "auto" || values.includes(runEffort) ? runEffort : "auto";
    setRunModel(model);
    setRunEffort(effort);
    persistProfile({
      run_provider: runProviderId,
      run_model: model,
      run_effort: effort,
      run_timeout: runTimeout,
      run_token_budget: runTokenBudget,
    });
  };

  const changeRole = (roleId: string) => {
    setRunRoleId(roleId);
    if (!task) return;
    setTask((current) => (current ? { ...current, role_id: roleId } : current));
    void updateTask(task.id, { role_id: roleId }).catch((err) => {
      setError(err instanceof Error ? err.message : t("Не удалось сохранить роль"));
    });
  };

  const changeEffort = (effort: string) => {
    setRunEffort(effort);
    persistProfile({
      run_provider: runProviderId,
      run_model: runModel,
      run_effort: effort,
      run_timeout: runTimeout,
      run_token_budget: runTokenBudget,
    });
  };

  const changeTimeout = (minutes: number) => {
    const seconds = Math.max(0, Math.min(24 * 60, Math.round(minutes))) * 60;
    setRunTimeout(seconds);
    persistProfile({
      run_provider: runProviderId,
      run_model: runModel,
      run_effort: runEffort,
      run_timeout: seconds,
      run_token_budget: runTokenBudget,
    });
  };

  const changeTokenBudget = (tokens: number) => {
    const value = Math.max(0, Math.round(tokens));
    setRunTokenBudget(value);
    persistProfile({
      run_provider: runProviderId,
      run_model: runModel,
      run_effort: runEffort,
      run_timeout: runTimeout,
      run_token_budget: value,
    });
  };

  const start = async () => {
    if (!task || busy) return;
    if (!provider) {
      setError(t("Нет доступных провайдеров. Настрой CLI или API в разделе «Агенты»."));
      return;
    }
    if (providerIsRemote && !project.project.remote_consents.includes(provider.id)) {
      const allowed = await confirm({
        title: t("Запустить Kova у внешнего провайдера?"),
        message: t("{name} получит текст задачи, критерии и файлы проекта, которые прочитает агент.", { name: provider.name }),
        details: [
          t("Согласие запоминается для проекта и провайдера."),
          t("Локальные файлы останутся в проекте."),
        ],
        confirmLabel: t("Разрешить и запустить"),
      });
      if (!allowed) return;
      try {
        await updateProject({
          remote_consents: Array.from(
            new Set([...project.project.remote_consents, provider.id]),
          ),
        });
        onChanged();
      } catch (err) {
        setError(err instanceof Error ? err.message : t("Не удалось сохранить согласие"));
        return;
      }
    }
    setBusy("start");
    setError("");
    setNotice("");
    try {
      const model = runModel || provider.default_model || provider.models[0] || "";
      const created = await startAiRun({
        task_id: task.id,
        provider: provider.id,
        model: model || undefined,
        effort: runEffort,
        timeout: runTimeout || undefined,
        token_budget: runTokenBudget || undefined,
        role_id: runRoleId || undefined,
        snapshot: true,
      });
      setRuns((current) => [created, ...current]);
      setNotice(t("Запуск создан."));
      onChanged();
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось запустить агента"));
    } finally {
      setBusy("");
    }
  };

  const cancel = async () => {
    if (!run || busy) return;
    const allowed = await confirm({
      title: t("Остановить запуск?"),
      message: t("Агент {name} будет остановлен. Уже сделанные изменения останутся в проекте.", { name: run.provider_name || "" }),
      confirmLabel: t("Остановить"),
      danger: true,
    });
    if (!allowed) return;
    setBusy("cancel");
    setError("");
    try {
      const next = await cancelAiRun(run.id);
      setRuns((current) => current.map((item) => (item.id === next.id ? next : item)));
      setNotice(t("Запуск остановлен."));
      onChanged();
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось остановить запуск"));
    } finally {
      setBusy("");
    }
  };

  const snapshot = async () => {
    if (!task || busy) return;
    setBusy("snapshot");
    setError("");
    setNotice("");
    try {
      const created = await createSnapshot(`Task Canvas: ${task.title} · ${task.id}`);
      setManualSnapshot(created.id);
      setSnapshots((current) => [created, ...current]);
      setNotice(t("Снапшот {id}… создан.", { id: created.id.slice(0, 14) }));
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось создать снапшот"));
    } finally {
      setBusy("");
    }
  };

  const openCapsule = async () => {
    if (!task || capsuleBusy) return;
    setCapsuleOpen(true);
    setCapsuleCopied(false);
    if (capsuleText) return;
    setCapsuleBusy(true);
    setError("");
    try {
      const result = await prepareCapsule(task.id);
      setCapsuleText(result.text);
      try {
        await navigator.clipboard.writeText(result.text);
        setCapsuleCopied(true);
      } catch {
        setCapsuleCopied(false);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось собрать капсулу"));
    } finally {
      setCapsuleBusy(false);
    }
  };

  const copyCapsule = async () => {
    if (!capsuleText) return;
    try {
      await navigator.clipboard.writeText(capsuleText);
      setCapsuleCopied(true);
      setNotice(t("Капсула скопирована. Вставь её во внешний AI."));
    } catch {
      setCapsuleCopied(false);
      setError(t("Не удалось скопировать капсулу"));
    }
  };

  const submitResponse = async () => {
    if (!task || !responseText.trim() || responseBusy) return;
    setResponseBusy(true);
    setError("");
    try {
      const result = await importResponse(task.id, responseText.trim());
      setTask(result.task);
      setResponseText("");
      setCapsuleOpen(false);
      setCapsuleText("");
      setNotice(
        result.review
          ? t("Ответ импортирован. Результат добавлен в Review.")
          : t("Ответ импортирован в задачу."),
      );
      await load(false);
      await loadReview();
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось импортировать ответ"));
    } finally {
      setResponseBusy(false);
    }
  };

  const toggleCriterion = async (criterionId: string) => {
    if (!task || criterionBusy) return;
    setCriterionBusy(criterionId);
    setError("");
    try {
      const current = new Set(
        task.criteria.filter((criterion) => criterion.done).map((criterion) => criterion.id),
      );
      if (current.has(criterionId)) {
        current.delete(criterionId);
      } else {
        current.add(criterionId);
      }
      const updated = await updateTask(task.id, { criteria_done: Array.from(current) });
      setTask(updated);
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось обновить критерий"));
    } finally {
      setCriterionBusy("");
    }
  };

  const toggleDefinition = async (itemId: string, done: boolean) => {
    if (!task || definitionBusy) return;
    setDefinitionBusy(itemId);
    setError("");
    try {
      const updated = await toggleTaskDefinition(task.id, itemId, done);
      setTask(updated);
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось обновить Definition of Done"));
    } finally {
      setDefinitionBusy("");
    }
  };

  const resetDefinition = async () => {
    if (!task || definitionBusy) return;
    setDefinitionBusy("apply");
    setError("");
    try {
      const updated = await applyTaskDefinition(task.id);
      setTask(updated);
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось применить Definition of Done"));
    } finally {
      setDefinitionBusy("");
    }
  };

  const syncValidation = async () => {
    if (!task || validationBusy) return;
    setValidationBusy("sync");
    setError("");
    try {
      const updated = await syncValidationFromProfile(task.id);
      setTask(updated);
      setNotice(t("Проверки из профиля добавлены."));
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось добавить проверки"));
    } finally {
      setValidationBusy("");
    }
  };

  const runValidation = async () => {
    if (!task || validationBusy || !task.validation.length) return;
    setValidationBusy("run");
    setError("");
    setNotice("");
    try {
      const rows = await runTaskValidation(task.id);
      setValidationResults(rows);
      setNotice(
        rows.every((row) => row.status === "passed")
          ? t("Все проверки пройдены.")
          : t("Есть непройденные проверки."),
      );
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось запустить проверки"));
    } finally {
      setValidationBusy("");
    }
  };

  const openSceneDiff = async (path: string) => {
    if (!run || sceneDiffBusy) return;
    setSceneDiffBusy(path);
    setError("");
    try {
      setSceneDiff(await getGodotSceneDiff(run.id, path));
      setSceneDiffOpen(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось сравнить сцены"));
    } finally {
      setSceneDiffBusy("");
    }
  };

  const openBoundaries = () => {
    if (!task) return;
    setAllowedDraft((task.allowed_paths ?? []).join("\n"));
    setForbiddenDraft((task.forbidden_paths ?? []).join("\n"));
    setBoundariesOpen(true);
  };

  const saveBoundaries = async () => {
    if (!task || boundariesSaving) return;
    setBoundariesSaving(true);
    setError("");
    try {
      const updated = await updateTask(task.id, {
        allowed_paths: parseScope(allowedDraft),
        forbidden_paths: parseScope(forbiddenDraft),
      });
      setTask(updated);
      setBoundariesOpen(false);
      setNotice(t("Границы задачи сохранены."));
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось сохранить границы"));
    } finally {
      setBoundariesSaving(false);
    }
  };

  const accept = async (force = false) => {
    if (!review || reviewBusy) return;
    setReviewBusy("accept");
    setError("");
    setReviewError("");
    try {
      const next = await acceptReview(review.id, force);
      setReview(next);
      setNotice(
        force
          ? t("Review принят с обходом quality gates.")
          : t("Review принят. Петля закрыта."),
      );
      onChanged();
      await load();
      await loadReview();
      await loadQuality(true);
    } catch (err) {
      setReviewError(err instanceof Error ? err.message : t("Не удалось принять Review"));
      await loadQuality(true);
    } finally {
      setReviewBusy("");
    }
  };

  const rework = async () => {
    if (!review || reviewBusy) return;
    setReviewBusy("rework");
    setError("");
    try {
      const next = await reworkReview(review.id);
      setReview(next);
      setNotice(t("Задача отправлена на доработку."));
      onChanged();
      await load();
      await loadReview();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось отправить на доработку"));
    } finally {
      setReviewBusy("");
    }
  };

  const sendReviewComment = async () => {
    if (!review || reviewBusy || !reviewCommentText.trim()) return;
    setReviewBusy("comment");
    setError("");
    try {
      const comment = await addReviewComment(review.id, {
        body: reviewCommentText.trim(),
      });
      setReviewComments((current) => [...current, comment]);
      setReviewCommentText("");
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось добавить комментарий"));
    } finally {
      setReviewBusy("");
    }
  };

  const restore = async () => {
    if (!task || !latestSnapshotId || busy) return;
    const allowed = await confirm({
      title: t("Откатить проект?"),
      message: t("Файлы проекта вернутся к снапшоту {id}… Действие нельзя отменить.", { id: latestSnapshotId.slice(0, 14) }),
      details: [t("История задач и Review не удаляется."), t("Текущие незакоммиченные файлы будут заменены.")],
      confirmLabel: t("Откатить"),
      danger: true,
    });
    if (!allowed) return;
    setBusy("restore");
    setError("");
    setNotice("");
    try {
      await restoreSnapshot(latestSnapshotId);
      await updateTask(task.id, { status: "ready" });
      setNotice(t("Проект откатан. Задача возвращена в работу."));
      onChanged();
      await load();
      await loadReview();
      await loadSnapshots();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось откатить проект"));
    } finally {
      setBusy("");
    }
  };

  const removeTask = async () => {
    if (!task) return;
    const allowed = await confirm({
      title: t("Удалить «{title}»?", { title: task.title }),
      message: t("Задача переместится в корзину. Ассеты и файлы останутся в проекте."),
      details: [t("Восстановить задачу можно в разделе «Задачи» → «Корзина».")],
      confirmLabel: t("Удалить"),
      danger: true,
    });
    if (!allowed) return;
    try {
      await deleteTask(task.id);
      onChanged();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось удалить задачу"));
    }
  };

  const decideApproval = async (decision: "allow" | "deny") => {
    if (!run || busy) return;
    setBusy("approval");
    setError("");
    try {
      const next = await approveAiRun(run.id, decision);
      setRuns((current) => current.map((item) => (item.id === next.id ? next : item)));
      setNotice(decision === "allow" ? t("Действие разрешено.") : t("Действие отклонено."));
      onChanged();
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось сохранить решение"));
    } finally {
      setBusy("");
    }
  };

  if (loading && !task) {
    return (
      <div className="kh-canvas-loading">
        <Loader color="kova" size="sm" />
        <span>{t("Загружаю задачу…")}</span>
      </div>
    );
  }

  if (!task) {
    return (
      <div className="kh-canvas-missing">
        <AlertTriangle size={22} />
        <b>{t("Задача не найдена")}</b>
        <span>{t("Возможно, она была удалена или перенесена.")}</span>
        <Button variant="default" onClick={onClose}>
          
          {t("Назад")}
        </Button>
      </div>
    );
  }

  const canStart = task.status !== "archived" && task.status !== "done";
  const plainTask = task.type === "design" || task.type === "document";
  const parentTask = task.parent_task_id
    ? tasks.find((item) => item.id === task.parent_task_id) ?? null
    : null;
  const agentName = task.assigned_agent || run?.provider_name || "";
  const criteriaDone = task.criteria.filter((criterion) => criterion.done).length;
  const definitionDone = task.definition.filter((item) => item.done).length;
  const definitionPercent = task.definition.length
    ? Math.round((definitionDone / task.definition.length) * 100)
    : 0;
  return (
    <section className="kh-canvas">
      <header className="kh-canvas-head">
        <div className="kh-canvas-heading">
          <span className="kh-eyebrow">
            <ShieldCheck size={13} />
            {t("ЗАДАЧА")}
          </span>
          <h1>{task.title}</h1>
          <p className="kh-canvas-goal">{task.goal || t("Цель не задана.")}</p>
          <div className="kh-canvas-meta">
            <Badge color={task.status === "done" ? "teal" : "kova"} variant="light">
              {t(TASK_STATUS_LABELS[task.status])}
            </Badge>
            <span className="kh-canvas-type">
              <TaskTypeIcon type={task.type} size={12} />
              {t(TASK_TYPE_LABELS[task.type])}
            </span>
            {task.module ? (
              <span className="kh-canvas-module">
                <Folder size={11} />
                {t(task.module)}
              </span>
            ) : null}
            {agentName ? (
              <span className="kh-canvas-module">
                <Bot size={11} />
                {agentName}
              </span>
            ) : null}
            {plainTask ? null : <span>{t(ENGINE_LABELS[task.engine])}</span>}
            {parentTask ? (
              <span className="kh-canvas-parent" title={parentTask.title}>
                <GitBranch size={11} />
                {parentTask.title}
              </span>
            ) : null}
            {pipeline ? (
              <button
                type="button"
                className="kh-canvas-pipeline"
                onClick={() => setPipelineOpen(true)}
                title={t("Пайплайн задачи")}
              >
                <Workflow size={11} />
                {pipeline.label}
              </button>
            ) : null}
            <span className="kh-canvas-id">{task.id}</span>
          </div>
        </div>
        <div className="kh-canvas-actions">
          {activeRun ? (
            <Button
              color="red"
              variant="light"
              size="xs"
              leftSection={<Square size={14} />}
              loading={busy === "cancel"}
              onClick={() => void cancel()}
            >
              {t("Остановить")}
            </Button>
          ) : canStart && runs.length > 0 ? (
            <Button
              color="kova"
              size="xs"
              leftSection={<Play size={14} />}
              loading={busy === "start"}
              disabled={!provider}
              onClick={() => void start()}
            >
              {t("Запустить снова")}
            </Button>
          ) : null}
          <Button
            variant="default"
            size="xs"
            leftSection={<ClipboardPaste size={14} />}
            onClick={() => void openCapsule()}
          >
            {t("Капсула")}
          </Button>
          <Button
            variant="default"
            size="xs"
            leftSection={<Camera size={14} />}
            loading={busy === "snapshot"}
            onClick={() => void snapshot()}
          >
            {t("Снапшот")}
          </Button>
          <Button
            variant="default"
            size="xs"
            leftSection={<Star size={14} />}
            onClick={() => onOpenSection("Review")}
          >
            Review
          </Button>
          <Menu position="bottom-end" width={220}>
            <Menu.Target>
              <ActionIcon
                variant="subtle"
                color="gray"
                className="kh-canvas-more"
                aria-label={t("Действия с задачей")}
              >
                <MoreHorizontal size={17} />
              </ActionIcon>
            </Menu.Target>
            <Menu.Dropdown className="kh-menu">
              <Menu.Item
                color="red"
                leftSection={<Trash2 size={14} />}
                onClick={() => void removeTask()}
              >
                {t("Удалить задачу")}
              </Menu.Item>
            </Menu.Dropdown>
          </Menu>
        </div>
      </header>

      {error ? (
        <div className="kh-canvas-error">
          <AlertTriangle size={14} />
          <span>{error}</span>
          <button type="button" onClick={() => setError("")} aria-label={t("Закрыть")}>
            ×
          </button>
        </div>
      ) : null}
      {notice ? <div className="kh-canvas-notice">{notice}</div> : null}

      {task.status === "done" && !activeRun && latestSnapshotId ? (
        <div className="kh-canvas-closed">
          <span className="kh-closed-icon">
            <CheckCircle2 size={18} />
          </span>
          <div className="kh-closed-copy">
            <b>{t("Петля закрыта")}</b>
            <p>
              {review?.status === "accepted"
                ? t("Review принят, результат зафиксирован.")
                : t("Задача завершена, результат зафиксирован.")}
            </p>
          </div>
          <div className="kh-closed-chips">
            {changes.length || run?.changes_total ? (
              <span>{run?.changes_total || changes.length}  {t("файлов")}</span>
            ) : null}
            <span>
              {review
                ? `Review: ${t(REVIEW_STATUS_LABELS[review.status] ?? review.status)}`
                : t("Review не создавался")}
            </span>
            <span>{latestSnapshotId ? t("Snapshot есть") : t("Без снапшота")}</span>
          </div>
        </div>
      ) : null}

      <div className="kh-canvas-loop" aria-label={t("Петля задачи")}>
        {loop.map((item, index) => (
          <div className="kh-loop-part" key={item.label}>
            <div className={`kh-loop-step is-${item.state}`}>
              <span className="kh-loop-dot">
                <LoopIcon state={item.state} />
              </span>
              <span>{item.label}</span>
            </div>
            {index < loop.length - 1 ? (
              <ChevronRight size={12} className="kh-loop-arrow" />
            ) : null}
          </div>
        ))}
      </div>

      <div className="kh-canvas-grid">
        <div className={`kh-canvas-main${running ? " is-running" : ""}`}>
          <section className="kh-canvas-card kh-canvas-run">
            <div className="kh-canvas-card-head">
              <h2>
                <Terminal size={15} />
                {t("Живой запуск")}
              </h2>
              <div className="kh-run-head-actions">
                {run ? (
                  <span className={`kh-run-status is-${run.status}`}>
                    {run.status === "running" || run.status === "queued" ? (
                      <Loader2 size={11} className="kh-spin" />
                    ) : (
                      <span className="kh-run-dot" />
                    )}
                    {t(RUN_STATUS_LABELS[run.status])}
                  </span>
                ) : null}
                {activeRun ? (
                  <button
                    type="button"
                    className="kh-run-stop"
                    disabled={busy === "cancel"}
                    onClick={() => void cancel()}
                  >
                    {t("Остановить")}
                  </button>
                ) : null}
              </div>
            </div>

            {canStart && !activeRun && task.status !== "review" ? (
              <div className="kh-run-profile">
                <div className="kh-run-profile-head">
                  <span>{t("Профиль запуска")}</span>
                  <small>{t("Сохраняется в задаче")}</small>
                </div>
                <label>
                  <span>{t("Агент")}</span>
                  <select
                    value={runProviderId}
                    onChange={(event) => changeProvider(event.currentTarget.value)}
                  >
                    {availableProviders.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  <span>{t("Роль")}</span>
                  <select
                    value={runRoleId}
                    onChange={(event) => changeRole(event.currentTarget.value)}
                    title={t("Роль добавляет инструкции к промпту агента.")}
                  >
                    <option value="">{t("Без роли")}</option>
                    {roles.map((role) => (
                      <option key={role.id} value={role.id}>
                        {role.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  <span>{t("Модель")}</span>
                  <select
                    value={runModel}
                    onChange={(event) => changeModel(event.currentTarget.value)}
                  >
                    {(provider?.models ?? []).map((item) => (
                      <option key={item} value={item}>
                        {item.split("/").pop()}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  <span>Effort</span>
                  <select
                    value={runEffort}
                    onChange={(event) => changeEffort(event.currentTarget.value)}
                  >
                    {effortOptions.map((item) => (
                      <option key={item} value={item}>
                        {item === "auto" ? "Auto" : item}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  <span>{t("Лимит, мин")}</span>
                  <input
                    type="number"
                    min={0}
                    max={24 * 60}
                    value={runTimeout ? Math.round(runTimeout / 60) : 0}
                    title={t("0 — использовать timeout провайдера")}
                    onChange={(event) => changeTimeout(Number(event.currentTarget.value || 0))}
                  />
                </label>
                <label>
                  <span>{t("Токены")}</span>
                  <input
                    type="number"
                    min={0}
                    step={1000}
                    value={runTokenBudget || 0}
                    title={t("0 — без лимита; счётчик из событий провайдера")}
                    onChange={(event) => changeTokenBudget(Number(event.currentTarget.value || 0))}
                  />
                </label>
              </div>
            ) : null}

            {!run ? (
              <div className="kh-canvas-empty">
                <Play size={18} />
                <b>{t("Запусков ещё не было")}</b>
                <span>
                  {t("Запусти Kova — здесь появятся live-вывод, действия и изменённые файлы.")}
                </span>
                {canStart ? (
                  <Button
                    color="kova"
                    size="xs"
                    leftSection={<Play size={14} />}
                    disabled={!provider}
                    onClick={() => void start()}
                  >
                    {t("Запустить")}
                  </Button>
                ) : null}
                {!provider ? (
                  <small>{t("Нет доступных провайдеров. Настрой их в разделе «Агенты».")}</small>
                ) : null}
              </div>
            ) : (
              <>
                <div className="kh-run-meta">
                  <span>{run.provider_name || run.provider_id}</span>
                  {run.role_name ? <span>{run.role_name}</span> : null}
                  {run.model ? <span>{run.model.split("/").pop()}</span> : null}
                  {run.isolation ? <span>{run.isolation}</span> : null}
                  {formatRunTime(run) ? <span>{formatRunTime(run)}</span> : null}
                  {elapsed ? <span className="kh-run-elapsed">{t("идёт")} {elapsed}</span> : null}
                  {runUsage(run) ? <span>{runUsage(run)}</span> : null}
                  {run.status === "queued" && run.queue_position > 0 ? (
                    <span>{t("очередь")} #{run.queue_position}</span>
                  ) : null}
                  <span className={`kh-run-live${live ? " is-live" : ""}`}>
                    {live ? "live" : t("обновление 4 с")}
                  </span>
                </div>

                {run.error ? (
                  <div className="kh-canvas-error is-inline">
                    <AlertTriangle size={13} />
                    <span>{displayError}</span>
                  </div>
                ) : null}
                {run.status === "failed" || run.status === "cancelled" || run.status === "interrupted" ? (
                  <div className="kh-run-recovery">
                    <div>
                      <b>{t("Запуск не завершился")}</b>
                      <span>
                        {displayError}  {t("Проверь лог, модель и доступ провайдера, затем попробуй снова.")}
                      </span>
                    </div>
                    <div className="kh-run-recovery-actions">
                      <Button
                        variant="default"
                        size="xs"
                        leftSection={<FileText size={13} />}
                        onClick={() => setLogOpen(true)}
                      >
                        {t("Открыть лог")}
                      </Button>
                      <Button
                        variant="default"
                        size="xs"
                        leftSection={<Settings2 size={13} />}
                        onClick={() => onOpenSection("Агенты")}
                      >
                        {t("Сменить модель")}
                      </Button>
                    </div>
                  </div>
                ) : null}

                {run.status === "waiting_approval" && run.approval ? (
                  <div className="kh-canvas-approval">
                    <div>
                      <b>{t("Требуется разрешение")}</b>
                      <small>{run.approval.tool}</small>
                    </div>
                    <code>
                      {run.approval.args.command ||
                        run.approval.args.path ||
                        run.approval.args.preview ||
                        t("Действие агента")}
                    </code>
                    <div className="kh-canvas-approval-actions">
                      <Button
                        variant="default"
                        size="xs"
                        disabled={busy === "approval"}
                        onClick={() => void decideApproval("deny")}
                      >
                        {t("Отклонить")}
                      </Button>
                      <Button
                        color="kova"
                        size="xs"
                        loading={busy === "approval"}
                        onClick={() => void decideApproval("allow")}
                      >
                        {t("Разрешить")}
                      </Button>
                    </div>
                  </div>
                ) : null}

                {showRunDetails || running ? (
                  <div className="kh-run-details">
                <div className="kh-run-tabs">
                  <button
                    type="button"
                    className={runView === "flow" ? "is-active" : ""}
                    onClick={() => setRunView("flow")}
                  >
                    {t("Схема работы")}
                  </button>
                  <button
                    type="button"
                    className={runView === "log" ? "is-active" : ""}
                    onClick={() => setRunView("log")}
                  >
                    {t("Текст")}
                  </button>
                  <span>
                    {(run.activity?.length ?? 0) > 0
                      ? `${run.activity?.length} ${t("шагов")}`
                      : running
                        ? t("первый шаг…")
                        : ""}
                  </span>
                  <button
                    type="button"
                    className="kh-run-expand"
                    onClick={() => {
                      if (runView === "log") setLogOpen(true);
                      else setFlowExpanded(true);
                    }}
                  >
                    {t("Развернуть")}
                  </button>
                  {!running ? (
                    <button
                      type="button"
                      className="kh-run-collapse"
                      onClick={() => setShowRunDetails(false)}
                    >
                      {t("Скрыть шаги")}
                    </button>
                  ) : null}
                </div>
                {runView === "flow" ? (
                  <RunFlow run={run} running={running} />
                ) : (
                  <pre ref={outputRef} className="kh-canvas-output">
                    {outputTail ||
                      (running ? t("Kova работает…") : t("Вывод запуска пока пуст."))}
                  </pre>
                )}

                <div className="kh-run-files">
                  <div className="kh-run-files-head">
                    <b>{t("Изменённые файлы")}</b>
                    <span>
                      {run.changes_total ||
                        run.changes.length ||
                        0}{" "}
                      {tp(
                        run.changes_total || run.changes.length || 0,
                        ["файл", "файла", "файлов"],
                        "file",
                        "files",
                      )}
                    </span>
                  </div>
                  {run.quality && run.changes.length > 0 ? (
                    <div
                      className={`kh-run-quality-gate is-${run.quality.status}`}
                    >
                      <div className="kh-quality-head">
                        <ShieldCheck size={13} />
                        <b>{t("Quality Gate")}</b>
                        <span className="kh-quality-status">
                          {run.quality.status === "ok"
                            ? t("Чисто")
                            : run.quality.status === "blocked"
                              ? t("Есть блокеры")
                              : t("Есть замечания")}
                        </span>
                      </div>
                      <div className="kh-quality-stats">
                        <span>
                          {t("Мусор")}: {run.quality.summary.junk}
                        </span>
                        <span>
                          {t("Дубликаты")}: {run.quality.summary.duplicates}
                        </span>
                        <span>
                          {t("Границы")}: {run.quality.summary.boundaries}
                        </span>
                        <span>
                          {t("Бюджет")}: {run.quality.budget.files}/
                          {run.quality.budget.max_files} ·{" "}
                          {run.quality.budget.lines}/
                          {run.quality.budget.max_lines}
                        </span>
                      </div>
                      {run.quality.summary.blocked > 0 ? (
                        <small className="kh-quality-warning">
                          {t(
                            "Заблокированные файлы не выбираются автоматически. Проверь их перед применением.",
                          )}
                        </small>
                      ) : null}
                    </div>
                  ) : null}
                  {run.changes.length === 0 ? (
                    <small className="kh-run-no-files">
                      {running
                        ? t("Файлы появятся после завершения запуска.")
                        : t("Изменений нет.")}
                    </small>
                  ) : (
                    run.changes.slice(0, 40).map((change, index) => {
                      const file = qualityFiles.get(change.path);
                      const isApplied = appliedPaths.has(change.path);
                      const isRejected = rejectedPaths.has(change.path);
                      const selectable =
                        isolatedRun &&
                        !run.worktree_applied_at &&
                        !isApplied &&
                        !isRejected &&
                        !running;
                      const selected = selectedChanges.has(change.path);
                      const severity = file?.severity ?? "ok";
                      return (
                        <div
                          className={`kh-change is-${severity}${
                            isApplied ? " is-applied" : ""
                          }${isRejected ? " is-rejected" : ""}`}
                          key={change.path}
                        >
                          {selectable ? (
                            <button
                              type="button"
                              className={`kh-change-check${
                                selected ? " is-on" : ""
                              }`}
                              aria-pressed={selected}
                              aria-label={
                                selected
                                  ? t("Убрать файл из выбора")
                                  : t("Выбрать файл")
                              }
                              onClick={() => toggleChangeSelection(change.path)}
                            >
                              {selected ? <Check size={11} /> : null}
                            </button>
                          ) : isApplied ? (
                            <CheckCircle2 size={12} className="kh-change-state" />
                          ) : isRejected ? (
                            <ThumbsDown size={12} className="kh-change-state" />
                          ) : (
                            <ChangeIcon status={change.status} />
                          )}
                          <button
                            type="button"
                            className="kh-change-path"
                            title={change.path}
                            onClick={() => {
                              setPreviewMode("code");
                              setDiffIndex(index);
                              setDiffToken((value) => value + 1);
                            }}
                          >
                            {change.path}
                          </button>
                          {/\.tscn$/i.test(change.path) && run.snapshot_id ? (
                            <button
                              type="button"
                              className="kh-change-scene"
                              disabled={Boolean(sceneDiffBusy)}
                              title={t("Сравнить дерево сцены")}
                              onClick={() => void openSceneDiff(change.path)}
                            >
                              {sceneDiffBusy === change.path ? (
                                <Loader2 size={11} className="kh-spin" />
                              ) : (
                                <Workflow size={11} />
                              )}
                              {t("Сцена")}
                            </button>
                          ) : null}
                          {file && file.violations.length > 0 ? (
                            <span
                              className="kh-change-flag"
                              title={file.violations
                                .map((item) => t(qualityViolationLabel(item.kind)))
                                .join("\n")}
                            >
                              {t(qualityViolationLabel(file.violations[0].kind))}
                            </span>
                          ) : null}
                          {isApplied ? (
                            <span className="kh-change-state-label">
                              {t("применён")}
                            </span>
                          ) : isRejected ? (
                            <span className="kh-change-state-label">
                              {t("выброшен")}
                            </span>
                          ) : null}
                          <span className="kh-change-add">
                            +{change.additions}
                          </span>
                          <span className="kh-change-del">
                            −{change.deletions}
                          </span>
                        </div>
                      );
                    })
                  )}
                  {run.changes_total > 40 ? (
                    <small className="kh-run-no-files">
                      {t("И ещё")} {run.changes_total - 40} — {t("полный список в Задачах.")}
                    </small>
                  ) : null}
                  {isolatedRun && !run.worktree_applied_at && pendingChanges.length > 0 ? (
                    <div className="kh-worktree-actions">
                      <Button
                        color="kova"
                        size="xs"
                        loading={worktreeBusy === "apply"}
                        disabled={!selectedPending.length || Boolean(worktreeBusy)}
                        onClick={() => void applyChanges("apply")}
                      >
                        {t("Применить выбранные")} ({selectedPending.length})
                      </Button>
                      <Button
                        variant="default"
                        size="xs"
                        loading={worktreeBusy === "discard"}
                        disabled={!selectedPending.length || Boolean(worktreeBusy)}
                        onClick={() => void applyChanges("discard")}
                      >
                        {t("Выбросить выбранные")}
                      </Button>
                      <Button
                        variant="subtle"
                        size="xs"
                        disabled={Boolean(worktreeBusy)}
                        onClick={() => void applyChanges("all")}
                      >
                        {t("Применить всё")}
                      </Button>
                      <small>
                        {t("Останется в worktree: {count}", {
                          count: pendingChanges.length,
                        })}
                      </small>
                    </div>
                  ) : null}
                  {!isolatedRun && run.changes.length > 0 && !running ? (
                    <small className="kh-run-no-files">
                      {t(
                        "Direct-режим: файлы уже в проекте, выборочная приёмка недоступна.",
                      )}
                    </small>
                  ) : null}
                </div>
                  </div>
                ) : (
                  <div className="kh-run-summary">
                    <span>
                      {run.status === "succeeded"
                        ? t("Запуск завершён")
                        : t("Запуск не завершился")}
                    </span>
                    <small>
                      {run.changes_total || run.changes.length || 0}{" "}
                      {tp(
                        run.changes_total || run.changes.length || 0,
                        ["файл", "файла", "файлов"],
                        "file",
                        "files",
                      )}{" "}
                      · {formatRunTime(run)}
                    </small>
                    <button type="button" onClick={() => setShowRunDetails(true)}>
                      {t("Показать шаги")}
                    </button>
                  </div>
                )}
              </>
            )}
          </section>

          <section className="kh-canvas-card kh-canvas-preview">
            <div className="kh-canvas-card-head">
              <h2>
                <Eye size={15} />
                {t("Результат")}
              </h2>
              <div className="kh-preview-actions">
                {selectedAsset || docPath || changes.length > 0 ? (
                  <div className="kh-preview-tabs">
                    {selectedAsset ? (
                      <button
                        type="button"
                        className={previewMode === "asset" ? "is-active" : ""}
                        onClick={() => setPreviewMode("asset")}
                      >
                        {t("Ассет")}
                      </button>
                    ) : null}
                    {docPath ? (
                      <button
                        type="button"
                        className={previewMode === "doc" ? "is-active" : ""}
                        onClick={() => setPreviewMode("doc")}
                      >
                        {t("Документ")}
                      </button>
                    ) : null}
                    {changes.length > 0 ? (
                      <button
                        type="button"
                        className={previewMode === "code" ? "is-active" : ""}
                        onClick={() => setPreviewMode("code")}
                      >
                        {t("Код")}
                      </button>
                    ) : null}
                  </div>
                ) : null}
                {task.status === "review" || task.status === "done" ? (
                  <Button
                    variant="default"
                    size="xs"
                    leftSection={<GitBranch size={13} />}
                    onClick={() => setFollowUpOpen(true)}
                  >
                    {t("Следующая задача")}
                  </Button>
                ) : null}
                {taskAssets.length > 1 ? (
                  <select
                    className="kh-preview-select"
                    value={selectedAsset?.id ?? ""}
                    onChange={(event) => setSelectedAssetId(event.target.value)}
                    aria-label={t("Ассет")}
                  >
                    {taskAssets.map((asset) => (
                      <option value={asset.id} key={asset.id}>
                        {asset.name}
                      </option>
                    ))}
                  </select>
                ) : null}
              </div>
            </div>

            {previewMode === "asset" && selectedAsset ? (
              <>
                <div className="kh-preview-meta">
                  <b>{selectedAsset.name}</b>
                  <span>
                    {t(ASSET_TYPE_LABELS[selectedAsset.type] ?? selectedAsset.type)}
                  </span>
                  {selectedVersion ? <span>{selectedVersion.label}</span> : null}
                  {assetIs3d(selectedAsset) && assetPreviewUrl(selectedAsset) ? (
                    <button
                      type="button"
                      className={`kh-preview-view-toggle${asset3dMode ? " is-active" : ""}`}
                      onClick={() => setAsset3dMode((value) => !value)}
                    >
                      {asset3dMode ? t("Рендер") : "3D"}
                    </button>
                  ) : null}
                </div>
                {asset3dMode && assetIs3d(selectedAsset) ? (
                  <div className="kh-preview-3d">
                    <Suspense
                      fallback={
                        <div className="kh-preview-empty">
                          <Loader2 size={16} className="kh-spin" />
                          
                          {t("Загрузка 3D…")}
                        </div>
                      }
                    >
                      <AssetViewer3D url={assetViewerUrl(selectedAsset)} />
                    </Suspense>
                  </div>
                ) : assetPreviewUrl(selectedAsset) ? (
                  <img
                    className="kh-canvas-preview-image"
                    src={assetPreviewUrl(selectedAsset)}
                    alt={selectedAsset.name}
                  />
                ) : (
                  <div className="kh-preview-empty">
                    <ImageIcon size={18} />
                    
                    {t("Превью ещё нет.")}
                  </div>
                )}
              </>
            ) : previewMode === "doc" && docPath ? (
              <div className="kh-canvas-doc">
                <div className="kh-canvas-doc-head">
                  <span>{docPath}</span>
                  {onOpenFile ? (
                    <button type="button" onClick={() => onOpenFile(docPath)}>
                      
                      {t("Открыть в файлах →")}
                    </button>
                  ) : null}
                </div>
                {docLoading ? (
                  <div className="kh-preview-empty">
                    <Loader2 size={16} className="kh-spin" />
                    
                    {t("Читаю документ…")}
                  </div>
                ) : docText ? (
                  <div
                    className="kh-file-markdown"
                    dangerouslySetInnerHTML={{ __html: renderMarkdown(docText) }}
                  />
                ) : (
                  <div className="kh-preview-empty">
                    <FileText size={18} />
                    
                    {t("Документ пока недоступен.")}
                  </div>
                )}
              </div>
            ) : previewMode === "code" && run && changes.length > 0 ? (
              <RunDiffViewer
                runId={run.id}
                changes={changes}
                initialIndex={diffIndex ?? 0}
                initialToken={diffToken}
                reviewId={review?.id || run.review_id || ""}
                canReview={isolatedRun && !run.worktree_applied_at && !running}
                appliedPaths={[...appliedPaths]}
                rejectedPaths={[...rejectedPaths]}
                onApplyChange={(path) => void applyChanges("apply", [path])}
                onDiscardChange={(path) => void applyChanges("discard", [path])}
                onCommentsChanged={() => void loadReview()}
                reviewBusy={Boolean(worktreeBusy)}
              />
            ) : (
              <div className="kh-canvas-empty">
                <Eye size={18} />
                <b>{running ? t("Kova работает") : t("Результата пока нет")}</b>
                <span>
                  {running
                    ? t("Превью и изменённые файлы появятся после завершения запуска.")
                    : t("Превью ассета или дифф появятся после запуска.")}
                </span>
              </div>
            )}
          </section>

          {quality &&
          (quality.artifacts.length > 0 ||
            task.status === "review" ||
            task.status === "done" ||
            quality.status === "failed") ? (
            <section className="kh-canvas-card kh-canvas-quality">
              <div className="kh-canvas-card-head">
                <h2>
                  <ShieldCheck size={15} />
                  {t("Качество")}
                </h2>
                <button
                  type="button"
                  className="kh-quality-refresh"
                  onClick={() => void refreshQuality()}
                  title={t("Проверить снова")}
                >
                  {qualityBusy ? (
                    <Loader2 size={13} className="kh-spin" />
                  ) : (
                    <RotateCcw size={13} />
                  )}
                </button>
              </div>
              <div className={`kh-quality-summary is-${quality.status}`}>
                <span className="kh-quality-summary-icon">
                  <QualityGateIcon status={quality.status} />
                </span>
                <div>
                  <b>{t(QUALITY_STATUS_LABELS[quality.status] ?? quality.status)}</b>
                  <small>
                    {qualityPassed}/{qualityGates.length} ·{" "}
                    {quality.artifacts.length}{" "}
                    {tp(
                      quality.artifacts.length,
                      ["файл", "файла", "файлов"],
                      "file",
                      "files",
                    )}
                  </small>
                </div>
                <button
                  type="button"
                  className="kh-quality-toggle"
                  aria-expanded={qualityOpen}
                  onClick={() => setQualityOpen((value) => !value)}
                >
                  {qualityOpen ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                  {qualityOpen ? t("Скрыть детали") : t("Показать детали")}
                </button>
              </div>
              {visibleQualityGates.length ? (
                <div className="kh-quality-gates">
                  {visibleQualityGates.map((gate) => (
                    <div
                      className={`kh-quality-gate is-${gate.status}`}
                      key={gate.id}
                      title={t(QUALITY_GATE_LABELS[gate.status] ?? gate.status)}
                    >
                      <span className="kh-quality-gate-icon">
                        <QualityGateIcon status={gate.status} />
                      </span>
                      <div>
                        <b>{gateLabel(gate.label)}</b>
                        {gate.detail && (qualityOpen || gate.status !== "passed") ? (
                          <span>{gate.detail}</span>
                        ) : null}
                      </div>
                    </div>
                  ))}
                </div>
              ) : null}
              {qualityOpen && quality.artifacts.length ? (
                <div className="kh-quality-files">
                  {quality.artifacts.slice(0, 8).map((artifact) => {
                    const openable =
                      Boolean(onOpenFile) && !artifact.path.startsWith(".hub/");
                    return (
                      <button
                        type="button"
                        key={artifact.id}
                        disabled={!openable || !artifact.exists}
                        onClick={() => onOpenFile?.(artifact.path)}
                        title={artifact.path}
                      >
                        <FileText size={12} />
                        <span>{artifact.path.split(/[\/]/).pop() || artifact.path}</span>
                        <small>
                          {artifact.exists
                            ? `${Math.max(1, Math.round(artifact.size / 1024))} ${t("КБ")}`
                            : t("нет файла")}
                        </small>
                      </button>
                    );
                  })}
                  {quality.artifacts.length > 8 ? (
                    <span className="kh-quality-files-more">
                      +{quality.artifacts.length - 8}
                    </span>
                  ) : null}
                </div>
              ) : null}
            </section>
          ) : null}

          <section className="kh-canvas-card kh-canvas-plan">
            <div className="kh-canvas-card-head">
              <h2>
                <ListChecks size={15} />
                
                {t("План задачи")}
              </h2>
              <span className="kh-canvas-count">{task.workflow.length}</span>
            </div>
            {task.workflow.length === 0 ? (
              <div className="kh-canvas-empty is-compact">
                <span>{t("Шаги не заданы — Kova будет работать по цели и критериям.")}</span>
              </div>
            ) : (
              <div className="kh-step-list">
                {task.workflow.map((step) => (
                  <div className={`kh-step is-${step.status}`} key={step.id}>
                    <span className="kh-step-dot">
                      {step.status === "done" ? (
                        <Check size={11} />
                      ) : step.status === "failed" ? (
                        <AlertTriangle size={11} />
                      ) : step.status === "active" ? (
                        <Loader2 size={11} className="kh-spin" />
                      ) : (
                        <Circle size={8} />
                      )}
                    </span>
                    <span className="kh-step-copy">
                      <b>{step.title}</b>
                      {step.prompt ? <small>{step.prompt}</small> : null}
                    </span>
                    <span className="kh-step-status">
                      {t(STEP_STATUS_LABELS[step.status] ?? step.status)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        <aside className="kh-canvas-side">
          <section className="kh-canvas-card">
            <div className="kh-canvas-card-head">
              <h2>
                <CheckCircle2 size={15} />
                {t("Критерии")}
              </h2>
              <span className="kh-canvas-count">
                {criteriaDone}/{task.criteria.length}
              </span>
              {task.status === "draft" || task.status === "ready" ? (
                <button
                  type="button"
                  className="icon-btn kh-criteria-edit"
                  title={t("Редактировать критерии")}
                  onClick={() => {
                    setCriteriaDraft(task.criteria.map((criterion) => criterion.text));
                    setCriteriaOpen(true);
                  }}
                >
                  <Pencil size={13} />
                </button>
              ) : null}
            </div>
            {task.criteria.length === 0 ? (
              <small className="kh-canvas-muted">{t("Критерии не заданы.")}</small>
            ) : (
              <div className="kh-criteria">
                {task.criteria.map((criterion) => (
                  <button
                    type="button"
                    className={`kh-criterion${criterion.done ? " is-done" : ""}`}
                    key={criterion.id}
                    aria-pressed={criterion.done}
                    disabled={criterionBusy === criterion.id}
                    onClick={() => void toggleCriterion(criterion.id)}
                  >
                    {criterion.done ? (
                      <CheckCircle2 size={14} />
                    ) : (
                      <Circle size={14} />
                    )}
                    <span>{criterion.text}</span>
                  </button>
                ))}
              </div>
            )}
            {task.criteria.length > 0 ? (
              <small className="kh-criteria-hint">
                
                {t("Отмечай критерии по мере проверки. При принятии Review закроются все.")}
              </small>
            ) : null}
          </section>

          <section className="kh-canvas-card kh-canvas-definition">
            <div className="kh-canvas-card-head">
              <h2>
                <CheckCircle2 size={15} />
                Definition of Done
              </h2>
              <span className="kh-canvas-count">
                {definitionDone}/{task.definition.length}
              </span>
              {task.definition.length ? (
                <button
                  type="button"
                  className="kh-section-toggle"
                  aria-expanded={definitionOpen}
                  title={definitionOpen ? t("Скрыть детали") : t("Показать детали")}
                  onClick={() => setDefinitionOpen((value) => !value)}
                >
                  {definitionOpen ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                </button>
              ) : null}
            </div>
            {task.definition.length === 0 ? (
              <button
                type="button"
                className="btn btn-secondary btn-small"
                disabled={Boolean(definitionBusy)}
                onClick={() => void resetDefinition()}
              >
                {t("Применить шаблон")}
              </button>
            ) : (
              <>
                <div className="kh-dod-progress" aria-hidden="true">
                  <span style={{ width: `${definitionPercent}%` }} />
                </div>
                {definitionOpen ? (
                  <>
                    <div className="kh-criteria">
                      {task.definition.map((item) => (
                        <button
                          type="button"
                          className={`kh-criterion${item.done ? " is-done" : ""}`}
                          key={item.id}
                          aria-pressed={item.done}
                          disabled={definitionBusy === item.id}
                          onClick={() => void toggleDefinition(item.id, !item.done)}
                        >
                          {item.done ? (
                            <CheckCircle2 size={14} />
                          ) : (
                            <Circle size={14} />
                          )}
                          <span>{item.text}</span>
                        </button>
                      ))}
                    </div>
                    <small className="kh-criteria-hint">
                      {t("Review не примет задачу, пока пункты не закрыты. Обход доступен вручную.")}
                    </small>
                  </>
                ) : null}
              </>
            )}
          </section>

          <section className="kh-canvas-card kh-canvas-validation">
            <div className="kh-canvas-card-head">
              <h2>
                <ListChecks size={15} />
                {t("Проверки")}
              </h2>
              <span className="kh-canvas-count">{task.validation.length}</span>
            </div>
            {task.validation.length === 0 ? (
              <div className="kh-validation-empty">
                <span className="kh-canvas-muted">{t("Проверки не заданы.")}</span>
                <Button
                  variant="default"
                  size="xs"
                  loading={validationBusy === "sync"}
                  disabled={Boolean(validationBusy)}
                  onClick={() => void syncValidation()}
                >
                  {t("Из профиля")}
                </Button>
              </div>
            ) : (
              <>
                <div className="kh-validation-list">
                  {task.validation.map((command) => {
                    const result = validationStatus(command.id);
                    return (
                      <div className="kh-validation-row" key={command.id}>
                        <span
                          className={`kh-validation-dot is-${
                            result?.status ?? "pending"
                          }`}
                        />
                        <b>{command.label}</b>
                        <code>{command.command}</code>
                        {result ? (
                          <span className={`kh-validation-status is-${result.status}`}>
                            {result.status === "passed"
                              ? t("пройдено")
                              : result.status === "failed"
                                ? t("ошибка")
                                : result.status}
                          </span>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
                <div className="kh-worktree-actions">
                  <Button
                    variant="default"
                    size="xs"
                    loading={validationBusy === "sync"}
                    disabled={Boolean(validationBusy)}
                    onClick={() => void syncValidation()}
                  >
                    {t("Из профиля")}
                  </Button>
                  <Button
                    color="kova"
                    size="xs"
                    loading={validationBusy === "run"}
                    disabled={Boolean(validationBusy)}
                    onClick={() => void runValidation()}
                  >
                    {t("Запустить проверки")}
                  </Button>
                </div>
                <small className="kh-criteria-hint">
                  {t("Команды из профиля проекта. Результаты сохраняются в задаче.")}
                </small>
              </>
            )}
          </section>

          <section className="kh-canvas-card kh-canvas-boundaries">
            <div className="kh-canvas-card-head">
              <h2>
                <ShieldCheck size={15} />
                {t("Границы задачи")}
              </h2>
              <button
                type="button"
                className="icon-btn kh-criteria-edit"
                title={t("Изменить границы")}
                onClick={openBoundaries}
              >
                <Pencil size={13} />
              </button>
            </div>
            {(task.allowed_paths ?? []).length === 0 &&
            (task.forbidden_paths ?? []).length === 0 ? (
              <small className="kh-canvas-muted">
                {t("Не заданы: агент может менять любые папки проекта.")}
              </small>
            ) : (
              <div className="kh-boundary-list">
                {(task.allowed_paths ?? []).length > 0 ? (
                  <div>
                    <span>{t("Разрешено")}</span>
                    {(task.allowed_paths ?? []).map((path) => (
                      <code key={path}>{path}</code>
                    ))}
                  </div>
                ) : null}
                {(task.forbidden_paths ?? []).length > 0 ? (
                  <div>
                    <span>{t("Запрещено")}</span>
                    {(task.forbidden_paths ?? []).map((path) => (
                      <code key={path}>{path}</code>
                    ))}
                  </div>
                ) : null}
              </div>
            )}
            <small className="kh-criteria-hint">
              {t("Quality Gate проверит каждый изменённый файл по этим путям.")}
            </small>
          </section>

          <section className="kh-canvas-card kh-canvas-review">
            <div className="kh-canvas-card-head">
              <h2>
                <MessageSquare size={15} />
                Review
              </h2>
              {review ? (
                <Badge
                  color={
                    review.status === "accepted"
                      ? "teal"
                      : review.status === "rework"
                        ? "orange"
                        : "kova"
                  }
                  variant="light"
                >
                  {t(REVIEW_STATUS_LABELS[review.status] ?? review.status)}
                </Badge>
              ) : null}
            </div>
            {review ? (
              <>
                <p className="kh-review-summary">
                  {review.summary || t("Review без описания.")}
                </p>
                {reviewComments.length ? (
                  <div className="kh-review-comments">
                    {reviewComments.slice(-3).map((comment) => (
                      <div className="kh-review-comment" key={comment.id}>
                        <span>{comment.author || "Kova"}</span>
                        <p>{comment.body}</p>
                      </div>
                    ))}
                  </div>
                ) : (
                  <small className="kh-canvas-muted">{t("Комментариев пока нет.")}</small>
                )}
                <div className="kh-review-comment-input">
                  <textarea
                    value={reviewCommentText}
                    onChange={(event) => setReviewCommentText(event.currentTarget.value)}
                    placeholder={t("Комментарий к Review…")}
                    rows={2}
                  />
                  <Button
                    variant="default"
                    size="xs"
                    leftSection={<Send size={13} />}
                    loading={reviewBusy === "comment"}
                    disabled={!reviewCommentText.trim()}
                    onClick={() => void sendReviewComment()}
                  >
                    
                    {t("Отправить")}
                  </Button>
                </div>
                {quality?.status === "failed" &&
                (review.status === "pending" || review.status === "rework") ? (
                  <small className="kh-quality-block">
                    
                    {t("Quality gates не пройдены — приёмка заблокирована. Можно исправить")}
                    {t("замечания из блока «Качество» или принять с обходом.")}
                  </small>
                ) : null}
                {review.status === "pending" || review.status === "rework" ? (
                  <div className="kh-review-actions">
                    <Button
                      variant="default"
                      size="xs"
                      leftSection={<ThumbsDown size={13} />}
                      loading={reviewBusy === "rework"}
                      onClick={() => void rework()}
                    >
                      
                      {t("На доработку")}
                    </Button>
                    <Button
                      color="kova"
                      size="xs"
                      leftSection={<ThumbsUp size={13} />}
                      loading={reviewBusy === "accept"}
                      onClick={() => void accept()}
                    >
                      
                      {t("Принять")}
                    </Button>
                    {quality?.status === "failed" ? (
                      <Button
                        variant="subtle"
                        size="xs"
                        disabled={reviewBusy === "accept"}
                        onClick={() => void accept(true)}
                      >
                        
                        {t("Принять всё равно")}
                      </Button>
                    ) : null}
                  </div>
                ) : null}
              </>
            ) : (
              <small className="kh-canvas-muted">
                {task.status === "done"
                  ? t("Review не создавался.")
                  : t("Review появится после завершения запуска.")}
              </small>
            )}
            <Button
              variant="default"
              size="xs"
              fullWidth
              leftSection={<Star size={14} />}
              onClick={() => onOpenSection("Review")}
            >
              
              {t("Открыть Review")}
            </Button>
          </section>

          <section className="kh-canvas-card">
            <div className="kh-canvas-card-head">
              <h2>
                <Camera size={15} />
                Snapshot
              </h2>
              {latestSnapshot ? (
                <span className="kh-canvas-count">{latestSnapshot.files.length}</span>
              ) : null}
            </div>
            {latestSnapshotId ? (
              <>
                <div className="kh-snapshot-id">{latestSnapshotId}</div>
                <div className="kh-snapshot-meta">
                  {latestSnapshot?.reason || t("Точка отката")}
                  {latestSnapshot?.created_at
                    ? ` · ${formatDate(latestSnapshot.created_at)}`
                    : ""}
                  {latestSnapshot
                    ? ` · ${latestSnapshot.files.length} ${tp(
                        latestSnapshot.files.length,
                        ["файл", "файла", "файлов"],
                        "file",
                        "files",
                      )}`
                    : ""}
                </div>
                <Button
                  variant="default"
                  size="xs"
                  fullWidth
                  leftSection={<RotateCcw size={14} />}
                  loading={busy === "restore"}
                  onClick={() => void restore()}
                >
                  
                  {t("Откатить")}
                </Button>
              </>
            ) : (
              <small className="kh-canvas-muted">
                {task.status === "done"
                  ? t("Снапшот не создан. Создай его в шапке, чтобы закрыть петлю.")
                  : t("Снапшот появится после запуска. Можно создать вручную в шапке.")}
              </small>
            )}
          </section>
        </aside>
      </div>

      <Modal
        opened={pipelineOpen}
        onClose={() => setPipelineOpen(false)}
        title={t("Пайплайн задачи")}
        centered
        size="lg"
        classNames={{ content: "kh-modal", header: "kh-modal-head", title: "kh-modal-title" }}
      >
        {pipeline ? (
          <div className="kh-pipeline">
            <div className="kh-pipeline-hero">
              <b>{pipeline.label}</b>
              <span>
                {pipeline.id} · {pipeline.engine}
              </span>
            </div>
            {pipeline.markers.length ? (
              <div className="kh-pipeline-row">
                <span>{t("Маркеры проекта")}</span>
                <div>{pipeline.markers.map((item) => <code key={item}>{item}</code>)}</div>
              </div>
            ) : null}
            <div className="kh-pipeline-row">
              <span>{t("Исходники")}</span>
              <div>{pipeline.source_roots.map((item) => <code key={item}>{item}</code>)}</div>
            </div>
            {pipeline.generated_roots.length ? (
              <div className="kh-pipeline-row">
                <span>{t("Сгенерированное")}</span>
                <div>{pipeline.generated_roots.map((item) => <code key={item}>{item}</code>)}</div>
              </div>
            ) : null}
            <div className="kh-pipeline-row">
              <span>{t("Правила")}</span>
              <ul>
                {pipeline.rules.map((item) => <li key={item}>{item}</li>)}
              </ul>
            </div>
            {pipeline.recipes.length ? (
              <div className="kh-pipeline-row">
                <span>{t("Рецепты")}</span>
                <ul>
                  {pipeline.recipes.map((item) => (
                    <li key={item.id}>
                      <b>{item.label}</b>
                      <code>{item.command}</code>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        ) : (
          <div className="kh-memory-loading">{t("Загружаю пайплайн…")}</div>
        )}
      </Modal>

      <Modal
        opened={criteriaOpen}
        onClose={() => setCriteriaOpen(false)}
        title={t("Критерии приёмки")}
        centered
        size="lg"
        classNames={{ content: "kh-modal", header: "kh-modal-head", title: "kh-modal-title" }}
      >
        <div className="kh-criteria-modal">
          <p className="kh-canvas-muted">
            {t("Критерии можно менять, пока задача не запущена. После запуска это контракт приёмки.")}
          </p>
          <CriteriaEditor
            value={criteriaDraft}
            onChange={setCriteriaDraft}
            onAddStarter={() => {
              if (!task) return;
              const starter = STARTER_CRITERIA[task.type].map((item) => t(item));
              setCriteriaDraft((current) => {
                const next = [...current];
                for (const item of starter) {
                  if (!next.some((row) => row.trim().toLowerCase() === item.toLowerCase())) {
                    next.push(item);
                  }
                }
                return next;
              });
            }}
          />
          <div className="kh-modal-actions">
            <Button variant="default" onClick={() => setCriteriaOpen(false)}>
              {t("Отмена")}
            </Button>
            <Button
              color="kova"
              loading={criteriaSaving}
              onClick={async () => {
                if (!task) return;
                setCriteriaSaving(true);
                try {
                  const updated = await updateTask(task.id, {
                    criteria: criteriaDraft.map((item) => item.trim()).filter(Boolean),
                  });
                  setTask(updated);
                  setCriteriaOpen(false);
                  onChanged();
                } finally {
                  setCriteriaSaving(false);
                }
              }}
            >
              {t("Сохранить критерии")}
            </Button>
          </div>
        </div>
      </Modal>

      <FollowUpModal
        opened={followUpOpen}
        parent={task}
        sourcePath={sourcePath}
        engine={task.engine}
        onClose={() => setFollowUpOpen(false)}
        onCreated={(taskId) => {
          onChanged();
          onFollowUpCreated?.(taskId);
        }}
      />

      <Modal
        opened={capsuleOpen}
        onClose={() => setCapsuleOpen(false)}
        title={t("Clipboard-цикл")}
        centered
        size="lg"
        classNames={{ content: "kh-modal", header: "kh-modal-head", title: "kh-modal-title" }}
      >
        <div className="kh-capsule">
          <div className="kh-capsule-step">
            <b>{t("1. Капсула для внешнего AI")}</b>
            <p>
              
              {t("Скопируй бриф, критерии, контекст проекта и ограничения. Вставь в любой чат AI — ответ вернёшь сюда.")}
            </p>
            <div className="kh-capsule-actions">
              <Button
                variant="default"
                size="xs"
                leftSection={<ClipboardCopy size={13} />}
                loading={capsuleBusy}
                onClick={() => void copyCapsule()}
              >
                {capsuleCopied ? t("Скопировано") : t("Скопировать")}
              </Button>
              <span>{capsuleText.length.toLocaleString(uiLocale())}  {t("символов")}</span>
            </div>
            {capsuleBusy ? (
              <div className="kh-capsule-pre is-loading">{t("Собираю капсулу…")}</div>
            ) : (
              <pre className="kh-capsule-pre">{capsuleText || t("Капсула пока не собрана.")}</pre>
            )}
          </div>

          <div className="kh-capsule-step">
            <b>{t("2. Ответ AI")}</b>
            <p>
              
              {t("Вставь сюда ответ внешнего AI. Kova сохранит его как результат задачи и отправит в Review.")}
            </p>
            <textarea
              className="kh-capsule-response"
              rows={7}
              value={responseText}
              placeholder={t("Вставь ответ AI…")}
              onChange={(event) => setResponseText(event.currentTarget.value)}
            />
            <div className="kh-capsule-actions">
              <Button
                color="kova"
                size="xs"
                leftSection={<Send size={13} />}
                loading={responseBusy}
                disabled={!responseText.trim()}
                onClick={() => void submitResponse()}
              >
                
                {t("Импортировать ответ")}
              </Button>
            </div>
          </div>
        </div>
      </Modal>

      <Modal
        opened={logOpen}
        onClose={() => setLogOpen(false)}
        title={t("Лог запуска")}
        centered
        size="90%"
        classNames={{ content: "kh-modal", header: "kh-modal-head", title: "kh-modal-title" }}
      >
        <div className="kh-run-log-actions">
          <span>{t("Технические события запуска")}</span>
          <Button
            variant="default"
            size="xs"
            leftSection={<Clipboard size={13} />}
            onClick={() => void navigator.clipboard.writeText(formattedLog)}
          >
            
            {t("Скопировать")}
          </Button>
        </div>
        <pre className="kh-run-log-full">{formattedLog}</pre>
      </Modal>

      <Modal
        opened={flowExpanded}
        onClose={() => setFlowExpanded(false)}
        title={t("Схема работы")}
        centered
        size="90%"
        classNames={{ content: "kh-modal", header: "kh-modal-head", title: "kh-modal-title" }}
      >
        <RunFlow run={run} running={running} large />
      </Modal>

      <Modal
        opened={sceneDiffOpen}
        onClose={() => setSceneDiffOpen(false)}
        title={sceneDiff ? `${t("Сцена")}: ${sceneDiff.path}` : t("Сцена")}
        centered
        size="xl"
        classNames={{ content: "kh-modal", header: "kh-modal-head", title: "kh-modal-title" }}
      >
        {sceneDiff ? (
          <div className="kh-scene-diff">
            <div className="kh-quality-stats">
              <span>+{sceneDiff.summary.added} {t("узлов")}</span>
              <span>−{sceneDiff.summary.removed} {t("узлов")}</span>
              <span>~{sceneDiff.summary.changed} {t("узлов")}</span>
              <span>+{sceneDiff.summary.connections_added} {t("сигналов")}</span>
              <span>−{sceneDiff.summary.connections_removed} {t("сигналов")}</span>
            </div>
            {sceneDiff.nodes.added.length ? (
              <div className="kh-scene-diff-group">
                <b>{t("Добавлены")}</b>
                {sceneDiff.nodes.added.map((node) => (
                  <code key={node.path}>+ {node.path} ({node.type || "Instance"})</code>
                ))}
              </div>
            ) : null}
            {sceneDiff.nodes.removed.length ? (
              <div className="kh-scene-diff-group">
                <b>{t("Удалены")}</b>
                {sceneDiff.nodes.removed.map((node) => (
                  <code key={node.path}>− {node.path} ({node.type || "Instance"})</code>
                ))}
              </div>
            ) : null}
            {sceneDiff.nodes.changed.length ? (
              <div className="kh-scene-diff-group">
                <b>{t("Изменены")}</b>
                {sceneDiff.nodes.changed.map((node) => (
                  <div className="kh-scene-diff-change" key={node.path}>
                    <code>~ {node.path}</code>
                    {node.properties.map((property) => (
                      <small key={property.name}>
                        {property.name}: {property.before ?? "∅"} → {property.after ?? "∅"}
                      </small>
                    ))}
                    {node.fields.map((field) => (
                      <small key={field.field}>
                        {field.field}: {String(field.before ?? "∅")} →{" "}
                        {String(field.after ?? "∅")}
                      </small>
                    ))}
                  </div>
                ))}
              </div>
            ) : null}
            {sceneDiff.connections.added.length || sceneDiff.connections.removed.length ? (
              <div className="kh-scene-diff-group">
                <b>{t("Сигналы")}</b>
                {sceneDiff.connections.added.map((row, index) => (
                  <code key={`add-${index}`}>
                    + {row.from} → {row.to}.{row.method} ({row.signal})
                  </code>
                ))}
                {sceneDiff.connections.removed.map((row, index) => (
                  <code key={`remove-${index}`}>
                    − {row.from} → {row.to}.{row.method} ({row.signal})
                  </code>
                ))}
              </div>
            ) : null}
          </div>
        ) : (
          <small>{t("Загружаю diff сцены…")}</small>
        )}
      </Modal>

      <Modal
        opened={Boolean(reviewError)}
        onClose={() => setReviewError("")}
        title={t("Не удалось принять Review")}
        centered
        size="md"
        classNames={{ content: "kh-modal", header: "kh-modal-head", title: "kh-modal-title" }}
      >
        <div className="kh-review-error-modal">
          <p>{reviewError}</p>
          <div className="kh-review-error-actions">
            <Button
              variant="default"
              size="xs"
              onClick={() => setReviewError("")}
            >
              {t("Закрыть")}
            </Button>
            <Button
              variant="subtle"
              size="xs"
              disabled={reviewBusy === "accept"}
              onClick={() => {
                setReviewError("");
                void accept(true);
              }}
            >
              {t("Принять всё равно")}
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        opened={boundariesOpen}
        onClose={() => setBoundariesOpen(false)}
        title={t("Границы задачи")}
        centered
        size="lg"
        classNames={{ content: "kh-modal", header: "kh-modal-head", title: "kh-modal-title" }}
      >
        <div className="kh-boundary-editor">
          <small>
            {t(
              "Один путь или glob на строку. Пустое поле «Разрешено» означает любые папки, кроме запрещённых.",
            )}
          </small>
          <label>
            <span>{t("Разрешено менять")}</span>
            <textarea
              rows={5}
              value={allowedDraft}
              onChange={(event) => setAllowedDraft(event.currentTarget.value)}
              placeholder={"src/\napp/\nassets/"}
            />
          </label>
          <label>
            <span>{t("Запрещено менять")}</span>
            <textarea
              rows={4}
              value={forbiddenDraft}
              onChange={(event) => setForbiddenDraft(event.currentTarget.value)}
              placeholder={"dist/\nnode_modules/\n.env"}
            />
          </label>
          <div className="kh-boundary-actions">
            <Button
              color="kova"
              size="xs"
              loading={boundariesSaving}
              onClick={() => void saveBoundaries()}
            >
              {t("Сохранить границы")}
            </Button>
            <Button
              variant="default"
              size="xs"
              onClick={() => setBoundariesOpen(false)}
            >
              {t("Отмена")}
            </Button>
          </div>
        </div>
      </Modal>
    </section>
  );
}
