import { useMemo, useState } from "react";
import { Badge, Modal } from "@mantine/core";
import {
  Activity,
  Bell,
  Box,
  ChevronRight,
  FileClock,
  MessageSquare,
  Package,
  Star,
  X,
} from "lucide-react";
import { formatDate } from "../lib/format";
import { LEDGER_TYPE_LABELS, TASK_STATUS_LABELS } from "../lib/labels";
import type { LedgerEvent, ReviewItem, Task } from "../lib/types";
import { getLanguage, t } from "../lib/i18n";

type Props = {
  opened: boolean;
  events: LedgerEvent[];
  review: ReviewItem[];
  tasks: Task[];
  chats: ChatNotice[];
  onClose: () => void;
  onOpenReview: () => void;
  onOpenTask: (taskId: string) => void;
  onOpenChat: (chatId: string) => void;
};

export type ChatNotice = {
  id: string;
  chatId: string;
  title: string;
  text: string;
  at: string;
};

type Range = "day" | "week" | "month" | "all";
type Category = "review" | "task" | "asset" | "package" | "ai" | "system";

const CATEGORIES: Array<[Category, string]> = [
  ["review", "Review"],
  ["task", "Задачи"],
  ["asset", "Ассеты"],
  ["package", "Пакеты"],
  ["ai", "AI"],
  ["system", "Система"],
];

const RANGES: Array<[Range, string, number]> = [
  ["day", "24 часа", 86400_000],
  ["week", "7 дней", 7 * 86400_000],
  ["month", "30 дней", 30 * 86400_000],
  ["all", "Всё", 0],
];

const MUTED_KEY = "kova-muted-notifications";

function loadMuted(): Category[] {
  try {
    const raw = window.localStorage.getItem(MUTED_KEY);
    if (!raw) return [];
    const value = JSON.parse(raw) as string[];
    return CATEGORIES.map(([category]) => category).filter((category) =>
      value.includes(category),
    );
  } catch {
    return [];
  }
}

function categoryOf(type: string): Category {
  if (type.startsWith("review.")) return "review";
  if (type.startsWith("task.")) return "task";
  if (type.startsWith("asset.")) return "asset";
  if (type.startsWith("package.")) return "package";
  if (type.startsWith("ai.") || type.startsWith("agent.")) return "ai";
  return "system";
}

function actorLabel(actor: string): string {
  if (actor === "human") return t("Вы");
  if (actor === "agent" || actor === "ai") return t("Агент");
  if (actor === "system") return "Kova";
  return actor || "Kova";
}

function eventTitle(event: LedgerEvent): string {
  const data = event.data as Record<string, unknown>;
  return String(
    data.title ||
      data.name ||
      LEDGER_TYPE_LABELS[event.type] ||
      event.type.replaceAll(".", " · "),
  );
}

function eventText(event: LedgerEvent): string {
  const data = event.data as Record<string, unknown>;
  const actor = actorLabel(event.actor);
  if (event.type === "task.status") {
    const from =
      TASK_STATUS_LABELS[String(data.from) as keyof typeof TASK_STATUS_LABELS];
    const to =
      TASK_STATUS_LABELS[String(data.to) as keyof typeof TASK_STATUS_LABELS];
    if (from && to) return `${actor} · ${from} → ${to}`;
  }
  const detail = String(data.path || data.name || "");
  if (detail && detail !== eventTitle(event)) return `${actor} · ${detail}`;
  return `${actor} · ${LEDGER_TYPE_LABELS[event.type] ?? event.type}`;
}

function eventIcon(type: string) {
  if (type.startsWith("review.")) return Star;
  if (type.startsWith("asset.")) return Box;
  if (type.startsWith("package.")) return Package;
  if (type === "chat.finished") return MessageSquare;
  if (type.startsWith("ai.") || type.startsWith("agent.")) return Star;
  if (type.startsWith("task.")) return Activity;
  return FileClock;
}

