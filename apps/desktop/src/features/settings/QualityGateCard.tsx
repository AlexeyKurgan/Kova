import { useEffect, useMemo, useState } from "react";
import { FolderSearch, Save, ShieldCheck, Trash2 } from "lucide-react";
import {
  getQualityGateRules,
  saveQualityGateRules,
  scanProjectHygiene,
  trashProjectPaths,
} from "../../lib/coreClient";
import type { HygieneFinding, HygieneReport } from "../../lib/types";
import { t } from "../../lib/i18n";
import { qualityViolationLabel } from "../../lib/qualityLabels";

type RuleShape = {
  enabled?: boolean;
  folders?: Record<string, string[]>;
  budgets?: Record<string, number>;
  dependencies?: { requireApproval?: boolean };
  naming?: Record<string, string>;
};

const FOLDER_KEYS = [
  ["code", "Код"],
  ["assets", "Ассеты"],
  ["docs", "Документы"],
  ["tests", "Тесты"],
  ["forbidden", "Запрещённые папки"],
] as const;

function lines(value: string): string[] {
  return value
    .split(/[\n,]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function findingKey(finding: HygieneFinding): string {
  return `${finding.kind}:${finding.path}`;
}

export default function QualityGateCard() {
  const [rules, setRules] = useState<RuleShape | null>(null);
  const [exists, setExists] = useState(false);
  const [folders, setFolders] = useState<Record<string, string>>({});
  const [maxFiles, setMaxFiles] = useState("40");
  const [maxLines, setMaxLines] = useState("2000");
  const [requireApproval, setRequireApproval] = useState(true);
  const [saving, setSaving] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [trashing, setTrashing] = useState(false);
  const [report, setReport] = useState<HygieneReport | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  const applyRules = (value: RuleShape, fileExists: boolean) => {
    setRules(value);
    setExists(fileExists);
    setFolders({
      code: (value.folders?.code ?? []).join(", "),
      assets: (value.folders?.assets ?? []).join(", "),
      docs: (value.folders?.docs ?? []).join(", "),
      tests: (value.folders?.tests ?? []).join(", "),
      forbidden: (value.folders?.forbidden ?? []).join(", "),
    });
    setMaxFiles(String(value.budgets?.maxFiles ?? 40));
    setMaxLines(String(value.budgets?.maxLines ?? 2000));
    setRequireApproval(value.dependencies?.requireApproval !== false);
  };

  useEffect(() => {
    let alive = true;
    getQualityGateRules()
      .then((response) => {
        if (!alive) return;
        applyRules(response.rules as RuleShape, response.exists);
      })
      .catch((err) => {
        if (alive) {
          setError(
            err instanceof Error ? err.message : t("Не удалось загрузить правила"),
          );
        }
      });
    return () => {
      alive = false;
    };
  }, []);

  const selectedFindings = useMemo(() => {
    if (!report) return [];
    return report.findings.filter(
      (finding) =>
        selected.has(findingKey(finding)) &&
        finding.kind !== "possibly_unused" &&
        finding.kind !== "junk_secret",
    );
  }, [report, selected]);

  const save = async () => {
    if (!rules) return;
    setSaving(true);
    setError("");
    setSaved(false);
    try {
      const payload: RuleShape = {
        ...rules,
        enabled: rules.enabled !== false,
        folders: {
          ...(rules.folders ?? {}),
          ...Object.fromEntries(
            FOLDER_KEYS.map(([key]) => [key, lines(folders[key] ?? "")]),
          ),
        },
        budgets: {
          ...(rules.budgets ?? {}),
          maxFiles: Math.max(1, Number(maxFiles) || 40),
          maxLines: Math.max(1, Number(maxLines) || 2000),
        },
        dependencies: { requireApproval },
      };
      const response = await saveQualityGateRules(payload);
      applyRules(response.rules as RuleShape, response.exists);
      setSaved(true);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t("Не удалось сохранить правила"),
      );
    } finally {
      setSaving(false);
    }
  };

  const scan = async () => {
    setScanning(true);
    setError("");
    try {
      const next = await scanProjectHygiene(true);
      setReport(next);
      const defaults = new Set<string>();
      for (const finding of next.findings) {
        if (finding.kind === "possibly_unused" || finding.kind === "junk_secret") {
          continue;
        }
        if (
          finding.kind.startsWith("junk_") ||
          finding.kind === "duplicate" ||
          finding.kind === "empty_dir"
        ) {
          defaults.add(findingKey(finding));
        }
      }
      setSelected(defaults);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t("Не удалось просканировать проект"),
      );
    } finally {
      setScanning(false);
    }
  };

  const trashSelected = async () => {
    if (!selectedFindings.length) return;
    setTrashing(true);
    setError("");
    try {
      await trashProjectPaths(selectedFindings.map((finding) => finding.path));
      await scan();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t("Не удалось переместить файлы в корзину"),
      );
    } finally {
      setTrashing(false);
    }
  };

  const toggleFinding = (finding: HygieneFinding) => {
    setSelected((current) => {
      const next = new Set(current);
      const key = findingKey(finding);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  if (!rules) {
    return (
      <article className="settings-card is-wide">
        <div className="settings-card-head">
          <span className="settings-icon">
            <ShieldCheck size={16} />
          </span>
          <div>
            <b>Quality Gate</b>
            <small>{error || t("Загрузка правил проекта…")}</small>
          </div>
        </div>
      </article>
    );
  }

  return (
    <article className="settings-card is-wide quality-gate-card">
      <div className="settings-card-head">
        <span className="settings-icon">
          <ShieldCheck size={16} />
        </span>
        <div>
          <b>Quality Gate</b>
          <small>
            {t("Правила структуры, границы и отчёт о мусоре")}
            {exists ? " · project.rules.json" : ` · ${t("правила ещё не сохранены")}`}
          </small>
        </div>
        <label className="style-toggle">
          <input
            type="checkbox"
            checked={rules.enabled !== false}
            onChange={(event) => {
              setRules({ ...rules, enabled: event.target.checked });
              setSaved(false);
            }}
          />
          {t("Включён")}
        </label>
      </div>

      <div className="style-bible-grid">
        {FOLDER_KEYS.map(([key, label]) => (
          <label className="style-field is-wide" key={key}>
            <span>{t(label)}</span>
            <textarea
              rows={2}
              value={folders[key] ?? ""}
              onChange={(event) => {
                setFolders((current) => ({ ...current, [key]: event.target.value }));
                setSaved(false);
              }}
              placeholder={t("Через запятую: src, app, components")}
            />
          </label>
        ))}
        <label className="style-field">
          <span>{t("Максимум файлов в запуске")}</span>
          <input
            type="number"
            min={1}
            value={maxFiles}
            onChange={(event) => {
              setMaxFiles(event.target.value);
              setSaved(false);
            }}
          />
        </label>
        <label className="style-field">
          <span>{t("Максимум строк в запуске")}</span>
          <input
            type="number"
            min={1}
            value={maxLines}
            onChange={(event) => {
              setMaxLines(event.target.value);
              setSaved(false);
            }}
          />
        </label>
        <label className="style-toggle quality-gate-toggle">
          <input
            type="checkbox"
            checked={requireApproval}
            onChange={(event) => {
              setRequireApproval(event.target.checked);
              setSaved(false);
            }}
          />
          {t("Новые зависимости требуют подтверждения")}
        </label>
      </div>

      <div className="quality-gate-actions">
        <button type="button" className="btn btn-secondary" disabled={saving} onClick={() => void save()}>
          <Save size={14} />
          {saving ? t("Сохраняю…") : t("Сохранить правила")}
        </button>
        <button type="button" className="btn btn-secondary" disabled={scanning} onClick={() => void scan()}>
          <FolderSearch size={14} />
          {scanning ? t("Сканирую…") : t("Проверить проект")}
        </button>
        {saved ? <span className="style-saved">{t("Сохранено")}</span> : null}
      </div>

      {error ? <div className="settings-note quality-gate-error">{error}</div> : null}

      {report ? (
        <div className="quality-gate-report">
          <div className="quality-gate-report-head">
            <b>
              {report.status === "ok"
                ? t("Проект чистый")
                : report.status === "blocked"
                  ? t("Есть блокеры")
                  : t("Есть замечания")}
            </b>
            <span>
              {t("Файлов")}: {report.summary.files ?? 0} · {t("Мусор")}:{" "}
              {report.summary.junk ?? 0} · {t("Дубликаты")}:{" "}
              {report.summary.duplicates ?? 0} · {t("Пустые папки")}:{" "}
              {report.summary.empty_dirs ?? 0} · {t("Без паспорта")}:{" "}
              {report.summary.unmanaged_assets ?? 0}
            </span>
          </div>
          {report.findings.length === 0 ? (
            <small>{t("Ничего не найдено.")}</small>
          ) : (
            <div className="quality-gate-findings">
              {report.findings.slice(0, 60).map((finding) => {
                const key = findingKey(finding);
                const disabled =
                  finding.kind === "possibly_unused" ||
                  finding.kind === "junk_secret";
                return (
                  <label
                    className={`quality-gate-finding is-${finding.severity}`}
                    key={key}
                  >
                    <input
                      type="checkbox"
                      disabled={disabled}
                      checked={selected.has(key)}
                      onChange={() => toggleFinding(finding)}
                    />
                    <span className="quality-gate-finding-path">{finding.path}</span>
                    <span className="quality-gate-finding-message">
                      {t(qualityViolationLabel(finding.kind))}
                    </span>
                  </label>
                );
              })}
            </div>
          )}
          <div className="quality-gate-actions">
            <button
              type="button"
              className="btn btn-secondary"
              disabled={trashing || selectedFindings.length === 0}
              onClick={() => void trashSelected()}
            >
              <Trash2 size={14} />
              {trashing
                ? t("Перемещаю…")
                : t("В корзину ({count})", { count: selectedFindings.length })}
            </button>
            <span className="settings-note">
              {t("Kova не удаляет файлы безвозвратно: они попадают в корзину.")}
            </span>
          </div>
        </div>
      ) : null}
    </article>
  );
}
