import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Copy,
  MessageSquare,
  Pin,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  Star,
  ThumbsDown,
  ThumbsUp,
  Trash2,
} from "lucide-react";
import { Badge, Button, Modal, Textarea } from "@mantine/core";
import { useConfirm } from "../components/ConfirmProvider";
import {
  acceptReview,
  addReviewComment,
  deleteReviewComment,
  getAsset,
  getQualityReport,
  getSecondOpinion,
  listReview,
  listReviewArchive,
  listReviewComments,
  mediaUrl,
  reviewResponse,
  reworkReview,
  updateReviewComment,
} from "../lib/coreClient";
import { formatDate } from "../lib/format";
import { REVIEW_STATUS_LABELS } from "../lib/labels";
import type {
  AssetPassport,
  QualityReport,
  ReviewComment,
  ReviewItem,
  Task,
} from "../lib/types";

type Props = {
  tasks: Task[];
  onOpenTask: (taskId: string) => void;
  onChanged: () => void;
};

const QUALITY_LABELS: Record<string, string> = {
  passed: "Проверки пройдены",
  warning: "Есть замечания",
  failed: "Проверки не пройдены",
};

export default function ReviewScreen({
  tasks,
  onOpenTask,
  onChanged,
}: Props) {
  const confirm = useConfirm();
  const [items, setItems] = useState<ReviewItem[]>([]);
  const [archive, setArchive] = useState<ReviewItem[]>([]);
  const [tab, setTab] = useState<"queue" | "archive">("queue");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [expanded, setExpanded] = useState("");
  const [previews, setPreviews] = useState<Record<string, string>>({});
  const [previewBusy, setPreviewBusy] = useState("");
  const [quality, setQuality] = useState<Record<string, QualityReport>>({});
  const [qualityBusy, setQualityBusy] = useState("");
  const [comments, setComments] = useState<Record<string, ReviewComment[]>>({});
  const [commentText, setCommentText] = useState("");
  const [busy, setBusy] = useState("");
  const [reviewAssets, setReviewAssets] = useState<Record<string, AssetPassport>>({});
  const [assetBusy, setAssetBusy] = useState("");
  const [pinMode, setPinMode] = useState<Record<string, boolean>>({});
  const [pinText, setPinText] = useState("");
  const [pendingPin, setPendingPin] = useState<{
    reviewId: string;
    x: number;
    y: number;
    versionId: string;
  } | null>(null);
  const [opinion, setOpinion] = useState("");
  const [opinionOpen, setOpinionOpen] = useState(false);
  const [opinionBusy, setOpinionBusy] = useState("");
  const [opinionError, setOpinionError] = useState("");

  const taskById = useMemo(
    () => new Map(tasks.map((task) => [task.id, task])),
    [tasks],
  );
  const visible = tab === "archive" ? archive : items;

  const refresh = async () => {
    setLoading(true);
    setError("");
    try {
      const [queue, archived] = await Promise.all([
        listReview(),
        listReviewArchive(),
      ]);
      setItems(queue);
      setArchive(archived);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось загрузить Review");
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

  const loadDetails = async (item: ReviewItem) => {
    setExpanded(item.id);
    setCommentText("");
    setPinText("");
    setPendingPin(null);
    if (!previews[item.id]) {
      setPreviewBusy(item.id);
      try {
        const text = await reviewResponse(item.id);
        setPreviews((current) => ({ ...current, [item.id]: text }));
      } catch {
        setPreviews((current) => ({
          ...current,
          [item.id]: "Не удалось загрузить результат.",
        }));
      } finally {
        setPreviewBusy("");
      }
    }
    if (item.asset_id && !reviewAssets[item.id]) {
      setAssetBusy(item.id);
      try {
        const asset = await getAsset(item.asset_id);
        setReviewAssets((current) => ({ ...current, [item.id]: asset }));
      } catch {
        // asset may have been removed; text review still works
      } finally {
        setAssetBusy("");
      }
    }
    if (!quality[item.task_id]) {
      setQualityBusy(item.task_id);
      try {
        const report = await getQualityReport(item.task_id);
        setQuality((current) => ({ ...current, [item.task_id]: report }));
      } catch {
        // quality is auxiliary
      } finally {
        setQualityBusy("");
      }
    }
    if (!comments[item.id]) {
      try {
        const rows = await listReviewComments(item.id);
        setComments((current) => ({ ...current, [item.id]: rows }));
      } catch {
        setComments((current) => ({ ...current, [item.id]: [] }));
      }
    }
  };

  const toggle = (item: ReviewItem) => {
    if (expanded === item.id) {
      setExpanded("");
      return;
    }
    void loadDetails(item);
  };

  const addComment = async (item: ReviewItem) => {
    const body = commentText.trim();
    if (!body || busy) return;
    setBusy(`comment-${item.id}`);
    setError("");
    try {
      const comment = await addReviewComment(item.id, {
        body,
        asset_id: item.asset_id ?? undefined,
      });
      setComments((current) => ({
        ...current,
        [item.id]: [...(current[item.id] ?? []), comment],
      }));
      setCommentText("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось добавить комментарий");
    } finally {
      setBusy("");
    }
  };

  const addPinComment = async (item: ReviewItem) => {
    if (!pendingPin || !pinText.trim() || busy) return;
    setBusy(`pin-${item.id}`);
    setError("");
    try {
      const comment = await addReviewComment(item.id, {
        body: pinText.trim(),
        asset_id: item.asset_id ?? undefined,
        version_id: pendingPin.versionId || undefined,
        x: pendingPin.x,
        y: pendingPin.y,
      });
      setComments((current) => ({
        ...current,
        [item.id]: [...(current[item.id] ?? []), comment],
      }));
      setPinText("");
      setPendingPin(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось добавить пин");
    } finally {
      setBusy("");
    }
  };

  const resolveComment = async (
    reviewId: string,
    comment: ReviewComment,
    resolved: boolean,
  ) => {
    try {
      const updated = await updateReviewComment(reviewId, comment.id, { resolved });
      setComments((current) => ({
        ...current,
        [reviewId]: (current[reviewId] ?? []).map((item) =>
          item.id === updated.id ? updated : item,
        ),
      }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось обновить комментарий");
    }
  };

  const removeComment = async (reviewId: string, commentId: string) => {
    try {
      await deleteReviewComment(reviewId, commentId);
      setComments((current) => ({
        ...current,
        [reviewId]: (current[reviewId] ?? []).filter((item) => item.id !== commentId),
      }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось удалить комментарий");
    }
  };

  const openSecondOpinion = async (item: ReviewItem) => {
    if (opinionBusy) return;
    setOpinionBusy(item.id);
    setOpinionError("");
    try {
      setOpinion(await getSecondOpinion(item.id));
      setOpinionOpen(true);
    } catch (err) {
      setOpinionError(
        err instanceof Error ? err.message : "Не удалось получить второе мнение",
      );
    } finally {
      setOpinionBusy("");
    }
  };

  const accept = async (item: ReviewItem, force = false) => {
    if (busy) return;
    if (force) {
      const ok = await confirm({
        title: "Принять с обходом проверок?",
        message: "Quality gates не пройдены. Результат будет принят вручную.",
        confirmLabel: "Принять всё равно",
      });
      if (!ok) return;
    }
    setBusy(`accept-${item.id}`);
    setError("");
    try {
      await acceptReview(item.id, force);
      setNotice(force ? "Review принят с обходом проверок." : "Review принят.");
      setExpanded("");
      await refresh();
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось принять Review");
      try {
        const report = await getQualityReport(item.task_id, true);
        setQuality((current) => ({ ...current, [item.task_id]: report }));
      } catch {
        // keep old report
      }
    } finally {
      setBusy("");
    }
  };

  const rework = async (item: ReviewItem) => {
    if (busy) return;
    setBusy(`rework-${item.id}`);
    setError("");
    try {
      await reworkReview(item.id);
      setNotice("Отправлено на доработку.");
      setExpanded("");
      await refresh();
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось отправить на доработку");
    } finally {
      setBusy("");
    }
  };

  return (
    <section className="kh-review-page">
      <header className="kh-review-head">
        <div>
          <span className="kh-eyebrow">
            <Star size={13} />
            КОНТРОЛЬ
          </span>
          <h1>Review</h1>
          <p>
            Очередь результатов на приёмку. Сначала проверь артефакты и quality
            gates, затем прими или отправь на доработку.
          </p>
        </div>
        <div className="kh-review-tabs">
          <button
            type="button"
            className={tab === "queue" ? "is-active" : ""}
            onClick={() => setTab("queue")}
          >
            Очередь
            {items.length ? <i>{items.length}</i> : null}
          </button>
          <button
            type="button"
            className={tab === "archive" ? "is-active" : ""}
            onClick={() => setTab("archive")}
          >
            Архив
            {archive.length ? <i>{archive.length}</i> : null}
          </button>
        </div>
      </header>

      {error ? <div className="kh-assets-error">{error}</div> : null}
      {notice ? <div className="kh-assets-notice">{notice}</div> : null}
      {opinionError ? <div className="kh-assets-error">{opinionError}</div> : null}

      {loading ? (
        <div className="kh-assets-empty">
          <RotateCcw size={20} className="kh-spin" />
          <span>Загружаю Review…</span>
        </div>
      ) : visible.length === 0 ? (
        <div className="kh-assets-empty">
          <CheckCircle2 size={42} strokeWidth={1.1} />
          <b>{tab === "queue" ? "Очередь пуста" : "Архив пуст"}</b>
          <span>
            {tab === "queue"
              ? "Новые результаты появятся здесь после завершения задач."
              : "Принятые Review будут храниться здесь."}
          </span>
        </div>
      ) : (
        <div className="kh-review-list">
          {visible.map((item) => {
            const task = taskById.get(item.task_id);
            const report = quality[item.task_id];
            const open = expanded === item.id;
            const isArchive = tab === "archive";
            const reviewAsset = reviewAssets[item.id] ?? null;
            const reviewVersion = reviewAsset
              ? reviewAsset.versions.find(
                  (version) => version.id === reviewAsset.current_version_id,
                ) ??
                reviewAsset.versions[reviewAsset.versions.length - 1] ??
                null
              : null;
            const previewPath = reviewVersion?.preview || reviewAsset?.preview || "";
            const previewSrc =
              reviewAsset && previewPath
                ? mediaUrl(`/assets/${reviewAsset.id}/preview`, {
                    version_id: reviewVersion?.id,
                    v: previewPath,
                  })
                : "";
            const pins = (comments[item.id] ?? []).filter(
              (comment) => comment.x !== 0 || comment.y !== 0,
            );
            return (
              <article className={`kh-review-item${open ? " is-open" : ""}`} key={item.id}>
                <button
                  type="button"
                  className="kh-review-item-head"
                  onClick={() => toggle(item)}
                >
                  <span className="kh-review-item-icon">
                    <MessageSquare size={15} />
                  </span>
                  <span className="kh-review-item-copy">
                    <b>{task?.title ?? item.task_id}</b>
                    <span>{item.summary || "Без описания"}</span>
                  </span>
                  {report ? (
                    <span className={`kh-quality-status is-${report.status}`}>
                      {QUALITY_LABELS[report.status] ?? report.status}
                    </span>
                  ) : null}
                  <Badge
                    size="xs"
                    variant="light"
                    color={
                      item.status === "accepted"
                        ? "teal"
                        : item.status === "rework"
                          ? "orange"
                          : "kova"
                    }
                  >
                    {REVIEW_STATUS_LABELS[item.status] ?? item.status}
                  </Badge>
                  <small>{formatDate(item.updated_at)}</small>
                  {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                </button>

                {open ? (
                  <div className="kh-review-item-body">
                    {reviewAsset ? (
                      <div className="kh-review-preview">
                        <div className="kh-review-section-head">
                          <h3>Превью ассета</h3>
                          <div className="kh-review-preview-actions">
                            <span>
                              {reviewVersion?.label ?? "текущая версия"}
                              {pins.length ? ` · ${pins.length} пинов` : ""}
                            </span>
                            {!isArchive ? (
                              <button
                                type="button"
                                className={`kh-review-pin-toggle${
                                  pinMode[item.id] ? " is-active" : ""
                                }`}
                                onClick={() =>
                                  setPinMode((current) => ({
                                    ...current,
                                    [item.id]: !current[item.id],
                                  }))
                                }
                              >
                                <Pin size={12} />
                                {pinMode[item.id] ? "Готово" : "Пин"}
                              </button>
                            ) : null}
                          </div>
                        </div>
                        <div
                          className={`kh-review-preview-stage${
                            pinMode[item.id] ? " is-pinning" : ""
                          }`}
                          onClick={(event) => {
                            if (!pinMode[item.id] || !reviewAsset) return;
                            const rect = event.currentTarget.getBoundingClientRect();
                            setPendingPin({
                              reviewId: item.id,
                              x: Math.min(
                                1,
                                Math.max(0, (event.clientX - rect.left) / rect.width),
                              ),
                              y: Math.min(
                                1,
                                Math.max(0, (event.clientY - rect.top) / rect.height),
                              ),
                              versionId: reviewVersion?.id ?? "",
                            });
                            setPinText("");
                          }}
                        >
                          {previewSrc ? (
                            <img src={previewSrc} alt={reviewAsset.name} />
                          ) : (
                            <span className="kh-review-preview-empty">
                              {assetBusy === item.id ? (
                                <RotateCcw size={18} className="kh-spin" />
                              ) : (
                                <Pin size={18} />
                              )}
                              Превью ещё нет
                            </span>
                          )}
                          {pins.map((comment) => (
                            <button
                              type="button"
                              key={comment.id}
                              className={`kh-review-pin${
                                comment.resolved ? " is-resolved" : ""
                              }`}
                              style={{
                                left: `${Math.min(100, Math.max(0, comment.x * 100))}%`,
                                top: `${Math.min(100, Math.max(0, comment.y * 100))}%`,
                              }}
                              title={comment.body}
                              onClick={(event) => event.stopPropagation()}
                            >
                              <Pin size={9} />
                            </button>
                          ))}
                        </div>
                        {pendingPin?.reviewId === item.id ? (
                          <div className="kh-review-pin-form">
                            <Textarea
                              value={pinText}
                              onChange={(event) => setPinText(event.currentTarget.value)}
                              autosize
                              minRows={2}
                              maxRows={4}
                              placeholder="Что не так в этой точке?"
                              classNames={{ input: "kh-canvas-textarea" }}
                            />
                            <div>
                              <Button
                                variant="subtle"
                                size="xs"
                                onClick={() => setPendingPin(null)}
                              >
                                Отмена
                              </Button>
                              <Button
                                size="xs"
                                leftSection={<Pin size={12} />}
                                loading={busy === `pin-${item.id}`}
                                disabled={!pinText.trim()}
                                onClick={() => void addPinComment(item)}
                              >
                                Добавить пин
                              </Button>
                            </div>
                          </div>
                        ) : null}
                      </div>
                    ) : assetBusy === item.id ? (
                      <div className="kh-review-preview is-loading">
                        <RotateCcw size={18} className="kh-spin" />
                        Загружаю превью…
                      </div>
                    ) : null}

                    <div className="kh-review-result">
                      <div className="kh-review-section-head">
                        <h3>Результат</h3>
                        <span>{item.artifact_path || "без артефакта"}</span>
                      </div>
                      {previewBusy === item.id ? (
                        <div className="kh-assets-empty">
                          <RotateCcw size={16} className="kh-spin" />
                          <span>Читаю результат…</span>
                        </div>
                      ) : (
                        <pre>{previews[item.id] ?? "Результат не найден."}</pre>
                      )}
                    </div>

                    <div className="kh-review-quality">
                      <div className="kh-review-section-head">
                        <h3>
                          <ShieldCheck size={14} />
                          Качество
                        </h3>
                        {qualityBusy === item.task_id ? (
                          <RotateCcw size={13} className="kh-spin" />
                        ) : null}
                      </div>
                      {report ? (
                        <div className="kh-review-gates">
                          {report.gates
                            .filter((gate) => gate.status !== "skipped")
                            .map((gate) => (
                              <div
                                className={`kh-review-gate is-${gate.status}`}
                                key={gate.id}
                              >
                                {gate.status === "passed" ? (
                                  <Check size={12} />
                                ) : gate.status === "warning" ? (
                                  <AlertTriangle size={12} />
                                ) : (
                                  <AlertTriangle size={12} />
                                )}
                                <b>{gate.label}</b>
                                <span>{gate.detail}</span>
                              </div>
                            ))}
                        </div>
                      ) : (
                        <small>Проверки ещё не собраны.</small>
                      )}
                    </div>

                    <div className="kh-review-comments">
                      <div className="kh-review-section-head">
                        <h3>Комментарии</h3>
                        <span>{(comments[item.id] ?? []).length}</span>
                      </div>
                      {(comments[item.id] ?? []).map((comment) => (
                        <div
                          className={`kh-review-comment${
                            comment.resolved ? " is-resolved" : ""
                          }${comment.x !== 0 || comment.y !== 0 ? " is-pin" : ""}`}
                          key={comment.id}
                        >
                          <div className="kh-review-comment-head">
                            <span>{comment.author || "Kova"}</span>
                            {comment.x !== 0 || comment.y !== 0 ? (
                              <i>
                                <Pin size={9} />
                                пин
                              </i>
                            ) : null}
                            {!isArchive ? (
                              <div>
                                <button
                                  type="button"
                                  onClick={() =>
                                    void resolveComment(item.id, comment, !comment.resolved)
                                  }
                                >
                                  {comment.resolved ? "Вернуть" : "Решить"}
                                </button>
                                <button
                                  type="button"
                                  title="Удалить комментарий"
                                  onClick={() => void removeComment(item.id, comment.id)}
                                >
                                  <Trash2 size={11} />
                                </button>
                              </div>
                            ) : null}
                          </div>
                          <p>{comment.body}</p>
                        </div>
                      ))}
                      {!isArchive ? (
                        <div className="kh-review-comment-form">
                          <Textarea
                            value={commentText}
                            onChange={(event) => setCommentText(event.currentTarget.value)}
                            autosize
                            minRows={2}
                            maxRows={5}
                            placeholder="Комментарий к Review…"
                            classNames={{ input: "kh-canvas-textarea" }}
                          />
                          <Button
                            variant="default"
                            size="xs"
                            leftSection={<Send size={13} />}
                            loading={busy === `comment-${item.id}`}
                            disabled={!commentText.trim()}
                            onClick={() => void addComment(item)}
                          >
                            Отправить
                          </Button>
                        </div>
                      ) : null}
                    </div>

                    <div className="kh-review-actions">
                      <Button
                        variant="default"
                        size="xs"
                        leftSection={<Sparkles size={13} />}
                        loading={opinionBusy === item.id}
                        onClick={() => void openSecondOpinion(item)}
                      >
                        Второе мнение
                      </Button>
                      <Button
                        variant="default"
                        size="xs"
                        onClick={() => onOpenTask(item.task_id)}
                      >
                        Открыть задачу
                      </Button>
                      {!isArchive ? (
                        <>
                          <Button
                            variant="default"
                            size="xs"
                            leftSection={<ThumbsDown size={13} />}
                            loading={busy === `rework-${item.id}`}
                            onClick={() => void rework(item)}
                          >
                            На доработку
                          </Button>
                          <Button
                            color="kova"
                            size="xs"
                            leftSection={<ThumbsUp size={13} />}
                            loading={busy === `accept-${item.id}`}
                            onClick={() => void accept(item)}
                          >
                            Принять
                          </Button>
                          {report?.status === "failed" ? (
                            <Button
                              variant="subtle"
                              size="xs"
                              disabled={Boolean(busy)}
                              onClick={() => void accept(item, true)}
                            >
                              Принять всё равно
                            </Button>
                          ) : null}
                        </>
                      ) : null}
                    </div>
                  </div>
                ) : null}
              </article>
            );
          })}
        </div>
      )}

      <Modal
        opened={opinionOpen}
        onClose={() => setOpinionOpen(false)}
        title="Второе мнение"
        centered
        size="lg"
        classNames={{ content: "kh-modal", header: "kh-modal-head", title: "kh-modal-title" }}
      >
        <pre className="kh-review-opinion">{opinion}</pre>
        <div className="kh-modal-actions">
          <Button
            variant="default"
            leftSection={<Copy size={13} />}
            onClick={() => void navigator.clipboard.writeText(opinion)}
          >
            Скопировать
          </Button>
          <Button color="kova" onClick={() => setOpinionOpen(false)}>
            Закрыть
          </Button>
        </div>
      </Modal>
    </section>
  );
}
