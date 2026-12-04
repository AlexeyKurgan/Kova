import { useEffect, useMemo, useState } from "react";
import {
  Bot,
  CheckCircle2,
  Clock3,
  GitBranch,
  ListChecks,
  Moon,
  Play,
  RefreshCw,
  Square,
  TriangleAlert,
  XCircle,
} from "lucide-react";
import {
  getNightShift,
  startNightShift,
  stopNightShift,
  updateNightShift,
  updateTask,
} from "../../lib/coreClient";
import { formatDate } from "../../lib/format";
import { t, tp } from "../../lib/i18n";
import { TASK_STATUS_LABELS } from "../../lib/labels";
import { Button, Checkbox, Modal } from "@mantine/core";
import AutopilotPanel from "./AutopilotPanel";
import type { NightShiftState, ProviderInfo, Task } from "../../lib/types";

type Props = {
  tasks: Task[];
  providers: ProviderInfo[];
  onOpenTask: (taskId: string) => void;
  onChanged: () => void;
};

const STATUS_LABELS: Record<string, string> = {
  queued: "В очереди",
  running: "Работает",
  done: "Завершена",
  failed: "Ошибка",
  stopped: "Остановлена",
  succeeded: "Готово",
  cancelled: "Отменено",
  interrupted: "Прервано",
  skipped: "Пропущено",
  blocked: "Заблокировано",
};

function statusTone(status: string) {
  if (status === "succeeded" || status === "done") return "is-done";
  if (status === "failed" || status === "blocked" || status === "cancelled" || status === "interrupted") return "is-blocked";
  if (status === "running" || status === "queued") return "is-review";
  return "is-draft";
}

