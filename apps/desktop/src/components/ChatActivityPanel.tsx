import { useEffect, useState } from "react";
import {
  Brain,
  ChevronDown,
  FilePenLine,
  FileSearch,
  Globe,
  Loader2,
  ShieldAlert,
  Terminal,
  Upload,
  Wrench,
} from "lucide-react";
import type { ChatActivity, ChatEgress } from "../lib/types";
import { formatBytes } from "../lib/format";
import { t } from "../lib/i18n";

function formatDuration(value: number): string {
  if (!value) return "";
  if (value < 1000) return `${value} ${t("мс")}`;
  return `${(value / 1000).toFixed(value < 10000 ? 1 : 0)} ${t("с")}`;
}

function cleanStreaming(value: string): string {
  return (value || "")
    .split(/\r?\n/)
    .filter((line) => {
      const text = line.trim();
      return !text.startsWith("{") && !text.startsWith("[");
    })
    .join("\n")
    .trim();
}

function cleanOutput(value: string): string {
  const text = (value || "").trim();
  if (!text) return "";
  if (!text.startsWith("{") && !text.startsWith("[")) return text;
  try {
    const parsed = JSON.parse(text) as unknown;
    const take = (item: unknown): string => {
      if (typeof item === "string") return item.trim();
      if (Array.isArray(item)) {
        return item.map(take).filter(Boolean).join("\n");
      }
      if (!item || typeof item !== "object") return "";
      const row = item as Record<string, unknown>;
      for (const key of ["text", "message", "content", "output", "part", "data", "delta"]) {
        const found = take(row[key]);
        if (found) return found;
      }
      return "";
    };
    return take(parsed);
  } catch {
    return text;
  }
}

const FLAG_LABELS: Record<string, string> = {
  external: "вне проекта",
  sensitive: "секрет",
  network: "сеть",
};

function ActivityIcon({ activity }: { activity: ChatActivity }) {
  if (activity.kind === "thought") return <Brain size={13} />;
  if (activity.kind === "command") return <Terminal size={13} />;
  if (activity.kind === "file") return <FilePenLine size={13} />;
  if (activity.kind === "network") return <Globe size={13} />;
  if (activity.label.toLowerCase().includes("read")) return <FileSearch size={13} />;
  return <Wrench size={13} />;
}

