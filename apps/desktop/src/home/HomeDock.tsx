import { useMemo, useState } from "react";
import { ActionIcon, Button, Tooltip } from "@mantine/core";
import {
  ArrowUp,
  Box as BoxIcon,
  ClipboardList,
  History,
  House,
  MessageSquare,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Star,
  Trash2,
} from "lucide-react";
import { ASSET_TYPE_LABELS, ENGINE_LABELS, TASK_STATUS_LABELS, TASK_TYPE_LABELS } from "../lib/labels";
import { useConfirm } from "../components/ConfirmProvider";
import { deleteChat } from "../lib/coreClient";
import { t, tp } from "../lib/i18n";
import type {
  AssetPassport,
  ChatSummary,
  ProjectResponse,
  Section,
  Task,
} from "../lib/types";
import { uiLocale } from "../lib/format";

function shortDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const now = new Date();
  const sameDay =
    date.getDate() === now.getDate() &&
    date.getMonth() === now.getMonth() &&
    date.getFullYear() === now.getFullYear();
  if (sameDay) {
    return date.toLocaleTimeString(uiLocale(), { hour: "2-digit", minute: "2-digit" });
  }
  return date.toLocaleDateString(uiLocale(), { day: "numeric", month: "short" });
}

function previewText(value: string, limit = 120): string {
  if (!value) return "";
  const text = value
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/!\[[^\]]*\]\([^)]+\)/g, " ")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/[#>*_~]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return text.length > limit ? `${text.slice(0, limit).trim()}…` : text;
}

function SectionHead({
  label,
  count,
  action,
  onAction,
}: {
  label: string;
  count?: number;
  action?: string;
  onAction?: () => void;
}) {
  return (
    <div className="kh-dock-section-head">
      <span>
        {label}
        {typeof count === "number" ? <i>{count}</i> : null}
      </span>
      {action && onAction ? (
        <button type="button" onClick={onAction}>
          {action}
        </button>
      ) : null}
    </div>
  );
}

type PulseProps = {
  project: ProjectResponse;
  tasks: Task[];
  assets: AssetPassport[];
  chats: ChatSummary[];
  onNewChat: () => void;
  onOpenChat: (id: string) => void;
  onOpenTask: (id: string) => void;
  onOpenTasks: () => void;
  onOpenSection: (section: Section) => void;
  onRefresh: () => void | Promise<unknown>;
};

