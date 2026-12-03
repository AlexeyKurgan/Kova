import { useState } from "react";
import { Button, Modal, TextInput, Textarea } from "@mantine/core";
import { createDecision } from "../lib/coreClient";
import { t } from "../lib/i18n";

type Props = {
  opened: boolean;
  onClose: () => void;
  onSaved?: () => void;
  taskId?: string;
};

export default function DecisionModal({ opened, onClose, onSaved, taskId }: Props) {
  const [title, setTitle] = useState("");
  const [context, setContext] = useState("");
  const [decision, setDecision] = useState("");
  const [consequences, setConsequences] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const reset = () => {
    setTitle("");
    setContext("");
    setDecision("");
    setConsequences("");
    setError("");
  };

  const close = () => {
    if (busy) return;
    reset();
    onClose();
  };

  const save = async () => {
    if (!title.trim() || busy) return;
    setBusy(true);
    setError("");
    try {
      await createDecision({
        title: title.trim(),
        context: context.trim(),
        decision: decision.trim(),
        consequences: consequences.trim(),
        task_id: taskId,
      });
      reset();
      onSaved?.();
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t("Не удалось записать решение"),
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      opened={opened}
      onClose={close}
      title={t("Записать решение")}
      centered
      size="lg"
      classNames={{ content: "kh-modal", header: "kh-modal-head", title: "kh-modal-title" }}
    >
      <div className="kh-task-form">
        <small className="kh-task-form-note">
          {t(
            "Решение попадёт в .hub/decisions.md и в контекст следующих запусков.",
          )}
        </small>
        <TextInput
          label={t("Название")}
          value={title}
          onChange={(event) => setTitle(event.currentTarget.value)}
          placeholder={t("Например: Payload для админки")}
          data-autofocus
        />
        <Textarea
          label={t("Контекст")}
          minRows={2}
          value={context}
          onChange={(event) => setContext(event.currentTarget.value)}
          placeholder={t("Почему это решение вообще обсуждается")}
        />
        <Textarea
          label={t("Решение")}
          minRows={2}
          value={decision}
          onChange={(event) => setDecision(event.currentTarget.value)}
          placeholder={t("Что именно решили")}
        />
        <Textarea
          label={t("Последствия")}
          minRows={2}
          value={consequences}
          onChange={(event) => setConsequences(event.currentTarget.value)}
          placeholder={t("Что это меняет и какие ограничения появляются")}
        />
        {error ? <div className="kh-task-form-error">{error}</div> : null}
        <div className="kh-modal-actions">
          <Button variant="default" onClick={close}>
            {t("Отмена")}
          </Button>
          <Button
            color="kova"
            loading={busy}
            disabled={!title.trim()}
            onClick={() => void save()}
          >
            {t("Записать")}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
