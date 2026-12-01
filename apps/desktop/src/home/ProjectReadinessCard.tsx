import { useState } from "react";
import { Button, Modal } from "@mantine/core";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  Copy,
  ExternalLink,
  PackageCheck,
  RefreshCw,
  Terminal,
  XCircle,
} from "lucide-react";
import { t } from "../lib/i18n";
import type { ProjectReadiness, ReadinessTool } from "../lib/types";

type Props = {
  readiness: ProjectReadiness | null;
  loading?: boolean;
  onRefresh: () => void;
  onOpenDocs: () => void;
};

function openExternal(url: string) {
  void (async () => {
    try {
      const { open } = await import("@tauri-apps/plugin-shell");
      await open(url);
    } catch {
      window.open(url, "_blank");
    }
  })();
}

function statusLabel(status: string): string {
  if (status === "blocked") return t("Не хватает инструментов");
  if (status === "setup") return t("Нужны зависимости");
  return t("Готов");
}

function ToolRow({ tool }: { tool: ReadinessTool }) {
  return (
    <div className={`kh-readiness-tool${tool.installed ? " is-ok" : tool.required ? " is-bad" : " is-warn"}`}>
      <span className="kh-readiness-tool-icon">
        {tool.installed ? <CheckCircle2 size={15} /> : tool.required ? <XCircle size={15} /> : <AlertTriangle size={15} />}
      </span>
      <div className="kh-readiness-tool-main">
        <b>
          {tool.name}
          {!tool.required ? <small>{t("рекомендуется")}</small> : null}
        </b>
        <span>
          {tool.installed
            ? [tool.version, tool.path].filter(Boolean).join(" · ")
            : tool.install_hint || tool.purpose}
        </span>
      </div>
      {!tool.installed && tool.url ? (
        <button type="button" className="kh-readiness-link" onClick={() => openExternal(tool.url)}>
          {t("Установить")}
          <ExternalLink size={12} />
        </button>
      ) : null}
    </div>
  );
}

export default function ProjectReadinessCard({ readiness, loading, onRefresh, onOpenDocs }: Props) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState("");

  if (!readiness) return null;

  const copy = async (command: string) => {
    try {
      await navigator.clipboard.writeText(command);
      setCopied(command);
      window.setTimeout(() => setCopied(""), 1600);
    } catch {
      setCopied("");
    }
  };

  const required = readiness.tools.filter((tool) => tool.required);
  const readyCount = required.filter((tool) => tool.installed).length;

  return (
    <>
      <button
        type="button"
        className={`kh-readiness-card is-${readiness.status}`}
        onClick={() => setOpen(true)}
      >
        <span className="kh-readiness-dot" />
        <span className="kh-readiness-card-main">
          <b>{readiness.stack.label}</b>
          <small>{readiness.summary}</small>
        </span>
        <span className="kh-readiness-card-meta">
          {readiness.status === "blocked"
            ? t("{done}/{total} инструментов", { done: String(readyCount), total: String(required.length) })
            : readiness.status === "setup"
              ? t("Зависимости не установлены")
              : t("Проект готов")}
        </span>
        <ChevronRight size={15} />
      </button>

      <Modal
        opened={open}
        onClose={() => setOpen(false)}
        title={t("Готовность проекта")}
        centered
        size={620}
        classNames={{ content: "kh-modal", header: "kh-modal-head", title: "kh-modal-title" }}
      >
        <div className="kh-readiness-modal">
          <div className={`kh-readiness-hero is-${readiness.status}`}>
            <span>
              {readiness.status === "ready" ? <PackageCheck size={20} /> : <AlertTriangle size={20} />}
            </span>
            <div>
              <b>{statusLabel(readiness.status)}</b>
              <small>{readiness.summary}</small>
            </div>
            <Button
              variant="default"
              size="xs"
              leftSection={<RefreshCw size={13} className={loading ? "is-spinning" : ""} />}
              onClick={onRefresh}
              loading={loading}
            >
              {t("Проверить")}
            </Button>
          </div>

          <div className="kh-readiness-note">
            <CheckCircle2 size={15} />
            <span>{readiness.kova_note}</span>
          </div>

          <div className="kh-readiness-stack">
            <div>
              <span>{t("Проект")}</span>
              <b>{readiness.stack.label}</b>
            </div>
            <div>
              <span>{t("Язык")}</span>
              <b>{readiness.stack.language || t("не определён")}</b>
            </div>
            <div>
              <span>{t("Маркеры")}</span>
              <b>{readiness.stack.markers.join(", ") || t("пустая папка")}</b>
            </div>
            <div>
              <span>{t("Зависимости")}</span>
              <b>
                {readiness.dependencies.installed === null
                  ? t("не требуются")
                  : readiness.dependencies.installed
                    ? t("установлены")
                    : t("не установлены")}
              </b>
            </div>
          </div>

          <div className="kh-readiness-section">
            <h3>{t("Инструменты")}</h3>
            <div className="kh-readiness-tools">
              {readiness.tools.map((tool) => (
                <ToolRow key={tool.id} tool={tool} />
              ))}
              {readiness.tools.length === 0 ? (
                <small className="kh-readiness-empty">
                  {t("Для этого проекта внешние инструменты не нужны.")}
                </small>
              ) : null}
            </div>
          </div>

          {readiness.commands.length ? (
            <div className="kh-readiness-section">
              <h3>{t("Команды")}</h3>
              <div className="kh-readiness-commands">
                {readiness.commands.map((item) => (
                  <div className="kh-readiness-command" key={item.id}>
                    <span className={`kh-readiness-command-kind is-${item.kind}`}>
                      {item.kind === "setup" ? t("настройка") : item.kind === "open" ? t("открыть") : t("запуск")}
                    </span>
                    <div>
                      <b>{item.label}</b>
                      <code>{item.command}</code>
                    </div>
                    <button
                      type="button"
                      className="kh-readiness-copy"
                      onClick={() => void copy(item.command)}
                      title={t("Скопировать команду")}
                    >
                      {copied === item.command ? <CheckCircle2 size={14} /> : <Copy size={14} />}
                    </button>
                  </div>
                ))}
              </div>
              <small className="kh-readiness-hint">
                {t("Kova не запускает эти команды сама. Скопируй их в терминал или попроси CLI-агента.")}
              </small>
            </div>
          ) : null}

          {readiness.warnings.length ? (
            <div className="kh-readiness-section">
              <h3>{t("Что учесть")}</h3>
              <ul className="kh-readiness-warnings">
                {readiness.warnings.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
          ) : null}

          <div className="kh-readiness-foot">
            <button type="button" onClick={onOpenDocs}>
              <Terminal size={13} />
              {t("Открыть документацию")}
            </button>
            {readiness.docs.map((doc) => (
              <button type="button" key={doc.url} onClick={() => openExternal(doc.url)}>
                {doc.title}
                <ExternalLink size={12} />
              </button>
            ))}
          </div>
        </div>
      </Modal>
    </>
  );
}
