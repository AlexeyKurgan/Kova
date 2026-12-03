import { useState } from "react";
import { Check, FolderKanban, Sparkles } from "lucide-react";
import {
  createTask,
  saveProjectBrief,
  saveProjectProfile,
  setPackEnabled,
} from "../../lib/coreClient";
import type { Engine, TaskType } from "../../lib/types";
import type { ProjectSetupPayload } from "../../lib/projectSetup";
import { t } from "../../lib/i18n";

type Props = {
  setup: ProjectSetupPayload;
  engine: Engine;
  onOpenProject?: () => void;
};

const TASK_TYPES: TaskType[] = [
  "model",
  "animation",
  "effect",
  "texture",
  "code",
  "level",
  "export",
  "design",
  "document",
];

export default function ProjectSetupApply({ setup, engine, onOpenProject }: Props) {
  const [busy, setBusy] = useState(false);
  const [applied, setApplied] = useState(false);
  const [error, setError] = useState("");

  const profile = setup.profile;
  const packs = profile?.packs ?? [];
  const features = setup.features ?? setup.brief?.features ?? [];
  const tasks = setup.tasks ?? [];

  const apply = async () => {
    setBusy(true);
    setError("");
    try {
      await saveProjectProfile({
        kind: profile?.kind || "other",
        summary: profile?.summary || setup.brief?.vision || "",
        stack: profile?.stack ?? {},
        validation: profile?.validation ?? {},
        packs,
        notes: profile?.notes ?? "",
      });
      for (const pack of packs) {
        try {
          await setPackEnabled(pack, true);
        } catch {
          // A pack may be unavailable in this build; the profile is still usable.
        }
      }
      await saveProjectBrief({
        ...(setup.brief ?? {}),
        features,
      });
      for (const task of tasks) {
        const type = TASK_TYPES.includes(task.type as TaskType)
          ? (task.type as TaskType)
          : "code";
        await createTask({
          title: task.title,
          type,
          engine: setup.engine ?? engine,
          goal: task.goal,
          criteria: task.criteria,
        });
      }
      setApplied(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось применить проект"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="project-setup-apply">
      <div className="project-setup-apply-head">
        <span>
          <Sparkles size={14} />
        </span>
        <div>
          <b>{t("Kova предлагает проект")}</b>
          <small>
            {t("Проверь и примени то, что подходит.")}
            {features.length ? ` · ${features.length} ${t("фич")}` : ""}
            {tasks.length ? ` · ${tasks.length} ${t("задач")}` : ""}
          </small>
        </div>
      </div>

      <div className="project-setup-apply-chips">
        {profile?.kind ? <span>{t(profile.kind)}</span> : null}
        {profile?.stack
          ? Object.entries(profile.stack)
              .slice(0, 4)
              .map(([key, value]) => (
                <span key={key}>
                  {key}: {value}
                </span>
              ))
          : null}
        {packs.length ? (
          <span>
            {t("Паки")}: {packs.join(", ")}
          </span>
        ) : null}
      </div>

      {error ? <div className="project-setup-apply-error">{error}</div> : null}

      <div className="project-setup-apply-actions">
        {applied ? (
          <>
            <span className="project-setup-applied">
              <Check size={13} /> {t("Применено")}
            </span>
            {onOpenProject ? (
              <button type="button" className="btn btn-secondary btn-small" onClick={onOpenProject}>
                <FolderKanban size={13} />
                {t("Открыть проект")}
              </button>
            ) : null}
          </>
        ) : (
          <>
            <button
              type="button"
              className="btn btn-primary btn-small"
              disabled={busy}
              onClick={() => void apply()}
            >
              {busy ? t("Применяю…") : t("Применить к проекту")}
            </button>
            <span className="project-setup-apply-note">
              {t("AI предлагает, ты подтверждаешь.")}
            </span>
          </>
        )}
      </div>
    </div>
  );
}
