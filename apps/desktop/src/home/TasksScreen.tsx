import { useEffect, useMemo, useState } from "react";
import { Button, Modal, Select, TextInput, Textarea } from "@mantine/core";
import {
  ArrowUpRight,
  Bot,
  ChevronDown,
  ClipboardList,
  Folder,
  GitBranch,
  List,
  Package,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Workflow,
  X,
} from "lucide-react";
import { useConfirm } from "../components/ConfirmProvider";
import TaskChain from "./TaskChain";
import TaskTypeIcon from "./TaskTypeIcon";
import { taskModule } from "../lib/taskMeta";
import {
  createTask,
  deleteTask,
  listPackTaskTemplates,
  listRecentAiRuns,
  listTrashTasks,
  purgeTask,
  restoreTask,
} from "../lib/coreClient";
import {
  ENGINE_LABELS,
  TASK_STATUS_LABELS,
  TASK_TYPE_LABELS,
} from "../lib/labels";
import { t, tp } from "../lib/i18n";
import type {
  Engine,
  PackTaskTemplate,
  ProjectResponse,
  Task,
  TaskType,
} from "../lib/types";
import { uiLocale } from "../lib/format";
import { STARTER_CRITERIA } from "../lib/taskCriteria";

type Props = {
  project: ProjectResponse;
  tasks: Task[];
  autoCreate: boolean;
  onAutoCreateHandled: () => void;
  onOpenTask: (taskId: string) => void;
  onOpenWorkflows: () => void;
  onChanged: () => void;
};

type Draft = {
  title: string;
  type: TaskType;
  engine: Engine;
  module: string;
  goal: string;
  criteria: string;
  parentTaskId: string;
};

const TASK_TYPES: TaskType[] = [
  "model",
  "animation",
  "effect",
  "texture",
  "code",
  "level",
  "export",
  "design",
  "document",
];

const STATUS_OPTIONS = Object.entries(TASK_STATUS_LABELS).map(([value, label]) => ({
  value,
  label,
}));

const TYPE_OPTIONS = TASK_TYPES.map((value) => ({
  value,
  label: TASK_TYPE_LABELS[value],
}));

function shortDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString(uiLocale(), { day: "numeric", month: "short" });
}

function taskDepths(tasks: Task[]): Record<string, number> {
  const byId = new Map(tasks.map((task) => [task.id, task]));
  const depths: Record<string, number> = {};
  const resolve = (task: Task, trail: Set<string>): number => {
    if (depths[task.id] !== undefined) return depths[task.id];
    const parent = task.parent_task_id ? byId.get(task.parent_task_id) : undefined;
    if (!parent || trail.has(task.id)) {
      depths[task.id] = 0;
      return 0;
    }
    trail.add(task.id);
    const value = resolve(parent, trail) + 1;
    depths[task.id] = value;
    trail.delete(task.id);
    return value;
  };
  tasks.forEach((task) => resolve(task, new Set()));
  return depths;
}

function parsePackTemplate(template: PackTaskTemplate): {
  title: string;
  goal: string;
  criteria: string[];
  boundaries: string[];
} {
  const lines = template.text.split(/\r?\n/);
  const title =
    lines.find((line) => line.startsWith("# "))?.slice(2).trim() || template.title;
  const criteria = lines
    .map((line) => line.trim())
    .filter((line) => /^- \[[ xX]\]/.test(line))
    .map((line) => line.replace(/^- \[[ xX]\]\s*/, "").trim())
    .filter(Boolean);
  let goal = "";
  let started = false;
  for (const line of lines) {
    const value = line.trim();
    if (value.startsWith("# ")) {
      started = true;
      continue;
    }
    if (!started || !value) continue;
    if (value.startsWith("#")) break;
    goal = goal ? `${goal} ${value}` : value;
  }
  return {
    title,
    goal,
    criteria,
    boundaries: template.boundaries || [],
  };
}

function packTemplateType(template: PackTaskTemplate): TaskType {
  if (template.pack_id === "blender-game-art") return "model";
  if (template.pack_id === "definition-of-done" || template.pack_id === "module-planning") {
    return "document";
  }
  return "code";
}