export default function NightShiftScreen({ tasks, providers, onOpenTask, onChanged }: Props) {
  const [tab, setTab] = useState<"queue" | "autopilot">("queue");
  const [state, setState] = useState<NightShiftState | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [startAt, setStartAt] = useState("23:00");
  const [providerId, setProviderId] = useState("");
  const [maxTasks, setMaxTasks] = useState(5);
  const [stopOnError, setStopOnError] = useState(true);
  const [selected, setSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [depsOpen, setDepsOpen] = useState(false);
  const [depsTask, setDepsTask] = useState<Task | null>(null);
  const [depsSelected, setDepsSelected] = useState<string[]>([]);
  const [depsBusy, setDepsBusy] = useState(false);

  const applyConfig = (value: NightShiftState) => {
    setState(value);
    setEnabled(value.config.enabled);
    setStartAt(value.config.start_at);
    setProviderId(value.config.provider_id);
    setMaxTasks(value.config.max_tasks);
    setStopOnError(value.config.stop_on_error);
    setSelected(value.config.task_ids);
  };

  useEffect(() => {
    let alive = true;
    getNightShift()
      .then((value) => {
        if (alive) applyConfig(value);
      })
      .catch((err) => {
        if (alive) setError(err instanceof Error ? err.message : t("Не удалось загрузить смену"));
      })
      .finally(() => undefined);
    const timer = window.setInterval(() => {
      getNightShift()
        .then((value) => {
          if (alive) setState(value);
        })
        .catch(() => undefined);
    }, 3000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, []);

  const selectableTasks = useMemo(
    () =>
      tasks.filter(
        (task) => task.status !== "done" && task.status !== "archived",
      ),
    [tasks],
  );
  const installedProviders = providers.filter((provider) => provider.installed);
  const run = state?.run ?? null;
  const running = Boolean(run && (run.status === "queued" || run.status === "running"));
  const canStart = selected.length > 0 && installedProviders.length > 0 && !running && !busy;
  const taskMap = useMemo(() => new Map(tasks.map((task) => [task.id, task])), [tasks]);
  const graphTasks = useMemo(() => {
    const ids = new Set(selected);
    const queue = [...selected];
    while (queue.length) {
      const task = taskMap.get(queue.shift() as string);
      if (!task) continue;
      for (const dependency of task.depends_on) {
        if (!ids.has(dependency)) {
          ids.add(dependency);
          queue.push(dependency);
        }
      }
    }
    return tasks.filter((task) => ids.has(task.id));
  }, [selected, taskMap, tasks]);
  const dagLevels = useMemo(() => {
    const selectedSet = new Set(graphTasks.map((task) => task.id));
    const cache = new Map<string, number>();
    const levelOf = (id: string, stack: Set<string>): number => {
      const cached = cache.get(id);
      if (cached !== undefined) return cached;
      const task = taskMap.get(id);
      if (!task || stack.has(id)) return 0;
      const next = new Set(stack);
      next.add(id);
      const dependencies = task.depends_on.filter((dependency) => selectedSet.has(dependency));
      const level = dependencies.length
        ? 1 + Math.max(...dependencies.map((dependency) => levelOf(dependency, next)))
        : 0;
      cache.set(id, level);
      return level;
    };
    const groups = new Map<number, Task[]>();
    for (const task of graphTasks) {
      const level = levelOf(task.id, new Set());
      groups.set(level, [...(groups.get(level) ?? []), task]);
    }
    return [...groups.entries()].sort((left, right) => left[0] - right[0]);
  }, [graphTasks, taskMap]);

  const openDeps = (task: Task) => {
    setDepsTask(task);
    setDepsSelected(task.depends_on);
    setDepsOpen(true);
  };

  const saveDeps = async () => {
    if (!depsTask || depsBusy) return;
    setDepsBusy(true);
    setError("");
    try {
      await updateTask(depsTask.id, { depends_on: depsSelected });
      setDepsOpen(false);
      setNote(t("Зависимости сохранены"));
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось сохранить зависимости"));
    } finally {
      setDepsBusy(false);
    }
  };

  const toggleTask = (taskId: string) => {
    setSelected((current) =>
      current.includes(taskId)
        ? current.filter((item) => item !== taskId)
        : [...current, taskId],
    );
    setNote("");
  };

  const save = async () => {
    setBusy(true);
    setError("");
    setNote("");
    try {
      const value = await updateNightShift({
        enabled,
        start_at: startAt,
        provider_id: providerId,
        task_ids: selected,
        max_tasks: maxTasks,
        stop_on_error: stopOnError,
      });
      applyConfig(value);
      setNote(t("Расписание сохранено"));
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось сохранить расписание"));
    } finally {
      setBusy(false);
    }
  };

  const start = async () => {
    setBusy(true);
    setError("");
    setNote("");
    try {
      const value = await startNightShift({
        provider_id: providerId,
        task_ids: selected,
      });
      setState(value);
      setNote(t("Смена запущена"));
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось запустить смену"));
    } finally {
      setBusy(false);
    }
  };

  const stop = async () => {
    setBusy(true);
    setError("");
    try {
      setState(await stopNightShift());
      setNote(t("Останавливаю смену…"));
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось остановить смену"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="assets-screen night-screen">
      <div className="night-hero">
        <div className="night-hero-copy">
          <span className="night-kicker">
            <Moon size={13} />
            {t("расписание и автопилот")}
          </span>
          <h1>{t("Автоматизация")}</h1>
          <p>
            {t("Очередь задач по расписанию и мультиагентный автопилот модуля. Kova работает, пока приложение открыто; изменения применяются только после ревью.")}
          </p>
        </div>
        {tab === "queue" ? (
          <div className={`night-status ${running ? "is-running" : ""}`}>
            <span />
            {running ? t("Смена идёт") : t("Ожидает запуска")}
          </div>
        ) : null}
      </div>

      <div className="automation-tabs" role="tablist" aria-label={t("Режим автоматизации")}>
        <button type="button" role="tab" aria-selected={tab === "queue"} className={tab === "queue" ? "is-active" : ""} onClick={() => setTab("queue")}>
          <Clock3 size={14} /> {t("Очередь и расписание")}
        </button>
        <button type="button" role="tab" aria-selected={tab === "autopilot"} className={tab === "autopilot" ? "is-active" : ""} onClick={() => setTab("autopilot")}>
          <Bot size={14} /> {t("Автопилот модуля")}
        </button>
      </div>

      {tab === "queue" ? (
        <>
      <div className="night-guide">
        <div><b>1</b><span>{t("Выбери задачи")}</span><small>{t("Kova выполнит их по очереди с учётом зависимостей.")}</small></div>
        <div><b>2</b><span>{t("Настрой запуск")}</span><small>{t("Время, провайдер и лимит задач за смену.")}</small></div>
        <div><b>3</b><span>{t("Утром проверь Review")}</span><small>{t("Изменения не применяются автоматически.")}</small></div>
      </div>

      {error ? <p className="modal-error resource-error">{error}</p> : null}
      {note ? <p className="night-note">{note}</p> : null}

      <div className="night-layout">
        <article className="night-card night-schedule">
          <div className="night-card-head">
            <h2><span className="night-step">2</span><Clock3 size={14} /> {t("Расписание")}</h2>
            <label className="night-switch">
              <input
                type="checkbox"
                checked={enabled}
                onChange={(event) => setEnabled(event.target.checked)}
              />
              {t("Включена")}
            </label>
          </div>
          <div className="night-form">
            <label>
              <span>{t("Время старта")}</span>
              <input
                type="time"
                value={startAt}
                onChange={(event) => setStartAt(event.target.value)}
              />
            </label>
            <label>
              <span>{t("Провайдер")}</span>
              <select
                value={providerId}
                onChange={(event) => setProviderId(event.target.value)}
              >
                <option value="">{t("По умолчанию")}</option>
                {installedProviders.map((provider) => (
                  <option key={provider.id} value={provider.id}>
                    {provider.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>{t("Лимит задач за смену")}</span>
              <input
                type="number"
                min={1}
                max={20}
                value={maxTasks}
                onChange={(event) => setMaxTasks(Number(event.target.value) || 1)}
              />
            </label>
            <label className="night-check">
              <input
                type="checkbox"
                checked={stopOnError}
                onChange={(event) => setStopOnError(event.target.checked)}
              />
              {t("Останавливаться при ошибке")}
            </label>
          </div>
          <p className="night-hint">
            {t("Если выбрано больше задач, Kova возьмёт первые N по зависимостям. Остальные останутся на следующую смену.")}
          </p>
          {installedProviders.length === 0 ? (
            <p className="night-empty">
              <TriangleAlert size={12} /> {t("Нужен установленный AI-провайдер в разделе «Агенты».")}
            </p>
          ) : null}
          <div className="night-actions">
            <button type="button" className="btn btn-secondary btn-small" disabled={busy} onClick={() => void save()}>
              {t("Сохранить расписание")}
            </button>
            <button type="button" className="btn btn-primary btn-small" disabled={!canStart} onClick={() => void start()}>
              <Play size={13} />
              {t("Запустить сейчас")}
            </button>
            {running ? (
              <button type="button" className="btn btn-danger btn-small" disabled={busy} onClick={() => void stop()}>
                <Square size={12} />
                {t("Остановить")}
              </button>
            ) : null}
          </div>
          {enabled ? (
            <p className="night-hint">
              {t("Автозапуск сработает, пока Kova открыта. Если приложение закрыто, смена останется в очереди.")}
            </p>
          ) : null}
        </article>

        <article className="night-card night-queue">
          <div className="night-card-head">
            <h2><span className="night-step">1</span><ListChecks size={14} /> {t("Очередь")}</h2>
            <span>{selected.length} / {selectableTasks.length} {t("выбрано")}</span>
          </div>
          {selectableTasks.length === 0 ? (
            <p className="night-empty">{t("Нет активных задач. Создай задачу в разделе «Задачи».")}</p>
          ) : (
            <div className="night-task-list">
              {selectableTasks.map((task) => (
                <label className={`night-task${selected.includes(task.id) ? " is-selected" : ""}`} key={task.id}>
                  <input
                    type="checkbox"
                    checked={selected.includes(task.id)}
                    onChange={() => toggleTask(task.id)}
                  />
                  <span>
                    <b>{task.title}</b>
                    <small>
                      {t(TASK_STATUS_LABELS[task.status])}
                      {task.depends_on.length
                        ? ` · ждёт: ${task.depends_on
                            .map((id) => taskMap.get(id)?.title ?? id)
                            .join(", ")
                            .slice(0, 90)}`
                        : ""}
                    </small>
                  </span>
                  <button
                    type="button"
                    className="agent-link night-task-deps"
                    onClick={(event) => {
                      event.preventDefault();
                      event.stopPropagation();
                      openDeps(task);
                    }}
                  >
                    {t("Связи")}
                  </button>
                </label>
              ))}
            </div>
          )}
          <p className="night-hint">
            {t("Kova выполнит задачи по одной, создаст снапшот перед запуском и оставит результат в Review. Авто-применение выключено.")}
            {" "}
            {t("Можно включить автозапуск по времени или нажать «Запустить сейчас».")}
          </p>
        </article>
      </div>

      <article className="night-card night-dag">
        <div className="night-card-head">
          <h2><span className="night-step">3</span><GitBranch size={14} /> {t("Граф очереди")}</h2>
          <span>{graphTasks.length} {t("задач")}</span>
        </div>
        {graphTasks.length === 0 ? (
          <p className="night-empty">
            {t("Выбери задачи — зависимости добавятся в граф автоматически.")}
          </p>
        ) : (
          <div className="night-dag-levels">
            {dagLevels.map(([level, levelTasks]) => (
              <div className="night-dag-level" key={level}>
                <span>{t("Уровень {level}", { level: level + 1 })}</span>
                <div>
                  {levelTasks.map((task) => (
                    <button
                      type="button"
                      className={`night-dag-task${selected.includes(task.id) ? " is-selected" : ""}`}
                      key={task.id}
                      onClick={() => onOpenTask(task.id)}
                      title={task.depends_on.length ? `${t("Ждёт")}: ${task.depends_on.map((id) => taskMap.get(id)?.title ?? id).join(", ")}` : t("Без зависимостей")}
                    >
                      <b>{task.title}</b>
                      <small>{t(TASK_STATUS_LABELS[task.status])}</small>
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
        <p className="night-hint">
          {t("Зависимости выполняются раньше задач. Если зависимость не выполнена, задача блокируется и попадает в отчёт.")}
        </p>
      </article>

      <article className="night-card night-report">
        <div className="night-card-head">
          <h2><span className="night-step">4</span><RefreshCw size={14} /> {t("Отчёт смены")}</h2>
          {run ? (
            <span className={`task-status ${statusTone(run.status)}`}>
              {t(STATUS_LABELS[run.status] ?? run.status)}
            </span>
          ) : (
            <span>{t("Запусков ещё не было")}</span>
          )}
        </div>
        {!run ? (
          <p className="night-empty">
            {t("Выбери задачи и нажми «Запустить сейчас» или задай время — отчёт появится здесь.")}
          </p>
        ) : (
          <>
            <div className="night-run-meta">
              <span>{t("Старт: {date}", { date: run.started_at ? formatDate(run.started_at) : "—" })}</span>
              <span>{t("Финиш: {date}", { date: run.finished_at ? formatDate(run.finished_at) : t("в процессе") })}</span>
              <span>
                {run.entries.length}{" "}
                {tp(run.entries.length, ["задача", "задачи", "задач"], "task", "tasks")}
              </span>
            </div>
            <div className="night-entries">
              {run.entries.map((entry, index) => (
                <div className="night-entry" key={`${entry.task_id}-${index}`}>
                  <span className={`night-entry-icon ${statusTone(entry.status)}`}>
                    {entry.status === "succeeded" ? (
                      <CheckCircle2 size={13} />
                    ) : entry.status === "failed" ? (
                      <XCircle size={13} />
                    ) : (
                      <Clock3 size={13} />
                    )}
                  </span>
                  <div>
                    <b>{entry.task_title}</b>
                    <small>
                      {t(STATUS_LABELS[entry.status] ?? entry.status)}
                      {entry.message ? ` · ${entry.message}` : ""}
                    </small>
                  </div>
                  <button
                    type="button"
                    className="agent-link"
                    onClick={() => onOpenTask(entry.task_id)}
                  >
                    {t("Открыть")}
                  </button>
                </div>
              ))}
            </div>
          </>
        )}
      </article>

      <Modal
        opened={depsOpen}
        onClose={() => setDepsOpen(false)}
        title={depsTask ? `${t("Зависимости")}: ${depsTask.title}` : t("Зависимости")}
        centered
        size="md"
        classNames={{ content: "kh-modal", header: "kh-modal-head", title: "kh-modal-title" }}
      >
        <p className="kh-modal-hint">
          {t("Выбранные задачи должны выполниться раньше. Циклы и несуществующие связи не сохранятся.")}
        </p>
        <div className="night-deps-list">
          {selectableTasks
            .filter((task) => task.id !== depsTask?.id)
            .map((task) => (
              <label className="night-deps-item" key={task.id}>
                <Checkbox
                  color="kova"
                  checked={depsSelected.includes(task.id)}
                  onChange={(event) =>
                    setDepsSelected((current) =>
                      event.currentTarget.checked
                        ? [...current, task.id]
                        : current.filter((id) => id !== task.id),
                    )
                  }
                />
                <span>
                  <b>{task.title}</b>
                  <small>{t(TASK_STATUS_LABELS[task.status])}</small>
                </span>
              </label>
            ))}
        </div>
        <div className="kh-modal-actions">
          <Button variant="default" onClick={() => setDepsOpen(false)} disabled={depsBusy}>
            {t("Отмена")}
          </Button>
          <Button color="kova" loading={depsBusy} onClick={() => void saveDeps()}>
            {t("Сохранить")}
          </Button>
        </div>
      </Modal>
        </>
      ) : (
        <AutopilotPanel providers={providers} onOpenTask={onOpenTask} />
      )}
    </section>
  );
}
