import { useEffect, useState } from "react";
import { ClipboardList, X } from "lucide-react";
import CriteriaEditor from "./CriteriaEditor";
import { t } from "../lib/i18n";
import { STARTER_CRITERIA } from "../lib/taskCriteria";
import { TASK_TYPE_LABELS } from "../lib/labels";
import type { TaskType } from "../lib/types";

export type TaskBriefDraft = {
  title: string;
  goal: string;
  type: TaskType;
  module: string;
  criteria: string[];
};

type Props = {
  opened: boolean;
  title: string;
  initial: TaskBriefDraft;
  submitLabel: string;
  busy?: boolean;
  error?: string | null;
  onClose: () => void;
  onSubmit: (draft: TaskBriefDraft) => void | Promise<void>;
};

const TYPES = Object.keys(TASK_TYPE_LABELS) as TaskType[];

export default function TaskBriefModal({
  opened,
  title,
  initial,
  submitLabel,
  busy = false,
  error = null,
  onClose,
  onSubmit,
}: Props) {
  const [draft, setDraft] = useState<TaskBriefDraft>(initial);

  useEffect(() => {
    if (opened) setDraft({ ...initial, criteria: [...initial.criteria] });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opened]);

  if (!opened) return null;

  const addStarter = () => {
    const starter = STARTER_CRITERIA[draft.type].map((item) => t(item));
    const merged = [...draft.criteria];
    for (const item of starter) {
      if (!merged.some((row) => row.trim().toLowerCase() === item.toLowerCase())) {
        merged.push(item);
      }
    }
    setDraft({ ...draft, criteria: merged });
  };

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) onClose();
      }}
    >
      <div className="modal task-brief-modal">
        <div className="modal-header">
          <div className="task-brief-title">
            <span className="task-brief-icon">
              <ClipboardList size={16} />
            </span>
            <span className="modal-title">{title}</span>
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            disabled={busy}
            aria-label={t("Закрыть")}
          >
            <X size={14} />
          </button>
        </div>
        <div className="modal-body">
          <label className="field">
            <span>{t("Название задачи")}</span>
            <input
              value={draft.title}
              onChange={(event) => setDraft({ ...draft, title: event.currentTarget.value })}
              placeholder={t("Коротко, что нужно сделать")}
            />
          </label>
          <label className="field">
            <span>{t("Цель")}</span>
            <textarea
              rows={4}
              value={draft.goal}
              onChange={(event) => setDraft({ ...draft, goal: event.currentTarget.value })}
              placeholder={t("Что должно получиться в итоге")}
            />
          </label>
          <div className="task-brief-grid">
            <label className="field">
              <span>{t("Тип")}</span>
              <select
                value={draft.type}
                onChange={(event) =>
                  setDraft({ ...draft, type: event.currentTarget.value as TaskType })
                }
              >
                {TYPES.map((type) => (
                  <option key={type} value={type}>
                    {t(TASK_TYPE_LABELS[type])}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>{t("Модуль")}</span>
              <input
                value={draft.module}
                onChange={(event) => setDraft({ ...draft, module: event.currentTarget.value })}
                placeholder={t("Например: Frontend")}
              />
            </label>
          </div>
          <div className="field">
            <span>{t("Критерии приёмки")}</span>
            <CriteriaEditor
              value={draft.criteria}
              onChange={(criteria) => setDraft({ ...draft, criteria })}
              onAddStarter={addStarter}
            />
          </div>
          {error ? <p className="modal-error">{error}</p> : null}
        </div>
        <div className="modal-footer">
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={busy}>
            {t("Отмена")}
          </button>
          <span className="modal-footer-spacer" />
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy || !draft.title.trim()}
            onClick={() => void onSubmit({ ...draft, criteria: draft.criteria.filter((item) => item.trim()) })}
          >
            {busy ? t("Сохраняю…") : submitLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