function packTemplateEngine(template: PackTaskTemplate): Engine {
  const value = template.engines[0] || "generic";
  return (
    ["generic", "blender", "roblox", "godot", "unity", "unreal", "rpgmaker", "web"].includes(
      value,
    )
      ? value
      : "generic"
  ) as Engine;
}

function criteriaProgress(task: Task) {
  const total = task.criteria.length;
  const done = task.criteria.filter((criterion) => criterion.done).length;
  return { total, done, percent: total ? Math.round((done / total) * 100) : 0 };
}

export default function TasksScreen({
  project,
  tasks,
  autoCreate,
  onAutoCreateHandled,
  onOpenTask,
  onOpenWorkflows,
  onChanged,
}: Props) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const [type, setType] = useState("all");
  const [sort, setSort] = useState("updated");
  const [modalOpen, setModalOpen] = useState(false);
  const [linkMode, setLinkMode] = useState<"module" | "parent">("module");
  const [draft, setDraft] = useState<Draft>({
    title: "",
    type: "model",
    engine: project.project.engine,
    module: "",
    goal: "",
    criteria: "",
    parentTaskId: "",
  });
  const [busy, setBusy] = useState(false);
  const confirm = useConfirm();
  const [error, setError] = useState("");
  const [deleting, setDeleting] = useState("");
  const [trashOpen, setTrashOpen] = useState(false);
  const [trash, setTrash] = useState<Task[]>([]);
  const [trashBusy, setTrashBusy] = useState("");
  const [view, setView] = useState<"list" | "flow">("list");
  const [runAgents, setRunAgents] = useState<Record<string, string>>({});
  const [closedModules, setClosedModules] = useState<Record<string, boolean>>({});
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [templates, setTemplates] = useState<PackTaskTemplate[]>([]);
  const [selectedTemplates, setSelectedTemplates] = useState<Set<string>>(new Set());
  const [templateBusy, setTemplateBusy] = useState("");

  useEffect(() => {
    if (!autoCreate) return;
    setDraft({
      title: "",
      type: "model",
      engine: project.project.engine,
      module: "",
      goal: "",
      criteria: "",
      parentTaskId: "",
    });
    setLinkMode("module");
    setError("");
    setModalOpen(true);
    onAutoCreateHandled();
  }, [autoCreate, onAutoCreateHandled, project.project.engine]);

  useEffect(() => {
    let alive = true;
    void listRecentAiRuns(120)
      .then((runs) => {
        if (!alive) return;
        const map: Record<string, string> = {};
        for (const run of runs) {
          if (!map[run.task_id] && run.provider_name) {
            map[run.task_id] = run.provider_name;
          }
        }
        setRunAgents(map);
      })
      .catch(() => {
        // agent badges are optional
      });
    return () => {
      alive = false;
    };
  }, [tasks]);

  const filtered = useMemo(() => {
    const value = query.trim().toLowerCase();
    const rows = tasks.filter((task) => {
      if (status !== "all" && task.status !== status) return false;
      if (type !== "all" && task.type !== type) return false;
      if (!value) return true;
      return `${task.title} ${task.goal} ${task.tags.join(" ")}`
        .toLowerCase()
        .includes(value);
    });
    return rows.sort((left, right) => {
      if (sort === "title") return left.title.localeCompare(right.title);
      if (sort === "created") return right.created_at.localeCompare(left.created_at);
      return right.updated_at.localeCompare(left.updated_at);
    });
  }, [tasks, query, status, type, sort]);

  const activeCount = tasks.filter((task) =>
    ["working", "checking"].includes(task.status),
  ).length;
  const reviewCount = tasks.filter((task) => task.status === "review").length;

  const loadTrash = async () => {
    setTrashBusy("load");
    setError("");
    try {
      setTrash(await listTrashTasks());
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось загрузить корзину"));
    } finally {
      setTrashBusy("");
    }
  };

  const remove = async (task: Task) => {
    const allowed = await confirm({
      title: t("Удалить «{title}»?", { title: task.title }),
      message: t("Задача переместится в корзину. Ассеты и файлы не удаляются."),
      details: [t("Восстановить задачу можно из корзины.")],
      confirmLabel: t("Удалить"),
      danger: true,
    });
    if (!allowed) return;
    setDeleting(task.id);
    setError("");
    try {
      await deleteTask(task.id);
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось удалить задачу"));
    } finally {
      setDeleting("");
    }
  };

  const restore = async (task: Task) => {
    setTrashBusy(task.id);
    setError("");
    try {
      await restoreTask(task.id);
      await loadTrash();
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось восстановить задачу"));
    } finally {
      setTrashBusy("");
    }
  };

  const purge = async (task: Task) => {
    const allowed = await confirm({
      title: t("Удалить «{title}» навсегда?", { title: task.title }),
      message: t("Задачу нельзя будет восстановить. Ассеты и файлы останутся в проекте."),
      confirmLabel: t("Удалить навсегда"),
      danger: true,
    });
    if (!allowed) return;
    setTrashBusy(task.id);
    setError("");
    try {
      await purgeTask(task.id);
      await loadTrash();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось удалить задачу навсегда"));
    } finally {
      setTrashBusy("");
    }
  };

  const openTemplates = async () => {
    setTemplatesOpen(true);
    setError("");
    setTemplateBusy("load");
    try {
      const rows = await listPackTaskTemplates();
      setTemplates(rows);
      setSelectedTemplates(new Set());
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось загрузить шаблоны паков"));
    } finally {
      setTemplateBusy("");
    }
  };

  const toggleTemplate = (key: string) => {
    setSelectedTemplates((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const createFromTemplates = async () => {
    if (!selectedTemplates.size || templateBusy) return;
    setTemplateBusy("create");
    setError("");
    try {
      let first = "";
      for (const template of templates) {
        const key = `${template.pack_id}:${template.path}`;
        if (!selectedTemplates.has(key)) continue;
        const parsed = parsePackTemplate(template);
        const task = await createTask({
          title: parsed.title,
          type: packTemplateType(template),
          engine: packTemplateEngine(template),
          goal: parsed.goal,
          module: template.pack_name,
          criteria: parsed.criteria,
          allowed_paths: parsed.boundaries,
        });
        if (!first) first = task.id;
      }
      setTemplatesOpen(false);
      onChanged();
      if (first) onOpenTask(first);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось создать задачи из шаблонов"));
    } finally {
      setTemplateBusy("");
    }
  };

  const submit = async () => {
    if (!draft.title.trim() || busy) return;
    setBusy(true);
    setError("");
    try {
      const task = await createTask({
        title: draft.title.trim(),
        type: draft.type,
        engine: draft.engine,
        goal: draft.goal.trim(),
        module: draft.module.trim(),
        criteria: draft.criteria
          .split("\n")
          .map((line) => line.trim())
          .filter(Boolean),
      });
      setModalOpen(false);
      onChanged();
      onOpenTask(task.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось создать задачу"));
    } finally {
      setBusy(false);
    }
  };

  const depths = useMemo(() => taskDepths(tasks), [tasks]);
  const hasModules = tasks.some((task) => Boolean(taskModule(task)));
  const ordered = useMemo(
    () => [...filtered].sort((left, right) => (depths[left.id] ?? 0) - (depths[right.id] ?? 0)),
    [filtered, depths],
  );
  const groups = useMemo(() => {
    const rows = new Map<string, Task[]>();
    for (const task of ordered) {
      const key = taskModule(task) || "Без направления";
      const list = rows.get(key) ?? [];
      list.push(task);
      rows.set(key, list);
    }
    return [...rows.entries()].sort(([left], [right]) => {
      if (left === "Без направления") return 1;
      if (right === "Без направления") return -1;
      return left.localeCompare(right);
    });
  }, [ordered]);

  const renderTaskRow = (task: Task, depth: number) => {
    const progress = criteriaProgress(task);
    return (
      <div className="kh-task-row" key={task.id}>
        <button
          type="button"
          className="kh-task-row-open"
          style={{ paddingLeft: `${12 + depth * 15}px` }}
          onClick={() => onOpenTask(task.id)}
        >
          <span className={`kh-task-status is-${task.status}`}>
            <i />
            {t(TASK_STATUS_LABELS[task.status])}
          </span>
          <span className="kh-task-main">
            <b className="kh-task-title">
              <TaskTypeIcon type={task.type} size={14} />
              <span>{task.title}</span>
              {task.assigned_agent || runAgents[task.id] ? (
                <span
                  className="kh-task-agent"
                  title={task.assigned_agent || runAgents[task.id]}
                >
                  <Bot size={10} />
                  {task.assigned_agent || runAgents[task.id]}
                </span>
              ) : null}
            </b>
            <small>{task.goal || t("Цель не задана")}</small>
            <span className="kh-task-row-meta">
              {t(TASK_TYPE_LABELS[task.type])}
              {task.type !== "design" && task.type !== "document"
                ? ` · ${t(ENGINE_LABELS[task.engine])}`
                : ""}
              {task.next_step ? ` · ${task.next_step}` : ""}
            </span>
          </span>
          <span className="kh-task-progress">
            <span className="kh-task-progress-bar">
              <i style={{ width: `${progress.percent}%` }} />
            </span>
            <small>
              {progress.total
                ? `${progress.done}/${progress.total} ${tp(
                    progress.total,
                    ["критерий", "критерия", "критериев"],
                    "criterion",
                    "criteria",
                  )}`
                : t("Без критериев")}
            </small>
          </span>
          <span className="kh-task-updated">{shortDate(task.updated_at)}</span>
          <ArrowUpRight size={15} className="kh-task-open" />
        </button>
        <button
          type="button"
          className="kh-task-row-delete"
          title={t("Удалить задачу")}
          aria-label={t("Удалить задачу «{title}»", { title: task.title })}
          disabled={deleting === task.id}
          onClick={() => void remove(task)}
        >
          <Trash2 size={14} />
        </button>
      </div>
    );
  };

  return (
    <section className="kh-tasks">
      <header className="kh-tasks-head">
        <div>
          <span className="kh-eyebrow">
            <ClipboardList size={13} />
            {t("РАБОТА")}
          </span>
          <h1>{t("Задачи")}</h1>
          <p>
            {t("Всё, что в работе, ждёт проверки или уже готово. Открой задачу — Кова продолжит на канвасе.")}
          </p>
        </div>
        <div className="kh-tasks-head-actions">
          <div className="kh-view-toggle">
            <button
              type="button"
              className={view === "list" ? "is-active" : ""}
              onClick={() => setView("list")}
            >
              <List size={13} />
              {t("Список")}
            </button>
            <button
              type="button"
              className={view === "flow" ? "is-active" : ""}
              onClick={() => setView("flow")}
            >
              <GitBranch size={13} />
              {t("Поток")}
            </button>
          </div>
          <Button
            variant="default"
            leftSection={<Workflow size={15} />}
            onClick={onOpenWorkflows}
          >
            {t("Шаблоны")}
          </Button>
          <Button
            variant="default"
            leftSection={<Trash2 size={15} />}
            onClick={() => {
              setError("");
              setTrashOpen(true);
              void loadTrash();
            }}
          >
            {t("Корзина")}
          </Button>
          <Button
            variant="default"
            leftSection={<Package size={15} />}
            onClick={() => void openTemplates()}
          >
            {t("Из паков")}
          </Button>
          <Button
            color="kova"
            leftSection={<Plus size={15} />}
            onClick={() => {
              setDraft({
                title: "",
                type: "model",
                engine: project.project.engine,
                module: "",
                goal: "",
                criteria: "",
                parentTaskId: "",
              });
              setLinkMode("module");
              setError("");
              setModalOpen(true);
            }}
          >
            {t("Новая задача")}
          </Button>
        </div>
      </header>

      {view === "flow" ? (
        <TaskChain tasks={tasks} agents={runAgents} projectId={project.path} onOpenTask={onOpenTask} />
      ) : null}

      <div className={`kh-tasks-list-wrap${view === "flow" ? " is-hidden" : ""}`}>
      <div className="kh-tasks-toolbar">
        <label className="kh-tasks-search">
          <Search size={14} />
          <input
            value={query}
            onChange={(event) => setQuery(event.currentTarget.value)}
            placeholder={t("Поиск задач…")}
          />
          {query ? (
            <button type="button" onClick={() => setQuery("")} aria-label={t("Очистить")}>
              <X size={12} />
            </button>
          ) : null}
        </label>
        <select value={status} onChange={(event) => setStatus(event.target.value)}>
          <option value="all">{t("Все статусы")}</option>
          {STATUS_OPTIONS.map((option) => (
            <option value={option.value} key={option.value}>
              {t(option.label)}
            </option>
          ))}
        </select>
        <select value={type} onChange={(event) => setType(event.target.value)}>
          <option value="all">{t("Все типы")}</option>
          {TYPE_OPTIONS.map((option) => (
            <option value={option.value} key={option.value}>
              {t(option.label)}
            </option>
          ))}
        </select>
        <select value={sort} onChange={(event) => setSort(event.target.value)}>
          <option value="updated">{t("Последние")}</option>
          <option value="created">{t("Сначала новые")}</option>
          <option value="title">{t("По названию")}</option>
        </select>
      </div>

      {error && !modalOpen ? (
        <div className="kh-tasks-error">
          <span>{error}</span>
          <button type="button" onClick={() => setError("")} aria-label={t("Закрыть")}>
            <X size={13} />
          </button>
        </div>
      ) : null}

      <div className="kh-tasks-summary">
        <span>
          {filtered.length} {t("из")} {tasks.length} {t("задач")}
        </span>
        <span>
          {activeCount} {t("в работе")} · {reviewCount} {t("на ревью")}
        </span>
      </div>

      {filtered.length === 0 ? (
        <div className="kh-tasks-empty">
          <ClipboardList size={24} />
          <b>{tasks.length === 0 ? t("Задач пока нет") : t("Ничего не найдено")}</b>
          <span>
            {tasks.length === 0
              ? t("Создай первую задачу или запусти готовый Workflow.")
              : t("Попробуй другой запрос или сбрось фильтры.")}
          </span>
          <div>
            <Button
              variant="default"
              onClick={() => {
                setQuery("");
                setStatus("all");
                setType("all");
              }}
            >
              {t("Сбросить фильтры")}
            </Button>
          </div>
        </div>
      ) : (
        <div className="kh-task-list">
          {hasModules
            ? groups.map(([module, rows]) => {
                const closed = Boolean(closedModules[module]);
                const finished = rows.filter((task) => task.status === "done").length;
                const localDepths = taskDepths(rows);
                return (
                  <div className="kh-task-group" key={module}>
                    <button
                      type="button"
                      className="kh-task-group-head"
                      onClick={() =>
                        setClosedModules((current) => ({ ...current, [module]: !closed }))
                      }
                    >
                      <Folder size={14} />
                      <b>{t(module)}</b>
                      <span>{rows.length}</span>
                      <small>
                        {finished}/{rows.length} {t("готово")}
                      </small>
                      <ChevronDown className={closed ? "is-closed" : ""} size={14} />
                    </button>
                    {!closed
                      ? rows.map((task) => renderTaskRow(task, localDepths[task.id] ?? 0))
                      : null}
                  </div>
                );
              })
            : ordered.map((task) => renderTaskRow(task, depths[task.id] ?? 0))}
        </div>
      )}

      </div>

      <Modal
        opened={modalOpen}
        onClose={() => setModalOpen(false)}
        title={t("Новая задача")}
        centered
        size="md"
        classNames={{
          content: "kh-modal kh-task-modal",
          header: "kh-modal-head",
          title: "kh-modal-title",
          body: "kh-task-modal-body",
        }}
      >
        <div className="kh-task-form">
          <TextInput
            label={t("Название")}
            placeholder={t("Например: Меч для босса")}
            value={draft.title}
            onChange={(event) =>
              setDraft((value) => ({ ...value, title: event.currentTarget.value }))
            }
            data-autofocus
          />
          <Select
            label={t("Тип")}
            data={TYPE_OPTIONS.map((option) => ({ ...option, label: t(option.label) }))}
            value={draft.type}
            allowDeselect={false}
            onChange={(value) =>
              value && setDraft((current) => ({ ...current, type: value as TaskType }))
            }
            classNames={{ dropdown: "kh-select-dropdown", option: "kh-select-option" }}
          />
          <small className="kh-task-form-note">
            {t("Движок берётся из настроек проекта. Для документов и дизайна он не нужен.")}
          </small>
          <div className="kh-task-link">
            <div className="kh-task-link-tabs" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={linkMode === "module"}
                className={linkMode === "module" ? "is-active" : ""}
                onClick={() => setLinkMode("module")}
              >
                <Folder size={13} />
                {t("Направление")}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={linkMode === "parent"}
                className={linkMode === "parent" ? "is-active" : ""}
                onClick={() => setLinkMode("parent")}
              >
                <GitBranch size={13} />
                {t("Продолжение задачи")}
              </button>
            </div>
            {linkMode === "module" ? (
              <>
                <TextInput
                  placeholder={t("Например: Аутентификация, Модели, Документация")}
                  value={draft.module}
                  onChange={(event) =>
                    setDraft((current) => ({ ...current, module: event.currentTarget.value }))
                  }
                />
                <small className="kh-task-form-note">
                  {t("Модуль — это папка задач. Одинаковое направление объединяет задачи в один модуль.")}
                </small>
              </>
            ) : (
              <>
                <Select
                  placeholder={t("Выбери задачу, которую продолжаем")}
                  data={tasks.map((task) => ({
                    value: task.id,
                    label: `${task.title}${taskModule(task) ? ` · ${taskModule(task)}` : ""}`,
                  }))}
                  value={draft.parentTaskId || null}
                  clearable
                  searchable
                  onChange={(value) => {
                    const parent = tasks.find((task) => task.id === value) ?? null;
                    setDraft((current) => ({
                      ...current,
                      parentTaskId: value ?? "",
                      module: current.module || (parent ? taskModule(parent) : ""),
                    }));
                  }}
                  classNames={{ dropdown: "kh-select-dropdown", option: "kh-select-option" }}
                />
                <small className="kh-task-form-note">
                  {draft.parentTaskId
                    ? t("Новая задача станет продолжением и получит зависимость от выбранной.")
                    : t("Выбери родительскую задачу — направление подставится автоматически.")}
                </small>
              </>
            )}
          </div>
          <Textarea
            label={t("Цель")}
            rows={2}
            styles={{ input: { resize: "vertical" } }}
            value={draft.goal}
            onChange={(event) =>
              setDraft((value) => ({ ...value, goal: event.currentTarget.value }))
            }
            placeholder={t("Что должно получиться в итоге")}
          />
          <Textarea
            label={t("Критерии — по одному на строку")}
            rows={3}
            styles={{ input: { resize: "vertical" } }}
            value={draft.criteria}
            onChange={(event) =>
              setDraft((value) => ({ ...value, criteria: event.currentTarget.value }))
            }
            placeholder={t("≤ 8 000 треугольников\nОдин материал\nГотово к импорту")}
          />
          <Button
            variant="subtle"
            size="compact-xs"
            onClick={() => {
              const starter = STARTER_CRITERIA[draft.type].map((item) => t(item));
              setDraft((value) => {
                const rows = value.criteria
                  .split("\n")
                  .map((item) => item.trim())
                  .filter(Boolean);
                for (const item of starter) {
                  if (!rows.some((row) => row.toLowerCase() === item.toLowerCase())) {
                    rows.push(item);
                  }
                }
                return { ...value, criteria: rows.join("\n") };
              });
            }}
          >
            {t("Подставить стартовые критерии")}
          </Button>
          {error ? <div className="kh-task-form-error">{error}</div> : null}
          <div className="kh-modal-actions">
            <Button variant="default" onClick={() => setModalOpen(false)}>
              {t("Отмена")}
            </Button>
            <Button
              color="kova"
              onClick={() => void submit()}
              loading={busy}
              disabled={!draft.title.trim()}
            >
              {t("Создать и открыть")}
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        opened={templatesOpen}
        onClose={() => setTemplatesOpen(false)}
        title={t("Задачи из паков")}
        centered
        size="lg"
        classNames={{ content: "kh-modal", header: "kh-modal-head", title: "kh-modal-title" }}
      >
        <div className="kh-task-form">
          <small className="kh-task-form-note">
            {t(
              "Выбери шаблоны включённых паков. Kova создаст задачи с критериями и Definition of Done.",
            )}
          </small>
          {templateBusy === "load" ? (
            <div className="kh-tasks-empty">{t("Загружаю шаблоны…")}</div>
          ) : templates.length === 0 ? (
            <div className="kh-tasks-empty">
              {t("Нет шаблонов. Включи контент-пак в настройках.")}
            </div>
          ) : (
            <div className="pack-template-groups">
              {Object.entries(
                templates.reduce<Record<string, PackTaskTemplate[]>>((groups, template) => {
                  (groups[template.pack_name] ||= []).push(template);
                  return groups;
                }, {}),
              ).map(([packName, rows]) => (
                <div className="pack-template-group" key={packName}>
                  <b>{packName}</b>
                  {rows.map((template) => {
                    const key = `${template.pack_id}:${template.path}`;
                    const parsed = parsePackTemplate(template);
                    return (
                      <label className="pack-template-row" key={key}>
                        <input
                          type="checkbox"
                          checked={selectedTemplates.has(key)}
                          onChange={() => toggleTemplate(key)}
                        />
                        <span>
                          <b>{parsed.title}</b>
                          <small>
                            {parsed.criteria.length} {t("критериев")} ·{" "}
                            {parsed.boundaries.length
                              ? `${t("границы")}: ${parsed.boundaries.join(", ")}`
                              : t("без границ")}{" "}
                            · {template.path}
                          </small>
                        </span>
                      </label>
                    );
                  })}
                </div>
              ))}
            </div>
          )}
          {error ? <div className="kh-task-form-error">{error}</div> : null}
          <div className="kh-modal-actions">
            <Button variant="default" onClick={() => setTemplatesOpen(false)}>
              {t("Отмена")}
            </Button>
            <Button
              color="kova"
              loading={templateBusy === "create"}
              disabled={!selectedTemplates.size}
              onClick={() => void createFromTemplates()}
            >
              {t("Создать выбранные")} ({selectedTemplates.size})
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        opened={trashOpen}
        onClose={() => setTrashOpen(false)}
        title={t("Корзина")}
        centered
        size="md"
        classNames={{ content: "kh-modal", header: "kh-modal-head", title: "kh-modal-title" }}
      >
        {error ? (
          <div className="kh-tasks-error is-inline">
            <span>{error}</span>
            <button type="button" onClick={() => setError("")} aria-label={t("Закрыть")}>
              <X size={13} />
            </button>
          </div>
        ) : null}
        {trashBusy === "load" ? (
          <div className="kh-tasks-empty is-compact">{t("Загружаю корзину…")}</div>
        ) : trash.length === 0 ? (
          <div className="kh-tasks-empty is-compact">
            <Trash2 size={20} />
            <b>{t("Корзина пуста")}</b>
            <span>{t("Удалённые задачи будут здесь.")}</span>
          </div>
        ) : (
          <div className="kh-trash-list">
            {trash.map((task) => (
              <div className="kh-trash-row" key={task.id}>
                <span className="kh-trash-copy">
                  <b>{task.title}</b>
                  <small>
                    {t(TASK_TYPE_LABELS[task.type])} ·{" "}
                    {task.deleted_at ? shortDate(task.deleted_at) : t("удалена")}
                  </small>
                </span>
                <Button
                  variant="default"
                  size="xs"
                  leftSection={<RotateCcw size={13} />}
                  loading={trashBusy === task.id}
                  onClick={() => void restore(task)}
                >
                  {t("Восстановить")}
                </Button>
                <Button
                  color="red"
                  variant="light"
                  size="xs"
                  leftSection={<Trash2 size={13} />}
                  onClick={() => void purge(task)}
                >
                  {t("Навсегда")}
                </Button>
              </div>
            ))}
          </div>
        )}
      </Modal>
    </section>
  );
}