export function ProjectPulse({
  project,
  tasks,
  assets,
  chats,
  onNewChat,
  onOpenChat,
  onOpenTask,
  onOpenTasks,
  onOpenSection,
  onRefresh,
}: PulseProps) {
  const [refreshing, setRefreshing] = useState(false);
  const activeTasks = tasks.filter((task) => ["working", "checking"].includes(task.status));
  const reviewTasks = tasks.filter((task) => task.status === "review");
  const blockedTasks = tasks.filter((task) => task.status === "blocked");
  const recentAssets = useMemo(
    () =>
      [...assets]
        .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
        .slice(0, 3),
    [assets],
  );
  const recentTasks = useMemo(
    () =>
      [...tasks]
        .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
        .slice(0, 3),
    [tasks],
  );
  const recentChats = chats.slice(0, 3);
  const lastChat = chats[0];
  const queue = [...reviewTasks, ...blockedTasks].slice(0, 3);

  return (
    <div className="kh-dock-panel">
      <header className="kh-dock-head">
        <div>
          <span className="kh-dock-eyebrow">{t("ПРОЕКТ")}</span>
          <h2>{t("Пульс")}</h2>
        </div>
        <Tooltip label={refreshing ? t("Обновляю…") : t("Обновить")}>
          <ActionIcon
            variant="subtle"
            color="kova"
            size="sm"
            disabled={refreshing}
            onClick={async () => {
              if (refreshing) return;
              setRefreshing(true);
              try {
                await onRefresh();
              } finally {
                setRefreshing(false);
              }
            }}
            aria-label={t("Обновить проект")}
          >
            <RefreshCw size={14} className={refreshing ? "kh-spin" : ""} />
          </ActionIcon>
        </Tooltip>
      </header>

      <div className="kh-dock-scroll">
        <section className="kh-dock-card kh-dock-cta">
          <span className="kh-dock-cta-mark">
            <Sparkles size={15} />
          </span>
          <div className="kh-dock-cta-copy">
            <b>{lastChat ? t("Продолжить с Kova") : t("Kova на связи")}</b>
            <p>
              {lastChat
                ? previewText(lastChat.last_message) || t("Продолжи прошлый разговор или начни новый.")
                : t("Контекст проекта уже подключён. Спроси о задаче, ассете или следующем шаге.")}
            </p>
          </div>
          <div className="kh-dock-cta-actions">
            <Button
              color="kova"
              size="xs"
              leftSection={lastChat ? <ArrowUp size={14} className="kh-rotate-45" /> : <Sparkles size={14} />}
              onClick={lastChat ? () => onOpenChat(lastChat.id) : onNewChat}
            >
              {lastChat ? t("Продолжить") : t("Начать чат")}
            </Button>
            {lastChat ? (
              <Tooltip label={t("Новый чат (последний: {title})", { title: lastChat.title })}>
                <ActionIcon
                  variant="default"
                  color="gray"
                  size="md"
                  onClick={onNewChat}
                  aria-label={t("Новый чат")}
                >
                  <Plus size={14} />
                </ActionIcon>
              </Tooltip>
            ) : null}
          </div>
        </section>

        <div className="kh-dock-stats">
          <button type="button" onClick={() => onOpenSection("Задачи")}>
            <b>{activeTasks.length}</b>
            <span>{t("в работе")}</span>
          </button>
          <button type="button" onClick={() => onOpenSection("Review")}>
            <b>{reviewTasks.length}</b>
            <span>{t("на ревью")}</span>
          </button>
          <button type="button" onClick={() => onOpenSection("Ассеты")}>
            <b>{assets.length}</b>
            <span>{tp(assets.length, ["ассет", "ассета", "ассетов"], "asset", "assets")}</span>
          </button>
        </div>

        <section className="kh-dock-section">
          <SectionHead
            label={t("Задачи")}
            count={tasks.length}
            action={t("все")}
            onAction={onOpenTasks}
          />
          {recentTasks.length === 0 ? (
            <div className="kh-dock-empty">{t("Задач пока нет")}</div>
          ) : (
            recentTasks.map((task) => (
              <button
                type="button"
                className="kh-dock-row"
                key={task.id}
                onClick={() => onOpenTask(task.id)}
              >
                <span className={`kh-dock-dot is-${task.status}`} />
                <span className="kh-dock-row-copy">
                  <b>{task.title}</b>
                  <small>
                    {TASK_STATUS_LABELS[task.status]} · {TASK_TYPE_LABELS[task.type]}
                  </small>
                </span>
                <ArrowUp size={12} className="kh-rotate-45" />
              </button>
            ))
          )}
        </section>

        <section className="kh-dock-section">
          <SectionHead
            label={t("Ждут решения")}
            count={queue.length}
            action="Review"
            onAction={() => onOpenSection("Review")}
          />
          {queue.length === 0 ? (
            <div className="kh-dock-empty">{t("Очередь пуста — всё принято")}</div>
          ) : (
            queue.map((task) => (
              <button
                type="button"
                className="kh-dock-row"
                key={task.id}
                onClick={() => onOpenTask(task.id)}
              >
                <span className={`kh-dock-dot is-${task.status}`} />
                <span className="kh-dock-row-copy">
                  <b>{task.title}</b>
                  <small>
                    {TASK_STATUS_LABELS[task.status]}
                    {task.next_step ? ` · ${task.next_step}` : ""}
                  </small>
                </span>
                <Star size={12} />
              </button>
            ))
          )}
        </section>

        <section className="kh-dock-section">
          <SectionHead
            label={t("Ассеты")}
            count={assets.length}
            action={t("все")}
            onAction={() => onOpenSection("Ассеты")}
          />
          {recentAssets.length === 0 ? (
            <div className="kh-dock-empty">{t("Ассетов пока нет")}</div>
          ) : (
            recentAssets.map((asset) => (
              <button
                type="button"
                className="kh-dock-row"
                key={asset.id}
                onClick={() => onOpenSection("Ассеты")}
              >
                <span className="kh-dock-asset">
                  <BoxIcon size={13} />
                </span>
                <span className="kh-dock-row-copy">
                  <b>{asset.name}</b>
                  <small>
                    {ASSET_TYPE_LABELS[asset.type] ?? asset.type} · {ENGINE_LABELS[asset.engine]}
                  </small>
                </span>
              </button>
            ))
          )}
        </section>

        <section className="kh-dock-section">
          <SectionHead
            label={t("Сессии")}
            count={chats.length}
            action={t("история")}
            onAction={() => onOpenSection("Чат")}
          />
          {recentChats.length === 0 ? (
            <div className="kh-dock-empty">{t("Чатов пока нет")}</div>
          ) : (
            recentChats.map((chat) => (
              <button
                type="button"
                className="kh-dock-row"
                key={chat.id}
                onClick={() => onOpenChat(chat.id)}
              >
                <span className="kh-dock-session-icon">
                  <MessageSquare size={12} />
                </span>
                <span className="kh-dock-row-copy">
                  <b>{chat.title}</b>
                  <small>{previewText(chat.last_message) || t("Пустой чат")}</small>
                </span>
                {chat.status === "running" ? <i className="kh-dock-live" /> : null}
              </button>
            ))
          )}
        </section>

        <div className="kh-dock-foot">
          <span>
            {project.project.name} · {ENGINE_LABELS[project.project.engine]}
          </span>
          <span>{tasks.length} {t("задач")}</span>
        </div>
      </div>
    </div>
  );
}

