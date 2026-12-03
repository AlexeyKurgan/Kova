import { useEffect, useState } from "react";
import { GitBranch, RefreshCw } from "lucide-react";
import { getCodeGraph } from "../../lib/coreClient";
import type { CodeGraphSummary } from "../../lib/types";
import { t } from "../../lib/i18n";

export default function CodeGraphCard() {
  const [graph, setGraph] = useState<CodeGraphSummary | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = async () => {
    setBusy(true);
    setError("");
    try {
      setGraph(await getCodeGraph());
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось построить граф кода"));
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    void load();
    // The graph is rebuilt on demand.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <article className="settings-card is-wide code-graph-card">
      <div className="settings-card-head">
        <span className="settings-icon">
          <GitBranch size={16} />
        </span>
        <div>
          <b>{t("Граф кода")}</b>
          <small>
            {t("Компоненты, использование, дубликаты и циклические импорты JS/TS.")}
          </small>
        </div>
        <button
          type="button"
          className="btn btn-secondary btn-small"
          disabled={busy}
          onClick={() => void load()}
        >
          <RefreshCw size={13} className={busy ? "kh-spin" : ""} />
          {busy ? t("Строю…") : t("Обновить")}
        </button>
      </div>

      {error ? <div className="settings-note quality-gate-error">{error}</div> : null}

      {graph ? (
        <>
          <div className="dependency-summary">
            <span>
              {t("Файлы")}: {graph.files}
            </span>
            <span>
              {t("Связи")}: {graph.edges}
            </span>
            <span>
              {t("Компоненты")}: {graph.components.length}
            </span>
            <span className={graph.cycles.length ? "is-attention" : "is-ok"}>
              {t("Циклы")}: {graph.cycles.length}
            </span>
            <span
              className={
                graph.duplicate_components.length ? "is-attention" : "is-ok"
              }
            >
              {t("Дубли компонентов")}: {graph.duplicate_components.length}
            </span>
          </div>

          {graph.components.length ? (
            <div className="code-graph-components">
              {graph.components.slice(0, 40).map((component) => (
                <div className="code-graph-component" key={component.path}>
                  <b>{component.name}</b>
                  <code>{component.path}</code>
                  <span>
                    {component.used_by.length} {t("использований")}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <small>{t("Компоненты не найдены.")}</small>
          )}

          {graph.cycles.length ? (
            <div className="code-graph-cycles">
              <b>{t("Циклические импорты")}</b>
              {graph.cycles.slice(0, 10).map((cycle, index) => (
                <code key={index}>{cycle.join(" → ")}</code>
              ))}
            </div>
          ) : null}

          {graph.duplicate_components.length ? (
            <div className="code-graph-cycles">
              <b>{t("Компоненты с одинаковым именем")}</b>
              {graph.duplicate_components.slice(0, 10).map((row) => (
                <code key={row.name}>
                  {row.name}: {row.paths.join(", ")}
                </code>
              ))}
            </div>
          ) : null}
        </>
      ) : busy ? (
        <small>{t("Строю граф…")}</small>
      ) : null}
    </article>
  );
}
