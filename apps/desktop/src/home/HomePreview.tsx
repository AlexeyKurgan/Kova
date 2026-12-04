import "@mantine/core/styles.css";
import "./home.css";
import "./library.css";
import "./library-team.css";
import "./classic.css";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  ClipboardEvent as ReactClipboardEvent,
  CSSProperties,
  KeyboardEvent,
} from "react";
import {
  ActionIcon,
  Badge,
  Button,
  Loader,
  Menu,
  Modal,
  Popover,
  ScrollArea,
  Select,
  Stack,
  Text,
  TextInput,
  Textarea,
  Tooltip,
  UnstyledButton,
  useMantineColorScheme,
} from "@mantine/core";
import {
  DndContext,
  PointerSensor,
  closestCenter,
  pointerWithin,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  rectSortingStrategy,
  useSortable,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  AlertCircle,
  ArrowLeft,
  ArrowUp,
  Bell,
  BookOpen,
  Box as BoxIcon,
  Brain,
  Boxes,
  Bot,
  CalendarDays,
  Camera,
  Check,
  ChevronDown,
  ChevronRight,
  Code2,
  Command,
  FolderKanban,
  FolderOpen,
  FolderPlus,
  FileText,
  GripVertical,
  Layers,
  ListChecks,
  MessageSquare,
  Mic,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Paperclip,
  Pin,
  PinOff,
  Plus,
  Puzzle,
  Search,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Star,
  Stethoscope,
  Sun,
  Trash2,
  Users,
  Workflow as WorkflowIcon,
  Wand2,
  X,
  type LucideIcon,
} from "lucide-react";
import BrandIcon from "../components/BrandIcon";
import KovaLogo from "../components/KovaLogo";
import AttachmentPreviewModal, { type PreviewAttachment } from "../components/AttachmentPreviewModal";
import ChatScreen from "../features/chat/ChatScreen";
import ChatHistoryModal from "./ChatHistoryModal";
import NotificationsModal, { type ChatNotice } from "./NotificationsModal";
import ConnectionsPopover from "./ConnectionsPopover";
import OnboardingModal from "../features/onboarding/OnboardingModal";
import { ChatSessions, ProjectPulse } from "./HomeDock";
import TaskCanvas from "./TaskCanvas";
import AgentsPreview from "./AgentsPreview";
import AssetsScreen from "./AssetsScreen";
import {
  DiaryPage,
  DoctorPage,
  EditorPage,
  NightShiftPage,
  PackagesPage,
  ProjectsPage,
  SettingsPage,
  SkillsPage,
} from "./ClassicScreens";
import FilesScreen from "./FilesScreen";
import MemoryScreen from "./MemoryScreen";
import ProjectScreen from "../features/project/ProjectScreen";
import ReviewScreen from "./ReviewScreen";
import DocsScreen from "./DocsScreen";
import ProjectReadinessCard from "./ProjectReadinessCard";
import SafetyScreen from "./SafetyScreen";
import SnapshotsScreen from "./SnapshotsScreen";
import TasksScreen from "./TasksScreen";
import TeamScreen from "./TeamScreen";
import WorkflowsScreen from "./WorkflowsScreen";
import { applyChatPreferences, loadChatPreferences } from "../lib/chatPreferences";
import {
  applyAppPreferences,
  loadAppPreferences,
} from "../lib/appPreferences";
import { loadHomeFontSize, saveHomeFontSize } from "../lib/homePreferences";
import {
  coreHealth,
  createChat,
  createProject,
  getBlenderStatus,
  getDoctor,
  getModelCatalog,
  getProject,
  getProjectReadiness,
  getRobloxStatus,
  listAssets,
  listChats,
  listLedger,
  listProjects,
  listProviders,
  listReview,
  listSkills,
  listTasks,
  openProject as openProjectPath,
  openProjectCard,
  updateProject,
  type ChatAttachmentInput,
} from "../lib/coreClient";
import {
  fileToLocalAttachment,
  pastedTextAttachment,
  pickLocalAttachments,
  shouldAttachPastedText,
  type LocalAttachment,
} from "../lib/chatAttachments";
import { useSpeechRecognition } from "../lib/useSpeechRecognition";
import { engineBrand } from "../lib/brands";
import { pickFolder } from "../lib/dialogs";
import { ENGINE_LABELS, VISIBLE_ENGINES } from "../lib/labels";
import { t, tp } from "../lib/i18n";
import { SLASH_COMMANDS } from "../lib/chatCommands";

// Apply the saved UI language before the first render so t() is correct.
loadAppPreferences();
import type {
  AssetPassport,
  BlenderStatus,
  ChatSession,
  ChatSummary,
  Engine,
  ProjectCard,
  CheckResult,
  ModelCatalogGroup,
  ProjectReadiness,
  ProjectResponse,
  ProviderInfo,
  ReviewItem,
  RobloxStatus,
  Section,
  Skill,
  Task,
  LedgerEvent,
} from "../lib/types";

type ToolKind = "action" | "screen";
type ToolCategory = "work" | "control" | "ai" | "dev";

type ToolDef = {
  id: string;
  label: string;
  hint: string;
  icon: LucideIcon;
  target: NavId;
  kind: ToolKind;
  category: ToolCategory;
  agent?: boolean;
};

const TOOLS: ToolDef[] = [
  {
    id: "task",
    label: "Создать задачу",
    hint: "Бриф, критерии, исполнитель",
    icon: ListChecks,
    target: "Задачи",
    kind: "action",
    category: "work",
  },
  {
    id: "asset",
    label: "Импортировать ассет",
    hint: "Модель, текстура, звук",
    icon: BoxIcon,
    target: "Ассеты",
    kind: "action",
    category: "work",
  },
  {
    id: "blender",
    label: "Blender",
    hint: "Инспекция, QA, превью",
    icon: Layers,
    target: "Ассеты",
    kind: "action",
    category: "work",
    agent: true,
  },
  {
    id: "snapshots",
    label: "Снапшоты",
    hint: "Точки отката",
    icon: Camera,
    target: "Снапшоты",
    kind: "screen",
    category: "control",
  },
  {
    id: "review",
    label: "Review",
    hint: "Принять или доработать",
    icon: Star,
    target: "Review",
    kind: "screen",
    category: "control",
  },
  {
    id: "project",
    label: "Проект",
    hint: "Профиль, качество, архитектура",
    icon: FolderKanban,
    target: "Проект",
    kind: "screen",
    category: "work",
  },
  {
    id: "safety",
    label: "Защита",
    hint: "Доступы и ограничения",
    icon: ShieldCheck,
    target: "Safety",
    kind: "screen",
    category: "control",
  },
  {
    id: "memory",
    label: "Память",
    hint: "Поиск по проекту",
    icon: Brain,
    target: "Memory",
    kind: "screen",
    category: "work",
  },
  {
    id: "workflows",
    label: "Workflows",
    hint: "Повторяемые сценарии",
    icon: WorkflowIcon,
    target: "Workflows",
    kind: "screen",
    category: "work",
  },
  {
    id: "team",
    label: "Команда проекта",
    hint: "Срезы и синхронизация",
    icon: Users,
    target: "Команда проекта",
    kind: "screen",
    category: "work",
  },
  {
    id: "chats",
    label: "Чаты",
    hint: "История диалогов",
    icon: MessageSquare,
    target: "Чат",
    kind: "screen",
    category: "work",
  },
  {
    id: "diary",
    label: "Дневник",
    hint: "Что было и когда",
    icon: CalendarDays,
    target: "Дневник",
    kind: "screen",
    category: "work",
  },
  {
    id: "docs",
    label: "Документация",
    hint: "Гайды и справка",
    icon: BookOpen,
    target: "Docs",
    kind: "screen",
    category: "work",
  },
  {
    id: "editor",
    label: "Редактор",
    hint: "Код и файлы проекта",
    icon: Code2,
    target: "Редактор",
    kind: "screen",
    category: "dev",
  },
  {
    id: "packages",
    label: "Пакеты",
    hint: "Движки и расширения",
    icon: Puzzle,
    target: "Пакеты",
    kind: "screen",
    category: "dev",
  },
  {
    id: "doctor",
    label: "Doctor",
    hint: "Проверить окружение",
    icon: Stethoscope,
    target: "Doctor",
    kind: "screen",
    category: "dev",
  },
  {
    id: "skills",
    label: "Скиллы",
    hint: "Инструкции для AI",
    icon: Sparkles,
    target: "Скиллы",
    kind: "screen",
    category: "ai",
  },
  {
    id: "night",
    label: "Автоматизация",
    hint: "Расписание и автопилот",
    icon: Moon,
    target: "Автоматизация",
    kind: "screen",
    category: "ai",
    agent: true,
  },
  {
    id: "agents",
    label: "Агенты",
    hint: "AI-провайдеры",
    icon: Bot,
    target: "Agents",
    kind: "screen",
    category: "ai",
  },
];

const SCREEN_TOOLS = TOOLS.filter((tool) => tool.kind === "screen");

const TOOL_CATEGORIES: { id: ToolCategory; label: string }[] = [
  { id: "work", label: "Работа" },
  { id: "control", label: "Контроль" },
  { id: "ai", label: "AI" },
  { id: "dev", label: "Разработка" },
];

const PRESETS: { id: string; label: string; tools: string[] }[] = [
  {
    id: "game",
    label: "Игровая студия",
    tools: ["project", "review", "snapshots", "editor", "team"],
  },
  {
    id: "web",
    label: "Веб",
    tools: ["project", "review", "snapshots", "editor", "doctor"],
  },
  {
    id: "3d",
    label: "3D",
    tools: ["review", "snapshots", "packages", "skills"],
  },
  {
    id: "code",
    label: "Код",
    tools: ["project", "review", "editor", "packages", "doctor"],
  },
  {
    id: "team",
    label: "Команда проекта",
    tools: ["review", "team", "memory", "diary"],
  },
];

const TOOLS_KEY = "kova.home.tools";
const TOOL_FOLDERS_KEY = "kova.home.toolFolders";
const PRESET_KEY = "kova.home.preset";
const DEFAULT_TOOLS = PRESETS[0].tools;
const DOCK_WIDTH_KEY = "kova.home.chatWidth";
const MAX_TOOL_FOLDER_NAME = 20;

const toolCollisionDetection: CollisionDetection = (args) => {
  const pointer = pointerWithin(args);
  const folder = pointer.find((collision) =>
    String(collision.id).startsWith("folder:"),
  );
  if (folder) return [folder];
  return closestCenter(args);
};

type ToolFolder = {
  id: string;
  name: string;
  toolIds: string[];
  collapsed: boolean;
};