function EgressBlock({ egress }: { egress: ChatEgress }) {
  const network = egress.network ?? [];
  if (!egress.files.length && !egress.attachments && !network.length) return null;
  return (
    <div className="chat-egress">
      <div className="chat-egress-head">
        <Upload size={12} />
        <span>
          {egress.files.length || egress.attachments
            ? `${egress.remote ? t("Отправлено модели") : t("Локально прочитано")}:`
            : `${t("Сеть")}:`}
          {egress.files.length
            ? ` ${egress.files.length} ${t("файлов")} · ${formatBytes(egress.file_bytes)}`
            : ""}
          {egress.attachments
            ? ` · ${egress.attachments} ${t("вложений")} · ${formatBytes(egress.attachment_bytes)}`
            : ""}
          {!egress.files.length && !egress.attachments
            ? ` ${network.length} ${t("домен(ов)")}`
            : ""}
        </span>
        <span className="chat-egress-provider">{egress.provider_name}</span>
      </div>
      {egress.files.length ? (
        <details className="chat-egress-files">
          <summary>{t("Файлы")}</summary>
          <ul>
            {egress.files.map((file) => (
              <li key={file.path}>
                <span>{file.path}</span>
                <small>{formatBytes(file.bytes)}</small>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
      {network.length ? (
        <details className="chat-egress-files">
          <summary>{t("Сеть")}</summary>
          <ul>
            {network.map((item) => (
              <li key={item.host}>
                <span>{item.host}</span>
                <small>{item.allowed ? `${item.count}×` : t("заблокировано")}</small>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}

type Props = {
  activity: ChatActivity[];
  egress?: ChatEgress;
  running?: boolean;
  elapsedSeconds?: number;
  durationMs?: number;
  streaming?: string;
};

function formatElapsed(seconds: number): string {
  if (seconds < 60) return `${seconds} ${t("с")}`;
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${String(seconds % 60).padStart(2, "0")}`;
}

export default function ChatActivityPanel({
  activity,
  egress,
  running = false,
  elapsedSeconds = 0,
  durationMs = 0,
  streaming = "",
}: Props) {
  const [open, setOpen] = useState(running);
  const streamText = cleanStreaming(streaming);

  useEffect(() => {
    setOpen(running);
  }, [running]);

  if (!activity.length) {
    if (!running)
      return egress ? (
        <div className="chat-activity is-egress">
          <EgressBlock egress={egress} />
        </div>
      ) : null;
    return (
      <div className="chat-activity is-running">
        <div className="chat-activity-head">
          <Loader2 size={14} className="chat-activity-spin" />
          <span>{t("Kova работает")}</span>
          {elapsedSeconds > 0 ? (
            <span className="chat-activity-elapsed">
              {formatElapsed(elapsedSeconds)}
            </span>
          ) : null}
          <span className="chat-activity-dots">
            <i />
            <i />
            <i />
          </span>
        </div>
        {streamText ? (
          <div className="chat-streaming-text">
            {streamText}
            <i className="chat-streaming-caret" />
          </div>
        ) : null}
      </div>
    );
  }

  const flagged = activity.filter((item) => item.flags?.length).length;
  const external = activity.filter((item) => item.flags?.includes("external")).length;

  return (
    <div className={`chat-activity${running ? " is-running" : ""}`}>
      <button
        type="button"
        className="chat-activity-head"
        onClick={() => setOpen((value) => !value)}
      >
        {running ? (
          <Loader2 size={14} className="chat-activity-spin" />
        ) : (
          <Wrench size={13} />
        )}
        <span>{running ? t("Kova работает") : t("Действия ({count})", { count: activity.length })}</span>
        {running && elapsedSeconds > 0 ? (
          <span className="chat-activity-elapsed">
            {formatElapsed(elapsedSeconds)}
          </span>
        ) : null}
        {!running && durationMs > 0 ? (
          <span className="chat-activity-elapsed">{formatDuration(durationMs)}</span>
        ) : null}
        {flagged ? (
          <span className={`chat-activity-warning${flagged ? " is-visible" : ""}`}>
            <ShieldAlert size={11} />
            {external ? t("{count} вне проекта", { count: external }) : t("{count} требует внимания", { count: flagged })}
          </span>
        ) : null}
        {running ? (
          <span className="chat-activity-dots">
            <i />
            <i />
            <i />
          </span>
        ) : null}
        <ChevronDown
          size={14}
          className={`chat-activity-chevron${open ? " is-open" : ""}`}
        />
      </button>
      {egress ? <EgressBlock egress={egress} /> : null}
      {open ? (
        <div className="chat-activity-list">
          {activity.map((item) => {
            const output = cleanOutput(item.output || "");
            return (
              <details className={`chat-activity-row is-${item.status}`} key={item.id}>
                <summary>
                  <span className="chat-activity-icon">
                    <ActivityIcon activity={item} />
                  </span>
                  <span className="chat-activity-copy">
                    <b>
                      {item.label}
                      {item.flags?.map((flag) => (
                        <span className={`chat-activity-flag is-${flag}`} key={flag}>
                          {t(FLAG_LABELS[flag] || flag)}
                        </span>
                      ))}
                    </b>
                    {item.detail ? <small>{item.detail}</small> : null}
                  </span>
                  {item.duration_ms ? (
                    <span className="chat-activity-time">
                      {formatDuration(item.duration_ms)}
                    </span>
                  ) : null}
                  {output ? <ChevronDown size={12} /> : <span />}
                </summary>
                {output ? <pre>{output}</pre> : null}
              </details>
            );
          })}
        </div>
      ) : null}
      {running && streamText ? (
        <div className="chat-streaming-text">
          {streamText}
          <i className="chat-streaming-caret" />
        </div>
      ) : null}
    </div>
  );
}
