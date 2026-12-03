import { useEffect, useState } from "react";
import { BookOpen, Plus } from "lucide-react";
import DecisionModal from "../../components/DecisionModal";
import { getDecisions } from "../../lib/coreClient";
import type { ProjectDecision } from "../../lib/types";
import { t } from "../../lib/i18n";

export default function DecisionsCard() {
  const [decisions, setDecisions] = useState<ProjectDecision[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [error, setError] = useState("");

  const load = async () => {
    setError("");
    try {
      const response = await getDecisions();
      setDecisions(response.decisions);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t("Не удалось загрузить решения"),
      );
    }
  };

  useEffect(() => {
    void load();
  }, []);

  return (
    <article className="settings-card is-wide decisions-card">
      <div className="settings-card-head">
        <span className="settings-icon">
          <BookOpen size={16} />
        </span>
        <div>
          <b>{t("Журнал решений")}</b>
          <small>
            {t("Один файл .hub/decisions.md. Последние решения попадают в промпты.")}
          </small>
        </div>
        <button
          type="button"
          className="btn btn-secondary btn-small"
          onClick={() => setModalOpen(true)}
        >
          <Plus size={13} />
          {t("Записать решение")}
        </button>
      </div>

      {error ? <div className="settings-note quality-gate-error">{error}</div> : null}

      {decisions.length === 0 ? (
        <small>{t("Решений пока нет.")}</small>
      ) : (
        <div className="decisions-list">
          {decisions.slice(0, 10).map((decision) => (
            <div className="decision-row" key={`${decision.date}-${decision.title}`}>
              <div>
                <b>{decision.title}</b>
                <small>{decision.date}</small>
              </div>
              <p>{decision.body}</p>
            </div>
          ))}
        </div>
      )}

      <DecisionModal
        opened={modalOpen}
        onClose={() => setModalOpen(false)}
        onSaved={() => void load()}
      />
    </article>
  );
}
