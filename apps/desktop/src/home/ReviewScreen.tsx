import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  MessageSquare,
  RotateCcw,
  Send,
  ShieldCheck,
  Star,
  ThumbsDown,
  ThumbsUp,
} from "lucide-react";
import { Badge, Button, Textarea } from "@mantine/core";
import { useConfirm } from "../components/ConfirmProvider";
import {
  acceptReview,
  addReviewComment,
  getQualityReport,
  listReview,
  listReviewArchive,
  listReviewComments,
  reviewResponse,
  reworkReview,
} from "../lib/coreClient";
import { formatDate } from "../lib/format";
import { REVIEW_STATUS_LABELS } from "../lib/labels";
import type {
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
      const comment = await addReviewComment(item.id, { body });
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
                        <div className="kh-review-comment" key={comment.id}>
                          <span>{comment.author || "Kova"}</span>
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
    </section>
  );
}
