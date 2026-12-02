import { useEffect, useMemo, useState } from "react";
import {
  Camera,
  CheckCircle2,
  FileMinus2,
  FilePenLine,
  FilePlus2,
  Loader2,
  Plus,
  RotateCcw,
  Search,
  Trash2,
} from "lucide-react";
import { Button, Modal, Textarea } from "@mantine/core";
import { useConfirm } from "../components/ConfirmProvider";
import {
  cleanupSnapshots,
  createSnapshot,
  deleteSnapshot,
  listSnapshots,
  restoreSnapshot,
  snapshotDiff,
} from "../lib/coreClient";
import { formatBytes, formatDate } from "../lib/format";
import type { ProjectResponse, Snapshot, SnapshotDiff } from "../lib/types";
import { t } from "../lib/i18n";

type Props = {
  project: ProjectResponse;
  onChanged: () => void;
};

const CHANGE_ICONS = {
  added: FilePlus2,
  modified: FilePenLine,
  deleted: FileMinus2,
};

export default function SnapshotsScreen({ project, onChanged }: Props) {
  const confirm = useConfirm();
  const [snapshots, setSnapshots] = useState<Snapshot[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [query, setQuery] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState("");
  const [selected, setSelected] = useState<Snapshot | null>(null);
  const [diff, setDiff] = useState<SnapshotDiff | null>(null);
  const [diffBusy, setDiffBusy] = useState(false);

  const refresh = async () => {
    setLoading(true);
    try {
      const rows = await listSnapshots();
      setSnapshots(
        [...rows].sort((left, right) =>
          right.created_at.localeCompare(left.created_at),
        ),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось загрузить снапшоты"));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void refresh();
  }, []);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(""), 5000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    if (!selected) {
      setDiff(null);
      return;
    }
    let alive = true;
    setDiffBusy(true);
    setDiff(null);
    void snapshotDiff(selected.id)
      .then((value) => {
        if (alive) setDiff(value);
      })
      .catch(() => {
        if (alive) setDiff(null);
      })
      .finally(() => {
        if (alive) setDiffBusy(false);
      });
    return () => {
      alive = false;
    };
  }, [selected?.id]);

  const filtered = useMemo(() => {
    const search = query.trim().toLowerCase();
    if (!search) return snapshots;
    return snapshots.filter((snapshot) =>
      `${snapshot.reason} ${snapshot.label} ${snapshot.created_by}`
        .toLowerCase()
        .includes(search),
    );
  }, [query, snapshots]);

  const create = async () => {
    if (busy) return;
    const cleanReason = (reason.trim() || t("Ручной снапшот")).slice(0, 200);
    setBusy("create");
    setError("");
    try {
      await createSnapshot(cleanReason);
      setReason("");
      setCreateOpen(false);
      setNotice(t("Снапшот создан."));
      await refresh();
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось создать снапшот"));
    } finally {
      setBusy("");
    }
  };

  const restore = async (snapshot: Snapshot) => {
    if (busy) return;
    const ok = await confirm({
      title: t("Восстановить снапшот?"),
      message: t("Проект вернётся к состоянию «{reason}».", { reason: snapshot.reason }),
      details: [
        t("Перед восстановлением Kova создаст новый снапшот текущего состояния."),
        t("Несохранённые изменения в открытых файлах могут быть перезаписаны."),
      ],
      confirmLabel: t("Восстановить"),
    });
    if (!ok) return;
    setBusy(`restore-${snapshot.id}`);
    setError("");
    try {
      await restoreSnapshot(snapshot.id);
      setSelected(null);
      setNotice(t("Снапшот восстановлен."));
      await refresh();
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось восстановить снапшот"));
    } finally {
      setBusy("");
    }
  };

  const remove = async (snapshot: Snapshot) => {
    if (busy) return;
    const ok = await confirm({
      title: t("Удалить снапшот?"),
      message: t("«{reason}» будет удалён навсегда.", { reason: snapshot.reason }),
      confirmLabel: t("Удалить"),
    });
    if (!ok) return;
    setBusy(`delete-${snapshot.id}`);
    setError("");
    try {
      await deleteSnapshot(snapshot.id);
      if (selected?.id === snapshot.id) setSelected(null);
      setNotice(t("Снапшот удалён."));
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось удалить снапшот"));
    } finally {
      setBusy("");
    }
  };

  const cleanup = async () => {
    if (busy) return;
    const ok = await confirm({
      title: t("Очистить старые снапшоты?"),
      message: t("Будут удалены снапшоты старше 30 дней, кроме последних десяти."),
      confirmLabel: t("Очистить"),
    });
    if (!ok) return;
    setBusy("cleanup");
    setError("");
    try {
      const result = await cleanupSnapshots();
      setNotice(t("Удалено снапшотов: {count}", { count: result.removed }));
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось очистить снапшоты"));
    } finally {
      setBusy("");
    }
  };

  return (
    <section className="kh-snapshots">
      <header className="kh-snapshots-head">
        <div>
          <span className="kh-eyebrow">
            <Camera size={13} />
            {t("ТОЧКИ ОТКАТА")}
          </span>
          <h1>{t("Снапшоты")}</h1>
          <p>
            {t("Состояние проекта целиком. Перед рискованным запуском или крупной правкой можно вернуться в один клик.")}
          </p>
        </div>
        <div className="kh-snapshots-actions">
          {snapshots.length ? (
            <Button
              variant="default"
              leftSection={<Trash2 size={14} />}
              loading={busy === "cleanup"}
              onClick={() => void cleanup()}
            >
              {t("Очистить старые")}
            </Button>
          ) : null}
          <Button
            color="kova"
            leftSection={<Plus size={15} />}
            onClick={() => setCreateOpen(true)}
          >
            {t("Создать снапшот")}
          </Button>
        </div>
      </header>

      {error ? <div className="kh-assets-error">{error}</div> : null}
      {notice ? <div className="kh-assets-notice">{notice}</div> : null}

      <div className="kh-snapshots-toolbar">
        <label className="kh-assets-search">
          <Search size={14} />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.currentTarget.value)}
            placeholder={t("Поиск по причине или автору…")}
          />
        </label>
        <span>{snapshots.length} {t("снапшотов")}</span>
      </div>

      {loading ? (
        <div className="kh-assets-empty">
          <Loader2 size={18} className="kh-spin" />
          <span>{t("Загружаю снапшоты…")}</span>
        </div>
      ) : filtered.length === 0 ? (
        <div className="kh-assets-empty">
          <Camera size={42} strokeWidth={1.1} />
          <b>{snapshots.length ? t("Ничего не найдено") : t("Снапшотов пока нет")}</b>
          <span>
            {snapshots.length
              ? t("Попробуй другой запрос.")
              : t("Создай точку отката перед следующей крупной правкой.")}
          </span>
          {!snapshots.length ? (
            <Button color="kova" size="xs" onClick={() => setCreateOpen(true)}>
              {t("Создать снапшот")}
            </Button>
          ) : null}
        </div>
      ) : (
        <div className="kh-snapshot-list">
          {filtered.map((snapshot) => (
            <article
              className={`kh-snapshot-item${
                selected?.id === snapshot.id ? " is-open" : ""
              }`}
              key={snapshot.id}
            >
              <button
                type="button"
                className="kh-snapshot-main"
                onClick={() =>
                  setSelected((current) =>
                    current?.id === snapshot.id ? null : snapshot,
                  )
                }
              >
                <span className="kh-snapshot-icon">
                  <Camera size={15} />
                </span>
                <span className="kh-snapshot-copy">
                  <b>{snapshot.reason || snapshot.label || t("Снапшот")}</b>
                  <small>
                    {formatDate(snapshot.created_at)} · {snapshot.created_by} ·{" "}
                    {snapshot.files.length} {t("файлов")}
                  </small>
                </span>
                <span className="kh-snapshot-scope">{snapshot.scope}</span>
                <span className="kh-snapshot-size">
                  {formatBytes(
                    snapshot.files.reduce((total, file) => total + file.size, 0),
                  )}
                </span>
              </button>

              {selected?.id === snapshot.id ? (
                <div className="kh-snapshot-body">
                  <div className="kh-snapshot-actions">
                    <Button
                      variant="default"
                      size="xs"
                      leftSection={<RotateCcw size={13} />}
                      loading={busy === `restore-${snapshot.id}`}
                      onClick={() => void restore(snapshot)}
                    >
                      {t("Восстановить")}
                    </Button>
                    <Button
                      variant="subtle"
                      color="red"
                      size="xs"
                      leftSection={<Trash2 size={13} />}
                      loading={busy === `delete-${snapshot.id}`}
                      onClick={() => void remove(snapshot)}
                    >
                      {t("Удалить")}
                    </Button>
                    <span>{t("Проект")}: {project.project.name}</span>
                  </div>

                  <div className="kh-snapshot-diff">
                    <div className="kh-review-section-head">
                      <h3>{t("Отличия от текущего проекта")}</h3>
                      {diffBusy ? <Loader2 size={13} className="kh-spin" /> : null}
                    </div>
                    {diff ? (
                      <>
                        <div className="kh-snapshot-diff-summary">
                          <span>
                            <FilePlus2 size={12} />
                            {diff.changes.filter((row) => row.status === "added").length}
                          </span>
                          <span>
                            <FilePenLine size={12} />
                            {
                              diff.changes.filter((row) => row.status === "modified")
                                .length
                            }
                          </span>
                          <span>
                            <FileMinus2 size={12} />
                            {
                              diff.changes.filter((row) => row.status === "deleted")
                                .length
                            }
                          </span>
                          {diff.truncated ? <small>{t("список обрезан")}</small> : null}
                        </div>
                        <div className="kh-snapshot-diff-list">
                          {diff.changes.slice(0, 60).map((change) => {
                            const Icon =
                              CHANGE_ICONS[
                                change.status as keyof typeof CHANGE_ICONS
                              ] ?? FilePenLine;
                            return (
                              <div
                                className={`kh-snapshot-diff-row is-${change.status}`}
                                key={`${change.status}-${change.path}`}
                              >
                                <Icon size={12} />
                                <span>{change.path}</span>
                                <small>{formatBytes(change.size)}</small>
                              </div>
                            );
                          })}
                          {!diff.changes.length ? (
                            <div className="kh-snapshot-same">
                              <CheckCircle2 size={13} />
                              {t("Проект совпадает со снапшотом.")}
                            </div>
                          ) : null}
                        </div>
                      </>
                    ) : diffBusy ? null : (
                      <small>{t("Не удалось сравнить снапшот с проектом.")}</small>
                    )}
                  </div>
                </div>
              ) : null}
            </article>
          ))}
        </div>
      )}

      <Modal
        opened={createOpen}
        onClose={() => setCreateOpen(false)}
        title={t("Новый снапшот")}
        centered
        size="md"
        classNames={{ content: "kh-modal", header: "kh-modal-head", title: "kh-modal-title" }}
      >
        <div className="kh-snapshot-form">
          <p>
            {t("Kova сохранит все файлы проекта. Позже снапшот можно сравнить с текущим состоянием или восстановить.")}
          </p>
          <Textarea
            value={reason}
            onChange={(event) => setReason(event.currentTarget.value)}
            autosize
            minRows={2}
            maxRows={4}
            maxLength={200}
            label={t("Причина")}
            description={`${reason.length}/200 ${t("символов")}`}
            placeholder={t("Например: перед переделкой анимации")}
            classNames={{ input: "kh-canvas-textarea" }}
          />
          <Button
            color="kova"
            leftSection={<Plus size={14} />}
            loading={busy === "create"}
            onClick={() => void create()}
          >
            {t("Создать")}
          </Button>
        </div>
      </Modal>
    </section>
  );
}
