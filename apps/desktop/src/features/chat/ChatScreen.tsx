import { useEffect, useMemo, useRef, useState } from "react";
import {
  Box,
  Check,
  ChevronDown,
  Code2,
  CircleStop,
  Copy,
  ClipboardPaste,
  ClipboardPlus,
  Download,
  FileText,
  FolderLock,
  Gauge,
  Globe,
  Image as ImageIcon,
  LayoutGrid,
  MessageSquare,
  Mic,
  Paperclip,
  Play,
  Plus,
  Search,
  ArrowUp,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  User,
  Video,
  X,
} from "lucide-react";
import BrandIcon from "../../components/BrandIcon";
import ChatActivityPanel from "../../components/ChatActivityPanel";
import ChatLimitsModal from "./ChatLimitsModal";
import KovaAvatar from "../../components/KovaAvatar";
import AttachmentPreviewModal, { type PreviewAttachment } from "../../components/AttachmentPreviewModal";
import { useConfirm } from "../../components/ConfirmProvider";
import { renderMarkdown } from "../../lib/markdown";
import { engineBrand } from "../../lib/brands";
import type { ChatAttachmentInput } from "../../lib/coreClient";
import {
  cancelChat,
  chatAttachmentUrl,
  chatEventsUrl,
  createChat,
  createTask,
  decideChatAction,
  deleteChat,
  getChat,
  getModelCatalog,
  getProject,
  listChats,
  sendChatMessage,
  updateChat,
} from "../../lib/coreClient";
import {
  fileToLocalAttachment,
  pastedTextAttachment,
  pickLocalAttachments,
  shouldAttachPastedText,
  type LocalAttachment,
} from "../../lib/chatAttachments";
import { useSpeechRecognition } from "../../lib/useSpeechRecognition";
import { formatBytes, formatDate, uiLocale } from "../../lib/format";
import { TASK_STATUS_LABELS, TASK_TYPE_LABELS } from "../../lib/labels";
import { taskModule } from "../../lib/taskMeta";
import { t, tp } from "../../lib/i18n";
import type { KovaAvatarState } from "../../components/KovaAvatar";
import type { ChatPreferences } from "../../lib/chatPreferences";
import type {
  ChatAction,
  ChatSession,
  ChatSummary,
  Engine,
  ModelCatalogGroup,
  ProviderInfo,
  Task,
} from "../../lib/types";

function actionLabel(action: ChatAction): string {
  if (action.type === "create_task") return t("Создать задачу");
  if (action.type === "update_task") return t("Обновить задачу");
  if (action.type === "update_project_settings") return t("Изменить настройки проекта");
  return t("Запустить агента");
}

function actionDetail(action: ChatAction): string {
  const payload = action.payload ?? {};
  if (action.type === "create_task") {
    return String(payload.title ?? t("Задача из чата"));
  }
  if (action.type === "update_task") {
    const parts = [String(payload.task_id ?? "")];
    if (payload.status) parts.push(t("статус: {status}", { status: String(payload.status) }));
    if (payload.next_step) parts.push(t("шаг: {step}", { step: String(payload.next_step) }));
    return parts.filter(Boolean).join(" · ");
  }
  if (action.type === "update_project_settings") {
    const parts: string[] = [];
    if (payload.isolation) {
      parts.push(
        payload.isolation === "worktree"
          ? "worktree"
          : payload.isolation === "sandbox"
            ? t("песочница-копия")
            : t("прямо в проекте"),
      );
    }
    if (payload.local_only === true) parts.push(t("только локальные"));
    if (payload.egress_guard === true) parts.push(t("сетевой щит"));
    if (payload.max_parallel_runs) parts.push(t("запусков: {count}", { count: String(payload.max_parallel_runs) }));
    if (payload.token_budget) parts.push(t("лимит: {budget}", { budget: String(payload.token_budget) }));
    return parts.join(" · ") || t("Настройки проекта");
  }
  const parts = [String(payload.task_id ?? "")];
  if (payload.provider_id) parts.push(String(payload.provider_id));
  return parts.filter(Boolean).join(" · ");
}

function actionResultTask(action: ChatAction): string {
  const value = action.result?.task_id;
  return typeof value === "string" ? value : "";
}

function effortLabel(value?: string): string {
  return value && value !== "auto" ? value : "Auto";
}

