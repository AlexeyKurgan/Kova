import { useEffect } from "react";
import { FileText, Image as ImageIcon, Video, X } from "lucide-react";
import { formatBytes } from "../lib/format";
import { t } from "../lib/i18n";

export type PreviewAttachment = {
  name: string;
  mime: string;
  size: number;
  kind?: string;
  text?: string;
  lines?: number;
  truncated?: boolean;
  dataUrl?: string;
  url?: string;
};

type Props = {
  attachment: PreviewAttachment | null;
  onClose: () => void;
};

export default function AttachmentPreviewModal({ attachment, onClose }: Props) {
  useEffect(() => {
    if (!attachment) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [attachment, onClose]);

  if (!attachment) return null;

  return (
    <div className="kh-attachment-modal-backdrop" onClick={onClose}>
      <div
        className="kh-attachment-modal"
        onClick={(event) => event.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={attachment.name}
      >
        <header className="kh-attachment-modal-head">
          <div>
            <b>{attachment.name}</b>
            <span>
              {attachment.kind === "image" ? (
                <ImageIcon size={12} />
              ) : attachment.kind === "video" ? (
                <Video size={12} />
              ) : (
                <FileText size={12} />
              )}
              {attachment.mime || t("файл")} · {formatBytes(attachment.size)}
              {attachment.lines ? ` · ${attachment.lines} ${t("строк")}` : ""}
            </span>
          </div>
          <div className="kh-attachment-modal-actions">
            {attachment.url ? (
              <a href={attachment.url} target="_blank" rel="noreferrer" download={attachment.name}>
                
                {t("Скачать")}
              </a>
            ) : null}
            <button type="button" onClick={onClose} aria-label={t("Закрыть")}>
              <X size={15} />
            </button>
          </div>
        </header>

        {attachment.kind === "image" && (attachment.dataUrl || attachment.url) ? (
          <img
            className="kh-attachment-preview-image"
            src={attachment.dataUrl || attachment.url}
            alt={attachment.name}
          />
        ) : attachment.kind === "video" && (attachment.dataUrl || attachment.url) ? (
          <video
            className="kh-attachment-preview-video"
            src={attachment.dataUrl || attachment.url}
            controls
          />
        ) : attachment.text ? (
          <>
            <pre className="kh-attachment-preview-text">{attachment.text}</pre>
            {attachment.truncated ? (
              <p className="kh-attachment-preview-note">
                
                {t("Показано начало файла. После отправки Kova сохранит его целиком.")}
              </p>
            ) : null}
          </>
        ) : (
          <div className="kh-attachment-empty">
            <FileText size={36} strokeWidth={1.2} />
            <b>{t("Предпросмотр недоступен")}</b>
            <span>{t("Этот формат можно передать агенту, но нельзя показать как текст.")}</span>
            {attachment.url ? (
              <a href={attachment.url} target="_blank" rel="noreferrer">
                
                {t("Открыть файл")}
              </a>
            ) : null}
          </div>
        )}
      </div>
    </div>
  );
}
