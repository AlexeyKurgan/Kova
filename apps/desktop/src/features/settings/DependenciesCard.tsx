import { useEffect, useState } from "react";
import { PackageCheck, ShieldAlert } from "lucide-react";
import { auditDependencies, getDependencies } from "../../lib/coreClient";
import type { DependencyAudit, DependencyReport } from "../../lib/types";
import { t } from "../../lib/i18n";

const RISK_LABELS: Record<string, string> = {
  license: "Лицензия",
  unused: "Не используется",
  lockfile: "Нет lockfile",
};

const LICENSE_LABELS: Record<string, string> = {
  ok: "OK",
  attention: "Проверить",
  review: "Проверить",
  unknown: "Неизвестно",
};

export default function DependenciesCard() {
  const [report, setReport] = useState<DependencyReport | null>(null);
  const [audit, setAudit] = useState<DependencyAudit | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    getDependencies()
      .then((next) => {
        if (alive) setReport(next);
      })
      .catch((err) => {
        if (alive) {
          setError(
            err instanceof Error ? err.message : t("Не удалось прочитать зависимости"),
          );
        }
      });
    return () => {
      alive = false;
    };
  }, []);

  const runAudit = async () => {
    setBusy("audit");
    setError("");
    try {
      setAudit(await auditDependencies());
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t("Не удалось запустить npm audit"),
      );
    } finally {
      setBusy("");
    }
  };

  if (!report) {
    return (
      <article className="settings-card is-wide">
        <div className="settings-card-head">
          <span className="settings-icon">
            <PackageCheck size={16} />
          </span>
          <div>
            <b>{t("Зависимости")}</b>
            <small>{error || t("Читаю package.json…")}</small>
          </div>
        </div>
      </article>
    );
  }

  if (!report.enabled) {
    return (
      <article className="settings-card is-wide">
        <div className="settings-card-head">
          <span className="settings-icon">
            <PackageCheck size={16} />
          </span>
          <div>
            <b>{t("Зависимости")}</b>
            <small>{report.reason || t("package.json не найден")}</small>
          </div>
        </div>
      </article>
    );
  }

  return (
    <article className="settings-card is-wide dependencies-card">
      <div className="settings-card-head">
        <span className="settings-icon">
          <PackageCheck size={16} />
        </span>
        <div>
          <b>{t("Зависимости")}</b>
          <small>
            {t("Лицензии, lockfile и подозрительные пакеты. Без установки и сети.")}
          </small>
        </div>
        <button
          type="button"
          className="btn btn-secondary btn-small"
          disabled={Boolean(busy)}
          onClick={() => void runAudit()}
        >
          <ShieldAlert size={13} />
          {busy === "audit" ? t("Проверяю…") : t("npm audit")}
        </button>
      </div>

      <div className="dependency-summary">
        <span>
          {t("Production")}: {report.counts.production}
        </span>
        <span>
          {t("Dev")}: {report.counts.dev}
        </span>
        <span>
          {t("Установлено")}: {report.counts.installed}
        </span>
        <span>
          {t("Размер")}: {report.counts.total_size_mb} MB
        </span>
        <span>
          {t("Lockfile")}: {report.lockfile || t("нет")}
        </span>
        <span className={report.risk_count ? "is-attention" : "is-ok"}>
          {t("Риски")}: {report.risk_count}
        </span>
      </div>

      {error ? <div className="settings-note quality-gate-error">{error}</div> : null}

      {report.risks.length ? (
        <div className="dependency-risks">
          {report.risks.slice(0, 30).map((risk) => (
            <div className="dependency-risk" key={`${risk.kind}-${risk.name}`}>
              <b>{t(RISK_LABELS[risk.kind] ?? risk.kind)}</b>
              <code>{risk.name || "package.json"}</code>
              <span>{risk.message}</span>
            </div>
          ))}
        </div>
      ) : (
        <small>{t("Замечаний нет.")}</small>
      )}

      <div className="dependency-table">
        {report.dependencies.slice(0, 80).map((row) => (
          <div className="dependency-row" key={`${row.dev}-${row.name}`}>
            <code>{row.name}</code>
            <span>{row.installed ? row.version : row.declared}</span>
            <span>{row.dev ? "dev" : "prod"}</span>
            <span className={`dependency-license is-${row.license_status}`}>
              {row.license || t("неизвестно")} ·{" "}
              {t(LICENSE_LABELS[row.license_status] ?? row.license_status)}
            </span>
            <span>
              {row.used === null ? "" : row.used ? t("используется") : t("не найден")}
            </span>
          </div>
        ))}
      </div>

      {audit ? (
        <div className={`dependency-audit is-${audit.ok ? "ok" : "error"}`}>
          {audit.ok ? (
            <>
              <b>{t("npm audit")}</b>
              <span>
                {t("Уязвимости")}: {audit.total ?? 0}
              </span>
              {audit.vulnerabilities
                ? Object.entries(audit.vulnerabilities).map(([key, value]) => (
                    <small key={key}>
                      {key}: {value}
                    </small>
                  ))
                : null}
            </>
          ) : (
            <>
              <b>{t("npm audit не выполнен")}</b>
              <span>{audit.error}</span>
            </>
          )}
        </div>
      ) : null}
    </article>
  );
}
