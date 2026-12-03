import { useEffect, useState } from "react";
import { Sparkles } from "lucide-react";
import { getProjectProfile } from "../../lib/coreClient";
import type { ProjectProfileResponse } from "../../lib/types";
import { projectKindLabel } from "../../lib/labels";
import { t } from "../../lib/i18n";

type Props = {
  onStartGrill: () => void;
};

export default function ProjectSetupCard({ onStartGrill }: Props) {
  const [profile, setProfile] = useState<ProjectProfileResponse | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    getProjectProfile()
      .then((value) => {
        if (alive) setProfile(value);
      })
      .catch((err) => {
        if (alive) {
          setError(
            err instanceof Error ? err.message : t("Не удалось загрузить профиль проекта"),
          );
        }
      });
    return () => {
      alive = false;
    };
  }, []);

  const data = profile?.profile;
  const stack = Object.entries(data?.stack ?? {});
  const validation = Object.entries(data?.validation ?? {});
  const ready = Boolean(
    data?.summary?.trim() || stack.length > 0 || validation.length > 0,
  );

  return (
    <article className="settings-card is-wide project-setup-card">
      <div className="settings-card-head">
        <span className="settings-icon">
          <Sparkles size={16} />
        </span>
        <div>
          <b>{ready ? t("Проект уже описан") : t("Быстрый старт проекта")}</b>
          <small>
            {error ||
              (ready
                ? t("Grill Me обновит бриф и предложит следующие шаги.")
                : t("Kova пока не знает, что это за проект."))}
          </small>
        </div>
        <button type="button" className="btn btn-primary btn-small" onClick={onStartGrill}>
          <Sparkles size={13} />
          {ready ? t("Обновить с Grill Me") : t("Пройти Grill Me")}
        </button>
      </div>

      {ready && data ? (
        <>
          {data.summary ? <p className="project-setup-summary">{data.summary}</p> : null}
          <div className="project-setup-chips">
            <span>{t(projectKindLabel(data.kind))}</span>
            {stack.slice(0, 4).map(([key, value]) => (
              <span key={key}>
                {key}: {value}
              </span>
            ))}
            {data.packs.length ? (
              <span>
                {t("Паки")}: {data.packs.length}
              </span>
            ) : null}
          </div>
        </>
      ) : (
        <p className="project-setup-summary">
          {t(
            "Пройди короткое интервью: Kova предложит стек, паки, проверки и первые задачи. Всё можно поправить вручную ниже.",
          )}
        </p>
      )}
    </article>
  );
}
