import { useEffect, useState } from "react";
import { FileText } from "lucide-react";
import { getProjectBrief } from "../../lib/coreClient";
import type { ProjectBriefResponse } from "../../lib/types";
import { t } from "../../lib/i18n";

export default function ProjectBriefCard() {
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
          setError(err instanceof Error ? err.message : t("Не удалось загрузить бриф"));
        }
      });
    return () => {
      alive = false;
    };
  }, []);

  if (!data?.exists) return null;
  const brief = data.brief;
  const features = brief.features ?? [];
  const mvp = brief.mvp.length ? brief.mvp : features.filter((item) => item.priority === "mvp").map((item) => item.title);
  const later = brief.later.length ? brief.later : features.filter((item) => item.priority === "later").map((item) => item.title);

  return (
    <article className="settings-card is-wide project-brief-card">
      <div className="settings-card-head">
        <span className="settings-icon">
          <FileText size={16} />
        </span>
        <div>
          <b>{t("Project Brief")}</b>
          <small>
            {error ||
              (brief.updated_at
                ? `${t("Обновлён")}: ${brief.updated_at.slice(0, 16).replace("T", " ")}`
                : t("Что строим и почему"))}
          </small>
        </div>
      </div>

      {brief.vision ? <p className="project-brief-vision">{brief.vision}</p> : null}
      <div className="project-brief-meta">
        {brief.audience ? (
          <span>
            <b>{t("Для кого")}</b> {brief.audience}
          </span>
        ) : null}
        {brief.problem ? (
          <span>
            <b>{t("Проблема")}</b> {brief.problem}
          </span>
        ) : null}
      </div>

      <div className="project-brief-grid">
        <section>
          <b>{t("MVP")}</b>
          {mvp.length ? (
            <ul>
              {mvp.slice(0, 12).map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          ) : (
            <small>{t("Пока не заполнено.")}</small>
          )}
        </section>
        <section>
          <b>{t("Позже")}</b>
          {later.length ? (
            <ul>
              {later.slice(0, 12).map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          ) : (
            <small>{t("Пока не заполнено.")}</small>
          )}
        </section>
        <section>
          <b>{t("Не входит")}</b>
          {brief.never.length ? (
            <ul>
              {brief.never.slice(0, 12).map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          ) : (
            <small>{t("Пока не заполнено.")}</small>
          )}
        </section>
        <section>
          <b>{t("Готово, когда")}</b>
          {brief.success.length ? (
            <ul>
              {brief.success.slice(0, 12).map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          ) : (
            <small>{t("Пока не заполнено.")}</small>
          )}
        </section>
      </div>
    </article>
  );
}