export default function NotificationsModal({
  opened,
  events,
  review,
  tasks,
  chats,
  onClose,
  onOpenReview,
  onOpenTask,
  onOpenChat,
}: Props) {
  const [range, setRange] = useState<Range>("week");
  const [muted, setMuted] = useState<Category[]>(loadMuted);

  const notifications = useMemo(() => {
    const limit = RANGES.find(([value]) => value === range)?.[2] ?? 0;
    const now = Date.now();
    const rows: Array<{
      id: string;
      at: string;
      title: string;
      text: string;
      type: string;
      taskId: string;
      chatId: string;
      review: boolean;
      category: Category;
    }> = [];
    for (const notice of chats) {
      rows.push({
        id: notice.id,
        at: notice.at,
        title: notice.title,
        text: notice.text,
        type: "chat.finished",
        taskId: "",
        chatId: notice.chatId,
        review: false,
        category: "ai",
      });
    }
    for (const item of review) {
      const task = tasks.find((candidate) => candidate.id === item.task_id);
      rows.push({
        id: `review-${item.id}`,
        at: item.created_at,
        title: task?.title || t("Результат AI"),
        text: item.summary || t("Ждёт проверки"),
        type: "review.pending",
        taskId: item.task_id,
        chatId: "",
        review: true,
        category: "review",
      });
    }
    for (const event of events) {
      rows.push({
        id: `event-${event.id}`,
        at: event.at || "",
        title: eventTitle(event),
        text: eventText(event),
        type: event.type,
        taskId: event.subject.startsWith("task_") ? event.subject : "",
        chatId: "",
        review: event.type.startsWith("review."),
        category: categoryOf(event.type),
      });
    }
    return rows
      .filter((row) => {
        if (muted.includes(row.category)) return false;
        if (limit === 0) return true;
        const stamp = Date.parse(row.at);
        return !Number.isNaN(stamp) && now - stamp <= limit;
      })
      .sort((left, right) => (Date.parse(right.at) || 0) - (Date.parse(left.at) || 0))
      .slice(0, 80);
  }, [chats, events, muted, range, review, tasks]);

  const groups = useMemo(() => {
    const map = new Map<string, typeof notifications>();
    for (const row of notifications) {
      const date = new Date(row.at);
      const key = Number.isNaN(date.getTime())
        ? t("Без даты")
        : date.toLocaleDateString(getLanguage() === "uk" ? "uk-UA" : getLanguage() === "en" ? "en-US" : "ru-RU", {
            day: "numeric",
            month: "long",
            year: "numeric",
          });
      const rows = map.get(key) ?? [];
      rows.push(row);
      map.set(key, rows);
    }
    return [...map.entries()];
  }, [notifications]);

  const today = new Date().toLocaleDateString(getLanguage() === "uk" ? "uk-UA" : getLanguage() === "en" ? "en-US" : "ru-RU", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  const yesterday = new Date(Date.now() - 86400_000).toLocaleDateString(getLanguage() === "uk" ? "uk-UA" : getLanguage() === "en" ? "en-US" : "ru-RU", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
  const label = (key: string) =>
    key === today ? t("Сегодня") : key === yesterday ? t("Вчера") : key;

  const toggleCategory = (category: Category) => {
    setMuted((current) => {
      const next = current.includes(category)
        ? current.filter((item) => item !== category)
        : [...current, category];
      window.localStorage.setItem(MUTED_KEY, JSON.stringify(next));
      return next;
    });
  };

  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title={
        <span className="kh-notify-title">
          <Bell size={15} />
          
          {t("Уведомления")}
          <small>{notifications.length}  {t("за период")}</small>
        </span>
      }
      centered
      size="lg"
      classNames={{
        content: "kh-modal",
        header: "kh-modal-head",
        title: "kh-modal-title",
      }}
    >
      <div className="kh-notify-toolbar">
        <div className="kh-notify-ranges">
          {RANGES.map(([value, title]) => (
            <button
              type="button"
              key={value}
              className={range === value ? "is-active" : ""}
              onClick={() => setRange(value)}
            >
              {t(title)}
            </button>
          ))}
        </div>
        <button type="button" className="kh-notify-review" onClick={onOpenReview}>
          
          {t("Открыть Review")}
          <ChevronRight size={12} />
        </button>
      </div>

      <div className="kh-notify-filters">
        {CATEGORIES.map(([category, title]) => (
          <button
            type="button"
            key={category}
            className={muted.includes(category) ? "" : "is-active"}
            onClick={() => toggleCategory(category)}
          >
            {title}
          </button>
        ))}
      </div>

      {groups.length === 0 ? (
        <div className="kh-notify-empty">
          <Bell size={28} strokeWidth={1.2} />
          <b>{t("Пока тихо")}</b>
          <span>{t("За выбранный период событий нет.")}</span>
        </div>
      ) : (
        <div className="kh-notify-groups">
          {groups.map(([day, rows]) => (
            <section className="kh-notify-group" key={day}>
              <div className="kh-notify-day">
                <span>{label(day)}</span>
                <b>{rows.length}</b>
              </div>
              {rows.map((row) => {
                const Icon = eventIcon(row.type);
                return (
                  <button
                    type="button"
                    className="kh-notify-row"
                    key={row.id}
                    onClick={() => {
                      if (row.chatId) onOpenChat(row.chatId);
                      else if (row.review) onOpenReview();
                      else if (row.taskId) onOpenTask(row.taskId);
                    }}
                  >
                    <span className="kh-notify-icon">
                      <Icon size={13} />
                    </span>
                    <span className="kh-notify-copy">
                      <b>{row.title}</b>
                      <small>{row.text}</small>
                    </span>
                    {row.category === "review" ? (
                      <Badge size="xs" variant="light" color="kova">
                        Review
                      </Badge>
                    ) : null}
                    <small className="kh-notify-time">
                      {formatDate(row.at)}
                    </small>
                  </button>
                );
              })}
            </section>
          ))}
        </div>
      )}

      <div className="kh-modal-actions">
        <button
          type="button"
          className="kh-notify-settings"
          onClick={() => {
            setMuted([]);
            window.localStorage.setItem(MUTED_KEY, "[]");
          }}
        >
          
          {t("Показывать всё")}
        </button>
        <button type="button" className="kh-notify-close" onClick={onClose}>
          <X size={13} />
          
          {t("Закрыть")}
        </button>
      </div>
    </Modal>
  );
}
