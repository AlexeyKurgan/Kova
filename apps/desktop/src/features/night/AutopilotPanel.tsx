import { useEffect, useMemo, useState } from "react";
import {
  Bot,
  CheckCircle2,
  Clock3,
  GitBranch,
  Loader2,
  Play,
  RefreshCw,
  Sparkles,
  Square,
  XCircle,
} from "lucide-react";
import { Button } from "@mantine/core";
import {
  getAutopilot,
  getAutopilotModule,
  listAutopilotModules,
  planAutopilotModule,
  startAutopilot,
  stopAutopilot,
  updateAutopilot,
} from "../../lib/coreClient";
import { formatDate } from "../../lib/format";
import { t, tp } from "../../lib/i18n";
import { TASK_STATUS_LABELS } from "../../lib/labels";
import type {
  AutopilotModule,
  AutopilotModuleGraph,
  AutopilotState,
  ProviderInfo,
} from "../../lib/types";

type Props = {
  providers: ProviderInfo[];
  onOpenTask: (taskId: string) => void;
};

const STATUS_LABELS: Record<string, string> = {
  queued: "В очереди",
  running: "Работает",
  done: "Завершено",
  failed: "Ошибка",
  stopped: "Остановлено",
  succeeded: "Принято",
  blocked: "Заблокировано",
  skipped: "Пропущено",
};

function taskStatusLabel(status: string) {
  return (
    TASK_STATUS_LABELS[status as keyof typeof TASK_STATUS_LABELS] ?? status
  );
}

function tone(status: string) {
  if (status === "succeeded" || status === "done") return "is-done";
  if (status === "failed" || status === "blocked" || status === "stopped") {
    return "is-blocked";
  }
  if (status === "running" || status === "queued") return "is-review";
  return "is-draft";
}

