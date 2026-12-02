import { useEffect, useMemo, useRef, useState } from "react";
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
  listAiRuns,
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
  QualityGateReport,
  QualityReport,
  ReviewComment,
  ReviewItem,
  Task,
} from "../lib/types";
import { t } from "../lib/i18n";
import { qualityViolationLabel } from "../lib/qualityLabels";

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

function formatTime(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return "0:00";
  const total = Math.floor(value);
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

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
  const [runQuality, setRunQuality] = useState<Record<string, QualityGateReport>>({});
  const [runQualityBusy, setRunQualityBusy] = useState("");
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
    timestamp?: number | null;
    frame?: number | null;
  } | null>(null);
  const [frameSelection, setFrameSelection] = useState<Record<string, number>>({});
  const [videoTimes, setVideoTimes] = useState<Record<string, number>>({});
  const [videoDurations, setVideoDurations] = useState<Record<string, number>>({});
  const videoRef = useRef<HTMLVideoElement | null>(null);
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
      setError(err instanceof Error ? err.message : t("Не удалось загрузить Review"));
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
    if (!runQuality[item.task_id]) {
      setRunQualityBusy(item.task_id);
      try {
        const runs = await listAiRuns(item.task_id);
        const latest = runs.find((run) => run.quality) ?? runs[0];
        if (latest?.quality) {
          setRunQuality((current) => ({
            ...current,
            [item.task_id]: latest.quality as QualityGateReport,
          }));
        }
      } catch {
        // run quality is auxiliary
      } finally {
        setRunQualityBusy("");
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
      setError(err instanceof Error ? err.message : t("Не удалось добавить комментарий"));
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
        timestamp: pendingPin.timestamp ?? undefined,
        frame: pendingPin.frame ?? undefined,
      });
      setComments((current) => ({
        ...current,
        [item.id]: [...(current[item.id] ?? []), comment],
      }));
      setPinText("");
      setPendingPin(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось добавить пин"));
    } finally {
      setBusy("");
    }
  };

  const seekPin = (itemId: string, comment: ReviewComment) => {
    if (comment.frame != null) {
      setFrameSelection((current) => ({ ...current, [itemId]: comment.frame as number }));
    }
    if (comment.timestamp != null) {
      setVideoTimes((current) => ({ ...current, [itemId]: comment.timestamp as number }));
      if (videoRef.current) {
        videoRef.current.currentTime = comment.timestamp;
      }
    }
  };

  const resolveComment = async (
    reviewId: string,
    comment: ReviewComment,
    resolved: boolean,
  ) => {    try {
      const updated = await updateReviewComment(reviewId, comment.id, { resolved });
      setComments((current) => ({
        ...current,
        [reviewId]: (current[reviewId] ?? []).map((item) =>
          item.id === updated.id ? updated : item,
        ),
      }));
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось обновить комментарий"));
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
      setError(err instanceof Error ? err.message : t("Не удалось удалить комментарий"));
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
        err instanceof Error ? err.message : t("Не удалось получить второе мнение"),
      );
    } finally {
      setOpinionBusy("");
    }
  };

  const accept = async (item: ReviewItem, force = false) => {
    if (busy) return;
    if (force) {
      const ok = await confirm({
        title: t("Принять с обходом проверок?"),
        message: t("Quality gates не пройдены. Результат будет принят вручную."),
        confirmLabel: t("Принять всё равно"),
      });
      if (!ok) return;
    }
    setBusy(`accept-${item.id}`);
    setError("");
    try {
      await acceptReview(item.id, force);
      setNotice(force ? t("Review принят с обходом проверок.") : t("Review принят."));
      setExpanded("");
      await refresh();
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось принять Review"));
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
      setNotice(t("Отправлено на доработку."));
      setExpanded("");
      await refresh();
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось отправить на доработку"));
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
            {t("КОНТРОЛЬ")}
          </span>
          <h1>Review</h1>
          <p>
            {t("Очередь результатов на приёмку. Сначала проверь артефакты и quality gates, затем прими или отправь на доработку.")}
          </p>
        </div>
        <div className="kh-review-tabs">
          <button
            type="button"
            className={tab === "queue" ? "is-active" : ""}
            onClick={() => setTab("queue")}
          >
            {t("Очередь")}
            {items.length ? <i>{items.length}</i> : null}
          </button>
          <button
            type="button"
            className={tab === "archive" ? "is-active" : ""}
            onClick={() => setTab("archive")}
          >
            {t("Архив")}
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
          <span>{t("Загружаю Review…")}</span>
        </div>
      ) : visible.length === 0 ? (
        <div className="kh-assets-empty">
          <CheckCircle2 size={42} strokeWidth={1.1} />
          <b>{tab === "queue" ? t("Очередь пуста") : t("Архив пуст")}</b>
          <span>
            {tab === "queue"
              ? t("Новые результаты появятся здесь после завершения задач.")
              : t("Принятые Review будут храниться здесь.")}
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
            const previewFrames =
              reviewVersion?.preview_frames?.length
                ? reviewVersion.preview_frames
                : reviewAsset?.preview_frames ?? [];
            const isVideo = reviewAsset?.type === "video";
            const hasFrames = !isVideo && previewFrames.length > 0;
            const firstFrame = previewFrames[0]?.frame ?? 0;
            const lastFrame = previewFrames[previewFrames.length - 1]?.frame ?? firstFrame;
            const selectedFrame = hasFrames
              ? frameSelection[item.id] ?? firstFrame
              : null;
            const previewSrc =
              reviewAsset && previewPath
                ? hasFrames && selectedFrame !== null
                  ? mediaUrl(`/assets/${reviewAsset.id}/preview`, {
                      version_id: reviewVersion?.id,
                      frame: selectedFrame,
                    })
                  : mediaUrl(`/assets/${reviewAsset.id}/preview`, {
                      version_id: reviewVersion?.id,
                      v: previewPath,
                    })
                : "";
            const videoSrc =
              isVideo && reviewAsset
                ? mediaUrl(`/assets/${reviewAsset.id}/file`, {
                    version_id: reviewVersion?.id,
                  })
                : "";
            const videoTime = videoTimes[item.id] ?? 0;
            const videoDuration = videoDurations[item.id] ?? 0;
            const allPins = (comments[item.id] ?? []).filter(
              (comment) =>
                comment.x !== 0 ||
                comment.y !== 0 ||
                comment.frame != null ||
                comment.timestamp != null,
            );
            const imagePins = allPins.filter(
              (comment) => comment.frame == null && comment.timestamp == null,
            );
            const temporalPins = allPins.filter(
              (comment) => comment.frame != null || comment.timestamp != null,
            );
            const isTemporal = isVideo || hasFrames;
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
                    <span>{item.summary || t("Без описания")}</span>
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
                    {t(REVIEW_STATUS_LABELS[item.status] ?? item.status)}
                  </Badge>
                  <small>{formatDate(item.updated_at)}</small>
                  {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                </button>

                {open ? (
                  <div className="kh-review-item-body">
                    {reviewAsset ? (
                      <div className="kh-review-preview">
                        <div className="kh-review-section-head">
                          <h3>{t("Превью ассета")}</h3>
                          <div className="kh-review-preview-actions">
                            <span>
                              {reviewVersion?.label ?? t("текущая версия")}
                              {allPins.length ? ` · ${allPins.length} ${t("пинов")}` : ""}
                            </span>
                            {!isArchive ? (
                              <button
                                type="button"
                                className={`kh-review-pin-toggle${
                                  pinMode[item.id] ? " is-active" : ""
                                }`}
                                onClick={() => {
                                  if (isTemporal) {
                                    setPendingPin({
                                      reviewId: item.id,
                                      x: 0.5,
                                      y: 0.5,
                                      versionId: reviewVersion?.id ?? "",
                                      timestamp: isVideo ? videoTime : null,
                                      frame: hasFrames ? selectedFrame : null,
                                    });
                                    setPinText("");
                                    return;
                                  }
                                  setPinMode((current) => ({
                                    ...current,
                                    [item.id]: !current[item.id],
                                  }));
                                }}
                              >
                                <Pin size={12} />
                                {pinMode[item.id] ? t("Готово") : t("Пин")}
                              </button>
                            ) : null}
                          </div>
                        </div>
                        <div
                          className={`kh-review-preview-stage${
                            pinMode[item.id] && !isTemporal ? " is-pinning" : ""
                          }`}
                          onClick={(event) => {
                            if (!pinMode[item.id] || !reviewAsset || isTemporal) return;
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
                          {isVideo ? (
                            <video
                              ref={videoRef}
                              className="kh-review-video"
                              src={videoSrc}
                              controls
                              onLoadedMetadata={(event) => {
                                const duration = event.currentTarget.duration;
                                if (Number.isFinite(duration)) {
                                  setVideoDurations((current) => ({
                                    ...current,
                                    [item.id]: duration,
                                  }));
                                }
                              }}
                              onTimeUpdate={(event) =>
                                setVideoTimes((current) => ({
                                  ...current,
                                  [item.id]: event.currentTarget.currentTime,
                                }))
                              }
                            />
                          ) : previewSrc ? (
                            <img src={previewSrc} alt={reviewAsset.name} />
                          ) : (
                            <span className="kh-review-preview-empty">
                              {assetBusy === item.id ? (
                                <RotateCcw size={18} className="kh-spin" />
                              ) : (
                                <Pin size={18} />
                              )}
                              {t("Превью ещё нет")}
                            </span>
                          )}
                          {imagePins.map((comment) => (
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
                        {isTemporal ? (
                          <div className="kh-review-timeline">
                            <div className="kh-review-timeline-head">
                              <span>
                                {isVideo
                                  ? `${formatTime(videoTime)} / ${formatTime(videoDuration)}`
                                  : t("Кадр {frame} · {first}–{last}", { frame: selectedFrame ?? firstFrame, first: firstFrame, last: lastFrame })}
                              </span>
                              <small>{temporalPins.length}  {t("пинов")}</small>
                            </div>
                            <input
                              type="range"
                              className="kh-review-timeline-range"
                              min={isVideo ? 0 : firstFrame}
                              max={isVideo ? Math.max(videoDuration, 0.1) : lastFrame}
                              step={isVideo ? 0.05 : 1}
                              value={
                                isVideo
                                  ? Math.min(videoTime, Math.max(videoDuration, 0.1))
                                  : selectedFrame ?? firstFrame
                              }
                              onChange={(event) => {
                                const next = Number(event.currentTarget.value);
                                if (isVideo) {
                                  setVideoTimes((current) => ({ ...current, [item.id]: next }));
                                  if (videoRef.current) videoRef.current.currentTime = next;
                                } else {
                                  setFrameSelection((current) => ({
                                    ...current,
                                    [item.id]: next,
                                  }));
                                }
                              }}
                            />
                            <div className="kh-review-timeline-pins">
                              {temporalPins.map((comment) => {
                                const position = isVideo
                                  ? videoDuration > 0 && comment.timestamp != null
                                    ? Math.min(
                                        100,
                                        Math.max(0, (comment.timestamp / videoDuration) * 100),
                                      )
                                    : 0
                                  : lastFrame > firstFrame && comment.frame != null
                                    ? Math.min(
                                        100,
                                        Math.max(
                                          0,
                                          ((comment.frame - firstFrame) /
                                            (lastFrame - firstFrame)) *
                                            100,
                                        ),
                                      )
                                    : 0;
                                return (
                                  <button
                                    type="button"
                                    key={comment.id}
                                    className={`kh-review-timeline-pin${
                                      comment.resolved ? " is-resolved" : ""
                                    }`}
                                    style={{ left: `${position}%` }}
                                    title={
                                      comment.frame != null
                                        ? t("Кадр {frame}: {body}", { frame: comment.frame, body: comment.body })
                                        : `${formatTime(comment.timestamp ?? 0)}: ${comment.body}`
                                    }
                                    onClick={() => seekPin(item.id, comment)}
                                  />
                                );
                              })}
                            </div>
                          </div>
                        ) : null}
                        {pendingPin?.reviewId === item.id ? (
                          <div className="kh-review-pin-form">
                            {pendingPin.frame != null ? (
                              <small className="kh-review-pin-context">
                                
                                {t("Кадр")} {pendingPin.frame}
                              </small>
                            ) : pendingPin.timestamp != null ? (
                              <small className="kh-review-pin-context">
                                {formatTime(pendingPin.timestamp)}
                              </small>
                            ) : null}
                            <Textarea
                              value={pinText}
                              onChange={(event) => setPinText(event.currentTarget.value)}
                              autosize
                              minRows={2}
                              maxRows={4}
                              placeholder={t("Что не так в этой точке?")}
                              classNames={{ input: "kh-canvas-textarea" }}
                            />
                            <div>
                              <Button
                                variant="subtle"
                                size="xs"
                                onClick={() => setPendingPin(null)}
                              >
                                
                                {t("Отмена")}
                              </Button>
                              <Button
                                size="xs"
                                leftSection={<Pin size={12} />}
                                loading={busy === `pin-${item.id}`}
                                disabled={!pinText.trim()}
                                onClick={() => void addPinComment(item)}
                              >
                                
                                {t("Добавить пин")}
                              </Button>
                            </div>
                          </div>
                        ) : null}
                      </div>
                    ) : assetBusy === item.id ? (
                      <div className="kh-review-preview is-loading">
                        <RotateCcw size={18} className="kh-spin" />
                        
                        {t("Загружаю превью…")}
                      </div>
                    ) : null}

                    <div className="kh-review-result">
                      <div className="kh-review-section-head">
                        <h3>{t("Результат")}</h3>
                        <span>{item.artifact_path || t("без артефакта")}</span>
                      </div>
                      {previewBusy === item.id ? (
                        <div className="kh-assets-empty">
                          <RotateCcw size={16} className="kh-spin" />
                          <span>{t("Читаю результат…")}</span>
                        </div>
                      ) : (
                        <pre>{previews[item.id] ?? t("Результат не найден.")}</pre>
                      )}
                    </div>

                    <div className="kh-review-quality kh-review-run-quality">
                      <div className="kh-review-section-head">
                        <h3>
                          <ShieldCheck size={14} />
                          {t("Quality Gate запуска")}
                        </h3>
                        {runQualityBusy === item.task_id ? (
                          <RotateCcw size={13} className="kh-spin" />
                        ) : runQuality[item.task_id] ? (
                          <span
                            className={`kh-quality-status is-${runQuality[item.task_id].status}`}
                          >
                            {runQuality[item.task_id].status === "ok"
                              ? t("Чисто")
                              : runQuality[item.task_id].status === "blocked"
                                ? t("Есть блокеры")
                                : t("Есть замечания")}
                          </span>
                        ) : null}
                      </div>
                      {runQuality[item.task_id] ? (
                        <>
                          <div className="kh-quality-stats">
                            <span>
                              {t("Файлы")}: {runQuality[item.task_id].summary.files}
                            </span>
                            <span>
                              {t("Мусор")}: {runQuality[item.task_id].summary.junk}
                            </span>
                            <span>
                              {t("Дубликаты")}:{" "}
                              {runQuality[item.task_id].summary.duplicates}
                            </span>
                            <span>
                              {t("Границы")}:{" "}
                              {runQuality[item.task_id].summary.boundaries}
                            </span>
                          </div>
                          {runQuality[item.task_id].violations.length ? (
                            <div className="kh-review-gates">
                              {runQuality[item.task_id].violations
                                .slice(0, 8)
                                .map((violation, index) => (
                                  <div
                                    className={`kh-review-gate is-${
                                      violation.severity === "blocked"
                                        ? "failed"
                                        : "warning"
                                    }`}
                                    key={`${violation.kind}-${violation.path}-${index}`}
                                  >
                                    <AlertTriangle size={12} />
                                    <b>
                                      {t(qualityViolationLabel(violation.kind))}
                                    </b>
                                    <span>{violation.path || t("весь запуск")}</span>
                                  </div>
                                ))}
                            </div>
                          ) : (
                            <small>{t("Нарушений не найдено.")}</small>
                          )}
                        </>
                      ) : (
                        <small>{t("Quality Gate ещё не собран.")}</small>
                      )}
                    </div>

                    <div className="kh-review-quality">
                      <div className="kh-review-section-head">
                        <h3>
                          <ShieldCheck size={14} />
                          {t("Качество")}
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
                        <small>{t("Проверки ещё не собраны.")}</small>
                      )}
                    </div>

                    <div className="kh-review-comments">
                      <div className="kh-review-section-head">
                        <h3>{t("Комментарии")}</h3>
                        <span>{(comments[item.id] ?? []).length}</span>
                      </div>
                      {(comments[item.id] ?? []).map((comment) => (
                        <div
                          className={`kh-review-comment${
                            comment.resolved ? " is-resolved" : ""
                          }${
                            comment.x !== 0 ||
                            comment.y !== 0 ||
                            comment.frame != null ||
                            comment.timestamp != null
                              ? " is-pin"
                              : ""
                          }`}
                          key={comment.id}
                        >
                          <div className="kh-review-comment-head">
                            <span>{comment.author || "Kova"}</span>
                            {comment.frame != null ? (
                              <i>
                                <Pin size={9} />
                                
                                {t("кадр")} {comment.frame}
                              </i>
                            ) : comment.timestamp != null ? (
                              <i>
                                <Pin size={9} />
                                {formatTime(comment.timestamp)}
                              </i>
                            ) : comment.x !== 0 || comment.y !== 0 ? (
                              <i>
                                <Pin size={9} />
                                
                                {t("пин")}
                              </i>
                            ) : null}
                            <div>
                              {comment.frame != null || comment.timestamp != null ? (
                                <button
                                  type="button"
                                  onClick={() => seekPin(item.id, comment)}
                                >
                                  {t("Перейти")}
                                </button>
                              ) : null}
                              {!isArchive ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void resolveComment(item.id, comment, !comment.resolved)
                                    }
                                  >
                                    {comment.resolved ? t("Вернуть") : t("Решить")}
                                  </button>
                                  <button
                                    type="button"
                                    title={t("Удалить комментарий")}
                                    onClick={() => void removeComment(item.id, comment.id)}
                                  >
                                    <Trash2 size={11} />
                                  </button>
                                </>
                              ) : null}
                            </div>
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
                            placeholder={t("Комментарий к Review…")}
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
                            {t("Отправить")}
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
                        
                        {t("Второе мнение")}
                      </Button>
                      <Button
                        variant="default"
                        size="xs"
                        onClick={() => onOpenTask(item.task_id)}
                      >
                        
                        {t("Открыть задачу")}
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
                            {t("На доработку")}
                          </Button>
                          <Button
                            color="kova"
                            size="xs"
                            leftSection={<ThumbsUp size={13} />}
                            loading={busy === `accept-${item.id}`}
                            onClick={() => void accept(item)}
                          >
                            {t("Принять")}
                          </Button>
                          {report?.status === "failed" ? (
                            <Button
                              variant="subtle"
                              size="xs"
                              disabled={Boolean(busy)}
                              onClick={() => void accept(item, true)}
                            >
                              {t("Принять")}  {t("всё равно")}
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
        title={t("Второе мнение")}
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
            
            {t("Скопировать")}
          </Button>
          <Button color="kova" onClick={() => setOpinionOpen(false)}>
            
            {t("Закрыть")}
          </Button>
        </div>
      </Modal>
    </section>
  );
}