function formatElapsed(value: number): string {
  const seconds = Math.max(0, Math.round(value / 1000));
  if (seconds < 60) return `${seconds} ${t("с")}`;
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${String(seconds % 60).padStart(2, "0")}`;
}

function fallbackEfforts(providerId?: string): string[] {
  if (providerId === "codex") return ["low", "medium", "high", "xhigh"];
  if (providerId === "claude") return ["low", "medium", "high", "xhigh", "max"];
  return [];
}

function taskGroupTitle(task: Task): string {
  return taskModule(task) || "Без направления";
}

type ConsentRequest = {
  provider: ProviderInfo;
  message: string;
  attachments: ChatAttachmentInput[];
  attachmentCount: number;
};

function chatSafety(
  provider: ProviderInfo | null,
  externalCount = 0,
  localOnly = false,
): { label: string; title: string } {
  if (!provider) {
    return {
      label: localOnly ? t("Локально") : t("Без изменений"),
      title: localOnly
        ? t("Включён режим только локальных моделей. Внешние провайдеры заблокированы.")
        : t("Чат не меняет файлы проекта."),
    };
  }
  const remote = provider.kind === "api" ? !provider.local_api : true;
  if (localOnly && remote) {
    return {
      label: t("Заблокировано"),
      title:
        t("Включён режим только локальных моделей. Этот провайдер отправляет данные в интернет, поэтому отправка заблокирована."),
    };
  }
  if (localOnly && !remote) {
    return {
      label: t("Локально"),
      title:
        t("Локальный API: данные не уходят за пределы этой машины. Чат только читает проект."),
    };
  }
  if (provider.kind === "api") {
    return {
      label: t("Без инструментов"),
      title:
        t("API-чат отвечает текстом и не получает доступ к файлам, командам или сети проекта."),
    };
  }
  if (provider.id === "opencode") {
    return {
      label: externalCount ? t("Читает + папки") : t("Читает проект"),
      title: externalCount
        ? t("OpenCode читает проект и {count} явно разрешённых внешних папок. Изменения, команды, сеть и MCP заблокированы.", { count: externalCount })
        : t("OpenCode в чате читает только папку проекта. Внешние пути, изменения файлов, команды, сеть и MCP заблокированы."),
    };
  }
  if (provider.chat_args?.length || provider.read_only_args?.length) {
    return {
      label: externalCount ? t("Без изменений + папки") : t("Без изменений"),
      title:
        externalCount
          ? t("Чат работает без правок и команд; разрешено чтение проекта и {count} внешних папок.", { count: externalCount })
          : t("Чат работает без правок файлов и без команд. Внешние пути контролируются возможностями CLI."),
    };
  }
  return {
    label: t("Не настроен"),
    title:
      t("Для этого CLI не заданы безопасные аргументы чата. Добавь аргументы «только чтение» в настройках провайдера."),
  };
}

function activityAvatarState(
  activity: Parameters<typeof ChatActivityPanel>[0]["activity"],
  running: boolean,
  failed = false,
): KovaAvatarState {
  if (failed) return "error";
  if (!running) return activity.length ? "success" : "idle";
  const last = [...activity].reverse().find((item) => item.status === "running") ?? activity[activity.length - 1];
  if (!last) return "thinking";
  if (last.kind === "command") return "running";
  if (last.kind === "file") return "editing";
  if (last.kind === "thought") return "thinking";
  const label = last.label.toLowerCase();
  if (label.includes("read")) return "reading";
  if (label.includes("explor") || label.includes("search")) return "searching";
  if (label.includes("edit")) return "editing";
  if (label.includes("command")) return "running";
  return "thinking";
}

function TaskTypeIcon({ type }: { type: string }) {
  if (type === "model") return <Box size={12} />;
  if (type === "animation") return <Play size={12} />;
  if (type === "texture") return <ImageIcon size={12} />;
  if (type === "level") return <LayoutGrid size={12} />;
  if (type === "effect") return <Sparkles size={12} />;
  if (type === "export") return <Upload size={12} />;
  if (type === "design" || type === "document") return <FileText size={12} />;
  return <Code2 size={12} />;
}

function EngineIcon({ engine }: { engine: string }) {
  const brand = engineBrand(engine as never);
  return brand ? <BrandIcon name={brand} size={13} /> : <Globe size={13} />;
}

type Props = {
  providers: ProviderInfo[];
  defaultProvider: string;
  tasks: Task[];
  engine: Engine;
  localOnly: boolean;
  remoteConsents: string[];
  onGrantConsent: (providerId: string) => Promise<void>;
  onProjectChanged: () => void;
  chatPreferences: ChatPreferences;
  seed?: { text: string; key: number } | null;
  onOpenTask: (taskId: string) => void;
  onTaskCreated?: (taskId: string) => void;
  onTasksChanged: () => void;
  embedded?: boolean;
  visible?: boolean;
  selection?: { id: string; key: number } | null;
  launch?: { text: string; key: number; chatId: string; attachments?: ChatAttachmentInput[] } | null;
  onChatChange?: (chat: ChatSession | null) => void;
  onChatsChanged?: (chats: ChatSummary[]) => void;
  onChatFinished?: (chat: ChatSession) => void;
  onLaunchHandled?: (key: number) => void;
  onInternalLink?: (url: string) => void;
};

export default function ChatScreen({
  providers,
  defaultProvider,
  tasks,
  engine,
  localOnly,
  remoteConsents,
  onGrantConsent,
  onProjectChanged,
  chatPreferences,
  seed,
  onOpenTask,
  onTaskCreated,
  onTasksChanged,
  embedded = false,
  visible = true,
  selection = null,
  launch = null,
  onChatChange,
  onChatsChanged,
  onChatFinished,
  onLaunchHandled,
  onInternalLink,
}: Props) {
  const confirm = useConfirm();
  const available = useMemo(
    () =>
      providers.filter(
        (provider) =>
          provider.installed &&
          provider.enabled &&
          (!localOnly || (provider.kind === "api" && provider.local_api)),
      ),
    [providers, localOnly],
  );
  const [chats, setChats] = useState<ChatSummary[]>([]);
  const [chat, setChat] = useState<ChatSession | null>(null);
  const [query, setQuery] = useState("");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdTask, setCreatedTask] = useState<string | null>(null);
  const [deciding, setDeciding] = useState<string | null>(null);
  const [pending, setPending] = useState<LocalAttachment[]>([]);
  const [previewAttachment, setPreviewAttachment] = useState<PreviewAttachment | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [attachOpen, setAttachOpen] = useState(false);
  const [modelQuery, setModelQuery] = useState("");
  const [catalog, setCatalog] = useState<ModelCatalogGroup[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [taskPickerOpen, setTaskPickerOpen] = useState(false);
  const [collapsedTaskGroups, setCollapsedTaskGroups] = useState<Set<string>>(
    new Set(),
  );
  const [taskQuery, setTaskQuery] = useState("");
  const [taskSelection, setTaskSelection] = useState<string[]>([]);
  const [copiedMessage, setCopiedMessage] = useState<string | null>(null);
  const [accessOpen, setAccessOpen] = useState(false);
  const [limitsOpen, setLimitsOpen] = useState(false);
  const [pathsDraft, setPathsDraft] = useState("");
  const [consentRequest, setConsentRequest] = useState<ConsentRequest | null>(null);
  const [runningSeconds, setRunningSeconds] = useState(0);
  const threadRef = useRef<HTMLDivElement | null>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);
  const speech = useSpeechRecognition();
  const selectionRef = useRef(0);
  const launchRef = useRef(0);
  const consentAutoRef = useRef("");
  const previousChatStatus = useRef<{ id: string; status: string } | null>(null);

  const syncChats = async () => {
    try {
      const rows = await listChats();
      setChats(rows);
      onChatsChanged?.(rows);
    } catch {
      // keep the current session list
    }
  };

  useEffect(() => {
    if (!seed) return;
    setText((current) => (current.trim() ? `${current}
${seed.text}` : seed.text));
    composerRef.current?.focus();
  }, [seed?.key]);


  const task = tasks.find((item) => item.id === chat?.task_id) ?? null;

  useEffect(() => {
    let alive = true;
    listChats()
      .then(async (rows) => {
        if (!alive) return;
        setChats(rows);
        onChatsChanged?.(rows);
        if (embedded && rows.length > 0) {
          try {
            const first = await getChat(rows[0].id);
            if (alive) setChat(first);
          } catch {
            // keep the empty state
          }
        }
      })
      .catch(() => {
        if (alive) setChats([]);
      });
    return () => {
      alive = false;
    };
  }, [embedded]);

  useEffect(() => {
    let alive = true;
    let source: EventSource | null = null;
    void chatEventsUrl().then((url) => {
      if (!alive) return;
      source = new EventSource(url);
      source.onmessage = (event) => {
        try {
          const payload = JSON.parse(event.data) as { type?: string; chats?: ChatSummary[] };
          if (payload.type === "chats" && payload.chats) {
            setChats(payload.chats);
            onChatsChanged?.(payload.chats);
          }
        } catch {
          // ignore malformed events
        }
      };
    });
    return () => {
      alive = false;
      source?.close();
    };
  }, []);

  useEffect(() => {
    const chatId = chat?.id;
    if (!chatId) return;
    let alive = true;
    let source: EventSource | null = null;
    void chatEventsUrl(chatId).then((url) => {
      if (!alive) return;
      source = new EventSource(url);
      source.onmessage = (event) => {
        try {
          const payload = JSON.parse(event.data) as {
            type?: string;
            chat?: ChatSession;
          };
          if (payload.type === "deleted") {
            setChat(null);
            return;
          }
          if (payload.chat) setChat(payload.chat);
        } catch {
          // ignore malformed events
        }
      };
    });
    return () => {
      alive = false;
      source?.close();
    };
  }, [chat?.id]);

  useEffect(() => {
    if (!chat?.provider_id) {
      setCatalog([]);
      return;
    }
    let alive = true;
    setCatalogLoading(true);
    getModelCatalog(chat.provider_id)
      .then((groups) => {
        if (alive) setCatalog(groups);
      })
      .catch(() => {
        if (alive) setCatalog([]);
      })
      .finally(() => {
        if (alive) setCatalogLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [chat?.provider_id]);

  useEffect(() => {
    const node = threadRef.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [chat?.messages.length, chat?.streaming_output]);

  useEffect(() => {
    if (!visible) return;
    const node = threadRef.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [visible]);

  useEffect(() => {
    if (chat?.status !== "running") {
      setRunningSeconds(0);
      return;
    }
    const parsed = chat.run_started_at ? Date.parse(chat.run_started_at) : Number.NaN;
    const started = Number.isFinite(parsed) ? parsed : Date.now();
    const tick = () =>
      setRunningSeconds(Math.max(0, Math.floor((Date.now() - started) / 1000)));
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [chat?.id, chat?.status, chat?.run_started_at]);

  useEffect(() => {
    if (!chat) {
      previousChatStatus.current = null;
      return;
    }
    const previous = previousChatStatus.current;
    previousChatStatus.current = { id: chat.id, status: chat.status };
    if (
      previous &&
      previous.id === chat.id &&
      previous.status === "running" &&
      chat.status !== "running" &&
      !visible
    ) {
      onChatFinished?.(chat);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chat?.id, chat?.status, visible]);

  useEffect(() => {
    const node = composerRef.current;
    if (!node) return;
    node.style.height = "auto";
    const max = Math.min(300, Math.round(window.innerHeight * 0.42));
    node.style.height = `${Math.min(node.scrollHeight, max)}px`;
    node.style.overflowY = node.scrollHeight > max ? "auto" : "hidden";
  }, [text]);

  const catalogModels = catalog.flatMap((group) => group.models);
  const filteredCatalog = catalog
    .map((group) => ({
      ...group,
      models: group.models.filter((model) =>
        `${model.name} ${model.id}`.toLowerCase().includes(modelQuery.trim().toLowerCase()),
      ),
    }))
    .filter((group) => group.models.length > 0);
  const catalogModel = catalogModels.find((item) => item.id === chat?.model) ?? null;
  const effortOptions = [
    "auto",
    ...(catalogModel?.efforts?.length
      ? catalogModel.efforts
      : fallbackEfforts(chat?.provider_id)),
  ];
  const currentProvider = providers.find((item) => item.id === chat?.provider_id) ?? null;
  const safety = chatSafety(
    currentProvider,
    chat?.external_paths?.length ?? 0,
    localOnly,
  );
  const currentModelName = catalogModel?.name ?? (chat?.model ? chat.model.split("/").pop() : t("по умолчанию"));
  const activeTaskIds = chat
    ? chat.task_ids?.length
      ? chat.task_ids
      : chat.task_id
        ? [chat.task_id]
        : []
    : [];
  const shownTaskIds = taskPickerOpen ? taskSelection : activeTaskIds;
  const shownTasks = tasks.filter((item) => shownTaskIds.includes(item.id));
  const contextText =
    shownTasks.length === 0
      ? t("Весь проект")
      : shownTasks.length === 1
        ? shownTasks[0].title
        : `${shownTasks.length} ${tp(shownTasks.length, ["задача", "задачи", "задач"], "task", "tasks")}`;

  const filtered = chats.filter((item) =>
    `${item.title} ${item.last_message}`.toLowerCase().includes(query.trim().toLowerCase()),
  );

  const openChat = async (chatId: string) => {
    setBusy(true);
    setError(null);
    setCreatedTask(null);
    try {
      setChat(await getChat(chatId));
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось открыть чат"));
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (!selection) return;
    if (selection.key === selectionRef.current) return;
    selectionRef.current = selection.key;
    if (chat?.id === selection.id) return;
    void openChat(selection.id);
    // The signal is intentionally the only trigger: chat updates must not re-open it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selection?.key]);

  useEffect(() => {
    onChatChange?.(chat);
    // Only notify when the active chat changes, not on every streamed token.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chat?.id, onChatChange]);

  const newChat = async () => {
    if (available.length === 0) {
      setError(t("Нет доступных провайдеров. Настрой CLI или API-провайдера в разделе «Агенты»."));
      return;
    }
    const first = available.find((item) => item.id === defaultProvider) ?? available[0];
    const model = first.default_model || first.models[0] || "";
    setBusy(true);
    setError(null);
    setCreatedTask(null);
    try {
      const created = await createChat({
        title: t("Новый чат"),
        scope: "project",
        provider_id: first.id,
        model,
        effort: first.default_effort || "auto",
      });
      setChat(created);
      await syncChats();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось создать чат"));
    } finally {
      setBusy(false);
    }
  };

  const removeChat = async (item: ChatSummary) => {
    const ok = await confirm({
      title: t("Удалить чат?"),
      message: t("Чат «{title}» будет удалён.", { title: item.title }),
      details: [t("История сообщений этого чата удалится."), t("Задачи и файлы не затрагиваются.")],
      confirmLabel: t("Удалить"),
      danger: true,
    });
    if (!ok) return;
    await deleteChat(item.id);
    if (chat?.id === item.id) setChat(null);
    await syncChats();
  };

  const updateSettings = async (input: {
    provider_id?: string;
    model?: string;
    scope?: "project" | "task";
    task_id?: string;
    effort?: string;
    task_ids?: string[];
    external_paths?: string[];
  }) => {
    if (!chat) return null;
    try {
      const next = await updateChat(chat.id, input);
      setChat(next);
      await syncChats();
      return next;
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось сохранить настройки чата"));
      return null;
    }
  };

  const saveExternalPaths = async () => {
    if (!chat) return;
    const paths = pathsDraft
      .split(String.fromCharCode(10))
      .map((item) => item.trim())
      .filter(Boolean);
    const next = await updateSettings({ external_paths: paths });
    if (next && (next.external_paths?.length ?? 0) !== paths.length) {
      setError(t("Некоторые пути пропущены: нужны существующие абсолютные папки."));
    }
    setAccessOpen(false);
  };

  const copyMessage = async (messageId: string, content: string) => {
    let copied = false;
    try {
      await navigator.clipboard.writeText(content);
      copied = true;
    } catch {
      const area = document.createElement("textarea");
      area.value = content;
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      try {
        copied = document.execCommand("copy");
      } finally {
        area.remove();
      }
    }
    if (!copied) {
      setError(t("Не удалось скопировать ответ в буфер обмена."));
      return;
    }
    setCopiedMessage(messageId);
    window.setTimeout(() => setCopiedMessage(null), 1600);
  };

  const applyTaskSelection = (next: string[]) => {
    setTaskSelection(next);
    void updateSettings({
      scope: next.length ? "task" : "project",
      task_id: next[0] ?? "",
      task_ids: next,
    });
  };

  useEffect(() => {
    if (!taskPickerOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setTaskPickerOpen(false);
    };
    const onClick = (event: MouseEvent) => {
      const target = event.target as HTMLElement;
      if (!target.closest(".chat-task-menu") && !target.closest(".chat-context-trigger")) {
        setTaskPickerOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("mousedown", onClick);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("mousedown", onClick);
    };
  }, [taskPickerOpen]);

  const groupedTasks = useMemo(() => {
    const value = taskQuery.trim().toLowerCase();
    const map = new Map<string, Task[]>();
    for (const task of tasks) {
      if (
        value &&
        `${task.title} ${task.goal} ${taskGroupTitle(task)}`
          .toLowerCase()
          .includes(value) === false
      ) {
        continue;
      }
      const key = taskGroupTitle(task);
      const rows = map.get(key) ?? [];
      rows.push(task);
      map.set(key, rows);
    }
    return [...map.entries()]
      .sort((left, right) => {
        if (left[0] === "Без направления") return 1;
        if (right[0] === "Без направления") return -1;
        return left[0].localeCompare(right[0], uiLocale());
      })
      .map(([title, rows]) => ({ title, rows }));
  }, [tasks, taskQuery]);

  const toggleTaskGroup = (title: string) => {
    setCollapsedTaskGroups((current) => {
      const next = new Set(current);
      if (next.has(title)) next.delete(title);
      else next.add(title);
      return next;
    });
  };

  const providerHost = (provider: ProviderInfo): string => {
    if (provider.kind !== "api") return t("внешний CLI-провайдер");
    if (provider.api_url) {
      try {
        return new URL(provider.api_url).host;
      } catch {
        return provider.api_url;
      }
    }
    return provider.name;
  };

  const providerIsRemote = (provider: ProviderInfo): boolean =>
    provider.kind === "api" ? !provider.local_api : true;

  const ensureRemoteConsent = async (
    provider: ProviderInfo | null,
    message: string,
    attachments: ChatAttachmentInput[],
    attachmentCount: number,
  ): Promise<boolean> => {
    if (!provider) return true;
    if (localOnly && providerIsRemote(provider)) {
      setError(
        t("Включён режим только локальных моделей. Выбери локальный API в настройках провайдера."),
      );
      return false;
    }
    if (!localOnly && providerIsRemote(provider)) {
      let consents = remoteConsents;
      try {
        const fresh = await getProject();
        consents = fresh?.project.remote_consents ?? consents;
      } catch {
        // fall back to the project state already loaded by the screen
      }
      if (!consents.includes(provider.id)) {
        setConsentRequest({ provider, message, attachments, attachmentCount });
        return false;
      }
    }
    return true;
  };

  const dispatchMessage = async (
    message: string,
    attachments: ChatAttachmentInput[],
  ) => {
    if (!chat) return;
    setText("");
    setBusy(true);
    setError(null);
    setCreatedTask(null);
    try {
      const next = await sendChatMessage(chat.id, message, attachments);
      setChat(next);
      setPending([]);
      await syncChats();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось отправить сообщение"));
      setText(message);
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (!launch || launch.key === launchRef.current) return;
    if (!chat || chat.id !== launch.chatId) return;
    if (chat.status === "running") return;
    launchRef.current = launch.key;
    onLaunchHandled?.(launch.key);
    if (chat.messages.length > 0) {
      setText(launch.text);
      return;
    }
    const attachments = launch.attachments ?? [];
    const provider =
      providers.find((item) => item.id === chat.provider_id) ?? currentProvider;
    void (async () => {
      if (
        !(await ensureRemoteConsent(
          provider,
          launch.text,
          attachments,
          attachments.length,
        ))
      ) {
        setText(launch.text);
        return;
      }
      await dispatchMessage(launch.text, attachments);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [launch?.key, chat?.id, chat?.status, chat?.messages.length]);

  useEffect(() => {
    if (!visible || !chat || chat.error !== "consent-required" || consentRequest) return;
    const key = `${chat.id}:${chat.messages.length}`;
    if (consentAutoRef.current === key) return;
    const provider =
      providers.find((item) => item.id === chat.provider_id) ?? currentProvider;
    if (!provider || remoteConsents.includes(provider.id)) return;
    consentAutoRef.current = key;
    setConsentRequest({
      provider,
      message: "",
      attachments: [],
      attachmentCount: 0,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, chat?.id, chat?.error, chat?.messages.length, consentRequest]);

  const send = async () => {
    if (!chat || chat.status === "running") return;
    const message = text.trim();
    if (!message && pending.length === 0) return;
    const attachments: ChatAttachmentInput[] = pending.map((item) => ({
      name: item.name,
      mime: item.mime,
      data: item.data,
    }));
    const provider =
      providers.find((item) => item.id === chat.provider_id) ?? currentProvider;
    if (
      !(await ensureRemoteConsent(
        provider,
        message,
        attachments,
        pending.length,
      ))
    ) {
      return;
    }
    await dispatchMessage(message, attachments);
  };

  const confirmConsent = async () => {
    const request = consentRequest;
    if (!request) return;
    setBusy(true);
    setError(null);
    try {
      await onGrantConsent(request.provider.id);
    } catch (err) {
      setBusy(false);
      setError(err instanceof Error ? err.message : t("Не удалось сохранить согласие"));
      return;
    }
    setConsentRequest(null);
    if (request.message || request.attachments.length) {
      await dispatchMessage(request.message, request.attachments);
    } else {
      setBusy(false);
      window.setTimeout(() => composerRef.current?.focus(), 50);
    }
  };

  const appendPending = (rows: LocalAttachment[]) => {
    const room = Math.max(0, 20 - pending.length);
    if (room === 0) {
      setError(t("Можно прикрепить не больше 20 файлов к одному сообщению."));
      return;
    }
    let total = pending.reduce((sum, item) => sum + item.size, 0);
    const accepted: LocalAttachment[] = [];
    for (const row of rows.slice(0, room)) {
      if (total + row.size > 60_000_000) continue;
      total += row.size;
      accepted.push(row);
    }
    if (accepted.length < rows.slice(0, room).length) {
      setError(t("Общий размер вложений — не больше 60 МБ."));
    } else {
      setError(null);
    }
    if (accepted.length) setPending((current) => [...current, ...accepted].slice(0, 20));
  };

  const handleFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    const room = 20 - pending.length;
    if (room <= 0) {
      setError(t("Можно прикрепить не больше 20 файлов к одному сообщению."));
      return;
    }
    const rows: LocalAttachment[] = [];
    for (const file of Array.from(files).slice(0, room)) {
      if (file.size > 12_000_000) {
        setError(t("{file}: файл больше 12 МБ.", { file: file.name }));
        continue;
      }
      rows.push(await fileToLocalAttachment(file));
    }
    appendPending(rows);
  };

  const pickAttachments = async () => {
    setAttachOpen(false);
    setError(null);
    try {
      const result = await pickLocalAttachments(20 - pending.length);
      if (result.errors.length) setError(result.errors.join(" "));
      appendPending(result.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось прикрепить файлы"));
    }
  };

  useEffect(() => {
    if (speech.error) setError(speech.error);
  }, [speech.error]);

  const toggleVoice = () => {
    if (speech.listening) {
      speech.stop();
      return;
    }
    void speech.start((chunk) => {
      setText((current) => (current.trim() ? `${current} ${chunk}` : chunk));
      window.setTimeout(() => composerRef.current?.focus(), 0);
    });
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setPickerOpen(false);
        setAttachOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (!visible) return;
    const onPaste = (event: ClipboardEvent) => {
      const files = event.clipboardData?.files;
      if (files?.length) {
        event.preventDefault();
        void handleFiles(files);
        return;
      }
      const text = event.clipboardData?.getData("text/plain") ?? "";
      if (
        event.target === composerRef.current &&
        shouldAttachPastedText(text)
      ) {
        event.preventDefault();
        appendPending([pastedTextAttachment(text)]);
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [pending, visible]);

  const handleAction = async (action: ChatAction, decision: "approve" | "reject") => {
    if (!chat) return;
    setDeciding(action.id);
    setError(null);
    try {
      const next = await decideChatAction(chat.id, action.id, decision);
      setChat(next);
      if (decision === "approve") {
        onTasksChanged();
        if (action.type === "update_project_settings") onProjectChanged();
      }
      await syncChats();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось выполнить действие"));
    } finally {
      setDeciding(null);
    }
  };

  const stop = async () => {
    if (!chat) return;
    try {
      setChat(await cancelChat(chat.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось остановить ответ"));
    }
  };

  const makeTask = async (content: string) => {
    const title =
      content
        .split("\n")
        .map((line) => line.replace(/^#+\s*/, "").trim())
        .find(Boolean)
        ?.slice(0, 80) || t("Задача из чата");
    setBusy(true);
    try {
      const task = await createTask({
        title,
        type: "code",
        engine,
        goal: content,
        criteria: [],
      });
      setCreatedTask(task.id);
      onTasksChanged();
      onTaskCreated?.(task.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось создать задачу"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="chat-page">
      <aside className="chat-sidebar">
        <div className="chat-side-head">
          <div>
            <h1>{t("Чат")}</h1>
            <p>{t("Проект, задачи и агенты")}</p>
          </div>
          <button type="button" className="btn btn-primary btn-small" onClick={() => void newChat()}>
            <Plus size={13} />
            {t("Новый")}
          </button>
        </div>
        <label className="resource-search chat-search">
          <Search size={13} />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t("Поиск чатов…")}
          />
        </label>
        <div className="chat-list">
          {filtered.length === 0 ? (
            <div className="chat-list-empty">
              <MessageSquare size={18} />
              <span>{t("Чатов пока нет")}</span>
            </div>
          ) : (
            filtered.map((item) => (
              <div
                className={`chat-list-item${chat?.id === item.id ? " is-active" : ""}`}
                key={item.id}
                onClick={() => void openChat(item.id)}
              >
                <span className="chat-list-icon">
                  {item.scope === "task" ? <ClipboardPlus size={14} /> : <MessageSquare size={14} />}
                </span>
                <span className="chat-list-copy">
                  <b>{item.title}</b>
                  <small>{item.last_message || t("Пустой чат")}</small>
                </span>
                <span className="chat-list-meta">
                  {item.status === "running" ? <i className="chat-live-dot" /> : null}
                  <button
                    type="button"
                    className="tk-icon-btn"
                    title={t("Удалить чат")}
                    onClick={(event) => {
                      event.stopPropagation();
                      void removeChat(item);
                    }}
                  >
                    <Trash2 size={12} />
                  </button>
                </span>
              </div>
            ))
          )}
        </div>
      </aside>

      <div className="chat-main">
        {!chat ? (
          <div className="chat-empty">
            <span className="chat-empty-icon">
              <KovaAvatar size={104} />
            </span>
            <h2>{t("Мяу, я Kova")}</h2>
            <p>
              {t("Спроси про проект, задачи, ассеты или следующий шаг. Контекст проекта уже со мной.")}
            </p>
            <button type="button" className="btn btn-primary" onClick={() => void newChat()}>
              <Plus size={14} />
              {t("Начать чат")}
            </button>
          </div>
        ) : (
          <>
            <header className="chat-head">
              <div className="chat-title">
                <b>{chat.title}</b>
                <span>{task ? task.title : t("Весь проект")}</span>
              </div>
              <button
                type="button"
                className="chat-limits-badge"
                title={t("Лимиты и расход")}
                onClick={() => setLimitsOpen(true)}
              >
                <Gauge size={12} />
                {t("Лимиты")}
              </button>
              <button
                type="button"
                className="chat-safety-badge"
                title={`${safety.title} ${t("Нажми, чтобы настроить внешние папки.")}`}
                onClick={() => {
                  setPathsDraft((chat.external_paths ?? []).join("\n"));
                  setAccessOpen((value) => !value);
                }}
              >
                <ShieldCheck size={12} />
                {safety.label}
                <ChevronDown size={11} />
              </button>
              {task ? (
                <button
                  type="button"
                  className="btn btn-secondary btn-small"
                  onClick={() => onOpenTask(task.id)}
                >
                  {t("Открыть задачу")}
                </button>
              ) : null}
            </header>

            {accessOpen ? (
              <div className="chat-access-panel">
                <div className="chat-access-head">
                  <b>
                    <FolderLock size={13} />
                    {t("Внешние папки")}
                  </b>
                  <button
                    type="button"
                    className="tk-icon-btn"
                    title={t("Закрыть")}
                    onClick={() => setAccessOpen(false)}
                  >
                    <X size={13} />
                  </button>
                </div>
                <p>
                  {t("Разрешить чтение вне проекта для этого чата. Изменения файлов, команды и сеть остаются заблокированы.")}
                </p>
                <textarea
                  value={pathsDraft}
                  onChange={(event) => setPathsDraft(event.target.value)}
                  placeholder={["C:/work/shared", "D:/assets"].join(
                    String.fromCharCode(10),
                  )}
                  rows={3}
                />
                <div className="chat-access-actions">
                  <small>{t("По одной абсолютной папке на строку")}</small>
                  <button
                    type="button"
                    className="btn btn-primary btn-small"
                    onClick={() => void saveExternalPaths()}
                  >
                    {t("Сохранить")}
                  </button>
                </div>
              </div>
            ) : null}

            {consentRequest ? (
              <div className="chat-consent-overlay" role="dialog" aria-modal="true">
                <div className="chat-consent-card">
                  <b>
                    {consentRequest.message || consentRequest.attachments.length
                      ? t("Отправить данные провайдеру?")
                      : t("Разрешить отправку данных?")}
                  </b>
                  <p>
                    {consentRequest.message || consentRequest.attachments.length
                      ? t("Kova отправит текст запроса и файлы, которые прочитает агент, в этот сервис. Без этого он не сможет ответить.")
                      : t("Kova запомнит согласие для этого провайдера. После этого отправь сообщение ещё раз — оно уйдёт в сервис.")}
                  </p>
                  <div className="chat-consent-target">
                    <strong>{consentRequest.provider.name}</strong>
                    <span>{providerHost(consentRequest.provider)}</span>
                  </div>
                  <small>
                    {consentRequest.attachmentCount
                      ? t("Вложений: {count}. ", { count: consentRequest.attachmentCount })
                      : ""}
                    {t("Согласие запоминается для проекта и провайдера — повторно спрашивать не будем.")}
                  </small>
                  <div className="chat-consent-actions">
                    <button
                      type="button"
                      className="btn btn-secondary btn-small"
                      onClick={() => setConsentRequest(null)}
                    >
                      {t("Отмена")}
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary btn-small"
                      disabled={busy}
                      onClick={() => void confirmConsent()}
                    >
                      {consentRequest.message || consentRequest.attachments.length
                        ? t("Разрешить и отправить")
                        : t("Разрешить")}
                    </button>
                  </div>
                </div>
              </div>
            ) : null}

            <div className="chat-thread" ref={threadRef}>
              {chat.messages.length === 0 && chat.status !== "running" ? (
                <div className="chat-hint">
                  <KovaAvatar size={84} />
                  <div className="chat-hint-copy">
                    <b>{t("Мяу, я Kova")}</b>
                    <span>{t("Напиши первый вопрос. Контекст проекта уже передан; чат только читает и не меняет файлы.")}</span>
                    <button
                      type="button"
                      className="chat-hint-action"
                      onClick={() => {
                        setText(
                          t("Расскажи, что умеет Kova: какие разделы есть, какие настройки важны и с чего начать работу."),
                        );
                        composerRef.current?.focus();
                      }}
                    >
                      {t("Что умеет Kova?")}
                    </button>
                  </div>
                </div>
              ) : null}
              {chat.messages.map((message) => (
                <article className={`chat-message is-${message.role}`} key={message.id}>
                  <span className="chat-avatar">
                    {message.role === "user" ? (
                      <User size={14} />
                    ) : (
                      <KovaAvatar
                        state={activityAvatarState(message.activity ?? [], false, /^(Ошибка|Error)/.test(message.content))}
                        size={24}
                      />
                    )}
                  </span>
                  <div className="chat-bubble">
                    {message.role === "assistant" &&
                    (message.activity?.length || message.egress) ? (
                      <ChatActivityPanel
                        activity={message.activity ?? []}
                        egress={message.egress}
                        durationMs={message.duration_ms}
                      />
                    ) : null}
                    <div
                      className="chat-bubble-text"
                      onClick={(event) => {
                        const anchor = (event.target as HTMLElement).closest?.(
                          "a[data-kova-link]",
                        );
                        if (!anchor || !onInternalLink) return;
                        event.preventDefault();
                        const href = anchor.getAttribute("data-kova-link");
                        if (href) onInternalLink(href);
                      }}
                      dangerouslySetInnerHTML={{ __html: renderMarkdown(message.content) }}
                    />
                    {message.attachments?.length ? (
                      <div className="chat-media">
                        {message.attachments.map((item) => {
                          const url = chatAttachmentUrl(chat.id, item.id);
                          if (item.kind === "image") {
                            return (
                              <a
                                className="chat-media-image"
                                href={url}
                                target="_blank"
                                rel="noreferrer"
                                key={item.id}
                                title={item.name}
                              >
                                <img src={url} alt={item.name} />
                              </a>
                            );
                          }
                          if (item.kind === "video") {
                            return (
                              <video
                                className="chat-media-video"
                                controls
                                preload="metadata"
                                src={url}
                                key={item.id}
                              />
                            );
                          }
                          const lines = item.text
                            ? item.text.split(String.fromCharCode(10)).length
                            : 0;
                          if (item.kind === "text" && item.text) {
                            return (
                              <button
                                type="button"
                                className="chat-file-card is-document"
                                key={item.id}
                                onClick={() =>
                                  setPreviewAttachment({
                                    name: item.name,
                                    mime: item.mime,
                                    size: item.size,
                                    kind: "text",
                                    text: item.text,
                                    lines,
                                    url,
                                  })
                                }
                                title={t("Открыть и прочитать")}
                              >
                                <span className="chat-file-card-icon">
                                  <FileText size={16} />
                                </span>
                                <span>
                                  <b>{item.name}</b>
                                  <small>
                                    {lines}  {t("строк ·")} {formatBytes(item.size)}
                                  </small>
                                </span>
                                <FileText size={14} />
                              </button>
                            );
                          }
                          return (
                            <a
                              className="chat-file-card"
                              href={url}
                              download={item.name}
                              key={item.id}
                            >
                              <FileText size={16} />
                              <span>
                                <b>{item.name}</b>
                                <small>{formatBytes(item.size)}</small>
                              </span>
                              <Download size={14} />
                            </a>
                          );
                        })}
                      </div>
                    ) : null}
                    {message.actions?.length ? (
                      <div className="chat-actions">
                        {message.actions.map((action) => {
                          const resultTask = actionResultTask(action);
                          return (
                            <div className={`chat-action is-${action.status}`} key={action.id}>
                              <div className="chat-action-head">
                                <span className="chat-action-icon">
                                  <ClipboardPlus size={12} />
                                </span>
                                <span className="chat-action-copy">
                                  <b>{actionLabel(action)}</b>
                                  <small>{actionDetail(action)}</small>
                                </span>
                              </div>
                              {action.status === "pending" || action.status === "failed" ? (
                                <div className="chat-action-buttons">
                                  <button
                                    type="button"
                                    className="btn btn-primary btn-small"
                                    disabled={deciding === action.id}
                                    onClick={() => void handleAction(action, "approve")}
                                  >
                                    <Check size={11} />
                                    {action.status === "failed"
                                      ? t("Повторить")
                                      : action.type === "start_agent_run"
                                        ? t("Запустить")
                                        : t("Подтвердить")}
                                  </button>
                                  <button
                                    type="button"
                                    className="btn btn-secondary btn-small"
                                    disabled={deciding === action.id}
                                    onClick={() => void handleAction(action, "reject")}
                                  >
                                    <X size={11} />
                                    {t("Отклонить")}
                                  </button>
                                </div>
                              ) : (
                                <small className={`chat-action-state is-${action.status}`}>
                                  {action.status === "approved"
                                    ? t("Выполнено")
                                    : action.status === "rejected"
                                      ? t("Отклонено")
                                      : t("Ошибка")}
                                </small>
                              )}
                              {action.error ? (
                                <small className="chat-action-error">{action.error}</small>
                              ) : null}
                              {resultTask ? (
                                <button
                                  type="button"
                                  className="agent-link"
                                  onClick={() => onOpenTask(resultTask)}
                                >
                                  {t("Открыть задачу")} →
                                </button>
                              ) : null}
                            </div>
                          );
                        })}
                      </div>
                    ) : null}
                    <div className="chat-bubble-foot">
                      {chatPreferences.showTimestamps ? (
                        <small>{formatDate(message.created_at)}</small>
                      ) : (
                        <span />
                      )}
                      {message.role === "assistant" &&
                      message.duration_ms &&
                      !message.activity?.length ? (
                        <small
                          className="chat-message-duration"
                          title={t("Время ответа")}
                        >
                          {formatElapsed(message.duration_ms)}
                        </small>
                      ) : null}
                      {message.role === "assistant" ? (
                        <span className="chat-message-actions">
                          {/^(Ошибка|Error)/.test(message.content) ? (
                            <button
                              type="button"
                              className="agent-link"
                              onClick={() => setPickerOpen(true)}
                            >
                              <Sparkles size={11} />
                              {t("Сменить модель")}
                            </button>
                          ) : null}
                          <button
                            type="button"
                            className={`agent-link${copiedMessage === message.id ? " is-copied" : ""}`}
                            onClick={() => void copyMessage(message.id, message.content)}
                          >
                            <Copy size={11} />
                            {copiedMessage === message.id ? t("Скопировано") : t("Копировать")}
                          </button>
                          {!message.actions?.length ? (
                            <button
                              type="button"
                              className="agent-link"
                              onClick={() => void makeTask(message.content)}
                            >
                              <ClipboardPlus size={11} />
                              {t("Создать задачу")}
                            </button>
                          ) : null}
                        </span>
                      ) : null}
                    </div>
                  </div>
                </article>
              ))}
              {chat.status === "running" ? (
                <article className="chat-message is-assistant">
                  <span className="chat-avatar">
                    <KovaAvatar
                      state={activityAvatarState(chat.activity ?? [], true)}
                      size={24}
                    />
                  </span>
                  <div className="chat-bubble chat-bubble-activity">
                    <ChatActivityPanel
                      activity={chat.activity ?? []}
                      running
                      streaming={chat.streaming_output}
                    />
                  </div>
                </article>
              ) : null}
              {createdTask ? (
                <button
                  type="button"
                  className="chat-task-link"
                  onClick={() => onOpenTask(createdTask)}
                >
                  {t("Задача создана. Открыть →")}
                </button>
              ) : null}
            </div>

            {error ? <div className="chat-error">{error}</div> : null}

            {pending.length ? (
              <div className="chat-pending">
                {pending.map((item, index) => (
                  <div
                    className={`chat-pending-item is-${item.kind}${
                      item.lines > 100 ? " is-large" : ""
                    }`}
                    key={`${item.name}-${index}`}
                  >
                    <button
                      type="button"
                      className="chat-pending-main"
                      title={t("Открыть и прочитать")}
                      onClick={() =>
                        setPreviewAttachment({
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
                      ) : item.kind === "video" ? (
                        <video src={item.dataUrl} muted preload="metadata" />
                      ) : (
                        <span className="chat-pending-doc">
                          <FileText size={item.lines > 100 ? 22 : 17} />
                        </span>
                      )}
                      <span className="chat-pending-copy">
                        <b>{item.name}</b>
                        <small>
                          {item.lines
                            ? `${item.lines} ${t("строк")}`
                            : formatBytes(item.size)}
                        </small>
                      </span>
                    </button>
                    <button
                      type="button"
                      className="chat-pending-remove"
                      title={t("Убрать файл")}
                      onClick={() =>
                        setPending((prev) =>
                          prev.filter((_, itemIndex) => itemIndex !== index),
                        )
                      }
                    >
                      <X size={13} />
                    </button>
                  </div>
                ))}
              </div>
            ) : null}

            {chat.status === "running" ? (
              <div className="chat-running-bar">
                <KovaAvatar state="thinking" size={18} />
                <span>{t("Kova работает")}</span>
                <b>{runningSeconds} с</b>
                <button
                  type="button"
                  className="chat-running-stop"
                  onClick={() => void stop()}
                >
                  {t("Остановить")}
                </button>
              </div>
            ) : null}

            <div className="chat-composer-wrap">
              {attachOpen ? (
                <div className="chat-attach-menu">
                  <button type="button" onClick={() => void pickAttachments()}>
                    <FileText size={15} />
                    {t("Файлы, код и документы")}
                  </button>
                  <button type="button" onClick={() => void pickAttachments()}>
                    <ImageIcon size={15} />
                    {t("Изображения и скриншоты")}
                  </button>
                  <button type="button" onClick={() => void pickAttachments()}>
                    <Video size={15} />
                    {t("Видео")}
                  </button>
                  <div className="chat-attach-hint">
                    <ClipboardPaste size={14} />
                    {t("Ctrl+V — вставить скриншот из буфера")}
                  </div>
                </div>
              ) : null}

              {pickerOpen ? (
                <div className="chat-picker">
                  <div className="chat-picker-head">
                    <b>{t("Модель и рассуждение")}</b>
                    <button type="button" onClick={() => setPickerOpen(false)} title={t("Закрыть")}>
                      <X size={15} />
                    </button>
                  </div>
                  {/503|429|перегруж|developer instruction/i.test(chat.error || "") ? (
                    <div className="chat-picker-note">
                      {t("Эта модель не сработала. Выбери другую — список отфильтрован для чата.")}
                    </div>
                  ) : null}
                  <label className="chat-picker-label">
                    {t("Провайдер")}
                    <select
                      value={chat.provider_id}
                      onChange={(event) => {
                        const next = providers.find((item) => item.id === event.target.value);
                        void updateSettings({
                          provider_id: event.target.value,
                          model: next?.default_model || next?.models[0] || "",
                        });
                        setModelQuery("");
                      }}
                    >
                      {available.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="chat-picker-label">
                    {t("Модель")}
                    <input
                      type="search"
                      value={modelQuery}
                      placeholder={t("Поиск модели…")}
                      onChange={(event) => setModelQuery(event.target.value)}
                    />
                  </label>
                  <div className="chat-model-list">
                    {catalogLoading ? <small>{t("Загрузка моделей…")}</small> : null}
                    {!catalogLoading &&
                      filteredCatalog.map((group) => (
                        <div className="chat-model-group" key={group.id}>
                          <div className="chat-model-group-head">
                            <span>{group.label}</span>
                            <b>{group.models.length}</b>
                          </div>
                          {group.models.map((model) => (
                            <button
                              type="button"
                              key={model.id}
                              className={model.id === chat.model ? "is-active" : ""}
                              onClick={() => {
                                const keepEffort =
                                  (chat.effort ?? "auto") === "auto" ||
                                  model.efforts.includes(chat.effort ?? "");
                                void updateSettings({
                                  model: model.id,
                                  effort: keepEffort ? chat.effort ?? "auto" : "auto",
                                });
                                setPickerOpen(false);
                              }}
                            >
                              <span>{model.name}</span>
                              {model.free ? <em>Free</em> : null}
                              {model.id === chat.model ? <Check size={13} /> : null}
                            </button>
                          ))}
                        </div>
                      ))}
                    {!catalogLoading && filteredCatalog.length === 0 ? (
                      <small>
                        {catalog.length === 0
                          ? t("У провайдера нет списка моделей — используется модель по умолчанию.")
                          : t("Ничего не найдено.")}
                      </small>
                    ) : null}
                  </div>
                  <div className="chat-effort">
                    <small>Effort</small>
                    {effortOptions.length > 1 ? (
                      <div className="chat-effort-buttons">
                        {effortOptions.map((item) => (
                          <button
                            type="button"
                            key={item}
                            className={(chat.effort ?? "auto") === item ? "is-active" : ""}
                            onClick={() => void updateSettings({ effort: item })}
                          >
                            {effortLabel(item)}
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
                    onClick={() => {
                      const globalDefault =
                        available.find((item) => item.id === defaultProvider) ?? available[0];
                      if (!globalDefault) return;
                      void updateSettings({
                        provider_id: globalDefault.id,
                        model: globalDefault.default_model || globalDefault.models[0] || "",
                        effort: globalDefault.default_effort || "auto",
                      });
                      setPickerOpen(false);
                    }}
                  >
                    {t("Сбросить к настройкам по умолчанию")}
                  </button>
                </div>
              ) : null}

              {taskPickerOpen ? (
                <>
                  <div
                    className="chat-task-backdrop"
                    onClick={() => setTaskPickerOpen(false)}
                  />
                  <div className="chat-task-menu">
                  <input
                    type="search"
                    value={taskQuery}
                    placeholder={t("Поиск задач…")}
                    onChange={(event) => setTaskQuery(event.target.value)}
                    autoFocus
                  />
                  <div className="chat-task-menu-list">
                    <button
                      type="button"
                      className={`chat-task-option${taskSelection.length === 0 ? " is-active" : ""}`}
                      onClick={() => applyTaskSelection([])}
                    >
                      <span className="chat-task-check">{taskSelection.length === 0 ? "✓" : ""}</span>
                      <span className="chat-task-copy">
                        <b>{t("Весь проект")}</b>
                        <small>{t("Общий контекст проекта")}</small>
                      </span>
                    </button>
                    {groupedTasks.length === 0 ? (
                      <small className="chat-task-empty">
                        {tasks.length ? t("Задачи не найдены") : t("Задач пока нет")}
                      </small>
                    ) : (
                      groupedTasks.map((group) => {
                        const collapsed =
                          !taskQuery.trim() &&
                          collapsedTaskGroups.has(group.title);
                        return (
                          <div className="chat-task-group-wrap" key={group.title}>
                            <button
                              type="button"
                              className={`chat-task-group${collapsed ? " is-collapsed" : ""}`}
                              onClick={() => toggleTaskGroup(group.title)}
                            >
                              <ChevronDown size={13} />
                              <span>{t(group.title)}</span>
                              <small>{group.rows.length}</small>
                            </button>
                            {!collapsed
                              ? group.rows.map((item) => {
                                  const active = taskSelection.includes(item.id);
                                  const criteria = item.criteria ?? [];
                                  const done = criteria.filter(
                                    (criterion) => criterion.done,
                                  ).length;
                                  return (
                                    <button
                                      type="button"
                                      className={`chat-task-option is-child${
                                        active ? " is-active" : ""
                                      }`}
                                      key={item.id}
                                      onClick={() =>
                                        applyTaskSelection(
                                          active
                                            ? taskSelection.filter(
                                                (id) => id !== item.id,
                                              )
                                            : [...taskSelection, item.id],
                                        )
                                      }
                                    >
                                      <span className="chat-task-check">
                                        {active ? "✓" : ""}
                                      </span>
                                      <span className="chat-task-copy">
                                        <b>{item.title}</b>
                                        <span className="chat-task-goal">
                                          {item.goal || t("Цель не задана")}
                                        </span>
                                        <small>
                                          <span className="chat-task-kind">
                                            <TaskTypeIcon type={item.type} />
                                            {TASK_TYPE_LABELS[item.type]}
                                          </span>
                                          <span className="chat-task-engine">
                                            <EngineIcon engine={item.engine} />
                                          </span>
                                          <span
                                            className={`chat-task-status is-${item.status}`}
                                          >
                                            {TASK_STATUS_LABELS[item.status]}
                                          </span>
                                          {criteria.length ? (
                                            <span className="chat-task-criteria">
                                              {done}/{criteria.length}
                                            </span>
                                          ) : null}
                                        </small>
                                      </span>
                                    </button>
                                  );
                                })
                              : null}
                          </div>
                        );
                      })
                    )}
                    {tasks.length === 0 ? <small className="chat-task-empty">{t("Задач пока нет")}</small> : null}
                  </div>
                </div>
                </>
              ) : null}

              <div className="chat-composer-box">
                <textarea
                  ref={composerRef}
                  rows={1}
                  value={text}
                  placeholder={t("Спроси про проект, задачу или следующий шаг…")}
                  onChange={(event) => setText(event.target.value)}
                  onKeyDown={(event) => {
                    const sendKey =
                      event.key === "Enter" &&
                      ((chatPreferences.enterToSend && !event.shiftKey) ||
                        (!chatPreferences.enterToSend &&
                          (event.ctrlKey || event.metaKey)));
                    if (sendKey) {
                      event.preventDefault();
                      void send();
                    }
                  }}
                />
                <div className="chat-composer-actions">
                  <div className="chat-composer-left">
                    <button
                      type="button"
                      className="chat-plus"
                      title={t("Добавить файл")}
                      onClick={() => {
                        setAttachOpen((value) => !value);
                        setPickerOpen(false);
                      }}
                    >
                      <Paperclip size={16} />
                    </button>
                    <button
                      type="button"
                      className={`chat-mic-button${speech.listening ? " is-listening" : ""}`}
                      title={
                        speech.supported
                          ? speech.listening
                            ? t("Остановить голосовой ввод")
                            : t("Голосовой ввод")
                          : t("Голосовой ввод недоступен")
                      }
                      disabled={!speech.supported || chat.status === "running"}
                      onClick={toggleVoice}
                    >
                      <Mic size={16} />
                    </button>
                    <button
                      type="button"
                      className="chat-context-trigger"
                      onClick={() => {
                        setTaskSelection(activeTaskIds);
                        setTaskQuery("");
                        setTaskPickerOpen((value) => !value);
                      }}
                    >
                      <span className="chat-context-check">
                        {shownTasks.length ? "✓" : "▦"}
                      </span>
                      <span>{contextText}</span>
                      <ChevronDown size={13} />
                    </button>
                  </div>
                  <div className="chat-composer-right">
                    <button
                      type="button"
                      className="chat-model-pill"
                      onClick={() => {
                        setPickerOpen((value) => !value);
                        setAttachOpen(false);
                      }}
                    >
                      <span>{currentProvider?.name ?? t("Модель")}</span>
                      <small>
                        {currentModelName} · {effortLabel(chat.effort)}
                      </small>
                      <ChevronDown size={14} />
                    </button>
                    {chat.status === "running" ? (
                      <button
                        type="button"
                        className="chat-stop-button"
                        title={t("Остановить ответ")}
                        onClick={() => void stop()}
                      >
                        <CircleStop size={16} />
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="chat-send-button"
                        disabled={busy || (!text.trim() && pending.length === 0)}
                        title={t("Отправить")}
                        onClick={() => void send()}
                      >
                        <ArrowUp size={16} />
                      </button>
                    )}
                  </div>
                </div>
              </div>
              <div className="chat-composer-hint">
                {speech.listening
                  ? t("Слушаю… Говори, текст появится в поле.")
                  : chatPreferences.enterToSend
                    ? t("Enter — отправить · Shift+Enter — новая строка")
                    : t("Ctrl+Enter — отправить · Enter — новая строка")}
              </div>
            </div>
          </>
        )}
      </div>
      <ChatLimitsModal
        opened={limitsOpen}
        provider={currentProvider}
        model={chat?.model || ""}
        onClose={() => setLimitsOpen(false)}
      />
      <AttachmentPreviewModal
        attachment={previewAttachment}
        onClose={() => setPreviewAttachment(null)}
      />
    </section>
  );
}
