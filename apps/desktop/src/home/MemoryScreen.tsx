import { useEffect, useMemo, useState } from "react";
import { Button, Modal, Select } from "@mantine/core";
import {
  Bot,
  Brain,
  ChevronRight,
  Clipboard,
  FileText,
  Folder,
  GitBranch,
  Loader2,
  RefreshCw,
} from "lucide-react";
import {
  getContextPack,
  getMemoryImpact,
  getProjectIndex,
  getProjectMemory,
  getProjectRecap,
} from "../lib/coreClient";
import { formatDate, uiLocale } from "../lib/format";
import { renderMarkdown } from "../lib/markdown";
import type {
  ContextPack,
  MemoryImpactItem,
  ProjectIndex,
  ProjectMemory,
  ProjectResponse,
} from "../lib/types";
import { t } from "../lib/i18n";

type Props = {
  project: ProjectResponse;
  onOpenTask: (taskId: string) => void;
  onOpenFile: (path: string) => void;
};

export default function MemoryScreen({ project, onOpenTask, onOpenFile }: Props) {
  const [memory, setMemory] = useState<ProjectMemory | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [recap, setRecap] = useState("");
  const [recapOpen, setRecapOpen] = useState(false);
  const [impactTask, setImpactTask] = useState("");
  const [impact, setImpact] = useState<MemoryImpactItem[]>([]);
  const [impactBusy, setImpactBusy] = useState(false);
  const [index, setIndex] = useState<ProjectIndex | null>(null);
  const [pack, setPack] = useState<ContextPack | null>(null);
  const [packBusy, setPackBusy] = useState(false);

  const load = async () => {
    setLoading(true);
    setError("");
    try {
      const [next, files] = await Promise.all([
        getProjectMemory(),
        getProjectIndex(),
      ]);
      setMemory(next);
      setIndex(files);
      if (!impactTask) {
        const first = Object.values(next.tasks).sort((left, right) =>
          right.at.localeCompare(left.at),
        )[0];
        if (first) setImpactTask(first.id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось загрузить память проекта"));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.path]);

  useEffect(() => {
    if (!impactTask) return;
    let alive = true;
    setImpactBusy(true);
    setPackBusy(true);
    void Promise.all([getMemoryImpact(impactTask), getContextPack(impactTask, 10)])
      .then(([items, context]) => {
        if (!alive) return;
        setImpact(items);
        setPack(context);
      })
      .catch(() => {
        if (!alive) return;
        setImpact([]);
        setPack(null);
      })
      .finally(() => {
        if (!alive) return;
        setImpactBusy(false);
        setPackBusy(false);
      });
    return () => {
      alive = false;
    };
  }, [impactTask]);

  const tasks = useMemo(
    () =>
      Object.values(memory?.tasks ?? {}).sort((left, right) =>
        right.at.localeCompare(left.at),
      ),
    [memory],
  );
  const modules = useMemo(
    () =>
      Object.values(memory?.modules ?? {}).sort((left, right) =>
        right.updated_at.localeCompare(left.updated_at),
      ),
    [memory],
  );

  const openRecap = async () => {
    setRecapOpen(true);
    setRecap("");
    try {
      const result = await getProjectRecap(30);
      setRecap(result.text);
    } catch (err) {
      setRecap(err instanceof Error ? err.message : t("Не удалось собрать recap"));
    }
  };

  return (
    <section className="kh-memory">
      <header className="kh-memory-head">
        <div>
          <span className="kh-eyebrow">
            <Brain size={13} />
            {t("ПРОЕКТ")}
          </span>
          <h1>{t("Память проекта")}</h1>
          <p>
            {t("Краткое состояние, направления и итоги задач. Эту память Kova подмешивает в контекст новых запусков.")}
          </p>
        </div>
        <div className="kh-memory-head-actions">
          <Button variant="default" leftSection={<Clipboard size={14} />} onClick={() => void openRecap()}>
            {t("Recap")}
          </Button>
          <Button
            variant="default"
            leftSection={<RefreshCw size={14} />}
            loading={loading}
            onClick={() => void load()}
          >
            {t("Обновить")}
          </Button>
        </div>
      </header>

      {error ? <div className="kh-files-error">{error}</div> : null}

      {loading && !memory ? (
        <div className="kh-memory-loading">
          <Loader2 size={18} className="kh-spin" />
          {t("Собираю память проекта…")}
        </div>
      ) : (
        <div className="kh-memory-grid">
          <article className="kh-memory-card kh-memory-brief">
            <div className="kh-memory-card-head">
              <h2>
                <FileText size={15} />
                Project Brief
              </h2>
              <span>{memory?.updated_at ? formatDate(memory.updated_at) : ""}</span>
            </div>
            <div
              className="kh-file-markdown"
              dangerouslySetInnerHTML={{ __html: renderMarkdown(memory?.brief || "") }}
            />
          </article>

          <div className="kh-memory-side">
            <section className="kh-memory-card">
              <div className="kh-memory-card-head">
                <h2>
                  <Folder size={15} />
                  {t("Направления")}
                </h2>
                <span>{modules.length}</span>
              </div>
              <div className="kh-memory-modules">
                {modules.length === 0 ? (
                  <small className="kh-memory-muted">{t("Пока нет модулей.")}</small>
                ) : (
                  modules.map((module) => (
                    <div className="kh-memory-module" key={module.name}>
                      <div className="kh-memory-module-head">
                        <b>{t(module.name)}</b>
                        <span>{module.tasks.length}</span>
                      </div>
                      <small>
                        {module.tasks.filter((task) => task.status === "done").length} {t("готово")}
                        {module.agents.length ? ` · ${module.agents.join(", ")}` : ""}
                      </small>
                      {module.files.length ? (
                        <code>{module.files.slice(-3).join(" · ")}</code>
                      ) : null}
                      {module.tasks.slice(-3).reverse().map((task) => (
                        <button
                          type="button"
                          className="kh-memory-task"
                          key={task.id}
                          onClick={() => onOpenTask(task.id)}
                        >
                          <span>{task.title}</span>
                          <ChevronRight size={12} />
                        </button>
                      ))}
                    </div>
                  ))
                )}
              </div>
            </section>

            <section className="kh-memory-card">
              <div className="kh-memory-card-head">
                <h2>
                  <FileText size={15} />
                  {t("Индекс проекта")}
                </h2>
                <span>{index?.total ?? 0} {t("файлов")}</span>
              </div>
              <div className="kh-memory-kinds">
                {Object.entries(index?.counts ?? {}).map(([kind, count]) => (
                  <span key={kind}>
                    {kind}: {count}
                  </span>
                ))}
              </div>
              <div className="kh-memory-index-files">
                {(index?.files ?? []).slice(0, 6).map((file) => (
                  <button
                    type="button"
                    key={file.path}
                    onClick={() => onOpenFile(file.path)}
                  >
                    <span>{file.path}</span>
                    <small>{Math.max(1, Math.round(file.size / 1024))}  {t("КБ")}</small>
                  </button>
                ))}
                {!index?.total ? (
                  <small className="kh-memory-muted">{t("Индекс пока пуст.")}</small>
                ) : null}
              </div>
            </section>

            <section className="kh-memory-card">
              <div className="kh-memory-card-head">
                <h2>
                  <GitBranch size={15} />
                  {t("Влияние изменений")}
                </h2>
              </div>
              <Select
                placeholder={t("Выбери задачу")}
                data={tasks.map((task) => ({
                  value: task.id,
                  label: task.title,
                }))}
                value={impactTask}
                searchable
                allowDeselect={false}
                onChange={(value) => value && setImpactTask(value)}
                classNames={{ dropdown: "kh-select-dropdown", option: "kh-select-option" }}
              />
              <div className="kh-memory-impact">
                {impactBusy ? (
                  <small className="kh-memory-muted">{t("Считаю связи…")}</small>
                ) : impact.length === 0 ? (
                  <small className="kh-memory-muted">
                    {t("Связанных задач не найдено. Это корень или изолированная задача.")}
                  </small>
                ) : (
                  impact.map((item) => (
                    <button
                      type="button"
                      className="kh-memory-impact-row"
                      key={item.id}
                      onClick={() => onOpenTask(item.id)}
                    >
                      <span>
                        <b>{item.title}</b>
                        <small>
                          {t(item.module)} · {t(item.status)} · {t(item.reason)}
                        </small>
                      </span>
                      <ChevronRight size={12} />
                    </button>
                  ))
                )}
              </div>
            </section>

            <section className="kh-memory-card">
              <div className="kh-memory-card-head">
                <h2>
                  <FileText size={15} />
                  Context Pack
                </h2>
                <span>
                  {pack?.estimated_tokens
                    ? t("~{count} токенов", { count: pack.estimated_tokens.toLocaleString(uiLocale()) })
                    : "—"}
                </span>
              </div>
              {packBusy ? (
                <small className="kh-memory-muted">{t("Собираю контекст…")}</small>
              ) : pack?.files.length ? (
                <div className="kh-memory-pack">
                  {pack.files.slice(0, 8).map((file) => (
                    <button
                      type="button"
                      key={file.path}
                      onClick={() => onOpenFile(file.path)}
                    >
                      <span>{file.path}</span>
                      <small>{file.kind}</small>
                    </button>
                  ))}
                </div>
              ) : (
                <small className="kh-memory-muted">
                  {t("Для выбранной задачи релевантных файлов не найдено.")}
                </small>
              )}
            </section>

            <section className="kh-memory-card">
              <div className="kh-memory-card-head">
                <h2>
                  <Bot size={15} />
                  {t("Агенты")}
                </h2>
              </div>
              <div className="kh-memory-agents">
                {Array.from(
                  new Set(tasks.map((task) => task.agent).filter(Boolean)),
                ).map((agent) => (
                  <span key={agent}>
                    <Bot size={11} />
                    {agent}
                  </span>
                ))}
                {tasks.every((task) => !task.agent) ? (
                  <small className="kh-memory-muted">{t("Агенты появятся после запусков.")}</small>
                ) : null}
              </div>
            </section>
          </div>
        </div>
      )}

      <Modal
        opened={recapOpen}
        onClose={() => setRecapOpen(false)}
        title={t("Recap проекта")}
        centered
        size="90%"
        classNames={{ content: "kh-modal", header: "kh-modal-head", title: "kh-modal-title" }}
      >
        <div className="kh-memory-recap-actions">
          <Button
            variant="default"
            size="xs"
            leftSection={<Clipboard size={13} />}
            disabled={!recap}
            onClick={() => void navigator.clipboard.writeText(recap)}
          >
            {t("Скопировать")}
          </Button>
        </div>
        {recap ? (
          <div
            className="kh-file-markdown kh-memory-recap"
            dangerouslySetInnerHTML={{ __html: renderMarkdown(recap) }}
          />
        ) : (
          <div className="kh-memory-loading">
            <Loader2 size={18} className="kh-spin" />
            {t("Собираю recap…")}
          </div>
        )}
      </Modal>
    </section>
  );
}
