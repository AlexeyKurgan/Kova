import { useMemo, useState } from "react";
import { Modal, Button } from "@mantine/core";
import {
  ClipboardList,
  MessageSquare,
  Plus,
  Search,
} from "lucide-react";
import { formatDate } from "../lib/format";
import type { ChatSummary } from "../lib/types";
import { t } from "../lib/i18n";

type Props = {
  opened: boolean;
  onClose: () => void;
  chats: ChatSummary[];
  activeChatId: string;
  onOpenChat: (id: string) => void;
  onNewChat: () => void;
};

export default function ChatHistoryModal({
  opened,
  onClose,
  chats,
  activeChatId,
  onOpenChat,
  onNewChat,
}: Props) {
  const [query, setQuery] = useState("");

  const visible = useMemo(() => {
    const value = query.trim().toLowerCase();
    if (!value) return chats;
    return chats.filter((chat) =>
      `${chat.title} ${chat.last_message}`.toLowerCase().includes(value),
    );
  }, [chats, query]);

  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title={t("Все чаты")}
      centered
      size="lg"
      classNames={{
        content: "kh-modal",
        header: "kh-modal-head",
        title: "kh-modal-title",
      }}
    >
      <div className="kh-chat-history">
        <div className="kh-chat-history-tools">
          <label className="kh-dock-search">
            <Search size={13} />
            <input
              value={query}
              onChange={(event) => setQuery(event.currentTarget.value)}
              placeholder={t("Поиск по чатам…")}
            />
          </label>
          <Button
            color="kova"
            size="xs"
            leftSection={<Plus size={13} />}
            onClick={() => {
              onNewChat();
              onClose();
            }}
          >
            
            {t("Новый чат")}
          </Button>
        </div>

        <div className="kh-chat-history-list">
          {visible.length === 0 ? (
            <div className="kh-chat-history-empty">
              <MessageSquare size={22} />
              <span>{chats.length ? t("Ничего не найдено") : t("Чатов пока нет")}</span>
            </div>
          ) : (
            visible.map((chat) => (
              <button
                type="button"
                key={chat.id}
                className={`kh-chat-history-row${
                  chat.id === activeChatId ? " is-active" : ""
                }`}
                onClick={() => {
                  onOpenChat(chat.id);
                  onClose();
                }}
              >
                <span className="kh-chat-history-icon">
                  {chat.scope === "task" ? (
                    <ClipboardList size={14} />
                  ) : (
                    <MessageSquare size={14} />
                  )}
                </span>
                <span className="kh-chat-history-copy">
                  <b>{chat.title}</b>
                  <small>{chat.last_message || t("Пустой чат")}</small>
                </span>
                <small>{formatDate(chat.updated_at)}</small>
              </button>
            ))
          )}
        </div>
      </div>
    </Modal>
  );
}
