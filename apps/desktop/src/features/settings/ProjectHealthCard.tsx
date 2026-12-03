import { useEffect, useState } from "react";
import { Activity, RefreshCw, ShieldCheck } from "lucide-react";
import { getProjectHealth } from "../../lib/coreClient";
import type { ProjectHealth } from "../../lib/types";
import { t } from "../../lib/i18n";

const CATEGORY_LABELS: Record<string, string> = {
  structure: "Структура",
  code: "Код",
  workflow: "Задачи и запуски",
  dependencies: "Зависимости",
  tests: "Тесты",
  docs: "Документация",
  todos: "TODO",
  performance: "Производительность",
};

const METRIC_LABELS: Record<string, string> = {
  junk: "Мусор",
  duplicates: "Дубликаты",
  empty_dirs: "Пустые папки",
  empty_files: "Пустые файлы",
  naming: "Имена",
  unmanaged_assets: "Ассеты без паспорта",
  secrets: "Секреты",
  files: "Файлы",
  edges: "Связи",
  components: "Компоненты",
  duplicate_components: "Дубли компонентов",
  cycles: "Циклы",
  open_tasks: "Открытые задачи",
  review_tasks: "В Review",
  failed_runs: "Упавшие запуски",
  missing_lockfile: "Нет lockfile",
  manifests: "Манифесты",
  lockfiles: "Lockfiles",
  package: "Пакет",
  audit: "Аудит",
  risk_count: "Риски",
  commands: "Команды",
  test_files: "Тестовые файлы",
  root_docs: "Документы в корне",
  docs_count: "Документов",
  stale: "Устарели",
  stale_days: "Дней отставания",
  total: "Всего",
  large_assets: "Крупные ассеты",
  large_text_files: "Крупные файлы кода",
  performance_command: "Команда перфоманса",
};

const ACTION_LABELS: Record<string, string> = {
  secrets: "Проверь и удали возможные секреты: {count}",
  junk: "Разбери мусор в Quality Gate: {count}",
  duplicates: "Убери дубликаты файлов: {count}",
  empty_dirs: "Удали пустые папки: {count}",
  unmanaged_assets: "Заведи паспорт для ассетов: {count}",
  duplicate_components: "Сведи дубли компонентов: {count}",
  cycles: "Разорви циклические импорты: {count}",
  architecture: "Исправь нарушения архитектуры: {count}",
  lockfile: "Добавь и закоммить lockfile зависимостей.",
  dependency_risks: "Разбери риски зависимостей: {count}",
  tests: "Добавь тестовую команду или хотя бы один тест.",
  docs: "Добавь README и короткий гайд по проекту.",
  review: "Прими или верни на доработку задачи в Review: {count}",
  failed_runs: "Проверь упавшие или прерванные запуски: {count}",
  todos: "Разбери TODO/FIXME/HACK: {count}",
  large_assets: "Проверь крупные ассеты: {count}",
  large_text_files: "Разбей крупные файлы кода: {count}",
  stale_docs: "Обнови документацию, она отстала на {count} дн.",
};

function metric(value: unknown): string {
  if (Array.isArray(value)) return String(value.length);
  if (typeof value === "boolean") return value ? "!" : "ok";
  if (typeof value === "number") return String(value);
  if (typeof value === "string") return value;
  if (value && typeof value === "object") return String(Object.keys(value).length);
  return "0";
}

export default function ProjectHealthCard() {
  const [health, setHealth] = useState<ProjectHealth | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = async () => {
    setBusy(true);
    setError("");
    try {
      setHealth(await getProjectHealth());
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t("Не удалось проверить здоровье проекта"),
      );
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    void load();
    // The scan runs once when the card is opened.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <article className="settings-card is-wide project-health-card">
      <div className="settings-card-head">
        <span className="settings-icon">
          <Activity size={16} />
        </span>
        <div>
          <b>{t("Здоровье проекта")}</b>
          <small>
            {t("Структура, код, зависимости, тесты, документация и очередь Review.")}
          </small>
        </div>
        <button
          type="button"
          className="btn btn-secondary btn-small"
          disabled={busy}
          onClick={() => void load()}
        >
          <RefreshCw size={13} className={busy ? "kh-spin" : ""} />
          {busy ? t("Проверяю…") : t("Проверить снова")}
        </button>
      </div>

      {error ? <div className="settings-note quality-gate-error">{error}</div> : null}

      {health ? (
        <>
          <div className="project-health-summary">
            <div className={`project-health-score is-${health.status}`}>
              <b>{health.score}</b>
              <span>/ 100</span>
            </div>
            <div>
              <b>
                {health.status === "ok"
                  ? t("Проект в порядке")
                  : health.status === "blocked"
                    ? t("Есть блокеры")
                    : t("Есть замечания")}
              </b>
              <small>
                {health.project.name} · {t(health.project.kind)}
                {health.project.packs.length
                  ? ` · ${health.project.packs.join(", ")}`
                  : ""}
              </small>
            </div>
          </div>

          <div className="project-health-grid">
            {Object.entries(health.categories).map(([key, category]) => {
              const values = Object.entries(category).filter(
                ([name]) => name !== "status",
              );
              return (
                <div className={`project-health-category is-${category.status}`} key={key}>
                  <div className="project-health-category-head">
                    <b>{t(CATEGORY_LABELS[key] ?? key)}</b>
                    <span>
                      {category.status === "ok"
                        ? t("ОК")
                        : category.status === "blocked"
                          ? t("Блокер")
                          : t("Внимание")}
                    </span>
                  </div>
                  <div className="project-health-metrics">
                    {values.slice(0, 6).map(([name, value]) => (
                      <span key={name}>
                        {t(METRIC_LABELS[name] ?? name)}: {metric(value)}
                      </span>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="project-health-actions">
            <b>
              <ShieldCheck size={13} />
              {t("Что сделать дальше")}
            </b>
            {health.next_actions.length ? (
              <ul>
                {health.next_actions.map((action) => (
                  <li key={action.code}>
                    {t(ACTION_LABELS[action.code] ?? action.code, {
                      count: action.count,
                    })}
                  </li>
                ))}
              </ul>
            ) : (
              <small>{t("Срочных действий нет.")}</small>
            )}
          </div>
        </>
      ) : busy ? (
        <small>{t("Сканирую проект…")}</small>
      ) : null}
    </article>
  );
}
