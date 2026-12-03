import { useEffect, useState } from "react";
import { ListChecks } from "lucide-react";
import { getProjectBrief } from "../../lib/coreClient";
import type { ProjectBriefResponse } from "../../lib/types";
import { t } from "../../lib/i18n";

const GROUPS = [
  { id: "mvp", label: "MVP" },
  { id: "later", label: "Позже" },
  { id: "never", label: "Не входит" },
] as const;

export default function ProjectFeatureMapCard() {
  const [data, setData] = useState<ProjectBriefResponse | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    getProjectBrief()
      .then((value) => {
        if (alive) setData(value);
      })
      .catch((err) => {
        if (alive) {
          setError(
            err instanceof Error ? err.message : t("Не удалось загрузить карту фич"),
          );
        }
      });
    return () => {
      alive = false;
    };
  }, []);

  const features = data?.brief.features ?? [];
  const groups = GROUPS.map((group) => ({
    ...group,
    rows: features.filter((item) => item.priority === group.id),
  }));

  return (
    <article className="settings-card is-wide project-feature-map">
      <div className="settings-card-head">
        <span className="settings-icon">
          <ListChecks size={16} />
        </span>
        <div>
          <b>{t("Карта фич")}</b>
          <small>{error || t("Что входит в MVP, что позже и что не делаем.")}</small>
        </div>
      </div>

      {features.length === 0 ? (
        <p className="project-setup-summary">
          {t("Карта фич пока пустая. Пройди Grill Me, чтобы Kova предложила MVP.")}
        </p>
      ) : (
        <div className="project-feature-groups">
          {groups.map((group) => (
            <section key={group.id} className={`project-feature-group is-${group.id}`}>
              <div className="project-feature-group-head">
                <b>{t(group.label)}</b>
                <span>{group.rows.length}</span>
              </div>
              {group.rows.length ? (
                <div className="project-feature-list">
                  {group.rows.map((feature) => (
                    <div className="project-feature-row" key={`${group.id}-${feature.title}`}>
                      <b>{feature.title}</b>
                      {feature.description ? <small>{feature.description}</small> : null}
                    </div>
                  ))}
                </div>
              ) : (
                <small className="project-feature-empty">{t("Пока пусто.")}</small>
              )}
            </section>
          ))}
        </div>
      )}
    </article>
  );
}
