import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActionIcon,
  Badge,
  Button,
  Menu,
  Modal,
  Select,
  TextInput,
  Textarea,
  Tooltip,
} from "@mantine/core";
import {
  Copy,
  ListChecks,
  MoreHorizontal,
  Package,
  Pencil,
  Play,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Workflow as WorkflowIcon,
  X,
} from "lucide-react";
import { useConfirm } from "../components/ConfirmProvider";
import {
  createTaskFromWorkflow,
  createWorkflow,
  deleteWorkflow,
  duplicateWorkflow,
  listPackWorkflowTemplates,
  listWorkflows,
  updateWorkflow,
} from "../lib/coreClient";
import { ENGINE_LABELS, TASK_TYPE_LABELS, VISIBLE_ENGINES } from "../lib/labels";
import type {
  Engine,
  PackWorkflowTemplate,
  ProjectResponse,
  TaskType,
  Workflow,
  WorkflowInput,
  WorkflowRecipeStep,
} from "../lib/types";
import { t } from "../lib/i18n";

type Props = {
  project: ProjectResponse;
  onOpenTask: (taskId: string) => void;
  onChanged: () => void;
};

type Draft = {
  id: string;
  name: string;
  description: string;
  engine: Engine;
  type: TaskType;
  goal: string;
  criteria: string;
  constraints: string;
  steps: string;
  tags: string;
};

const ENGINE_OPTIONS = VISIBLE_ENGINES.map((engine) => ({
  value: engine,
  label: ENGINE_LABELS[engine],
}));

const TYPE_OPTIONS = (
  [
    "model",
    "animation",
    "effect",
    "texture",
    "code",
    "level",
    "export",
    "design",
    "document",
  ] as TaskType[]
).map((type) => ({ value: type, label: TASK_TYPE_LABELS[type] }));

const EMPTY_DRAFT: Draft = {
  id: "",
  name: "",
  description: "",
  engine: "generic",
  type: "model",
  goal: "",
  criteria: "",
  constraints: "",
  steps: "",
  tags: "",
};