export default function AutopilotPanel({ providers, onOpenTask }: Props) {
  const [state, setState] = useState<AutopilotState | null>(null);
  const [modules, setModules] = useState<AutopilotModule[]>([]);
  const [enabled, setEnabled] = useState(false);
  const [startAt, setStartAt] = useState("09:00");
  const [module, setModule] = useState("");
  const [implementer, setImplementer] = useState("");
  const [implementerModel, setImplementerModel] = useState("");
  const [reviewer, setReviewer] = useState("");
  const [reviewerModel, setReviewerModel] = useState("");
  const [planner, setPlanner] = useState("");
  const [plannerModel, setPlannerModel] = useState("");
  const [maxRounds, setMaxRounds] = useState(2);
  const [mode, setMode] = useState<"existing" | "planner">("existing");
  const [newModule, setNewModule] = useState("");
  const [newGoal, setNewGoal] = useState("");
  const [graph, setGraph] = useState<AutopilotModuleGraph | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const installed = useMemo(
    () => providers.filter((provider) => provider.installed),
    [providers],
  );

  const apply = (value: AutopilotState) => {
    setState(value);
    setEnabled(value.config.enabled);
    setStartAt(value.config.start_at);
    setModule(value.config.module);
    setImplementer(value.config.implementer_provider);
    setImplementerModel(value.config.implementer_model);
    setReviewer(value.config.reviewer_provider);
    setReviewerModel(value.config.reviewer_model);
    setPlanner(value.config.planner_provider);
    setPlannerModel(value.config.planner_model);
    setMaxRounds(value.config.max_rounds);
  };

  const providerFor = (providerId: string) =>
    installed.find((provider) => provider.id === providerId) ?? null;
  const modelsFor = (providerId: string, value: string) => {
    const provider = providerFor(providerId);
    const rows = new Set(provider?.models ?? []);
    if (provider?.default_model) rows.add(provider.default_model);
    if (value) rows.add(value);
    return [...rows];
  };
  const chooseImplementer = (providerId: string) => {
    setImplementer(providerId);
    setImplementerModel(providerFor(providerId)?.default_model ?? "");
  };
  const chooseReviewer = (providerId: string) => {
    setReviewer(providerId);
    setReviewerModel(providerFor(providerId)?.default_model ?? "");
  };
  const choosePlanner = (providerId: string) => {
    setPlanner(providerId);
    setPlannerModel(providerFor(providerId)?.default_model ?? "");
  };

  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const [next, rows] = await Promise.all([
          getAutopilot(),
          listAutopilotModules(),
        ]);
        if (!alive) return;
        setModules(rows);
        setState(next);
        if (!state) {
          apply(next);
          if (rows.length === 0) setMode("planner");
        }
      } catch (err) {
        if (alive) {
          setError(err instanceof Error ? err.message : t("Не удалось загрузить автопилот"));
        }
      }
    };
    void load();
    const timer = window.setInterval(() => {
      getAutopilot()
        .then((value) => {
          if (alive) setState(value);
        })
        .catch(() => undefined);
      listAutopilotModules()
        .then((rows) => {
          if (alive) setModules(rows);
        })
        .catch(() => undefined);
    }, 3000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
    // The first load intentionally initializes the editable form.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!module) {
      setGraph(null);
      return;
    }
    let alive = true;
    const load = () => {
      getAutopilotModule(module)
        .then((value) => {
          if (alive) setGraph(value);
        })
        .catch(() => {
          if (alive) setGraph(null);
        });
    };
    void load();
    const timer = window.setInterval(load, 3000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [module]);

  const graphLevels = useMemo(() => {
    const groups = new Map<number, AutopilotModuleGraph["tasks"]>();
    for (const task of graph?.tasks ?? []) {
      groups.set(task.level, [...(groups.get(task.level) ?? []), task]);
    }
    return [...groups.entries()].sort((left, right) => left[0] - right[0]);
  }, [graph]);

  const run = state?.run ?? null;
  const running = Boolean(run && (run.status === "queued" || run.status === "running"));
  const effectiveModel = (providerId: string, model: string) => {
    const provider = providerFor(providerId);
    return model || provider?.default_model || "";
  };
  const reviewerIndependent =
    !implementer ||
    !reviewer ||
    implementer !== reviewer ||
    effectiveModel(implementer, implementerModel) !==
      effectiveModel(reviewer, reviewerModel);
  const canStart = Boolean(
    module && implementer && reviewer && reviewerIndependent && !running && !busy,
  );
  const canPlan = Boolean(
    newModule.trim() && newGoal.trim() && planner && !busy,
  );
  const selectedModule = modules.find((row) => row.module === module);

  const save = async () => {
    setBusy("save");
    setError("");
    setNote("");
    try {
      const value = await updateAutopilot({
        enabled,
        start_at: startAt,
        module,
        implementer_provider: implementer,
        implementer_model: implementerModel,
        reviewer_provider: reviewer,
        reviewer_model: reviewerModel,
        planner_provider: planner,
        planner_model: plannerModel,
        max_rounds: maxRounds,
      });
      apply(value);
      setNote(t("Расписание автопилота сохранено"));
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось сохранить автопилот"));
    } finally {
      setBusy("");
    }
  };

  const plan = async (startAfter: boolean) => {
    setBusy("plan");
    setError("");
    setNote("");
    try {
      const value = await planAutopilotModule({
        module: newModule.trim(),
        goal: newGoal.trim(),
        planner_provider: planner,
        planner_model: plannerModel,
      });
      setModules(await listAutopilotModules());
      setModule(value.module);
      setGraph(value.graph);
      setMode("existing");
      if (startAfter && implementer && reviewer && implementer !== reviewer) {
        const started = await startAutopilot({
          module: value.module,
          implementer_provider: implementer,
          implementer_model: implementerModel,
          reviewer_provider: reviewer,
          reviewer_model: reviewerModel,
          max_rounds: maxRounds,
        });
        apply(started);
        setNote(
          t("Планировщик создал задач: {count}. Автопилот запущен.", {
            count: value.tasks.length,
          }),
        );
      } else {
        setNote(
          t("Планировщик создал задач: {count}", { count: value.tasks.length }),
        );
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t("Не удалось спланировать модуль"),
      );
    } finally {
      setBusy("");
    }
  };

  const start = async () => {
    setBusy("start");
    setError("");
    setNote("");
    try {
      const value = await startAutopilot({
        module,
        implementer_provider: implementer,
        implementer_model: implementerModel,
        reviewer_provider: reviewer,
        reviewer_model: reviewerModel,
        max_rounds: maxRounds,
      });
      apply(value);
      setNote(t("Автопилот запущен"));
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось запустить автопилот"));
    } finally {
      setBusy("");
    }
  };

  const stop = async () => {
    setBusy("stop");
    setError("");
    try {
      setState(await stopAutopilot());
      setNote(t("Останавливаю автопилот…"));
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось остановить автопилот"));
    } finally {
      setBusy("");
    }
  };

  return (
    <div className="autopilot-panel">
      <div className="autopilot-intro">
        <span className="autopilot-icon"><Bot size={18} /></span>
        <div>
          <b>{t("Автопилот модуля")}</b>
          <p>
            {t(
              "Kova собирает модуль планировщиком или из готовых задач, выполняет их по зависимостям, запускает исполнителя и принимает только после одобрения ревьюера.",
            )}
          </p>
        </div>
      </div>

      {error ? <p className="modal-error resource-error">{error}</p> : null}
      {note ? <p className="night-note">{note}</p> : null}

      <div className="night-layout autopilot-layout">
        <article className="night-card">
          <div className="night-card-head">
            <h2><span className="night-step">1</span><Bot size={14} /> {t("Модуль")}</h2>
            <span>{selectedModule ? `${selectedModule.open} ${t("открыто")}` : ""}</span>
          </div>
          <div className="autopilot-mode-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={mode === "existing"}
              className={mode === "existing" ? "is-active" : ""}
              onClick={() => setMode("existing")}
            >
              <GitBranch size={12} />
              {t("Готовый модуль")}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "planner"}
              className={mode === "planner" ? "is-active" : ""}
              onClick={() => setMode("planner")}
            >
              <Sparkles size={12} />
              {t("Планировщик")}
            </button>
          </div>
          {mode === "planner" ? (
            <div className="night-form">
              <label className="autopilot-wide">
                <span>{t("Название модуля")}</span>
                <input
                  value={newModule}
                  onChange={(event) => setNewModule(event.currentTarget.value)}
                  placeholder={t("Например: Биллинг")}
                />
              </label>
              <label className="autopilot-wide">
                <span>{t("Цель модуля")}</span>
                <textarea
                  className="autopilot-plan-goal"
                  value={newGoal}
                  onChange={(event) => setNewGoal(event.currentTarget.value)}
                  placeholder={t("Опиши, что должен делать модуль и что считать готовым результатом.")}
                  rows={3}
                />
              </label>
              <label>
                <span>{t("Планировщик")}</span>
                <select value={planner} onChange={(event) => choosePlanner(event.currentTarget.value)}>
                  <option value="">{t("Выбери провайдера")}</option>
                  {installed.map((provider) => (
                    <option key={provider.id} value={provider.id}>{provider.name}</option>
                  ))}
                </select>
              </label>
              <label>
                <span>{t("Модель планировщика")}</span>
                <select value={plannerModel} onChange={(event) => setPlannerModel(event.currentTarget.value)}>
                  <option value="">{t("По умолчанию")}</option>
                  {modelsFor(planner, plannerModel).map((model) => (
                    <option key={model} value={model}>{model}</option>
                  ))}
                </select>
              </label>
              <label>
                <span>{t("Исполнитель")}</span>
                <select value={implementer} onChange={(event) => chooseImplementer(event.currentTarget.value)}>
                  <option value="">{t("Выбери провайдера")}</option>
                  {installed.map((provider) => (
                    <option key={provider.id} value={provider.id}>{provider.name}</option>
                  ))}
                </select>
              </label>
              <label>
                <span>{t("Модель исполнителя")}</span>
                <select value={implementerModel} onChange={(event) => setImplementerModel(event.currentTarget.value)}>
                  <option value="">{t("По умолчанию")}</option>
                  {modelsFor(implementer, implementerModel).map((model) => (
                    <option key={model} value={model}>{model}</option>
                  ))}
                </select>
              </label>
              <label>
                <span>{t("Ревьюер")}</span>
                <select value={reviewer} onChange={(event) => chooseReviewer(event.currentTarget.value)}>
                  <option value="">{t("Выбери провайдера")}</option>
                  {installed.map((provider) => (
                    <option key={provider.id} value={provider.id}>{provider.name}</option>
                  ))}
                </select>
              </label>
              <label>
                <span>{t("Модель ревьюера")}</span>
                <select value={reviewerModel} onChange={(event) => setReviewerModel(event.currentTarget.value)}>
                  <option value="">{t("По умолчанию")}</option>
                  {modelsFor(reviewer, reviewerModel).map((model) => (
                    <option key={model} value={model}>{model}</option>
                  ))}
                </select>
              </label>
              <label>
                <span>{t("Циклов доработки")}</span>
                <select value={maxRounds} onChange={(event) => setMaxRounds(Number(event.currentTarget.value))}>
                  <option value={1}>1</option>
                  <option value={2}>2</option>
                  <option value={3}>3</option>
                </select>
              </label>
              <div className="night-actions autopilot-wide">
                <Button
                  variant="default"
                  size="xs"
                  leftSection={<Sparkles size={12} />}
                  loading={busy === "plan"}
                  disabled={!canPlan}
                  onClick={() => void plan(false)}
                >
                  {t("Спланировать модуль")}
                </Button>
                <Button
                  color="kova"
                  size="xs"
                  leftSection={<Play size={12} />}
                  loading={busy === "plan"}
                  disabled={!canPlan || !implementer || !reviewer || !reviewerIndependent}
                  onClick={() => void plan(true)}
                >
                  {t("Спланировать и запустить")}
                </Button>
              </div>
              <p className="night-hint autopilot-wide">
                {t("Планировщик создаст задачи с зависимостями. Дальше автопилот выполнит их по графу.")}
              </p>
            </div>
          ) : modules.length === 0 ? (
            <p className="night-empty">
              {t("Нет модулей. Создай модуль планировщиком или укажи поле module у задач в разделе «Задачи».")}
            </p>
          ) : (
            <div className="night-form">
              <label className="autopilot-wide">
                <span>{t("Модуль задач")}</span>
                <select value={module} onChange={(event) => setModule(event.currentTarget.value)}>
                  <option value="">{t("Выбери модуль")}</option>
                  {modules.map((row) => (
                    <option key={row.module} value={row.module}>
                      {row.module} · {row.open} {t("открыто")} · {row.total} {t("всего")}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <span>{t("Исполнитель")}</span>
                <select value={implementer} onChange={(event) => chooseImplementer(event.currentTarget.value)}>
                  <option value="">{t("Выбери провайдера")}</option>
                  {installed.map((provider) => (
                    <option key={provider.id} value={provider.id}>{provider.name}</option>
                  ))}
                </select>
              </label>
              <label>
                <span>{t("Модель исполнителя")}</span>
                <select value={implementerModel} onChange={(event) => setImplementerModel(event.currentTarget.value)}>
                  <option value="">{t("По умолчанию")}</option>
                  {modelsFor(implementer, implementerModel).map((model) => (
                    <option key={model} value={model}>{model}</option>
                  ))}
                </select>
              </label>
              <label>
                <span>{t("Ревьюер")}</span>
                <select value={reviewer} onChange={(event) => chooseReviewer(event.currentTarget.value)}>
                  <option value="">{t("Выбери провайдера")}</option>
                  {installed.map((provider) => (
                    <option key={provider.id} value={provider.id}>{provider.name}</option>
                  ))}
                </select>
              </label>
              <label>
                <span>{t("Модель ревьюера")}</span>
                <select value={reviewerModel} onChange={(event) => setReviewerModel(event.currentTarget.value)}>
                  <option value="">{t("По умолчанию")}</option>
                  {modelsFor(reviewer, reviewerModel).map((model) => (
                    <option key={model} value={model}>{model}</option>
                  ))}
                </select>
              </label>
              <label>
                <span>{t("Циклов доработки")}</span>
                <select value={maxRounds} onChange={(event) => setMaxRounds(Number(event.currentTarget.value))}>
                  <option value={1}>1</option>
                  <option value={2}>2</option>
                  <option value={3}>3</option>
                </select>
              </label>
              <p className="night-hint autopilot-wide">
                {t("Ревьюер должен отличаться от исполнителя провайдером или моделью. После лимита задача получает blocked и Kova идёт дальше.")}
              </p>
            </div>
          )}
        </article>

        <article className="night-card">
          <div className="night-card-head">
            <h2><span className="night-step">2</span><Clock3 size={14} /> {t("Запуск")}</h2>
            <label className="night-switch">
              <input type="checkbox" checked={enabled} onChange={(event) => setEnabled(event.currentTarget.checked)} />
              {t("По расписанию")}
            </label>
          </div>
          <div className="night-form">
            <label>
              <span>{t("Время старта")}</span>
              <input type="time" value={startAt} onChange={(event) => setStartAt(event.currentTarget.value)} />
            </label>
          </div>
          <div className="night-actions">
            <Button variant="default" size="xs" loading={busy === "save"} onClick={() => void save()}>
              {t("Сохранить")}
            </Button>
            <Button color="kova" size="xs" leftSection={<Play size={12} />} loading={busy === "start"} disabled={!canStart} onClick={() => void start()}>
              {t("Запустить автопилот")}
            </Button>
            {running ? (
              <Button variant="default" size="xs" leftSection={<Square size={11} />} loading={busy === "stop"} onClick={() => void stop()}>
                {t("Остановить")}
              </Button>
            ) : null}
          </div>
          <p className="night-hint">
            {t("Автозапуск работает, пока Kova открыта. Изменения применяются только после одобрения ревьюера.")}
          </p>
        </article>
      </div>

      {graph ? (
        <article className="night-card autopilot-graph-card">
          <div className="night-card-head">
            <h2><span className="night-step">3</span><GitBranch size={14} /> {t("Граф модуля")}</h2>
            <span>
              {graph.module} · {graph.total} {tp(graph.total, ["задача", "задачи", "задач"], "task", "tasks")}
            </span>
          </div>
          <div className="night-dag-levels">
            {graphLevels.map(([level, levelTasks]) => (
              <div className="night-dag-level" key={level}>
                <span>{t("Уровень {level}", { level: level + 1 })}</span>
                <div>
                  {levelTasks.map((task) => (
                    <button
                      type="button"
                      className="night-dag-task"
                      key={task.id}
                      onClick={() => onOpenTask(task.id)}
                      title={
                        task.depends_on.length
                          ? `${t("Ждёт")}: ${task.depends_on
                              .map(
                                (id) =>
                                  graph.tasks.find((row) => row.id === id)?.title ?? id,
                              )
                              .join(", ")}`
                          : t("Без зависимостей")
                      }
                    >
                      <b>{task.title}</b>
                      <small>{t(taskStatusLabel(task.status))}</small>
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <p className="night-hint">
            {t("Модуль — это набор задач с зависимостями. Автопилот идёт по уровням графа.")}
          </p>
        </article>
      ) : null}

      <article className="night-card autopilot-report">
        <div className="night-card-head">
          <h2><span className="night-step">{graph ? 4 : 3}</span><RefreshCw size={14} /> {t("Состояние автопилота")}</h2>
          {run ? (
            <span className={`task-status ${tone(run.status)}`}>{t(STATUS_LABELS[run.status] ?? run.status)}</span>
          ) : (
            <span>{t("Запусков ещё не было")}</span>
          )}
        </div>
        {!run ? (
          <p className="night-empty">
            {t("Выбери модуль и провайдеров, затем запусти автопилот.")}
          </p>
        ) : (
          <>
            <div className="night-run-meta">
              <span>{run.module}</span>
              <span>{t("Старт: {date}", { date: run.started_at ? formatDate(run.started_at) : "—" })}</span>
              <span>{t("Финиш: {date}", { date: run.finished_at ? formatDate(run.finished_at) : t("в процессе") })}</span>
            </div>
            <div className="night-entries">
              {run.entries.map((entry) => (
                <div className="night-entry" key={entry.task_id}>
                  <span className={`night-entry-icon ${tone(entry.status)}`}>
                    {entry.status === "succeeded" ? <CheckCircle2 size={13} /> : entry.status === "running" ? <Loader2 size={13} className="kh-spin" /> : entry.status === "failed" || entry.status === "blocked" ? <XCircle size={13} /> : <Clock3 size={13} />}
                  </span>
                  <div>
                    <b>{entry.task_title}</b>
                    <small>
                      {t(STATUS_LABELS[entry.status] ?? entry.status)}
                      {entry.rounds ? ` · ${t("доработок: {count}", { count: entry.rounds })}` : ""}
                      {entry.message ? ` · ${entry.message}` : ""}
                    </small>
                  </div>
                  <button type="button" className="agent-link" onClick={() => onOpenTask(entry.task_id)}>
                    {t("Открыть")}
                  </button>
                </div>
              ))}
            </div>
          </>
        )}
      </article>
    </div>
  );
}
