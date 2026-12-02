import { useEffect, useState } from "react";
import { Button, Modal, Select, TextInput, Textarea } from "@mantine/core";
import { ArrowRight, GitBranch, X } from "lucide-react";
import { createTask } from "../lib/coreClient";
import { TASK_TYPE_LABELS } from "../lib/labels";
import { taskModule } from "../lib/taskMeta";
import type { Engine, Task, TaskType } from "../lib/types";
import { t } from "../lib/i18n";

type Props = {
  opened: boolean;
  parent: Task | null;
  sourcePath: string;
  engine: Engine;
  onClose: () => void;
  onCreated: (taskId: string) => void;
};

const TYPE_OPTIONS = (Object.keys(TASK_TYPE_LABELS) as TaskType[]).map((value) => ({
  value,
  label: TASK_TYPE_LABELS[value],
}));

type Draft = {
  title: string;
  type: TaskType;
  module: string;
  goal: string;
  criteria: string;
};

function initialDraft(parent: Task | null, sourcePath: string): Draft {
  const document = parent?.type === "document" || parent?.type === "design";
  if (document) {
    return {
      title: t("Архитектура проекта"),
      type: "document",
      module: taskModule(parent) || t("Документация"),
      goal: sourcePath
        ? t("На основе {source} описать архитектуру проекта: слои, компоненты, зависимости, точки расширения и риски.", { source: sourcePath })
        : t("На основе утверждённого документа описать архитектуру проекта: слои, компоненты, зависимости и риски."),
      criteria: [
        t("Создан отдельный документ архитектуры в docs/"),
        t("Описаны слои, компоненты и их зависимости"),
        t("Указаны точки расширения и риски"),
        t("Нет утверждений о том, чего ещё нет в проекте"),
      ].join("\n"),
    };
  }
  return {
    title: t("Следующий шаг: {title}", { title: parent?.title ?? t("задача") }),
    type: parent?.type ?? "document",
    module: taskModule(parent),
    goal: sourcePath
      ? t("Продолжить работу на основе {source}.", { source: sourcePath })
      : t("Продолжить работу на основе результата предыдущей задачи."),
    criteria: "",
  };
}

export default function FollowUpModal({
  opened,
  parent,
  sourcePath,
  engine,
  onClose,
  onCreated,
}: Props) {
  const [draft, setDraft] = useState<Draft>(() => initialDraft(parent, sourcePath));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!opened) return;
    setDraft(initialDraft(parent, sourcePath));
    setError("");
  }, [opened, parent?.id, sourcePath]);

  const submit = async () => {
    if (!parent || !draft.title.trim() || busy) return;
    setBusy(true);
    setError("");
    try {
      const created = await createTask({
        title: draft.title.trim(),
        type: draft.type,
        engine,
        goal: draft.goal.trim(),
        module: draft.module.trim(),
        criteria: draft.criteria
          .split("\n")
          .map((line) => line.trim())
          .filter(Boolean),
        parent_task_id: parent.id,
        source_artifact_path: sourcePath,
      });
      onCreated(created.id);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось создать задачу"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title={t("Следующая задача")}
      centered
      size="md"
      classNames={{ content: "kh-modal", header: "kh-modal-head", title: "kh-modal-title" }}
    >
      <div className="kh-task-form">
        <div className="kh-followup-parent">
          <span>
            <GitBranch size={14} />
            
            {t("Продолжение задачи")}
          </span>
          <b>{parent?.title ?? t("Задача")}</b>
          {sourcePath ? (
            <small>
              
              {t("Источник:")} {sourcePath} <ArrowRight size={11} />  {t("новая задача")}
            </small>
          ) : (
            <small>{t("Без файла-источника — новая задача будет связана с родительской.")}</small>
          )}
        </div>
        <TextInput
          label={t("Название")}
          placeholder={t("Например: Архитектура проекта")}
          value={draft.title}
          onChange={(event) =>
            setDraft((current) => ({ ...current, title: event.currentTarget.value }))
          }
          data-autofocus
        />
        <Select
          label={t("Тип")}
          data={TYPE_OPTIONS}
          value={draft.type}
          allowDeselect={false}
          onChange={(value) =>
            value && setDraft((current) => ({ ...current, type: value as TaskType }))
          }
          classNames={{ dropdown: "kh-select-dropdown", option: "kh-select-option" }}
        />
        <TextInput
          label={t("Направление")}
          placeholder={t("Например: Документация")}
          value={draft.module}
          onChange={(event) =>
            setDraft((current) => ({ ...current, module: event.currentTarget.value }))
          }
        />
        <Textarea
          label={t("Цель")}
          minRows={3}
          value={draft.goal}
          onChange={(event) =>
            setDraft((current) => ({ ...current, goal: event.currentTarget.value }))
          }
        />
        <Textarea
          label={t("Критерии — по одному на строку")}
          minRows={4}
          value={draft.criteria}
          onChange={(event) =>
            setDraft((current) => ({ ...current, criteria: event.currentTarget.value }))
          }
        />
        {error ? (
          <div className="kh-task-form-error">
            <span>{error}</span>
            <button type="button" onClick={() => setError("")} aria-label={t("Закрыть")}>
              <X size={12} />
            </button>
          </div>
        ) : null}
        <div className="kh-modal-actions">
          <Button variant="default" onClick={onClose}>
            
            {t("Отмена")}
          </Button>
          <Button
            color="kova"
            onClick={() => void submit()}
            loading={busy}
            disabled={!draft.title.trim()}
          >
            
            {t("Создать и открыть")}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