function lines(value: string): string[] {
  return value
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

function parseSteps(value: string): WorkflowRecipeStep[] {
  return lines(value)
    .map((line) => {
      const [title, ...rest] = line.split("|");
      return {
        title: (title || "").trim().slice(0, 160),
        prompt: rest.join("|").trim().slice(0, 1000),
      };
    })
    .filter((step) => step.title);
}

function parsePackWorkflow(template: PackWorkflowTemplate): {
  title: string;
  description: string;
  steps: WorkflowRecipeStep[];
} {
  const lines = template.text.split(/\r?\n/);
  const title =
    lines.find((line) => line.startsWith("# "))?.slice(2).trim() || template.title;
  const steps = lines
    .map((line) => line.trim())
    .filter((line) => /^\d+\.\s+/.test(line))
    .map((line) => ({ title: line.replace(/^\d+\.\s+/, "").slice(0, 160), prompt: "" }));
  let description = "";
  let started = false;
  for (const line of lines) {
    const value = line.trim();
    if (value.startsWith("# ")) {
      started = true;
      continue;
    }
    if (!started || !value) continue;
    if (value.startsWith("#") || /^\d+\.\s+/.test(value)) break;
    description = description ? `${description} ${value}` : value;
  }
  return { title, description, steps };
}

function packWorkflowType(template: PackWorkflowTemplate): TaskType {
  if (template.pack_id === "blender-game-art") return "model";
  if (template.pack_id === "definition-of-done" || template.pack_id === "module-planning") {
    return "document";
  }
  return "code";
}

function packWorkflowEngine(template: PackWorkflowTemplate): Engine {
  const value = template.engines[0] || "generic";
  return (
    ["generic", "blender", "roblox", "godot", "unity", "unreal", "rpgmaker", "web"].includes(
      value,
    )
      ? value
      : "generic"
  ) as Engine;
}

function stepsText(workflow: Workflow): string {
  return workflow.steps
    .map((step) => (step.prompt ? `${step.title} | ${step.prompt}` : step.title))
    .join("\n");
}

function draftFrom(workflow: Workflow | null, project: ProjectResponse): Draft {
  if (!workflow) {
    return {
      ...EMPTY_DRAFT,
      engine: project.project.engine,
    };
  }
  return {
    id: workflow.id,
    name: workflow.name,
    description: workflow.description,
    engine: workflow.engine,
    type: workflow.type,
    goal: workflow.goal,
    criteria: workflow.criteria.join("\n"),
    constraints: workflow.constraints.join("\n"),
    steps: stepsText(workflow),
    tags: workflow.tags.join(", "),
  };
}

export default function WorkflowsScreen({ project, onOpenTask, onChanged }: Props) {
  const confirm = useConfirm();
  const [workflows, setWorkflows] = useState<Workflow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState<"all" | "builtin" | "custom">("all");
  const [engine, setEngine] = useState("");
  const [type, setType] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const [busy, setBusy] = useState(false);
  const [starting, setStarting] = useState("");
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [templates, setTemplates] = useState<PackWorkflowTemplate[]>([]);
  const [selectedTemplates, setSelectedTemplates] = useState<Set<string>>(new Set());
  const [templateBusy, setTemplateBusy] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setWorkflows(await listWorkflows());
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось загрузить workflows"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    const value = query.trim().toLowerCase();
    return workflows.filter((workflow) => {
      if (scope === "builtin" && !workflow.builtin) return false;
      if (scope === "custom" && workflow.builtin) return false;
      if (engine && workflow.engine !== engine) return false;
      if (type && workflow.type !== type) return false;
      if (!value) return true;
      return `${workflow.name} ${workflow.description} ${workflow.tags.join(" ")}`
        .toLowerCase()
        .includes(value);
    });
  }, [workflows, query, scope, engine, type]);

  const openNew = () => {
    setDraft(draftFrom(null, project));
    setModalOpen(true);
  };

  const openTemplates = async () => {
    setTemplatesOpen(true);
    setError("");
    setTemplateBusy("load");
    try {
      setTemplates(await listPackWorkflowTemplates());
      setSelectedTemplates(new Set());
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось загрузить workflow-паки"));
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

  const importTemplates = async () => {
    if (!selectedTemplates.size || templateBusy) return;
    setTemplateBusy("create");
    setError("");
    try {
      for (const template of templates) {
        const key = `${template.pack_id}:${template.path}`;
        if (!selectedTemplates.has(key)) continue;
        const parsed = parsePackWorkflow(template);
        await createWorkflow({
          name: parsed.title,
          description: parsed.description,
          engine: packWorkflowEngine(template),
          type: packWorkflowType(template),
          goal: parsed.description,
          criteria: [],
          constraints: [],
          steps: parsed.steps,
          tags: [template.pack_id],
        });
      }
      setTemplatesOpen(false);
      setNotice(t("Workflow из паков добавлены."));
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось добавить workflow"));
    } finally {
      setTemplateBusy("");
    }
  };

  const openEdit = (workflow: Workflow) => {
    if (workflow.builtin) {
      setError(t("Встроенный workflow нельзя менять — сделай копию."));
      return;
    }
    setDraft(draftFrom(workflow, project));
    setModalOpen(true);
  };

  const save = async () => {
    if (!draft.name.trim() || busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    const input: WorkflowInput = {
      name: draft.name.trim(),
      description: draft.description.trim(),
      engine: draft.engine,
      type: draft.type,
      goal: draft.goal.trim(),
      criteria: lines(draft.criteria),
      constraints: lines(draft.constraints),
      steps: parseSteps(draft.steps),
      tags: draft.tags
        .split(",")
        .map((tag) => tag.trim())
        .filter(Boolean),
    };
    try {
      if (draft.id) {
        await updateWorkflow(draft.id, input);
        setNotice(t("Workflow обновлён."));
      } else {
        await createWorkflow(input);
        setNotice(t("Workflow создан."));
      }
      setModalOpen(false);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось сохранить workflow"));
    } finally {
      setBusy(false);
    }
  };

  const copy = async (workflow: Workflow) => {
    setBusy(true);
    setError("");
    try {
      await duplicateWorkflow(workflow.id);
      setNotice(t("Копия создана — её можно менять."));
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось сделать копию"));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (workflow: Workflow) => {
    const ok = await confirm({
      title: t("Удалить «{name}»?", { name: workflow.name }),
      message: t("Custom workflow будет удалён. Встроенные workflows не удаляются."),
      confirmLabel: t("Удалить"),
      danger: true,
    });
    if (!ok) return;
    setBusy(true);
    try {
      await deleteWorkflow(workflow.id);
      setNotice(t("Workflow удалён."));
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось удалить workflow"));
    } finally {
      setBusy(false);
    }
  };

  const start = async (workflow: Workflow) => {
    setStarting(workflow.id);
    setError("");
    setNotice("");
    try {
      const task = await createTaskFromWorkflow(workflow.id, workflow.name);
      setNotice(t("Задача «{title}» создана.", { title: task.title }));
      onChanged();
      onOpenTask(task.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось создать задачу"));
    } finally {
      setStarting("");
    }
  };

  return (
    <section className="kh-workflows">
      <header className="kh-wf-header">
        <div>
          <span className="kh-eyebrow">
            <WorkflowIcon size={13} />
            {t("ПРОИЗВОДСТВО")}
          </span>
          <h1>Workflows</h1>
          <p>
            {t("Рецепты работы: шаги, критерии и проверки. Запуск создаёт задачу, а не меняет проект сам по себе.")}
          </p>
        </div>
        <div className="kh-wf-head-actions">
          <Button
            variant="default"
            leftSection={<Package size={16} />}
            onClick={() => void openTemplates()}
          >
            {t("Из паков")}
          </Button>
          <Button color="kova" leftSection={<Plus size={16} />} onClick={openNew}>
            {t("Новый workflow")}
          </Button>
        </div>
      </header>

      {error ? (
        <div className="kh-error">
          {error}
          <button type="button" onClick={() => setError("")}>
            <X size={13} />
          </button>
        </div>
      ) : null}
      {notice ? <div className="kh-notice">{notice}</div> : null}

      <div className="kh-wf-toolbar">
        <div className="kh-wf-tabs">
          {(
            [
              ["all", t("Все")],
              ["builtin", t("Встроенные")],
              ["custom", t("Свои")],
            ] as const
          ).map(([id, label]) => (
            <button
              type="button"
              key={id}
              className={scope === id ? "is-active" : ""}
              onClick={() => setScope(id)}
            >
              {t(label)}
            </button>
          ))}
        </div>
        <div className="kh-wf-filters">
          <div className="kh-wf-search">
            <Search size={14} />
            <input
              value={query}
              onChange={(event) => setQuery(event.currentTarget.value)}
              placeholder={t("Найти workflow…")}
            />
          </div>
          <select value={engine} onChange={(event) => setEngine(event.target.value)}>
            <option value="">{t("Все движки")}</option>
            {ENGINE_OPTIONS.map((option) => (
              <option value={option.value} key={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <select value={type} onChange={(event) => setType(event.target.value)}>
            <option value="">{t("Все типы")}</option>
            {TYPE_OPTIONS.map((option) => (
              <option value={option.value} key={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {loading ? (
        <div className="kh-wf-empty">{t("Загружаю workflows…")}</div>
      ) : filtered.length === 0 ? (
        <div className="kh-wf-empty">
          <WorkflowIcon size={24} />
          <b>{t("Ничего не найдено")}</b>
          <span>{t("Создай свой workflow или сбрось фильтры.")}</span>
        </div>
      ) : (
        <div className="kh-wf-grid">
          {filtered.map((workflow) => (
            <article className="kh-wf-card" key={workflow.id}>
              <div className="kh-wf-head">
                <span className="kh-wf-icon">
                  <WorkflowIcon size={17} />
                </span>
                <div className="kh-wf-title">
                  <b>{t(workflow.name)}</b>
                  <small>
                    {TASK_TYPE_LABELS[workflow.type]} ·{" "}
                    {workflow.engine === "generic" ? t("движок проекта") : ENGINE_LABELS[workflow.engine]}
                  </small>
                </div>
                <Badge color={workflow.builtin ? "gray" : "kova"} variant="light">
                  {workflow.builtin ? t("Встроенный") : t("Свой")}
                </Badge>
                <Menu position="bottom-end" width={210}>
                  <Menu.Target>
                    <ActionIcon variant="subtle" color="gray" aria-label={t("Действия")}>
                      <MoreHorizontal size={16} />
                    </ActionIcon>
                  </Menu.Target>
                  <Menu.Dropdown className="kh-menu">
                    <Menu.Item leftSection={<Copy size={14} />} onClick={() => void copy(workflow)}>
                      {t("Дублировать")}
                    </Menu.Item>
                    {!workflow.builtin ? (
                      <>
                        <Menu.Item
                          leftSection={<Pencil size={14} />}
                          onClick={() => openEdit(workflow)}
                        >
                          {t("Редактировать")}
                        </Menu.Item>
                        <Menu.Item
                          color="red"
                          leftSection={<Trash2 size={14} />}
                          onClick={() => void remove(workflow)}
                        >
                          {t("Удалить")}
                        </Menu.Item>
                      </>
                    ) : null}
                  </Menu.Dropdown>
                </Menu>
              </div>

              <p className="kh-wf-desc">
                {t(workflow.description || workflow.goal || "Без описания")}
              </p>

              <div className="kh-wf-meta">
                <span>
                  <ListChecks size={12} />
                  {workflow.steps.length} {t("шагов")}
                </span>
                <span>
                  <Sparkles size={12} />
                  {workflow.criteria.length} {t("критериев")}
                </span>
                {workflow.tags.slice(0, 3).map((tag) => (
                  <span className="is-tag" key={tag}>
                    {tag}
                  </span>
                ))}
              </div>

              <div className="kh-wf-actions">
                <Button
                  color="kova"
                  size="xs"
                  leftSection={<Play size={14} />}
                  loading={starting === workflow.id}
                  onClick={() => void start(workflow)}
                >
                  {t("Создать задачу")}
                </Button>
                {workflow.builtin ? (
                  <Tooltip label={t("Сделать свою копию")}>
                    <ActionIcon
                      variant="subtle"
                      color="gray"
                      onClick={() => void copy(workflow)}
                      aria-label={t("Дублировать")}
                    >
                      <Copy size={15} />
                    </ActionIcon>
                  </Tooltip>
                ) : (
                  <Tooltip label={t("Редактировать")}>
                    <ActionIcon
                      variant="subtle"
                      color="gray"
                      onClick={() => openEdit(workflow)}
                      aria-label={t("Редактировать")}
                    >
                      <Pencil size={15} />
                    </ActionIcon>
                  </Tooltip>
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      <Modal
        opened={templatesOpen}
        onClose={() => setTemplatesOpen(false)}
        title={t("Workflow из паков")}
        centered
        size="lg"
        classNames={{ content: "kh-modal", header: "kh-modal-head", title: "kh-modal-title" }}
      >
        <div className="kh-task-form">
          <small className="kh-task-form-note">
            {t("Выбери рецепты включённых паков. Kova создаст workflow с шагами.")}
          </small>
          {templateBusy === "load" ? (
            <div className="kh-tasks-empty">{t("Загружаю шаблоны…")}</div>
          ) : templates.length === 0 ? (
            <div className="kh-tasks-empty">
              {t("Нет шаблонов. Включи контент-пак в настройках.")}
            </div>
          ) : (
            <div className="pack-template-groups">
              {templates.map((template) => {
                const key = `${template.pack_id}:${template.path}`;
                const parsed = parsePackWorkflow(template);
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
                        {template.pack_name} · {parsed.steps.length} {t("шагов")}
                      </small>
                    </span>
                  </label>
                );
              })}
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
              onClick={() => void importTemplates()}
            >
              {t("Создать выбранные")} ({selectedTemplates.size})
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        opened={modalOpen}
        onClose={() => setModalOpen(false)}
        title={draft.id ? t("Редактировать workflow") : t("Новый workflow")}
        centered
        size="lg"
        classNames={{ content: "kh-modal", header: "kh-modal-head", title: "kh-modal-title" }}
      >
        <div className="kh-wf-form">
          <TextInput
            label={t("Название")}
            placeholder={t("Например: Персонаж — полный цикл")}
            value={draft.name}
            onChange={(event) => setDraft((value) => ({ ...value, name: event.currentTarget.value }))}
            data-autofocus
          />
          <Textarea
            label={t("Описание")}
            placeholder={t("Что делает workflow и когда его использовать")}
            rows={3}
            styles={{ input: { resize: "vertical" } }}
            value={draft.description}
            onChange={(event) =>
              setDraft((value) => ({ ...value, description: event.currentTarget.value }))
            }
          />
          <div className="kh-wf-form-row">
            <Select
              label={t("Движок")}
              data={ENGINE_OPTIONS.map((option) => ({ ...option, label: t(option.label) }))}
              value={draft.engine}
              onChange={(value) => value && setDraft((value2) => ({ ...value2, engine: value as Engine }))}
              allowDeselect={false}
              classNames={{ dropdown: "kh-select-dropdown", option: "kh-select-option" }}
            />
            <Select
              label={t("Тип задачи")}
              data={TYPE_OPTIONS.map((option) => ({ ...option, label: t(option.label) }))}
              value={draft.type}
              onChange={(value) => value && setDraft((value2) => ({ ...value2, type: value as TaskType }))}
              allowDeselect={false}
              classNames={{ dropdown: "kh-select-dropdown", option: "kh-select-option" }}
            />
          </div>
          <Textarea
            label={t("Цель")}
            placeholder={t("Какой результат должен получиться")}
            rows={3}
            styles={{ input: { resize: "vertical" } }}
            value={draft.goal}
            onChange={(event) => setDraft((value) => ({ ...value, goal: event.currentTarget.value }))}
          />
          <Textarea
            label={t("Критерии — по одному на строку")}
            placeholder={t("≤ 30 000 треугольников\nUV без перекрытий\nГотово к экспорту")}
            rows={4}
            styles={{ input: { resize: "vertical" } }}
            value={draft.criteria}
            onChange={(event) =>
              setDraft((value) => ({ ...value, criteria: event.currentTarget.value }))
            }
          />
          <Textarea
            label={t("Шаги — по одному на строку: Название | подсказка")}
            rows={5}
            styles={{ input: { resize: "vertical" } }}
            value={draft.steps}
            onChange={(event) => setDraft((value) => ({ ...value, steps: event.currentTarget.value }))}
            placeholder={t("Референсы | Собрать 3–5 референсов\nБлокинг | Собрать крупные формы")}
          />
          <Textarea
            label={t("Ограничения — по одному на строку")}
            placeholder={t("Не менять существующие материалы\nТолько согласованный стиль")}
            rows={3}
            styles={{ input: { resize: "vertical" } }}
            value={draft.constraints}
            onChange={(event) =>
              setDraft((value) => ({ ...value, constraints: event.currentTarget.value }))
            }
          />
          <TextInput
            label={t("Теги через запятую")}
            placeholder={t("character, model")}
            value={draft.tags}
            onChange={(event) => setDraft((value) => ({ ...value, tags: event.currentTarget.value }))}
          />
          <div className="kh-modal-actions">
            <Button variant="default" onClick={() => setModalOpen(false)}>
              
              {t("Отмена")}
            </Button>
            <Button
              color="kova"
              onClick={() => void save()}
              loading={busy}
              disabled={!draft.name.trim()}
            >
              
              {t("Сохранить")}
            </Button>
          </div>
        </div>
      </Modal>
    </section>
  );
}