function loadToolFolders(): ToolFolder[] {
  try {
    const raw = window.localStorage.getItem(TOOL_FOLDERS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    return parsed
      .filter(
        (row): row is Record<string, unknown> =>
          Boolean(row) && typeof row === "object",
      )
      .map((row) => {
        const toolIds = Array.isArray(row.toolIds)
          ? row.toolIds
              .filter((id): id is string => typeof id === "string")
              .filter((id) => {
                if (seen.has(id)) return false;
                seen.add(id);
                return true;
              })
          : [];
        return {
          id: String(row.id || ""),
          name: String(row.name || "").slice(0, MAX_TOOL_FOLDER_NAME),
          toolIds,
          collapsed: Boolean(row.collapsed),
        };
      })
      .filter((row) => Boolean(row.id));
  } catch {
    return [];
  }
}

function loadTheme(): "dark" | "light" {
  try {
    return window.localStorage.getItem("kova-theme") === "light" ? "light" : "dark";
  } catch {
    return "dark";
  }
}

function dockMaxWidth(): number {
  return Math.max(300, Math.min(640, window.innerWidth - 460));
}

function loadDockWidth(): number {
  const max = dockMaxWidth();
  try {
    const value = Number(window.localStorage.getItem(DOCK_WIDTH_KEY));
    if (value >= 300) return Math.min(value, max);
  } catch {
    // ignore storage errors
  }
  return Math.min(320, max);
}

async function sendSystemNotification(title: string, body: string): Promise<void> {
  if (!document.hidden && document.hasFocus()) return;
  try {
    const { isPermissionGranted, requestPermission, sendNotification } =
      await import("@tauri-apps/plugin-notification");
    let granted = await isPermissionGranted();
    if (!granted) {
      granted = (await requestPermission()) === "granted";
    }
    if (granted) {
      sendNotification({ title, body });
    }
  } catch {
    // OS notifications are optional; the in-app toast remains.
  }
}

type HomeChatProfile = {
  provider_id: string;
  model: string;
  effort: string;
};

const HOME_PROFILE_KEY = "kova.home.chatProfile";

function loadHomeChatProfile(): HomeChatProfile {
  try {
    const raw = window.localStorage.getItem(HOME_PROFILE_KEY);
    const value = raw ? (JSON.parse(raw) as Partial<HomeChatProfile>) : {};
    return {
      provider_id: typeof value.provider_id === "string" ? value.provider_id : "",
      model: typeof value.model === "string" ? value.model : "",
      effort: typeof value.effort === "string" ? value.effort : "auto",
    };
  } catch {
    return { provider_id: "", model: "", effort: "auto" };
  }
}

function saveHomeChatProfile(value: HomeChatProfile): void {
  try {
    window.localStorage.setItem(HOME_PROFILE_KEY, JSON.stringify(value));
  } catch {
    // ignore storage errors
  }
}

function shortModelName(value: string): string {
  return value.split("/").pop() || value;
}

const ENGINES: { value: Engine; label: string }[] = VISIBLE_ENGINES.map(
  (engine) => ({ value: engine, label: ENGINE_LABELS[engine] }),
);

type NavId =
  | Section
  | "Workflows"
  | "Home"
  | "Files"
  | "Memory"
  | "Agents"
  | "Safety"
  | "Docs"
  | "Проект";

const CORE_NAV: { id: NavId; label: string; icon: LucideIcon }[] = [
  { id: "Home", label: "Главная", icon: Layers },
  { id: "Задачи", label: "Задачи", icon: ListChecks },
  { id: "Ассеты", label: "Ассеты", icon: BoxIcon },
  { id: "Files", label: "Файлы", icon: FolderOpen },
];

type ExtraPage =
  | ""
  | "skills"
  | "packages"
  | "diary"
  | "editor"
  | "settings"
  | "night"
  | "projects"
  | "doctor"
  | "docs"
  | "project";

const EXTRA_LABELS: Record<Exclude<ExtraPage, "">, string> = {
  skills: "Скиллы",
  packages: "Пакеты",
  diary: "Дневник",
  editor: "Редактор",
  settings: "Настройки",
  night: "Автоматизация",
  projects: "Проекты",
  doctor: "Doctor",
  docs: "Документация",
  project: "Проект",
};

function extraForSection(id: NavId): ExtraPage {
  if (id === "Скиллы") return "skills";
  if (id === "Пакеты") return "packages";
  if (id === "Дневник") return "diary";
  if (id === "Редактор") return "editor";
  if (id === "Настройки") return "settings";
  if (id === "Автоматизация" || id === "Ночная смена") return "night";
  if (id === "Проекты") return "projects";
  if (id === "Doctor") return "doctor";
  if (id === "Docs") return "docs";
  if (id === "Проект") return "project";
  return "";
}

function loadToolIds(): string[] {
  try {
    const raw = window.localStorage.getItem(TOOLS_KEY);
    if (!raw) return DEFAULT_TOOLS;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return DEFAULT_TOOLS;
    const valid: string[] = [];
    for (const id of parsed) {
      if (typeof id !== "string") continue;
      const mapped = id === "snapshot" ? "snapshots" : id;
      if (
        SCREEN_TOOLS.some((tool) => tool.id === mapped) &&
        !valid.includes(mapped)
      ) {
        valid.push(mapped);
      }
    }
    if (valid.length === 0 && parsed.length > 0) return DEFAULT_TOOLS;
    return valid;
  } catch {
    return DEFAULT_TOOLS;
  }
}

function loadPreset(): string {
  try {
    return window.localStorage.getItem(PRESET_KEY) || "game";
  } catch {
    return "game";
  }
}

export default function HomePreview() {
  const [project, setProject] = useState<ProjectResponse | null>(null);
  const [projects, setProjects] = useState<ProjectCard[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [assets, setAssets] = useState<AssetPassport[]>([]);
  const [chats, setChats] = useState<ChatSummary[]>([]);
  const [providers, setProviders] = useState<ProviderInfo[]>([]);
  const [defaultProvider, setDefaultProvider] = useState("");
  const [coreOnline, setCoreOnline] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [panelOpen, setPanelOpen] = useState(true);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [dockWidth, setDockWidth] = useState(loadDockWidth);
  const [fontSize, setFontSize] = useState(loadHomeFontSize);
  const [theme, setTheme] = useState<"dark" | "light">(loadTheme);
  const { setColorScheme } = useMantineColorScheme();
  const [chatMode, setChatMode] = useState(false);
  const [canvasTaskId, setCanvasTaskId] = useState<string | null>(null);
  const [canvasReturnView, setCanvasReturnView] = useState<
    | "home"
    | "tasks"
    | "workflows"
    | "chat"
    | "memory"
    | "assets"
    | "review"
    | "snapshots"
    | "team"
    | "night"
  >("home");
  const [tasksOpen, setTasksOpen] = useState(false);
  const [filesOpen, setFilesOpen] = useState(false);
  const [filesInitialPath, setFilesInitialPath] = useState("");
  const [memoryOpen, setMemoryOpen] = useState(false);
  const [agentsOpen, setAgentsOpen] = useState(false);
  const [assetsOpen, setAssetsOpen] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [snapshotsOpen, setSnapshotsOpen] = useState(false);
  const [teamOpen, setTeamOpen] = useState(false);
  const [safetyOpen, setSafetyOpen] = useState(false);
  const [extraPage, setExtraPage] = useState<ExtraPage>("");
  const [docsFocus, setDocsFocus] = useState<string | null>(null);
  const [docsVideoFocus, setDocsVideoFocus] = useState<string | null>(null);
  const [packagesQuery, setPackagesQuery] = useState("");
  const [autoCreateTask, setAutoCreateTask] = useState(false);
  const [activeChatId, setActiveChatId] = useState("");
  const [chatSelection, setChatSelection] = useState<{ id: string; key: number } | null>(null);
  const [chatLaunch, setChatLaunch] = useState<{
    text: string;
    key: number;
    chatId: string;
    attachments?: ChatAttachmentInput[];
    skills?: string[];
  } | null>(null);
  const [homePending, setHomePending] = useState<LocalAttachment[]>([]);
  const [homeSkills, setHomeSkills] = useState<string[]>([]);
  const [homeSkillOpen, setHomeSkillOpen] = useState(false);
  const [homeSkillQuery, setHomeSkillQuery] = useState("");
  const [homeSkillList, setHomeSkillList] = useState<Skill[]>([]);
  const [homeSlashOpen, setHomeSlashOpen] = useState(false);
  const [homeSlashIndex, setHomeSlashIndex] = useState(0);
  const [homePreview, setHomePreview] = useState<PreviewAttachment | null>(null);
  const [homeProfile, setHomeProfile] = useState<HomeChatProfile>(loadHomeChatProfile);
  const [homeModelOpen, setHomeModelOpen] = useState(false);
  const [homeCatalog, setHomeCatalog] = useState<ModelCatalogGroup[]>([]);
  const [homeCatalogLoading, setHomeCatalogLoading] = useState(false);
  const [homeModelQuery, setHomeModelQuery] = useState("");
  const [chatHistoryOpen, setChatHistoryOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [chatNotices, setChatNotices] = useState<ChatNotice[]>([]);
  const chatNoticeRef = useRef("");
  const [ledger, setLedger] = useState<LedgerEvent[]>([]);
  const [reviewQueue, setReviewQueue] = useState<ReviewItem[]>([]);
  const [onboardingOpen, setOnboardingOpen] = useState(false);
  const [onboardingDoctor, setOnboardingDoctor] = useState<CheckResult[]>([]);
  const [onboardingBlender, setOnboardingBlender] = useState<BlenderStatus | null>(null);
  const [onboardingRoblox, setOnboardingRoblox] = useState<RobloxStatus | null>(null);
  const [readiness, setReadiness] = useState<ProjectReadiness | null>(null);
  const [readinessLoading, setReadinessLoading] = useState(false);
  const homeSpeech = useSpeechRecognition();
  const [chatComposerBusy, setChatComposerBusy] = useState(false);
  const signalRef = useRef(0);
  const creatingChatRef = useRef(false);
  const [composer, setComposer] = useState("");
  const [customizing, setCustomizing] = useState(false);
  const [workflowsOpen, setWorkflowsOpen] = useState(false);
  const [closedGroups, setClosedGroups] = useState<Record<string, boolean>>(() => {
    try {
      const raw = window.localStorage.getItem("kova.home.navGroups");
      const parsed = raw ? JSON.parse(raw) : {};
      return typeof parsed === "object" && parsed ? (parsed as Record<string, boolean>) : {};
    } catch {
      return {};
    }
  });
  const [toolIds, setToolIds] = useState<string[]>(loadToolIds);
  const [toolFolders, setToolFolders] = useState<ToolFolder[]>(loadToolFolders);
  const [folderDraft, setFolderDraft] = useState("");
  const [activePreset, setActivePreset] = useState(loadPreset);
  const [customizeModal, setCustomizeModal] = useState(false);
  const [toolQuery, setToolQuery] = useState("");
  const [toast, setToast] = useState<{
    id: number;
    text: string;
    undo?: () => void;
    actionLabel?: string;
    onAction?: () => void;
  } | null>(null);
  const [newProjectOpen, setNewProjectOpen] = useState(false);
  const [newProjectName, setNewProjectName] = useState("");
  const [newProjectEngine, setNewProjectEngine] = useState<Engine>("godot");
  const [creating, setCreating] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [paletteQuery, setPaletteQuery] = useState("");
  const [chatPreferences, setChatPreferences] = useState(loadChatPreferences);

  const load = useCallback(async (showError = true): Promise<boolean> => {
    setLoading(true);
    setError("");
    try {
      try {
        const health = await coreHealth();
        setCoreOnline(health.status === "ok");
      } catch {
        setCoreOnline(false);
      }
      const [current, cards] = await Promise.all([getProject(), listProjects()]);
      setProject(current);
      setProjects(cards.projects);
      if (!current) {
        setTasks([]);
        setAssets([]);
        setChats([]);
        setProviders([]);
        setLedger([]);
        setReviewQueue([]);
        setReadiness(null);
        setChatMode(false);
        setActiveChatId("");
        return true;
      }
      const [taskRows, assetRows, chatRows, providerRows, ledgerRows, reviewRows, readinessRow] =
        await Promise.all([
          listTasks(),
          listAssets(),
          listChats(),
          listProviders(),
          listLedger(80).catch(() => []),
          listReview().catch(() => []),
          getProjectReadiness().catch(() => null),
        ]);
      setTasks(taskRows);
      setAssets(assetRows);
      setChats(chatRows);
      setProviders(providerRows.providers);
      setDefaultProvider(providerRows.default_provider);
      setLedger(ledgerRows);
      setReviewQueue(reviewRows);
      setReadiness(readinessRow);
      return true;
    } catch (err) {
      if (showError) {
        setError(err instanceof Error ? err.message : t("Не удалось загрузить проект"));
      }
      return false;
    } finally {
      setLoading(false);
    }
  }, []);

  const refreshChats = useCallback(async () => {
    try {
      setChats(await listChats());
    } catch {
      // keep the current list
    }
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      window.localStorage.setItem("kova-theme", theme);
    } catch {
      // ignore storage errors
    }
    setColorScheme(theme);
  }, [setColorScheme, theme]);

  useEffect(() => {
    const onFontSize = (event: Event) => {
      const value = Number((event as CustomEvent<number>).detail);
      if (Number.isFinite(value) && value >= 12 && value <= 28) {
        setFontSize(value);
      }
    };
    window.addEventListener("kova:font-size", onFontSize);
    return () => window.removeEventListener("kova:font-size", onFontSize);
  }, []);

  useEffect(() => {
    const scale = fontSize / 16;
    document.documentElement.style.setProperty("--kh-fs", `${fontSize}px`);
    document.documentElement.style.setProperty("--kh-font-scale", String(scale));
    const sizes: Array<[string, number]> = [
      ["xs", 12],
      ["sm", 14],
      ["md", 16],
      ["lg", 18],
      ["xl", 20],
    ];
    for (const [name, value] of sizes) {
      document.documentElement.style.setProperty(
        `--mantine-font-size-${name}`,
        `${(value * scale).toFixed(2)}px`,
      );
    }
  }, [fontSize]);

  useEffect(() => {
    const onResize = () => {
      setDockWidth((current) => Math.min(current, dockMaxWidth()));
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      for (let attempt = 0; attempt < 30; attempt += 1) {
        if (cancelled) return;
        const ready = await load(attempt === 29);
        if (ready || cancelled) return;
        await new Promise((resolve) => window.setTimeout(resolve, 700));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [load]);

  useEffect(() => {
    try {
      window.localStorage.setItem(TOOLS_KEY, JSON.stringify(toolIds));
      window.localStorage.setItem(TOOL_FOLDERS_KEY, JSON.stringify(toolFolders));
      window.localStorage.setItem(PRESET_KEY, activePreset);
      window.localStorage.setItem(DOCK_WIDTH_KEY, String(dockWidth));
      window.localStorage.setItem("kova.home.navGroups", JSON.stringify(closedGroups));
      saveHomeFontSize(fontSize);
    } catch {
      // ignore storage errors
    }
  }, [toolIds, toolFolders, activePreset, dockWidth, fontSize, closedGroups]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 5000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const startResize = (event: React.PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = dockWidth;
    const maxWidth = dockMaxWidth();
    const previousSelect = document.body.style.userSelect;
    document.body.style.userSelect = "none";
    const move = (moveEvent: PointerEvent) => {
      const next = Math.min(maxWidth, Math.max(300, startWidth + (startX - moveEvent.clientX)));
      setDockWidth(next);
    };
    const stop = () => {
      document.body.style.userSelect = previousSelect;
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", stop);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", stop);
  };

  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPaletteQuery("");
        setPaletteOpen((value) => !value);
      }
      if (event.key === "Escape") setPaletteOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const activeTasks = tasks.filter((task) => ["working", "checking"].includes(task.status));
  const reviewTasks = tasks.filter((task) => task.status === "review");
  const blockedTasks = tasks.filter((task) => task.status === "blocked");
  const alertCount = reviewTasks.length + blockedTasks.length + chatNotices.length;
  const completedTasks = tasks.filter((task) => task.status === "done");
  const canvasTask = canvasTaskId
    ? tasks.find((task) => task.id === canvasTaskId) ?? null
    : null;

  const availableProviders = useMemo(
    () =>
      providers.filter(
        (provider) =>
          provider.installed &&
          provider.enabled &&
          (!project?.project.local_only ||
            (provider.kind === "api" && provider.local_api)),
      ),
    [providers, project?.project.local_only],
  );

  useEffect(() => {
    applyChatPreferences(loadChatPreferences());
    applyAppPreferences(loadAppPreferences());
  }, []);

  const loadOnboardingDiagnostics = useCallback(async () => {
    const [checks, blenderStatus, robloxStatus, readinessRow] = await Promise.all([
      getDoctor().catch(() => []),
      getBlenderStatus().catch(() => null),
      getRobloxStatus().catch(() => null),
      getProjectReadiness().catch(() => null),
    ]);
    setOnboardingDoctor(checks);
    setOnboardingBlender(blenderStatus);
    setOnboardingRoblox(robloxStatus);
    setReadiness(readinessRow);
  }, []);

  const refreshReadiness = useCallback(async () => {
    setReadinessLoading(true);
    try {
      setReadiness(await getProjectReadiness());
    } catch {
      // keep the previous snapshot; the modal shows a retry button
    } finally {
      setReadinessLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!project) return;
    if (window.localStorage.getItem("kova-onboarding-v1-done") === "1") return;
    setOnboardingOpen(true);
    void loadOnboardingDiagnostics();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project?.path]);

  const finishOnboarding = () => {
    setOnboardingOpen(false);
    try {
      window.localStorage.setItem("kova-onboarding-v1-done", "1");
    } catch {
      // ignore storage errors
    }
  };

  const restartOnboarding = () => {
    setOnboardingOpen(true);
    void loadOnboardingDiagnostics();
  };

  const homeProvider = useMemo(
    () =>
      availableProviders.find((item) => item.id === homeProfile.provider_id) ??
      availableProviders.find((item) => item.id === defaultProvider) ??
      availableProviders[0] ??
      null,
    [availableProviders, defaultProvider, homeProfile.provider_id],
  );
  const homeModel = useMemo(() => {
    const models = homeProvider?.models ?? [];
    if (homeProfile.model && (models.length === 0 || models.includes(homeProfile.model))) {
      return homeProfile.model;
    }
    return homeProvider?.default_model || models[0] || homeProfile.model || "";
  }, [homeProvider, homeProfile.model]);
  const homeCatalogModel =
    homeCatalog.flatMap((group) => group.models).find((model) => model.id === homeModel) ??
    null;
  const homeEffortOptions = useMemo(() => {
    const fallback =
      homeProvider?.id === "codex"
        ? ["low", "medium", "high", "xhigh"]
        : homeProvider?.id === "claude"
          ? ["low", "medium", "high", "xhigh", "max"]
          : [];
    return [
      "auto",
      ...(homeCatalogModel?.efforts?.length
        ? homeCatalogModel.efforts
        : fallback),
    ];
  }, [homeCatalogModel, homeProvider?.id]);
  const fallbackEffort = homeProvider?.default_effort || "auto";
  const homeEffort = homeEffortOptions.includes(homeProfile.effort)
    ? homeProfile.effort
    : homeEffortOptions.includes(fallbackEffort)
      ? fallbackEffort
      : "auto";
  const filteredHomeCatalog = useMemo(() => {
    const value = homeModelQuery.trim().toLowerCase();
    return homeCatalog
      .map((group) => ({
        ...group,
        models: group.models.filter((model) =>
          `${model.name} ${model.id}`.toLowerCase().includes(value),
        ),
      }))
      .filter((group) => group.models.length > 0);
  }, [homeCatalog, homeModelQuery]);

  useEffect(() => {
    if (!homeProvider) {
      setHomeCatalog([]);
      return;
    }
    let alive = true;
    setHomeCatalogLoading(true);
    void getModelCatalog(homeProvider.id)
      .then((groups) => {
        if (alive) setHomeCatalog(groups);
      })
      .catch(() => {
        if (alive) setHomeCatalog([]);
      })
      .finally(() => {
        if (alive) setHomeCatalogLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [homeProvider?.id]);

  const updateHomeProfile = (patch: Partial<HomeChatProfile>) => {
    setHomeProfile((current) => {
      const next = { ...current, ...patch };
      saveHomeChatProfile(next);
      return next;
    });
  };

  useEffect(() => {
    if (!homeProvider) return;
    if (homeProfile.provider_id === homeProvider.id) return;
    updateHomeProfile({
      provider_id: homeProvider.id,
      model: homeModel,
      effort: homeEffort,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [homeProvider?.id]);

  useEffect(() => {
    if (!homeModelOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target?.closest(".kh-home-model-popover") ||
        target?.closest(".kh-home-model-pill") ||
        target?.closest(".mantine-Select-dropdown") ||
        target?.closest(".mantine-Combobox-dropdown") ||
        target?.closest(".mantine-Popover-dropdown")
      ) {
        return;
      }
      setHomeModelOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [homeModelOpen]);

  const changeHomeProvider = (providerId: string) => {
    const provider = availableProviders.find((item) => item.id === providerId);
    if (!provider) return;
    setHomeModelQuery("");
    updateHomeProfile({
      provider_id: provider.id,
      model: provider.default_model || provider.models[0] || "",
    });
  };

  const selectHomeModel = (model: { id: string; efforts: string[] }) => {
    const keepEffort =
      homeEffort === "auto" || model.efforts.includes(homeEffort);
    updateHomeProfile({
      model: model.id,
      effort: keepEffort ? homeEffort : "auto",
    });
    setHomeModelOpen(false);
  };

  const resetHomeProfile = () => {
    const provider =
      availableProviders.find((item) => item.id === defaultProvider) ??
      availableProviders[0];
    if (!provider) return;
    setHomeModelQuery("");
    updateHomeProfile({
      provider_id: provider.id,
      model: provider.default_model || provider.models[0] || "",
      effort: provider.default_effort || "auto",
    });
    setHomeModelOpen(false);
  };

  const nextSignal = () => {
    signalRef.current += 1;
    return signalRef.current;
  };

  const goHome = () => {
    setChatMode(false);
    setCanvasTaskId(null);
    setCanvasReturnView("home");
    setTasksOpen(false);
    setFilesOpen(false);
    setMemoryOpen(false);
    setAgentsOpen(false);
    setAssetsOpen(false);
    setReviewOpen(false);
    setSnapshotsOpen(false);
    setTeamOpen(false);
    setSafetyOpen(false);
    setExtraPage("");
    setWorkflowsOpen(false);
  };

  const openTasks = () => {
    setTasksOpen(true);
    setFilesOpen(false);
    setMemoryOpen(false);
    setAgentsOpen(false);
    setCanvasTaskId(null);
    setCanvasReturnView("home");
    setChatMode(false);
    setPanelOpen(window.innerWidth >= 1200);
    setAssetsOpen(false);
    setReviewOpen(false);
    setSnapshotsOpen(false);
    setTeamOpen(false);
    setSafetyOpen(false);
    setExtraPage("");
    setWorkflowsOpen(false);
  };

  const openFiles = (path = "") => {
    setFilesOpen(true);
    setFilesInitialPath(path);
    setTasksOpen(false);
    setMemoryOpen(false);
    setAgentsOpen(false);
    setWorkflowsOpen(false);
    setChatMode(false);
    setCanvasTaskId(null);
    setCanvasReturnView("home");
    setPanelOpen(window.innerWidth >= 1200);
    setAssetsOpen(false);
    setReviewOpen(false);
    setSnapshotsOpen(false);
    setTeamOpen(false);
    setSafetyOpen(false);
    setExtraPage("");
  };

  const openMemory = () => {
    setMemoryOpen(true);
    setTasksOpen(false);
    setFilesOpen(false);
    setAgentsOpen(false);
    setWorkflowsOpen(false);
    setChatMode(false);
    setCanvasTaskId(null);
    setCanvasReturnView("home");
    setPanelOpen(window.innerWidth >= 1200);
    setAssetsOpen(false);
    setReviewOpen(false);
    setSnapshotsOpen(false);
    setTeamOpen(false);
    setSafetyOpen(false);
    setExtraPage("");
  };

  const openAgents = () => {
    setAgentsOpen(true);
    setMemoryOpen(false);
    setTasksOpen(false);
    setFilesOpen(false);
    setAssetsOpen(false);
    setReviewOpen(false);
    setSnapshotsOpen(false);
    setTeamOpen(false);
    setSafetyOpen(false);
    setExtraPage("");
    setWorkflowsOpen(false);
    setChatMode(false);
    setCanvasTaskId(null);
    setCanvasReturnView("home");
    setPanelOpen(window.innerWidth >= 1200);
  };

  const openAssets = () => {
    setAssetsOpen(true);
    setAgentsOpen(false);
    setMemoryOpen(false);
    setTasksOpen(false);
    setFilesOpen(false);
    setReviewOpen(false);
    setSnapshotsOpen(false);
    setTeamOpen(false);
    setSafetyOpen(false);
    setExtraPage("");
    setWorkflowsOpen(false);
    setChatMode(false);
    setCanvasTaskId(null);
    setCanvasReturnView("home");
    setPanelOpen(window.innerWidth >= 1200);
  };

  const openReview = () => {
    setReviewOpen(true);
    setAssetsOpen(false);
    setAgentsOpen(false);
    setMemoryOpen(false);
    setTasksOpen(false);
    setFilesOpen(false);
    setSnapshotsOpen(false);
    setTeamOpen(false);
    setSafetyOpen(false);
    setExtraPage("");
    setWorkflowsOpen(false);
    setChatMode(false);
    setCanvasTaskId(null);
    setCanvasReturnView("home");
    setPanelOpen(window.innerWidth >= 1200);
  };

  const openSnapshots = () => {
    setSnapshotsOpen(true);
    setReviewOpen(false);
    setAssetsOpen(false);
    setAgentsOpen(false);
    setMemoryOpen(false);
    setTasksOpen(false);
    setFilesOpen(false);
    setTeamOpen(false);
    setSafetyOpen(false);
    setExtraPage("");
    setWorkflowsOpen(false);
    setChatMode(false);
    setCanvasTaskId(null);
    setCanvasReturnView("home");
    setPanelOpen(window.innerWidth >= 1200);
  };

  const openTeam = () => {
    setTeamOpen(true);
    setSnapshotsOpen(false);
    setReviewOpen(false);
    setAssetsOpen(false);
    setAgentsOpen(false);
    setMemoryOpen(false);
    setTasksOpen(false);
    setFilesOpen(false);
    setWorkflowsOpen(false);
    setChatMode(false);
    setCanvasTaskId(null);
    setCanvasReturnView("home");
    setExtraPage("");
    setPanelOpen(window.innerWidth >= 1200);
  };

  const openSafety = () => {
    setSafetyOpen(true);
    setTeamOpen(false);
    setSnapshotsOpen(false);
    setReviewOpen(false);
    setAssetsOpen(false);
    setAgentsOpen(false);
    setMemoryOpen(false);
    setTasksOpen(false);
    setFilesOpen(false);
    setWorkflowsOpen(false);
    setChatMode(false);
    setCanvasTaskId(null);
    setCanvasReturnView("home");
    setExtraPage("");
    setPanelOpen(window.innerWidth >= 1200);
  };

  const openExtraPage = (
    page: ExtraPage,
    options?: { packagesQuery?: string },
  ) => {
    setPackagesQuery(page === "packages" ? options?.packagesQuery ?? "" : "");
    setExtraPage(page);
    setSafetyOpen(false);
    setTeamOpen(false);
    setSnapshotsOpen(false);
    setReviewOpen(false);
    setAssetsOpen(false);
    setAgentsOpen(false);
    setMemoryOpen(false);
    setTasksOpen(false);
    setFilesOpen(false);
    setWorkflowsOpen(false);
    setChatMode(false);
    setCanvasTaskId(null);
    setCanvasReturnView("home");
    setPanelOpen(window.innerWidth >= 1200);
  };

  const openDocs = (topic?: string, video?: string) => {
    setDocsFocus(topic?.trim() || null);
    setDocsVideoFocus(video?.trim() || null);
    openExtraPage("docs");
  };

  const openPackages = (query = "") => {
    openExtraPage("packages", { packagesQuery: query });
  };

  const openChatHistory = () => {
    setChatMode(true);
    setTasksOpen(false);
    setFilesOpen(false);
    setMemoryOpen(false);
    setAgentsOpen(false);
    setAssetsOpen(false);
    setReviewOpen(false);
    setSnapshotsOpen(false);
    setTeamOpen(false);
    setSafetyOpen(false);
    setExtraPage("");
    setWorkflowsOpen(false);
    setCanvasTaskId(null);
    setCanvasReturnView("home");
    setPanelOpen(true);
    if (activeChatId) {
      setChatSelection({ id: activeChatId, key: nextSignal() });
    } else {
      setChatSelection(null);
    }
  };

  const openInternalLink = (url: string) => {
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== "kova:") return;
      const kind = parsed.hostname.toLowerCase();
      const id = decodeURIComponent(parsed.pathname.replace(/^\/+/, "")).toLowerCase();
      if (kind === "video") {
        openDocs(id, id);
        return;
      }
      if (kind === "docs") {
        openDocs(id);
        return;
      }
      if (kind !== "screen") return;
      if (id === "home") return goHome();
      if (id === "chat") return openChatHistory();
      if (id === "tasks") return openTasks();
      if (id === "agents") return openAgents();
      if (id === "assets") return openAssets();
      if (id === "review") return openReview();
      if (id === "snapshots") return openSnapshots();
      if (id === "memory") return openMemory();
      if (id === "files") return openFiles();
      if (id === "team") return openTeam();
      if (id === "safety") return openSafety();
      if (id === "workflows") return openWorkflows();
      if (id === "docs") return openDocs();
      if (id === "projects") return openExtraPage("projects");
      if (id === "project") return openExtraPage("project");
      if (id === "settings") return openExtraPage("settings");
      if (id === "night") return openExtraPage("night");
      if (id === "doctor") return openExtraPage("doctor");
      if (id === "editor") return openExtraPage("editor");
    } catch {
      // ignore malformed internal links
    }
  };

  const navigateTo = (id: NavId) => {
    if (id === "Home" || id === "Обзор") return goHome();
    if (id === "Workflows") return openWorkflows();
    if (id === "Задачи") return openTasks();
    if (id === "Files") return openFiles();
    if (id === "Memory") return openMemory();
    if (id === "Agents") return openAgents();
    if (id === "Ассеты") return openAssets();
    if (id === "Review") return openReview();
    if (id === "Снапшоты") return openSnapshots();
    if (id === "Команда проекта") return openTeam();
    if (id === "Safety") return openSafety();
    if (id === "Чат") return openChatHistory();
    if (id === "Docs") return openDocs();
    const page = extraForSection(id);
    if (page) return openExtraPage(page);
    goHome();
  };

  const isNavActive = (id: NavId): boolean => {
    if (id === "Home") {
      return (
        !workflowsOpen &&
        !chatMode &&
        !canvasTaskId &&
        !tasksOpen &&
        !filesOpen &&
        !memoryOpen &&
        !agentsOpen &&
        !assetsOpen &&
        !reviewOpen &&
        !snapshotsOpen &&
        !teamOpen &&
        !safetyOpen &&
        !extraPage
      );
    }
    if (id === "Workflows") return workflowsOpen;
    if (id === "Задачи") return tasksOpen;
    if (id === "Files") return filesOpen;
    if (id === "Memory") return memoryOpen;
    if (id === "Agents") return agentsOpen;
    if (id === "Ассеты") return assetsOpen;
    if (id === "Review") return reviewOpen;
    if (id === "Снапшоты") return snapshotsOpen;
    if (id === "Команда проекта") return teamOpen;
    if (id === "Safety") return safetyOpen;
    if (id === "Чат") return chatMode;
    if (id === "Docs") return extraPage === "docs";
    const page = extraForSection(id);
    return page ? extraPage === page : false;
  };

  const openSection = (section: Section) => {
    navigateTo(section);
  };

  const openWorkflows = () => {
    setTasksOpen(false);
    setFilesOpen(false);
    setMemoryOpen(false);
    setAgentsOpen(false);
    setAssetsOpen(false);
    setReviewOpen(false);
    setSnapshotsOpen(false);
    setTeamOpen(false);
    setSafetyOpen(false);
    setExtraPage("");
    setWorkflowsOpen(true);
    setCanvasTaskId(null);
    setCanvasReturnView("home");
    setChatMode(false);
    setPanelOpen(window.innerWidth >= 1200);
  };

  const openTaskCanvas = (
    taskId: string,
    returnView:
      | "home"
      | "tasks"
      | "workflows"
      | "chat"
      | "memory"
      | "assets"
      | "review"
      | "snapshots"
      | "team"
      | "night" = "home",
  ) => {
    setCanvasTaskId(taskId);
    setCanvasReturnView(returnView);
    setChatMode(false);
    setTasksOpen(false);
    setFilesOpen(false);
    setMemoryOpen(false);
    setAgentsOpen(false);
    setAssetsOpen(false);
    setReviewOpen(false);
    setSnapshotsOpen(false);
    setTeamOpen(false);
    setSafetyOpen(false);
    setExtraPage("");
    setWorkflowsOpen(false);
    setPanelOpen(window.innerWidth >= 1200);
    if (activeChatId) {
      setChatSelection({ id: activeChatId, key: nextSignal() });
    }
  };

  const closeTaskCanvas = () => {
    const returnView = canvasReturnView;
    setCanvasTaskId(null);
    setCanvasReturnView("home");
    setChatMode(returnView === "chat");
    if (returnView === "chat") setPanelOpen(true);
    setTasksOpen(returnView === "tasks");
    setMemoryOpen(returnView === "memory");
    setWorkflowsOpen(returnView === "workflows");
    setAssetsOpen(returnView === "assets");
    setReviewOpen(returnView === "review");
    setSnapshotsOpen(returnView === "snapshots");
    setTeamOpen(returnView === "team");
    setExtraPage(returnView === "night" ? "night" : "");
    if (returnView === "chat" && activeChatId) {
      setChatSelection({ id: activeChatId, key: nextSignal() });
    }
  };

  const openChatSession = (id: string) => {
    setChatNotices((current) => current.filter((item) => item.chatId !== id));
    setCanvasTaskId(null);
    setTasksOpen(false);
    setFilesOpen(false);
    setMemoryOpen(false);
    setAgentsOpen(false);
    setAssetsOpen(false);
    setReviewOpen(false);
    setSnapshotsOpen(false);
    setTeamOpen(false);
    setSafetyOpen(false);
    setExtraPage("");
    setWorkflowsOpen(false);
    setActiveChatId(id);
    setChatSelection({ id, key: nextSignal() });
    setChatMode(true);
    setWorkflowsOpen(false);
  };

  const notifyChatFinished = (finished: ChatSession) => {
    const key = `${finished.id}:${finished.updated_at}`;
    if (chatNoticeRef.current === key) return;
    chatNoticeRef.current = key;
    const error = (finished.error || "").trim();
    const stopped = /останов|stop/i.test(error);
    const failed = !stopped && (finished.status === "failed" || Boolean(error));
    const last = [...finished.messages]
      .reverse()
      .find((message) => message.role === "assistant")?.content;
    const snippet = (error || last || "").replace(/\s+/g, " ").trim().slice(0, 140);
    const title = stopped ? t("Чат остановлен") : failed ? t("Ошибка в чате") : t("Новый ответ");
    const at = finished.updated_at || new Date().toISOString();
    setChatNotices((current) =>
      [
        {
          id: key,
          chatId: finished.id,
          title,
          text: `${finished.title}${snippet ? ` · ${snippet}` : ""}`,
          at,
        },
        ...current.filter((item) => item.chatId !== finished.id),
      ].slice(0, 20),
    );
    setToast({
      id: Date.now(),
      text: stopped
        ? t("Чат «{title}» остановлен", { title: finished.title })
        : failed
          ? t("Ошибка в чате «{title}»", { title: finished.title })
          : t("Kova ответила в чате «{title}»", { title: finished.title }),
      actionLabel: t("Открыть"),
      onAction: () => openChatSession(finished.id),
    });
    void sendSystemNotification(
      stopped ? t("Чат остановлен") : failed ? t("Ошибка в чате") : t("Kova ответила"),
      finished.title,
    );
  };

  const beginChat = async (
    prompt?: string,
    attachments: ChatAttachmentInput[] = [],
    skills: string[] = [],
  ) => {
    if (!project || chatComposerBusy || creatingChatRef.current) return;
    setFilesOpen(false);
    if (availableProviders.length === 0) {
      setError(t("Нет доступных провайдеров. Настрой CLI или API в разделе «Агенты»."));
      return;
    }
    const first =
      homeProvider ??
      availableProviders.find((provider) => provider.id === defaultProvider) ??
      availableProviders[0];
    if (!first) return;
    creatingChatRef.current = true;
    setChatComposerBusy(true);
    setError("");
    try {
      const created = await createChat({
        title: t("Новый чат"),
        scope: "project",
        provider_id: first.id,
        model: homeModel || first.default_model || first.models[0] || "",
        effort: homeEffort || first.default_effort || "auto",
      });
      setActiveChatId(created.id);
      setChatSelection({ id: created.id, key: nextSignal() });
      if (prompt || attachments.length) {
        setChatLaunch({
          text: prompt ?? "",
          key: nextSignal(),
          chatId: created.id,
          attachments,
          skills,
        });
        setHomePending([]);
      }
      setCanvasTaskId(null);
      setTasksOpen(false);
      setChatMode(true);
      setWorkflowsOpen(false);
      await refreshChats();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось создать чат"));
    } finally {
      creatingChatRef.current = false;
      setChatComposerBusy(false);
    }
  };

  const onChatChange = useCallback(
    (chat: ChatSession | null) => {
      setActiveChatId(chat?.id ?? "");
      void refreshChats();
    },
    [refreshChats],
  );

  const resetChatView = () => {
    setChatMode(false);
    setCanvasTaskId(null);
    setCanvasReturnView("home");
    setTasksOpen(false);
    setWorkflowsOpen(false);
    setActiveChatId("");
    setChatSelection(null);
    setChatLaunch(null);
  };

  const activateProject = async (id: string) => {
    try {
      await openProjectCard(id);
      await load();
      resetChatView();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось открыть проект"));
    }
  };

  const openFolder = async () => {
    const selected = await pickFolder(t("Открыть проект Kova"));
    if (!selected) return;
    try {
      await openProjectPath(selected);
      await load();
      resetChatView();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось открыть папку проекта"));
    }
  };

  const createNewProject = async () => {
    if (!newProjectName.trim() || creating) return;
    setCreating(true);
    setError("");
    try {
      const card = await createProject({
        name: newProjectName.trim(),
        engine: newProjectEngine,
      });
      await openProjectCard(card.id);
      setNewProjectOpen(false);
      setNewProjectName("");
      await load();
      resetChatView();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось создать проект"));
    } finally {
      setCreating(false);
    }
  };

  useEffect(() => {
    let alive = true;
    listSkills()
      .then((rows) => {
        if (alive) setHomeSkillList(rows);
      })
      .catch(() => {
        // the picker shows an empty state
      });
    return () => {
      alive = false;
    };
  }, []);

  const homeFilteredSkills = homeSkillList.filter((skill) =>
    `${skill.name} ${skill.description} ${skill.category_label}`
      .toLowerCase()
      .includes(homeSkillQuery.trim().toLowerCase()),
  );

  const toggleHomeSkill = (name: string) => {
    setHomeSkills((current) =>
      current.includes(name)
        ? current.filter((item) => item !== name)
        : [...current, name],
    );
  };

  const executeHomeSlash = (id: string) => {
    setHomeSlashOpen(false);
    setComposer("");
    if (id === "skill" || id === "skills") {
      setHomeSkillOpen(true);
      return;
    }
    if (id === "model") {
      setHomeModelOpen(true);
      return;
    }
    if (id === "task") {
      setAutoCreateTask(true);
      openTasks();
      return;
    }
    if (id === "grill") {
      setHomeSkills((current) =>
        current.includes("grill-me") ? current : [...current, "grill-me"],
      );
      setComposer(
        t(
          "Проведи Grill Me для этого проекта. Не пиши код. Задавай вопросы по одному, предлагай варианты и в конце собери Project Brief, Feature Map, стек, архитектуру, паки и первые задачи. Ничего не записывай без подтверждения.",
        ),
      );
    } else if (id === "plan") {
      setComposer(t("Составь план: шаги, риски и критерии проверки."));
    } else if (id === "summary") {
      setComposer(t("Сделай краткое резюме этого чата: решения, открытые вопросы и следующий шаг."));
    } else if (id === "review") {
      setComposer(t("Разбери результат по критериям и quality gates: что прошло, что нет и что исправить."));
    }
    window.setTimeout(() => document.querySelector<HTMLTextAreaElement>(".kh-composer textarea")?.focus(), 30);
  };

  const ask = (text?: string) => {
    const value = (text ?? composer).trim();
    if ((!value && homePending.length === 0) || chatComposerBusy) return;
    const attachments: ChatAttachmentInput[] = homePending.map((item) => ({
      name: item.name,
      mime: item.mime,
      data: item.data,
    }));
    setComposer("");
    const skills = homeSkills;
    setHomeSkills([]);
    void beginChat(value, attachments, skills);
  };

  const appendHomeAttachments = (rows: LocalAttachment[]) => {
    if (!rows.length) return;
    setHomePending((current) => {
      const room = Math.max(0, 20 - current.length);
      if (room === 0) {
        setError(t("Можно прикрепить не больше 20 файлов."));
        return current;
      }
      let total = current.reduce((sum, item) => sum + item.size, 0);
      const accepted: LocalAttachment[] = [];
      for (const row of rows.slice(0, room)) {
        if (total + row.size > 60_000_000) continue;
        total += row.size;
        accepted.push(row);
      }
      if (accepted.length < rows.slice(0, room).length) {
        setError(t("Общий размер вложений — не больше 60 МБ."));
      }
      return accepted.length ? [...current, ...accepted].slice(0, 20) : current;
    });
  };

  const attachHomeFiles = async () => {
    try {
      const result = await pickLocalAttachments(20 - homePending.length);
      if (result.errors.length) setError(result.errors.join(" "));
      appendHomeAttachments(result.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось прикрепить файлы"));
    }
  };

  const onHomePaste = async (event: ReactClipboardEvent<HTMLTextAreaElement>) => {
    const files = event.clipboardData?.files;
    if (files?.length) {
      event.preventDefault();
      const room = 20 - homePending.length;
      if (room <= 0) {
        setError(t("Можно прикрепить не больше 20 файлов."));
        return;
      }
      const rows: LocalAttachment[] = [];
      for (const file of Array.from(files).slice(0, room)) {
        if (file.size > 12_000_000) continue;
        rows.push(await fileToLocalAttachment(file));
      }
      appendHomeAttachments(rows);
      return;
    }
    const text = event.clipboardData?.getData("text/plain") ?? "";
    if (shouldAttachPastedText(text)) {
      event.preventDefault();
      appendHomeAttachments([pastedTextAttachment(text)]);
    }
  };

  const toggleHomeVoice = () => {
    if (homeSpeech.listening) {
      homeSpeech.stop();
      return;
    }
    void homeSpeech.start((chunk) => {
      setComposer((current) =>
        current.trim() ? `${current} ${chunk}` : chunk,
      );
    });
  };

  useEffect(() => {
    if (homeSpeech.error) setError(homeSpeech.error);
  }, [homeSpeech.error]);

  const homeCommands = SLASH_COMMANDS.filter((command) =>
    `${command.label} ${t(command.hint)}`.toLowerCase().includes(composer.trim().toLowerCase()),
  );

  const onComposerKey = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (homeSlashOpen && homeCommands.length > 0) {
      if (event.key === "ArrowDown") {
        event.preventDefault();
        setHomeSlashIndex((value) => (value + 1) % homeCommands.length);
        return;
      }
      if (event.key === "ArrowUp") {
        event.preventDefault();
        setHomeSlashIndex(
          (value) => (value - 1 + homeCommands.length) % homeCommands.length,
        );
        return;
      }
      if (event.key === "Enter" || event.key === "Tab") {
        event.preventDefault();
        executeHomeSlash(homeCommands[homeSlashIndex]?.id ?? "skill");
        return;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        setHomeSlashOpen(false);
        return;
      }
    }
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      ask();
    }
  };

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
  );

  const onDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const overId = String(over.id);
    if (overId.startsWith("folder:")) {
      const folderId = overId.slice("folder:".length);
      assignToolFolder(
        String(active.id),
        folderId === "none" ? "" : folderId,
      );
      setActivePreset("custom");
      return;
    }
    const oldIndex = toolIds.indexOf(String(active.id));
    const newIndex = toolIds.indexOf(overId);
    if (oldIndex < 0 || newIndex < 0) return;
    setToolIds((current) => arrayMove(current, oldIndex, newIndex));
    setActivePreset("custom");
  };

  const applyPreset = (presetId: string) => {
    const preset = PRESETS.find((item) => item.id === presetId);
    if (!preset) return;
    setToolIds(preset.tools);
    setToolFolders((current) =>
      current.map((folder) => ({
        ...folder,
        toolIds: folder.toolIds.filter((id) => preset.tools.includes(id)),
      })),
    );
    setActivePreset(preset.id);
  };

  const folderIdForTool = (toolId: string) =>
    toolFolders.find((folder) => folder.toolIds.includes(toolId))?.id ?? "";

  const assignToolFolder = (toolId: string, folderId: string) => {
    setToolFolders((current) =>
      current.map((folder) => ({
        ...folder,
        toolIds:
          folder.id === folderId
            ? [...new Set([...folder.toolIds, toolId])]
            : folder.toolIds.filter((id) => id !== toolId),
      })),
    );
  };

  const createToolFolder = () => {
    const name = folderDraft.trim().replace(/\s+/g, " ").slice(0, MAX_TOOL_FOLDER_NAME);
    if (!name) return;
    setToolFolders((current) => [
      ...current,
      {
        id: `folder_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        name,
        toolIds: [],
        collapsed: false,
      },
    ]);
    setFolderDraft("");
  };

  const renameToolFolder = (folderId: string, name: string) => {
    setToolFolders((current) =>
      current.map((folder) =>
        folder.id === folderId
          ? { ...folder, name: name.slice(0, MAX_TOOL_FOLDER_NAME) }
          : folder,
      ),
    );
  };

  const deleteToolFolder = (folderId: string) => {
    setToolFolders((current) => current.filter((folder) => folder.id !== folderId));
  };

  const toggleToolFolder = (folderId: string) => {
    setToolFolders((current) =>
      current.map((folder) =>
        folder.id === folderId
          ? { ...folder, collapsed: !folder.collapsed }
          : folder,
      ),
    );
  };

  const addTool = (id: string) => {
    const tool = SCREEN_TOOLS.find((item) => item.id === id);
    if (!tool || toolIds.includes(id)) return;
    setToolIds((current) => [...current, id]);
    setActivePreset("custom");
    setToast({
      id: Date.now(),
      text: t("{tool} добавлен в меню", { tool: t(tool.label) }),
      undo: () => {
        setToolIds((current) => current.filter((item) => item !== id));
        setToolFolders((current) =>
          current.map((folder) => ({
            ...folder,
            toolIds: folder.toolIds.filter((item) => item !== id),
          })),
        );
        setActivePreset("custom");
      },
    });
  };

  const removeTool = (id: string) => {
    const tool = SCREEN_TOOLS.find((item) => item.id === id);
    if (!tool) return;
    const previousFolderId = folderIdForTool(id);
    setToolIds((current) => current.filter((item) => item !== id));
    setToolFolders((current) =>
      current.map((folder) => ({
        ...folder,
        toolIds: folder.toolIds.filter((item) => item !== id),
      })),
    );
    setActivePreset("custom");
    setToast({
      id: Date.now(),
      text: t("{tool} убран из меню", { tool: t(tool.label) }),
      undo: () => {
        setToolIds((current) => (current.includes(id) ? current : [...current, id]));
        if (previousFolderId) {
          setToolFolders((current) =>
            current.map((folder) =>
              folder.id === previousFolderId
                ? { ...folder, toolIds: [...new Set([...folder.toolIds, id])] }
                : folder,
            ),
          );
        }
        setActivePreset("custom");
      },
    });
  };

  const toggleTool = (id: string) => {
    if (toolIds.includes(id)) removeTool(id);
    else addTool(id);
  };

  const paletteActions = useMemo(() => {
    const rows: { id: string; label: string; hint: string; run: () => void }[] = [];
    for (const item of CORE_NAV) {
      rows.push({
        id: `nav-${item.id}`,
        label: item.label,
        hint: t("Раздел"),
        run: () => {
          setPaletteOpen(false);
          navigateTo(item.id);
        },
      });
    }
    for (const tool of SCREEN_TOOLS) {
      rows.push({
        id: `tool-${tool.id}`,
        label: tool.label,
        hint: toolIds.includes(tool.id) ? t("В меню") : tool.hint,
        run: () => {
          setPaletteOpen(false);
          navigateTo(tool.target);
        },
      });
    }
    rows.push(
      {
        id: "new-project",
        label: t("Новый проект"),
        hint: t("Создать проект"),
        run: () => {
          setPaletteOpen(false);
          setNewProjectOpen(true);
        },
      },
      {
        id: "new-task",
        label: t("Новая задача"),
        hint: t("Создать и открыть канвас"),
        run: () => {
          setPaletteOpen(false);
          openTasks();
          setAutoCreateTask(true);
        },
      },
      {
        id: "new-chat",
        label: t("Новый чат с Kova"),
        hint: t("Открыть агент"),
        run: () => {
          setPaletteOpen(false);
          void beginChat();
        },
      },
      {
        id: "customize",
        label: t("Настроить меню"),
        hint: t("Инструменты Главной и сайдбара"),
        run: () => {
          setPaletteOpen(false);
          setCustomizeModal(true);
        },
      },
      {
        id: "reload",
        label: t("Обновить"),
        hint: t("Перечитать проект"),
        run: () => {
          setPaletteOpen(false);
          void load();
        },
      },
    );
    const query = paletteQuery.trim().toLowerCase();
    return rows.filter((row) => `${row.label} ${row.hint}`.toLowerCase().includes(query));
  }, [paletteQuery, beginChat, load, toolIds, activeChatId]);

  const renderTool = (id: string) => {
    const tool = SCREEN_TOOLS.find((item) => item.id === id);
    if (!tool) return null;
    return (
      <SortableTool
        key={tool.id}
        tool={tool}
        customizing={customizing}
        onOpen={() => navigateTo(tool.target)}
        onRemove={() => removeTool(tool.id)}
        count={tool.id === "review" ? reviewTasks.length : undefined}
        folderName={
          customizing
            ? toolFolders.find((folder) => folder.toolIds.includes(tool.id))?.name
            : undefined
        }
      />
    );
  };

  const renderNavTool = (id: string) => {
    const tool = SCREEN_TOOLS.find((item) => item.id === id);
    if (!tool) return null;
    const Icon = tool.icon;
    const active = isNavActive(tool.target);
    return (
      <button
        type="button"
        key={tool.id}
        className={`kh-nav-item${active ? " is-active" : ""}`}
        title={t(tool.label)}
        aria-current={active ? "page" : undefined}
        onClick={() => navigateTo(tool.target)}
      >
        <Icon size={15} />
        <span>{t(tool.label)}</span>
        {tool.agent ? <i className="kh-nav-ai">AI</i> : null}
        {tool.id === "review" && reviewTasks.length > 0 ? (
          <i className="kh-nav-badge">{reviewTasks.length}</i>
        ) : null}
      </button>
    );
  };

  const sidebarToolFolders = toolFolders
    .map((folder) => ({
      ...folder,
      tools: toolIds.filter((id) => folder.toolIds.includes(id)),
    }))
    .filter((folder) => folder.tools.length > 0);
  const groupedToolIds = new Set(
    sidebarToolFolders.flatMap((folder) => folder.tools),
  );
  const rootToolIds = toolIds.filter((id) => !groupedToolIds.has(id));

  const currentScreenTool =
    SCREEN_TOOLS.find((tool) => isNavActive(tool.target)) ?? null;

  const filteredScreenTools = useMemo(() => {
    const query = toolQuery.trim().toLowerCase();
    return SCREEN_TOOLS.filter((tool) =>
      `${tool.label} ${tool.hint}`.toLowerCase().includes(query),
    );
  }, [toolQuery]);

  const renderChat = (activeProject: ProjectResponse, visible: boolean) => (
    <ChatScreen
      key={activeProject.path}
      embedded
      visible={visible}
      providers={providers}
      defaultProvider={defaultProvider}
      tasks={tasks}
      engine={activeProject.project.engine}
      localOnly={activeProject.project.local_only}
      remoteConsents={activeProject.project.remote_consents}
      onGrantConsent={async (providerId) => {
        const consents = Array.from(
          new Set([...activeProject.project.remote_consents, providerId]),
        );
        const updated = await updateProject({ remote_consents: consents });
        setProject(updated);
      }}
      onProjectChanged={() => void load()}
      chatPreferences={chatPreferences}
      selection={chatSelection}
      launch={chatLaunch}
      onChatChange={onChatChange}
      onChatsChanged={setChats}
      onLaunchHandled={(key) =>
        setChatLaunch((current) => (current?.key === key ? null : current))
      }
      onOpenTask={(taskId) => openTaskCanvas(taskId, "chat")}
      onTaskCreated={(taskId) => openTaskCanvas(taskId, "chat")}
      onTasksChanged={() => void load()}
      onChatFinished={notifyChatFinished}
      onInternalLink={openInternalLink}
    />
  );

  return (
    <div
      className={`kh-app${panelOpen && project ? "" : " is-panel-closed"}${
        sidebarOpen ? "" : " is-sidebar-collapsed"
      }${chatMode ? " is-chat-mode" : ""}`}
      style={
        {
          "--kh-dock-width": `${dockWidth}px`,
          "--kh-fs": `${fontSize}px`,
          "--kh-font-scale": String(fontSize / 16),
        } as CSSProperties
      }
    >
      <aside className="kh-sidebar">
        <div className="kh-brand">
          <KovaLogo size={22} />
          <span>Kova Hub</span>
          <button
            type="button"
            className="kh-side-toggle"
            title={sidebarOpen ? t("Скрыть меню до иконок") : t("Показать меню")}
            aria-label={sidebarOpen ? t("Скрыть меню до иконок") : t("Показать меню")}
            onClick={() => setSidebarOpen((value) => !value)}
          >
            {sidebarOpen ? <PanelLeftClose size={16} /> : <PanelLeftOpen size={16} />}
          </button>
        </div>

        <Menu position="bottom-start" width={286} shadow="md">
          <Menu.Target>
            <UnstyledButton
              className="kh-workspace"
              title={project?.project.name ?? t("Проект")}
            >
              <span className="kh-workspace-mark">
                {project && engineBrand(project.project.engine) ? (
                  <BrandIcon name={engineBrand(project.project.engine)!} size={18} />
                ) : (
                  project?.project.name.slice(0, 1).toUpperCase() ?? "K"
                )}
              </span>
              <span className="kh-workspace-copy">
                <b>{project?.project.name ?? t("Нет проекта")}</b>
                <small>{project ? ENGINE_LABELS[project.project.engine] : "Workspace"}</small>
              </span>
              <ChevronDown size={14} />
            </UnstyledButton>
          </Menu.Target>
          <Menu.Dropdown className="kh-menu">
            <Menu.Label>{t("Проекты")}</Menu.Label>
            {projects.map((card) => (
              <Menu.Item
                key={card.id}
                leftSection={<FolderKanban size={14} />}
                rightSection={card.active ? <Check size={13} /> : null}
                onClick={() => void activateProject(card.id)}
              >
                {card.name}
              </Menu.Item>
            ))}
            {projects.length === 0 ? (
              <Menu.Item disabled>{t("Проектов пока нет")}</Menu.Item>
            ) : null}
            <Menu.Divider />
            <Menu.Item
              leftSection={<Plus size={14} />}
              onClick={() => setNewProjectOpen(true)}
            >
              {t("Новый проект")}
            </Menu.Item>
            <Menu.Item leftSection={<FolderPlus size={14} />} onClick={() => void openFolder()}>
              {t("Открыть папку")}
            </Menu.Item>
            <Menu.Item leftSection={<Layers size={14} />} onClick={() => openExtraPage("projects")}>
              {t("Все проекты")}
            </Menu.Item>
            {project ? (
              <Menu.Item
                leftSection={<SlidersHorizontal size={14} />}
                onClick={() => openExtraPage("project")}
              >
                {t("Настройки проекта")}
              </Menu.Item>
            ) : null}
          </Menu.Dropdown>
        </Menu>

        <ScrollArea className="kh-side-scroll" type="never">
          <nav className="kh-nav">
            <div className="kh-nav-group">
              {CORE_NAV.map((item) => {
                const Icon = item.icon;
                const active = isNavActive(item.id);
                return (
                  <button
                    type="button"
                    key={item.id}
                    className={`kh-nav-item${active ? " is-active" : ""}`}
                    title={t(item.label)}
                    aria-current={active ? "page" : undefined}
                    onClick={() => navigateTo(item.id)}
                  >
                    <Icon size={15} />
                    <span>{t(item.label)}</span>
                    {item.id === t("Задачи") && activeTasks.length > 0 ? (
                      <i className="kh-nav-badge">{activeTasks.length}</i>
                    ) : null}
                  </button>
                );
              })}
            </div>

            <div className="kh-nav-group">
              <div className="kh-nav-label-row">
                <button
                  type="button"
                  className="kh-nav-label"
                  aria-expanded={!closedGroups.tools}
                  onClick={() =>
                    setClosedGroups((current) => ({
                      ...current,
                      tools: !current.tools,
                    }))
                  }
                >
                  <span>{t("Инструменты")}</span>
                  <ChevronDown
                    size={12}
                    className={closedGroups.tools ? "is-closed" : ""}
                  />
                </button>
                <Tooltip label={t("Добавить инструмент")}>
                  <ActionIcon
                    variant="subtle"
                    color="gray"
                    size="sm"
                    className="kh-nav-add"
                    onClick={() => setCustomizeModal(true)}
                    aria-label={t("Добавить инструмент")}
                  >
                    <Plus size={13} />
                  </ActionIcon>
                </Tooltip>
              </div>
              <div className={`kh-nav-items${closedGroups.tools ? " is-closed" : ""}`}>
                {rootToolIds.map(renderNavTool)}
                {sidebarToolFolders.map((folder) => (
                  <div className="kh-nav-folder" key={folder.id}>
                    <button
                      type="button"
                      className="kh-nav-folder-head"
                      aria-expanded={!folder.collapsed}
                      onClick={() => toggleToolFolder(folder.id)}
                    >
                      {folder.collapsed ? (
                        <FolderKanban size={14} />
                      ) : (
                        <FolderOpen size={14} />
                      )}
                      <span title={folder.name}>{folder.name || t("Папка")}</span>
                      <small>{folder.tools.length}</small>
                      <ChevronDown
                        size={12}
                        className={folder.collapsed ? "is-closed" : ""}
                      />
                    </button>
                    {folder.collapsed && sidebarOpen ? null : (
                      <div className="kh-nav-folder-items">
                        {folder.tools.map(renderNavTool)}
                      </div>
                    )}
                  </div>
                ))}
                {toolIds.length === 0 ? (
                  <button
                    type="button"
                    className="kh-nav-item kh-nav-empty"
                    onClick={() => setCustomizeModal(true)}
                  >
                    <Plus size={15} />
                    <span>{t("Добавить инструмент")}</span>
                  </button>
                ) : null}
                <button
                  type="button"
                  className="kh-nav-item kh-nav-all"
                  title={t("Добавить или убрать инструменты")}
                  onClick={() => setCustomizeModal(true)}
                >
                  <Boxes size={15} />
                  <span>{t("Все инструменты")}</span>
                </button>
              </div>
            </div>
          </nav>

        </ScrollArea>

        <div className="kh-side-footer">
          <ConnectionsPopover
            coreOnline={coreOnline}
            project={project}
            onRefreshCore={() => load()}
            onOpenDoctor={() => openExtraPage("doctor")}
          />
        </div>
      </aside>

      <main className="kh-main">
        <header className="kh-topbar">
          {chatMode || canvasTaskId ? (
            <Tooltip label={canvasTaskId ? t("Назад") : t("На главную")}>
              <ActionIcon
                variant="subtle"
                color="kova"
                className="kh-icon kh-back"
                onClick={canvasTaskId ? closeTaskCanvas : goHome}
                aria-label={canvasTaskId ? t("Назад") : t("На главную")}
              >
                <ArrowLeft size={17} />
              </ActionIcon>
            </Tooltip>
          ) : null}
          <div className="kh-breadcrumbs">
            <span>{project?.project.name ?? "Kova"}</span>
            <ChevronDown size={12} className="kh-breadcrumb-sep" />
            <b>
              {canvasTaskId
                ? canvasTask?.title ?? t("Задача")
                : chatMode
                  ? t("Чат")
                  : tasksOpen
                    ? t("Задачи")
                    : filesOpen
                      ? t("Файлы")
                      : memoryOpen
                        ? t("Память")
                        : agentsOpen
                          ? t("Агенты")
                          : assetsOpen
                            ? t("Ассеты")
                            : reviewOpen
                              ? t("Review")
                              : snapshotsOpen
                                ? t("Снапшоты")
                                : teamOpen
                                  ? t("Команда проекта")
                                  : safetyOpen
                                    ? t("Защита")
                                    : extraPage
                                      ? t(EXTRA_LABELS[extraPage])
                                      : workflowsOpen
                                    ? t("Workflows")
                                    : t("Главная")}
            </b>
          </div>
          <button
            type="button"
            className="kh-search"
            title={t("Поиск и команды")}
            onClick={() => {
              setPaletteQuery("");
              setPaletteOpen(true);
            }}
          >
            <Search size={15} />
            <span>{t("Поиск и команды")}</span>
            <kbd>Ctrl K</kbd>
          </button>
          <div className="kh-top-actions">
            {currentScreenTool ? (
              <Tooltip
                label={
                  toolIds.includes(currentScreenTool.id)
                    ? t("Убрать из меню")
                    : t("Показать в меню")
                }
              >
                <ActionIcon
                  variant="subtle"
                  color={toolIds.includes(currentScreenTool.id) ? "kova" : "gray"}
                  className="kh-icon"
                  onClick={() => toggleTool(currentScreenTool.id)}
                  aria-label={
                    toolIds.includes(currentScreenTool.id)
                      ? t("Убрать из меню")
                      : t("Показать в меню")
                  }
                >
                  {toolIds.includes(currentScreenTool.id) ? (
                    <Pin size={16} />
                  ) : (
                    <PinOff size={16} />
                  )}
                </ActionIcon>
              </Tooltip>
            ) : null}
            <Tooltip label={t("Уведомления")}>
              <ActionIcon
                variant="subtle"
                color="gray"
                className="kh-icon"
                aria-label={t("Уведомления")}
                onClick={() => setNotificationsOpen(true)}
              >
                <Bell size={17} />
                {alertCount > 0 ? <i className="kh-notify-dot" /> : null}
              </ActionIcon>
            </Tooltip>
            <Tooltip label={theme === "dark" ? t("Светлая тема") : t("Тёмная тема")}>
              <ActionIcon
                variant="subtle"
                color="gray"
                className="kh-icon"
                onClick={() => setTheme((value) => (value === "dark" ? "light" : "dark"))}
                aria-label={theme === "dark" ? t("Включить светлую тему") : t("Включить тёмную тему")}
              >
                {theme === "dark" ? <Sun size={17} /> : <Moon size={17} />}
              </ActionIcon>
            </Tooltip>
            <Tooltip label={t("Настройки")}>
              <ActionIcon
                variant="subtle"
                color="gray"
                className="kh-icon"
                onClick={() => openExtraPage("settings")}
                aria-label={t("Настройки")}
              >
                <Settings size={17} />
              </ActionIcon>
            </Tooltip>

            <Tooltip label={panelOpen ? t("Скрыть панель") : t("Показать панель")}>
              <ActionIcon
                variant="subtle"
                color="kova"
                className="kh-icon"
                onClick={() => setPanelOpen((value) => !value)}
                aria-label={panelOpen ? t("Скрыть боковую панель") : t("Показать боковую панель")}
              >
                {panelOpen ? <PanelRightClose size={17} /> : <PanelRightOpen size={17} />}
              </ActionIcon>
            </Tooltip>
          </div>
        </header>

        {error ? (
          <div className="kh-error">
            <AlertCircle size={15} />
            <span>{error}</span>
            <button type="button" className="kh-retry" onClick={() => void load()}>
              
              {t("Повторить")}
            </button>
            <button type="button" onClick={() => setError("")}>
              <X size={13} />
            </button>
          </div>
        ) : null}

        {loading && !project ? (
          <div className="kh-loading">
            <Loader color="kova" size="sm" />
            <span>{t("Загружаю проект…")}</span>
          </div>
        ) : !project ? (
          <ScrollArea className="kh-content" type="never">
            <div className="kh-welcome">
              <span className="kh-eyebrow">
                <Sparkles size={13} />
                
                {t("ЛОКАЛЬНЫЙ WORKSPACE")}
              </span>
              <h1>{t("Начнём с проекта")}</h1>
              <p>
                
                {t("Создай новый проект или открой существующий. Kova держит рядом задачи, ассеты, Review и AI — без облака и лишних сервисов.")}
              </p>
              <p className="kh-welcome-note">
                
                {t("Kova уже работает после установки. Node.js, Python и зависимости нужны только самому проекту — после открытия папки Kova покажет, чего не хватает.")}
              </p>
              <div className="kh-welcome-actions">
                <Button color="kova" leftSection={<Plus size={15} />} onClick={() => setNewProjectOpen(true)}>
                  
                  {t("Создать проект")}
                </Button>
                <Button variant="default" leftSection={<FolderOpen size={15} />} onClick={() => void openFolder()}>
                  
                  {t("Открыть папку")}
                </Button>
                <Button variant="default" leftSection={<FolderKanban size={15} />} onClick={() => openExtraPage("projects")}>
                  
                  {t("Все проекты")}
                </Button>
              </div>
            </div>
          </ScrollArea>
        ) : (
          <div className="kh-stage">
            <div className={`kh-home-view${chatMode || canvasTaskId ? " is-hidden" : ""}`}>
              <ScrollArea className="kh-content" type="never">
                <div className="kh-content-inner">
              {filesOpen ? (
                <FilesScreen key={filesInitialPath || "root"} project={project} initialPath={filesInitialPath} />
              ) : memoryOpen ? (
                <MemoryScreen
                  project={project}
                  onOpenTask={(taskId) => openTaskCanvas(taskId, "memory")}
                  onOpenFile={(path) => openFiles(path)}
                />
              ) : agentsOpen ? (
                <AgentsPreview
                  providers={providers}
                  defaultProvider={defaultProvider}
                  project={project}
                  onRefresh={() => load()}
                  onOpenPackages={openPackages}
                  onOpenTask={(taskId) => openTaskCanvas(taskId, "home")}
                />
              ) : assetsOpen ? (
                <AssetsScreen
                  project={project}
                  assets={assets}
                  tasks={tasks}
                  onChanged={() => void load()}
                  onOpenTask={(taskId) => openTaskCanvas(taskId, "assets")}
                  onOpenFile={(path) => openFiles(path)}
                />
              ) : reviewOpen ? (
                <ReviewScreen
                  tasks={tasks}
                  onOpenTask={(taskId) => openTaskCanvas(taskId, "review")}
                  onChanged={() => void load()}
                />
              ) : snapshotsOpen ? (
                <SnapshotsScreen project={project} onChanged={() => void load()} />
              ) : teamOpen ? (
                <TeamScreen onChanged={() => void load()} />
              ) : safetyOpen ? (
                <SafetyScreen
                  project={project}
                  onChanged={() => void load()}
                  onOpenSnapshots={openSnapshots}
                />
              ) : extraPage === "project" ? (
                <ProjectScreen
                  onStartGrill={() =>
                    void beginChat(
                      t(
                        "Проведи Grill Me для этого проекта. Не пиши код. Задавай вопросы по одному, предлагай варианты и в конце собери Project Brief, Feature Map, стек, архитектуру, паки и первые задачи. Ничего не записывай без подтверждения.",
                      ),
                      [],
                      ["grill-me"],
                    )
                  }
                />
              ) : extraPage === "skills" ? (
                <SkillsPage tasks={tasks} onOpenTask={(taskId) => openTaskCanvas(taskId, "home")} />
              ) : extraPage === "packages" ? (
                <PackagesPage initialQuery={packagesQuery} />
              ) : extraPage === "diary" ? (
                <DiaryPage />
              ) : extraPage === "editor" ? (
                <EditorPage projectPath={project.path} />
              ) : extraPage === "night" ? (
                <NightShiftPage
                  tasks={tasks}
                  providers={providers}
                  onOpenTask={(taskId) => openTaskCanvas(taskId, "night")}
                  onChanged={() => void load()}
                />
              ) : extraPage === "doctor" ? (
                <DoctorPage />
              ) : extraPage === "projects" ? (
                <ProjectsPage
                  onOpened={() => {
                    goHome();
                    void load();
                  }}
                  onActiveChanged={() => {
                    resetChatView();
                    void load();
                  }}
                />
              ) : extraPage === "docs" ? (
                <DocsScreen onStartOnboarding={restartOnboarding} focusTopic={docsFocus} focusVideo={docsVideoFocus} />
              ) : extraPage === "settings" ? (
                <SettingsPage
                  onChatPreferences={setChatPreferences}
                  onOpenHelp={() => openDocs()}
                />
              ) : tasksOpen ? (
                <TasksScreen
                  project={project}
                  tasks={tasks}
                  autoCreate={autoCreateTask}
                  onAutoCreateHandled={() => setAutoCreateTask(false)}
                  onOpenTask={(taskId) => openTaskCanvas(taskId, "tasks")}
                  onOpenWorkflows={openWorkflows}
                  onChanged={() => void load()}
                />
              ) : workflowsOpen ? (
                <WorkflowsScreen
                  project={project}
                  onOpenTask={(taskId) => openTaskCanvas(taskId, "workflows")}
                  onChanged={() => void load()}
                />
              ) : (
                <>
              <section className="kh-hero">
                <span className="kh-eyebrow">
                  <span className="kh-live-dot" />
                  {project.project.name} · {ENGINE_LABELS[project.project.engine]}
                </span>
                <h1>{t("Что делаем сегодня?")}</h1>
                <p>
                  {t("Опиши идею, задачу или изменение. Kova уже знает проект и подключит нужные инструменты.")}
                </p>

                <ProjectReadinessCard
                  readiness={readiness}
                  loading={readinessLoading}
                  onRefresh={() => void refreshReadiness()}
                  onOpenDocs={() => openDocs()}
                />

                <div className="kh-composer">
                  <Textarea
                    value={composer}
                    onChange={(event) => {
                      const value = event.currentTarget.value;
                      setComposer(value);
                      const commandMode = /^\/[a-z-]*$/i.test(value);
                      setHomeSlashOpen(commandMode);
                      if (commandMode) setHomeSlashIndex(0);
                    }}
                    onKeyDown={onComposerKey}
                    onPaste={(event) => void onHomePaste(event)}
                    autosize
                    minRows={2}
                    maxRows={6}
                    variant="unstyled"
                    placeholder={t("Например: проверь ассет, разбери задачу или предложи план на неделю…")}
                    classNames={{ input: "kh-composer-input" }}
                  />
                  {homeSkills.length ? (
                    <div className="kh-home-skill-chips chat-skill-chips">
                      {homeSkillList
                        .filter((skill) => homeSkills.includes(skill.name))
                        .map((skill) => (
                          <span className="chat-skill-chip" key={skill.id}>
                            <Wand2 size={11} />
                            <span>{skill.name}</span>
                            <button
                              type="button"
                              title={t("Убрать скилл")}
                              onClick={() => toggleHomeSkill(skill.name)}
                            >
                              <X size={11} />
                            </button>
                          </span>
                        ))}
                    </div>
                  ) : null}
                  {homeSlashOpen ? (
                    <div className="chat-slash-menu kh-home-slash-menu">
                      <div className="chat-slash-head">
                        <Command size={13} />
                        <b>{t("Команды")}</b>
                        <small>{t("Enter — выбрать · Esc — закрыть")}</small>
                      </div>
                      {homeCommands.map((command, index) => (
                        <button
                          type="button"
                          key={command.id}
                          className={`chat-slash-item${index === homeSlashIndex ? " is-active" : ""}`}
                          onMouseEnter={() => setHomeSlashIndex(index)}
                          onClick={() => executeHomeSlash(command.id)}
                        >
                          <code>{command.label}</code>
                          <span>{t(command.hint)}</span>
                        </button>
                      ))}
                    </div>
                  ) : null}
                  {homePending.length ? (
                    <div className="kh-home-attachments">
                      {homePending.map((item, index) => (
                        <div
                          className={`kh-home-attachment${
                            item.lines > 100 ? " is-large" : ""
                          }`}
                          key={`${item.name}-${index}`}
                        >
                          <button
                            type="button"
                            className="kh-home-attachment-main"
                            title={t("Открыть и прочитать")}
                            onClick={() =>
                              setHomePreview({
                                name: item.name,
                                mime: item.mime,
                                size: item.size,
                                kind: item.kind,
                                text: item.text,
                                lines: item.lines,
                                truncated: item.truncated,
                                dataUrl: item.dataUrl,
                              })
                            }
                          >
                            {item.kind === "image" ? (
                              <img src={item.dataUrl} alt={item.name} />
                            ) : (
                              <span className="kh-home-attachment-doc">
                                <FileText size={item.lines > 100 ? 20 : 15} />
                              </span>
                            )}
                            <span>
                              <b>{item.name}</b>
                              <small>
                                {item.lines
                                  ? `${item.lines} ${t("строк")}`
                                  : `${Math.max(1, Math.round(item.size / 1024))} ${t("КБ")}`}
                              </small>
                            </span>
                          </button>
                          <button
                            type="button"
                            className="kh-home-attachment-remove"
                            title={t("Убрать файл")}
                            onClick={() =>
                              setHomePending((current) =>
                                current.filter((_, itemIndex) => itemIndex !== index),
                              )
                            }
                          >
                            <X size={12} />
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : null}
                  <div className="kh-composer-bottom">
                    <div className="kh-composer-tools">
                      <Tooltip label={t("Прикрепить файлы (до 20)")}>
                        <ActionIcon
                          variant="subtle"
                          color="gray"
                          size="sm"
                          aria-label={t("Вложения")}
                          onClick={() => void attachHomeFiles()}
                        >
                          <Paperclip size={15} />
                        </ActionIcon>
                      </Tooltip>
                      <Tooltip
                        label={
                          homeSpeech.listening
                            ? t("Остановить голосовой ввод")
                            : t("Голосовой ввод")
                        }
                      >
                        <ActionIcon
                          variant="subtle"
                          color={homeSpeech.listening ? "kova" : "gray"}
                          size="sm"
                          aria-label={t("Голосовой ввод")}
                          disabled={!homeSpeech.supported || chatComposerBusy}
                          onClick={toggleHomeVoice}
                          className={homeSpeech.listening ? "kh-mic-active" : ""}
                        >
                          <Mic size={15} />
                        </ActionIcon>
                      </Tooltip>
                      <Tooltip label={t("Скиллы для чата")}>
                        <ActionIcon
                          variant="subtle"
                          color={homeSkills.length ? "kova" : "gray"}
                          size="sm"
                          aria-label={t("Скиллы для чата")}
                          onClick={() => {
                            setHomeSkillOpen(true);
                            setHomeSkillQuery("");
                          }}
                        >
                          <Wand2 size={15} />
                        </ActionIcon>
                      </Tooltip>
                      <button
                        type="button"
                        className="kh-context-chip"
                        title={t("Открыть память и контекст проекта")}
                        onClick={openMemory}
                      >
                        <span />
                        {t("Контекст проекта")}
                        <ChevronRight size={11} />
                      </button>
                    </div>
                    <div className="kh-composer-end">
                      <Popover
                        opened={homeModelOpen}
                        onChange={setHomeModelOpen}
                        position="top-end"
                        width={440}
                        shadow="md"
                        closeOnClickOutside={false}
                        closeOnEscape
                      >
                        <Popover.Target>
                          <button
                            type="button"
                            className="kh-home-model-pill"
                            disabled={!homeProvider}
                            onClick={() => setHomeModelOpen((value) => !value)}
                            title={t("Провайдер, модель и effort для нового чата")}
                          >
                            <b>{homeProvider?.name ?? t("Модель")}</b>
                            <small>
                              {homeCatalogModel?.name ||
                                shortModelName(homeModel) ||
                                t("По умолчанию")}{" "}
                              · {homeEffort === "auto" ? "Auto" : homeEffort}
                            </small>
                            <ChevronDown size={12} />
                          </button>
                        </Popover.Target>
                        <Popover.Dropdown className="kh-home-model-popover">
                          <div className="chat-picker kh-home-model-picker">
                            <div className="chat-picker-head">
                              <b>{t("Модель и рассуждение")}</b>
                              <button
                                type="button"
                                onClick={() => setHomeModelOpen(false)}
                                title={t("Закрыть")}
                              >
                                <X size={15} />
                              </button>
                            </div>
                            <label className="chat-picker-label">
                              
                              {t("Провайдер")}
                              <select
                                value={homeProvider?.id ?? ""}
                                onChange={(event) =>
                                  changeHomeProvider(event.currentTarget.value)
                                }
                              >
                                {availableProviders.map((provider) => (
                                  <option key={provider.id} value={provider.id}>
                                    {provider.name}
                                  </option>
                                ))}
                              </select>
                            </label>
                            <label className="chat-picker-label">
                              {t("Модель")}
                              <input
                                type="search"
                                value={homeModelQuery}
                                placeholder={t("Поиск модели…")}
                                onChange={(event) =>
                                  setHomeModelQuery(event.currentTarget.value)
                                }
                              />
                            </label>
                            <div className="chat-model-list">
                              {homeCatalogLoading ? (
                                <small>{t("Загрузка моделей…")}</small>
                              ) : null}
                              {!homeCatalogLoading &&
                                filteredHomeCatalog.map((group) => (
                                  <div className="chat-model-group" key={group.id}>
                                    <div className="chat-model-group-head">
                                      <span>{group.label}</span>
                                      <b>{group.models.length}</b>
                                    </div>
                                    {group.models.map((model) => (
                                      <button
                                        type="button"
                                        key={model.id}
                                        className={
                                          model.id === homeModel ? "is-active" : ""
                                        }
                                        onClick={() => selectHomeModel(model)}
                                      >
                                        <span>{model.name}</span>
                                        {model.free ? <em>Free</em> : null}
                                        {model.id === homeModel ? (
                                          <Check size={13} />
                                        ) : null}
                                      </button>
                                    ))}
                                  </div>
                                ))}
                              {!homeCatalogLoading &&
                              filteredHomeCatalog.length === 0 ? (
                                <small>
                                  {homeCatalog.length === 0
                                    ? t("У провайдера нет списка моделей — используется модель по умолчанию.")
                                    : t("Ничего не найдено.")}
                                </small>
                              ) : null}
                            </div>
                            <div className="chat-effort">
                              <small>Effort</small>
                              {homeEffortOptions.length > 1 ? (
                                <div className="chat-effort-buttons">
                                  {homeEffortOptions.map((item) => (
                                    <button
                                      type="button"
                                      key={item}
                                      className={
                                        homeEffort === item ? "is-active" : ""
                                      }
                                      onClick={() =>
                                        updateHomeProfile({ effort: item })
                                      }
                                    >
                                      {item === "auto" ? "Auto" : item}
                                    </button>
                                  ))}
                                </div>
                              ) : (
                                <small className="chat-effort-note">
                                  
                                  {t("У этой модели нет отдельных уровней effort — используется Auto.")}
                                </small>
                              )}
                            </div>
                            <button
                              type="button"
                              className="chat-reset-defaults"
                              onClick={resetHomeProfile}
                            >
                              
                              {t("Сбросить к настройкам по умолчанию")}
                            </button>
                          </div>
                        </Popover.Dropdown>
                      </Popover>
                      <Tooltip label={t("Спросить Kova")}>
                        <ActionIcon
                          type="button"
                          color="kova"
                          variant="filled"
                          size="lg"
                          className="kh-composer-send"
                          aria-label={t("Спросить Kova")}
                          onClick={() => ask()}
                          disabled={
                            (!composer.trim() && homePending.length === 0) ||
                            chatComposerBusy
                          }
                        >
                          {chatComposerBusy ? (
                            <Loader size={14} color="dark" />
                          ) : (
                            <ArrowUp size={16} />
                          )}
                        </ActionIcon>
                      </Tooltip>
                    </div>
                  </div>
                </div>

                <div className="kh-quick">
                  <button type="button" onClick={() => ask(t("Напомни проект: что это, что сделано и что дальше."))}>
                    <Wand2 size={13} />
                    {t("Напомни проект")}
                  </button>
                  <button type="button" onClick={() => ask(t("Что делать дальше? Предложи следующий шаг с критериями."))}>
                    <ArrowUp size={13} />
                    {t("Что дальше?")}
                  </button>
                  <button type="button" onClick={() => ask(t("Предложи план задач на ближайший этап."))}>
                    <ListChecks size={13} />
                    {t("Предложи план")}
                  </button>
                </div>
              </section>

              <section className="kh-quick-actions" aria-label={t("Быстрые действия")}>
                <span>{t("Быстро")}</span>
                <div>
                  <button
                    type="button"
                    onClick={() => {
                      openTasks();
                      setAutoCreateTask(true);
                    }}
                  >
                    <ListChecks size={14} />
                    {t("Создать задачу")}
                  </button>
                  <button type="button" onClick={() => openAssets()}>
                    <BoxIcon size={14} />
                    {t("Импорт ассета")}
                  </button>
                  <button type="button" onClick={() => openSnapshots()}>
                    <Camera size={14} />
                    {t("Снапшот")}
                  </button>
                  {project?.project.engine === "blender" ? (
                    <button type="button" onClick={() => openAssets()}>
                      <Layers size={14} />
                      Blender
                    </button>
                  ) : null}
                </div>
              </section>

              <section className="kh-tools-section">
                <div className="kh-tools-head">
                  <div>
                    <h2>{t("Мои инструменты")}</h2>
                    <span>
                      {toolIds.length} {t("в меню")} · {activeTasks.length} {t("в работе")} ·{" "}
                      {reviewTasks.length} {t("на ревью")} · {assets.length}{" "}
                      {tp(assets.length, ["ассет", "ассета", "ассетов"], "asset", "assets")}
                    </span>
                  </div>
                  <div className="kh-tools-actions">
                    {customizing ? (
                      <>
                        <Tooltip label={t("Отмена")}>
                          <ActionIcon
                            variant="subtle"
                            color="gray"
                            size="md"
                            onClick={() => setCustomizing(false)}
                            aria-label={t("Отмена")}
                          >
                            <X size={17} />
                          </ActionIcon>
                        </Tooltip>
                        <Tooltip label={t("Готово")}>
                          <ActionIcon
                            variant="subtle"
                            color="kova"
                            size="md"
                            onClick={() => setCustomizing(false)}
                            aria-label={t("Готово")}
                          >
                            <Check size={17} />
                          </ActionIcon>
                        </Tooltip>
                      </>
                    ) : (
                      <Tooltip label={t("Настроить меню")}>
                        <ActionIcon
                          variant="subtle"
                          color="kova"
                          size="md"
                          onClick={() => setCustomizing(true)}
                          aria-label={t("Настроить меню")}
                        >
                          <SlidersHorizontal size={17} />
                        </ActionIcon>
                      </Tooltip>
                    )}
                    <Tooltip label={t("Все инструменты")}>
                      <ActionIcon
                        variant="subtle"
                        color="kova"
                        size="md"
                        onClick={() => setCustomizeModal(true)}
                        aria-label={t("Все инструменты")}
                      >
                        <Boxes size={17} />
                      </ActionIcon>
                    </Tooltip>
                  </div>
                </div>

                {customizing ? (
                  <div className="kh-presets">
                    <span>{t("Готовые наборы:")}</span>
                    {PRESETS.map((preset) => (
                      <button
                        type="button"
                        key={preset.id}
                        className={activePreset === preset.id ? "is-active" : ""}
                        onClick={() => applyPreset(preset.id)}
                      >
                        {t(preset.label)}
                      </button>
                    ))}
                    <button
                      type="button"
                      className={activePreset === "custom" ? "is-active" : ""}
                      onClick={() => setActivePreset("custom")}
                    >
                      
                      {t("Свой вид")}
                    </button>
                  </div>
                ) : null}

                <DndContext sensors={sensors} collisionDetection={toolCollisionDetection} onDragEnd={onDragEnd}>
                  {customizing ? (
                    <div className="kh-tool-folders-panel">
                      <div className="kh-tool-folders-panel-head">
                        <b>
                          <FolderKanban size={13} />
                          {t("Папки")}
                        </b>
                        <span>{t("Перетащи инструмент в папку")}</span>
                      </div>
                      <div className="kh-tool-folder-zones">
                        {toolFolders.map((folder) => (
                          <ToolFolderZone
                            key={folder.id}
                            id={`folder:${folder.id}`}
                            name={folder.name}
                            count={
                              toolIds.filter((id) => folder.toolIds.includes(id))
                                .length
                            }
                            onRename={(value) => renameToolFolder(folder.id, value)}
                            onDelete={() => deleteToolFolder(folder.id)}
                          />
                        ))}
                        <ToolFolderZone
                          id="folder:none"
                          root
                          name={t("Без папки")}
                          count={rootToolIds.length}
                        />
                      </div>
                      <div className="kh-tool-folder-create">
                        <TextInput
                          value={folderDraft}
                          maxLength={MAX_TOOL_FOLDER_NAME}
                          placeholder={t("Название папки (до 20 символов)")}
                          leftSection={<FolderPlus size={14} />}
                          onChange={(event) =>
                            setFolderDraft(event.currentTarget.value)
                          }
                          onKeyDown={(event) => {
                            if (event.key === "Enter") {
                              event.preventDefault();
                              createToolFolder();
                            }
                          }}
                        />
                        <Button
                          variant="default"
                          leftSection={<FolderPlus size={14} />}
                          disabled={!folderDraft.trim()}
                          onClick={createToolFolder}
                        >
                          {t("Создать папку")}
                        </Button>
                      </div>
                    </div>
                  ) : null}
                  <SortableContext items={toolIds} strategy={rectSortingStrategy}>
                    <div className={`kh-tools-grid${customizing ? " is-editing" : ""}`}>
                      {toolIds.map((id) => renderTool(id))}
                      {!customizing && toolIds.length === 0 ? (
                        <button
                          type="button"
                          className="kh-tool kh-tool-add"
                          onClick={() => setCustomizeModal(true)}
                        >
                          <Plus size={17} />
                          <span>{t("Добавить инструмент")}</span>
                        </button>
                      ) : null}
                      {customizing ? (
                        <button
                          type="button"
                          className="kh-tool kh-tool-add"
                          onClick={() => setCustomizeModal(true)}
                        >
                          <Plus size={17} />
                          <span>{t("Добавить инструмент")}</span>
                        </button>
                      ) : null}
                    </div>
                  </SortableContext>
                </DndContext>

                <div className="kh-pulse">
                  <div>
                    <span>{t("В работе")}</span>
                    <b>{activeTasks.length}</b>
                  </div>
                  <div>
                    <span>{t("На ревью")}</span>
                    <b>{reviewTasks.length}</b>
                  </div>
                  <div>
                    <span>{t("Готово")}</span>
                    <b>{completedTasks.length}</b>
                  </div>
                  <div>
                    <span>{t("Ассеты")}</span>
                    <b>{assets.length}</b>
                  </div>
                  <button type="button" onClick={openReview}>
                    {t("Открыть Review")}
                    <ArrowUp size={13} className="kh-rotate-45" />
                  </button>
                </div>
              </section>
                </>
              )}
                </div>
              </ScrollArea>
            </div>
            {!canvasTaskId ? (
              <div className={`kh-chat-canvas${chatMode ? "" : " is-hidden"}`}>
                {renderChat(project, chatMode)}
              </div>
            ) : null}
            {canvasTaskId ? (
              <div className="kh-task-canvas">
                <TaskCanvas
                  key={canvasTaskId}
                  taskId={canvasTaskId}
                  project={project}
                  tasks={tasks}
                  assets={assets}
                  providers={providers}
                  defaultProvider={defaultProvider}
                  onClose={closeTaskCanvas}
                  onChanged={() => void load()}
                  onOpenFile={(path) => {
                    setCanvasTaskId(null);
                    openFiles(path);
                  }}
                  onFollowUpCreated={(taskId) => openTaskCanvas(taskId, canvasReturnView)}
                  onOpenSection={(section) => openSection(section)}
                />
              </div>
            ) : null}
          </div>
        )}
      </main>

      {panelOpen && project ? (
        <aside className="kh-dock">
          <div
            className="kh-dock-resizer"
            onPointerDown={startResize}
            onDoubleClick={() => setDockWidth(Math.min(320, dockMaxWidth()))}
            title={t("Потяни, чтобы изменить ширину панели. Двойной клик — сброс.")}
          />
          {canvasTaskId ? (
            <div className="kh-task-chat">{renderChat(project, true)}</div>
          ) : chatMode ? (
            <ChatSessions
              project={project!}
              chats={chats}
              activeChatId={activeChatId}
              onNewChat={() => void beginChat()}
              onOpenChat={openChatSession}
              onDeleted={(id) => {
                if (activeChatId === id) {
                  setActiveChatId("");
                  setChatSelection(null);
                  goHome();
                }
                void refreshChats();
              }}
              onOpenHistory={() => setChatHistoryOpen(true)}
              onHome={goHome}
            />
          ) : (
            <ProjectPulse
              project={project!}
              tasks={tasks}
              assets={assets}
              chats={chats}
              onNewChat={() => void beginChat()}
              onOpenChat={openChatSession}
              onOpenTask={(taskId) => openTaskCanvas(taskId, "home")}
              onOpenTasks={openTasks}
              onOpenSection={(section) => openSection(section)}
              onRefresh={() => load()}
            />
          )}
        </aside>
      ) : null}

      <Modal
        opened={customizeModal}
        onClose={() => {
          setCustomizeModal(false);
          setToolQuery("");
        }}
        title={t("Мои инструменты")}
        centered
        size="lg"
        classNames={{ content: "kh-modal", header: "kh-modal-head", title: "kh-modal-title" }}
      >
        <Text className="kh-modal-hint">
          
          {t("Выбранные инструменты видны на Главной и в боковом меню. Порядок и папки настраиваются в режиме «Настроить меню» на Главной.")}
        </Text>
        <TextInput
          className="kh-tool-search"
          placeholder={t("Поиск инструмента…")}
          leftSection={<Search size={14} />}
          value={toolQuery}
          onChange={(event) => setToolQuery(event.currentTarget.value)}
        />
        <div className="kh-tool-catalog">
          {TOOL_CATEGORIES.map((category) => {
            const rows = filteredScreenTools.filter(
              (tool) => tool.category === category.id,
            );
            if (rows.length === 0) return null;
            return (
              <div className="kh-tool-category" key={category.id}>
                <span>{t(category.label)}</span>
                <div className="kh-tool-picker">
                  {rows.map((tool) => {
                    const Icon = tool.icon;
                    const added = toolIds.includes(tool.id);
                    return (
                      <div
                        className={`kh-tool-pick${added ? " is-added" : ""}`}
                        key={tool.id}
                      >
                        <button
                          type="button"
                          className="kh-tool-pick-main"
                          onClick={() =>
                            added ? removeTool(tool.id) : addTool(tool.id)
                          }
                        >
                          <span className="kh-tool-pick-icon">
                            <Icon size={15} />
                          </span>
                          <span>
                            <b>{t(tool.label)}</b>
                            <small>{t(tool.hint)}</small>
                          </span>
                          {added ? <Check size={15} /> : <Plus size={15} />}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
          {filteredScreenTools.length === 0 ? (
            <Text className="kh-modal-hint">{t("Ничего не найдено.")}</Text>
          ) : null}
        </div>
        <div className="kh-modal-actions kh-tool-picker-foot">
          <span>{toolIds.length} {t("в меню")} · {t("быстрые действия всегда на Главной")}</span>
          <Button
            color="kova"
            onClick={() => {
              setCustomizeModal(false);
              setToolQuery("");
            }}
          >
            
            {t("Готово")}
          </Button>
        </div>
      </Modal>

      <Modal
        opened={newProjectOpen}
        onClose={() => setNewProjectOpen(false)}
        title={t("Новый проект")}
        centered
        size="md"
        classNames={{ content: "kh-modal", header: "kh-modal-head", title: "kh-modal-title" }}
      >
        <Stack gap="sm">
          <TextInput
            label={t("Название")}
            placeholder={t("Например: Blade Evolve")}
            value={newProjectName}
            onChange={(event) => setNewProjectName(event.currentTarget.value)}
            data-autofocus
          />
          <Select
            label={t("Движок")}
            data={ENGINES.map((engine) => ({ ...engine, label: t(engine.label) }))}
            value={newProjectEngine}
            onChange={(value) => value && setNewProjectEngine(value as Engine)}
            allowDeselect={false}
            classNames={{ dropdown: "kh-select-dropdown", option: "kh-select-option" }}
          />
          <Text className="kh-modal-hint">
            
            {t("Kova создаст папку и служебный `.hub`. Сам движок и зависимости проекта устанавливаются отдельно — после создания проверь «Готовность проекта» на Главной.")}
          </Text>
          <div className="kh-modal-actions">
            <Button variant="default" onClick={() => setNewProjectOpen(false)}>
              
              {t("Отмена")}
            </Button>
            <Button
              color="kova"
              onClick={() => void createNewProject()}
              loading={creating}
              disabled={!newProjectName.trim()}
            >
              
              {t("Создать и открыть")}
            </Button>
          </div>
        </Stack>
      </Modal>

      <Modal
        opened={homeSkillOpen}
        onClose={() => setHomeSkillOpen(false)}
        title={t("Скиллы для чата")}
        centered
        size="lg"
        classNames={{ content: "kh-modal", header: "kh-modal-head", title: "kh-modal-title" }}
      >
        <div className="kh-home-skill-modal">
          <TextInput
            placeholder={t("Найти скилл…")}
            leftSection={<Search size={14} />}
            value={homeSkillQuery}
            onChange={(event) => setHomeSkillQuery(event.currentTarget.value)}
          />
          <div className="chat-skill-list kh-home-skill-list">
            {homeFilteredSkills.length === 0 ? (
              <small className="chat-skill-empty">{t("Скиллы не найдены")}</small>
            ) : (
              homeFilteredSkills.map((skill) => {
                const active = homeSkills.includes(skill.name);
                return (
                  <button
                    type="button"
                    key={skill.id}
                    className={`chat-skill-option${active ? " is-active" : ""}`}
                    onClick={() => toggleHomeSkill(skill.name)}
                  >
                    <span className="chat-task-check">{active ? "✓" : ""}</span>
                    <span className="chat-skill-copy">
                      <b>{skill.name}</b>
                      <small>{skill.description || t("Без описания")}</small>
                    </span>
                    <span className="chat-skill-meta">{t(skill.category_label)}</span>
                  </button>
                );
              })
            )}
          </div>
          <div className="chat-skill-footer">
            <span>{t("Выбрано: {count}", { count: homeSkills.length })}</span>
            <Button variant="default" size="compact-xs" onClick={() => setHomeSkills([])}>
              {t("Очистить")}
            </Button>
            <Button color="kova" size="compact-xs" onClick={() => setHomeSkillOpen(false)}>
              {t("Готово")}
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        opened={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        withCloseButton={false}
        centered
        size="lg"
        padding={0}
        classNames={{ content: "kh-palette" }}
      >
        <div className="kh-palette-input">
          <Command size={17} />
          <input
            autoFocus
            value={paletteQuery}
            onChange={(event) => setPaletteQuery(event.currentTarget.value)}
            placeholder={t("Куда перейти или что сделать…")}
          />
          <button type="button" onClick={() => setPaletteOpen(false)}>
            <X size={15} />
          </button>
        </div>
        <div className="kh-palette-list">
          {paletteActions.length === 0 ? (
            <div className="kh-palette-empty">{t("Ничего не найдено")}</div>
          ) : (
            paletteActions.map((action) => (
              <button type="button" key={action.id} onClick={action.run}>
                <span>
                  <b>{action.label}</b>
                  <small>{action.hint}</small>
                </span>
                <ArrowUp size={14} className="kh-rotate-45" />
              </button>
            ))
          )}
        </div>
      </Modal>

      <ChatHistoryModal
        opened={chatHistoryOpen}
        onClose={() => setChatHistoryOpen(false)}
        chats={chats}
        activeChatId={activeChatId}
        onOpenChat={openChatSession}
        onNewChat={() => void beginChat()}
      />

      <NotificationsModal
        opened={notificationsOpen}
        events={ledger}
        review={reviewQueue}
        tasks={tasks}
        chats={chatNotices}
        onClose={() => setNotificationsOpen(false)}
        onOpenReview={() => {
          setNotificationsOpen(false);
          openReview();
        }}
        onOpenTask={(taskId) => {
          setNotificationsOpen(false);
          openTaskCanvas(taskId, "home");
        }}
        onOpenChat={(chatId) => {
          setNotificationsOpen(false);
          openChatSession(chatId);
        }}
      />

      {onboardingOpen ? (
        <div className="kh-classic-page">
          <OnboardingModal
            open={onboardingOpen}
            projects={projects}
            providers={providers}
            doctor={onboardingDoctor}
            blender={onboardingBlender}
            roblox={onboardingRoblox}
            readiness={readiness}
            onClose={finishOnboarding}
            onOpenProjects={() => {
              finishOnboarding();
              openExtraPage("projects");
            }}
            onOpenAgents={() => {
              finishOnboarding();
              openAgents();
            }}
            onOpenDoctor={() => {
              finishOnboarding();
              openExtraPage("doctor");
            }}
            onOpenRoblox={finishOnboarding}
          />
        </div>
      ) : null}

      <AttachmentPreviewModal
        attachment={homePreview}
        onClose={() => setHomePreview(null)}
      />

      {toast ? (
        <div className="kh-toast" role="status">
          <span>{toast.text}</span>
          {toast.undo ? (
            <button
              type="button"
              onClick={() => {
                toast.undo?.();
                setToast(null);
              }}
            >
              
              {t("Отменить")}
            </button>
          ) : null}
          {toast.onAction ? (
            <button
              type="button"
              onClick={() => {
                toast.onAction?.();
                setToast(null);
              }}
            >
              {toast.actionLabel || t("Открыть")}
            </button>
          ) : null}
          <button
            type="button"
            className="kh-toast-close"
            onClick={() => setToast(null)}
            aria-label={t("Закрыть")}
          >
            <X size={13} />
          </button>
        </div>
      ) : null}
    </div>
  );
}

function ToolFolderZone({
  id,
  name,
  count,
  root = false,
  onRename,
  onDelete,
}: {
  id: string;
  name: string;
  count: number;
  root?: boolean;
  onRename?: (value: string) => void;
  onDelete?: () => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id });
  return (
    <div
      ref={setNodeRef}
      className={`kh-tool-folder-zone${root ? " is-root" : ""}${isOver ? " is-over" : ""}`}
    >
      <span className="kh-tool-folder-zone-icon">
        {root ? <Boxes size={14} /> : <FolderKanban size={14} />}
      </span>
      {root ? (
        <b>{name}</b>
      ) : (
        <input
          value={name}
          maxLength={MAX_TOOL_FOLDER_NAME}
          aria-label={t("Название папки")}
          onChange={(event) => onRename?.(event.currentTarget.value)}
        />
      )}
      <small>{count}</small>
      {root ? null : (
        <button
          type="button"
          className="kh-tool-folder-zone-delete"
          title={t("Удалить папку")}
          aria-label={t("Удалить папку")}
          onClick={onDelete}
        >
          <Trash2 size={12} />
        </button>
      )}
    </div>
  );
}

function SortableTool({
  tool,
  customizing,
  onOpen,
  onRemove,
  count,
  folderName,
}: {
  tool: ToolDef;
  customizing: boolean;
  onOpen: () => void;
  onRemove: () => void;
  count?: number;
  folderName?: string;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: tool.id,
  });
  const Icon = tool.icon;
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.55 : 1,
  };
  return (
    <div ref={setNodeRef} style={style} className={`kh-tool${customizing ? " is-editing" : ""}`}>
      {customizing ? (
        <button
          type="button"
          className="kh-drag"
          {...attributes}
          {...listeners}
          aria-label={t("Перетащить")}
        >
          <GripVertical size={14} />
        </button>
      ) : null}
      <button type="button" className="kh-tool-main" onClick={onOpen} disabled={customizing}>
        <span className="kh-tool-icon">
          <Icon size={17} />
        </span>
        <span className="kh-tool-copy">
          <b>{t(tool.label)}</b>
          <small>{t(tool.hint)}</small>
          {folderName ? (
            <span className="kh-tool-folder-tag">
              <FolderKanban size={9} />
              {folderName}
            </span>
          ) : null}
        </span>
        {tool.agent ? <Badge size="xs" variant="light" color="kova">AI</Badge> : null}
        {count ? <span className="kh-tool-count">{count}</span> : null}
      </button>
      {customizing ? (
        <button
          type="button"
          className="kh-tool-remove"
          onClick={onRemove}
          aria-label={t("Убрать инструмент")}
        >
          <Trash2 size={13} />
        </button>
      ) : null}
    </div>
  );
}