type SessionsProps = {
  project: ProjectResponse;
  chats: ChatSummary[];
  activeChatId: string;
  onNewChat: () => void;
  onOpenChat: (id: string) => void;
  onDeleted: (id: string) => void;
  onOpenHistory: () => void;
  onHome: () => void;
};

export function ChatSessions({
  project,
  chats,
  activeChatId,
  onNewChat,
  onOpenChat,
  onDeleted,
  onOpenHistory,
  onHome,
}: SessionsProps) {
  const confirm = useConfirm();
  const [query, setQuery] = useState("");
  const [deleting, setDeleting] = useState("");
  const [error, setError] = useState("");
  const filtered = useMemo(() => {
    const value = query.trim().toLowerCase();
    if (!value) return chats;
    return chats.filter((chat) =>
      `${chat.title} ${chat.last_message}`.toLowerCase().includes(value),
    );
  }, [chats, query]);

  const remove = async (chat: ChatSummary) => {
    const allowed = await confirm({
      title: t("Удалить чат «{title}»?", { title: chat.title }),
      message: t("История сообщений удалится. Задача и ассеты останутся в проекте."),
      confirmLabel: t("Удалить"),
      danger: true,
    });
    if (!allowed) return;
    setDeleting(chat.id);
    setError("");
    try {
      await deleteChat(chat.id);
      onDeleted(chat.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось удалить чат"));
    } finally {
      setDeleting("");
    }
  };

  return (
    <div className="kh-dock-panel">
      <header className="kh-dock-head">
        <div>
          <span className="kh-dock-eyebrow">KOVA</span>
          <h2>{t("Сессии")}</h2>
        </div>
        <div className="kh-dock-head-actions">
          <Tooltip label={t("На главную")}>
            <ActionIcon
              variant="subtle"
              color="gray"
              size="sm"
              onClick={onHome}
              aria-label={t("На главную")}
            >
              <House size={14} />
            </ActionIcon>
          </Tooltip>
          <Tooltip label={t("Все чаты")}>
            <ActionIcon
              variant="subtle"
              color="gray"
              size="sm"
              onClick={onOpenHistory}
              aria-label={t("Все чаты")}
            >
              <History size={14} />
            </ActionIcon>
          </Tooltip>
          <Tooltip label={t("Новый чат")}>
            <ActionIcon
              variant="subtle"
              color="kova"
              size="sm"
              onClick={onNewChat}
              aria-label={t("Новый чат")}
            >
              <Plus size={15} />
            </ActionIcon>
          </Tooltip>
        </div>
      </header>

      <div className="kh-dock-tools">
        <label className="kh-dock-search">
          <Search size={13} />
          <input
            value={query}
            onChange={(event) => setQuery(event.currentTarget.value)}
            placeholder={t("Поиск по чатам…")}
          />
        </label>
      </div>

      {error ? (
        <div className="kh-session-error">
          <span>{error}</span>
          <button type="button" onClick={() => setError("")}>
            ×
          </button>
        </div>
      ) : null}

      <div className="kh-session-list">
        {filtered.length === 0 ? (
          <div className="kh-dock-empty is-center">
            <History size={18} />
            <span>{chats.length === 0 ? t("Пока нет чатов") : t("Ничего не найдено")}</span>
          </div>
        ) : (
          filtered.map((chat) => (
            <div
              key={chat.id}
              className={`kh-session-item${chat.id === activeChatId ? " is-active" : ""}`}
            >
              <button
                type="button"
                className="kh-session-open"
                onClick={() => onOpenChat(chat.id)}
              >
                <span className="kh-session-item-icon">
                  {chat.scope === "task" ? (
                    <ClipboardList size={13} />
                  ) : (
                    <MessageSquare size={13} />
                  )}
                </span>
                <span className="kh-session-item-copy">
                  <b>{chat.title}</b>
                  <small>{previewText(chat.last_message) || t("Пустой чат")}</small>
                </span>
                <span className="kh-session-item-meta">
                  {chat.status === "running" ? <i className="kh-dock-live" /> : null}
                  <small>{shortDate(chat.updated_at)}</small>
                </span>
              </button>
              <button
                type="button"
                className="kh-session-delete"
                title={t("Удалить чат")}
                aria-label={t("Удалить чат «{title}»", { title: chat.title })}
                disabled={deleting === chat.id}
                onClick={() => void remove(chat)}
              >
                <Trash2 size={13} />
              </button>
            </div>
          ))
        )}
      </div>

      <div className="kh-dock-context">
        <div>
          <span>{t("Контекст")}</span>
          <b>{project.project.name}</b>
        </div>
      </div>
    </div>
  );
}
