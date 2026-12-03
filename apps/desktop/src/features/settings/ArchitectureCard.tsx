import { useEffect, useState } from "react";
import { Boxes, Check, Play, Save } from "lucide-react";
import {
  checkArchitecture,
  getArchitecture,
  saveArchitecture,
} from "../../lib/coreClient";
import type { ArchitectureCheck } from "../../lib/types";
import { t } from "../../lib/i18n";

const EXAMPLE = {
  layers: {
    app: ["src/app"],
    features: ["src/features"],
    shared: ["src/shared", "src/components", "src/lib"],
    db: ["src/db", "prisma"],
  },
  forbidden: [
    {
      from: "shared",
      to: "features",
      reason: "shared must not depend on a feature",
    },
    {
      from: "features",
      to: "db",
      reason: "features use repositories, not the database directly",
    },
  ],
  public_api: {
    "src/features": ["src/features/*/index.ts", "src/features/*/index.tsx"],
  },
  ownership: {
    "src/features": "team-product",
    "src/db": "team-platform",
  },
  ignore: ["**/*.test.*", "**/*.spec.*", "**/__tests__/**"],
};

export default function ArchitectureCard() {
  const [text, setText] = useState("");
  const [exists, setExists] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [report, setReport] = useState<ArchitectureCheck | null>(null);

  useEffect(() => {
    let alive = true;
    getArchitecture()
      .then((response) => {
        if (!alive) return;
        setExists(response.exists);
        setText(JSON.stringify(response.rules, null, 2));
      })
      .catch((err) => {
        if (alive) {
          setError(
            err instanceof Error ? err.message : t("Не удалось загрузить архитектуру"),
          );
        }
      });
    return () => {
      alive = false;
    };
  }, []);

  const save = async () => {
    setBusy("save");
    setError("");
    setSaved(false);
    try {
      const payload = JSON.parse(text);
      const response = await saveArchitecture(payload);
      setExists(response.exists);
      setText(JSON.stringify(response.rules, null, 2));
      setSaved(true);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t("Не удалось сохранить архитектуру"),
      );
    } finally {
      setBusy("");
    }
  };

  const check = async () => {
    setBusy("check");
    setError("");
    try {
      setReport(await checkArchitecture());
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t("Не удалось проверить архитектуру"),
      );
    } finally {
      setBusy("");
    }
  };

  return (
    <article className="settings-card is-wide architecture-card">
      <div className="settings-card-head">
        <span className="settings-icon">
          <Boxes size={16} />
        </span>
        <div>
          <b>{t("Архитектура")}</b>
          <small>
            {t("Слои и запрещённые зависимости. Проверяется по графу импортов.")}
            {exists ? "" : ` · ${t("правила ещё не сохранены")}`}
          </small>
        </div>
      </div>

      <textarea
        className="architecture-editor"
        rows={12}
        value={text}
        onChange={(event) => {
          setText(event.currentTarget.value);
          setSaved(false);
        }}
        spellCheck={false}
      />

      <div className="quality-gate-actions">
        <button
          type="button"
          className="btn btn-secondary"
          disabled={Boolean(busy)}
          onClick={() => void save()}
        >
          <Save size={14} />
          {busy === "save" ? t("Сохраняю…") : t("Сохранить архитектуру")}
        </button>
        <button
          type="button"
          className="btn btn-secondary"
          disabled={Boolean(busy)}
          onClick={() => void check()}
        >
          <Play size={14} />
          {busy === "check" ? t("Проверяю…") : t("Проверить импорты")}
        </button>
        <button
          type="button"
          className="btn btn-secondary"
          disabled={Boolean(busy)}
          onClick={() => {
            setText(JSON.stringify(EXAMPLE, null, 2));
            setSaved(false);
          }}
        >
          {t("Пример")}
        </button>
        {saved ? (
          <span className="style-saved">
            <Check size={12} /> {t("Сохранено")}
          </span>
        ) : null}
      </div>

      {error ? <div className="settings-note quality-gate-error">{error}</div> : null}

      {report ? (
        <div className="architecture-report">
          <div className="quality-gate-report-head">
            <b>
              {report.enabled
                ? report.count
                  ? t("Нарушений: {count}", { count: report.count })
                  : t("Нарушений нет")
                : t("Правила не заданы")}
            </b>
            <span>
              {t("Файлов")}: {report.files} · {t("Связи")}: {report.edges}
              {report.unowned.length
                ? ` · ${t("Без владельца")}: ${report.unowned.length}`
                : ""}
            </span>
          </div>
          {report.violations.slice(0, 40).map((violation) => (
            <div className="architecture-violation" key={`${violation.path}-${violation.target}`}>
              <b>
                {violation.source_layer} → {violation.target_layer}
              </b>
              <code>
                {violation.path} → {violation.target}
              </code>
              <span>{violation.reason}</span>
            </div>
          ))}
        </div>
      ) : null}
    </article>
  );
}
