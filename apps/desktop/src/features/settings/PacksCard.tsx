import { useEffect, useMemo, useState } from "react";
import { BookOpen, Boxes, TriangleAlert } from "lucide-react";
import { Modal } from "@mantine/core";
import {
  getPack,
  listPacks,
  setPackEnabled,
} from "../../lib/coreClient";
import { renderMarkdown } from "../../lib/markdown";
import type { PackInfo } from "../../lib/types";
import { t } from "../../lib/i18n";

export default function PacksCard() {
  const [packs, setPacks] = useState<PackInfo[]>([]);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [preview, setPreview] = useState<PackInfo | null>(null);
  const [previewBusy, setPreviewBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    listPacks()
      .then((rows) => {
        if (alive) setPacks(rows);
      })
      .catch((err) => {
        if (alive) {
          setError(err instanceof Error ? err.message : t("Не удалось загрузить паки"));
        }
      });
    return () => {
      alive = false;
    };
  }, []);

  const grouped = useMemo(() => {
    return [...packs].sort((left, right) => {
      if (left.enabled !== right.enabled) return left.enabled ? -1 : 1;
      if (left.beta !== right.beta) return left.beta ? 1 : -1;
      return left.name.localeCompare(right.name);
    });
  }, [packs]);

  const toggle = async (pack: PackInfo) => {
    setBusy(pack.id);
    setError("");
    try {
      const next = await setPackEnabled(pack.id, !pack.enabled);
      setPacks((current) =>
        current.map((item) => (item.id === next.id ? { ...item, enabled: next.enabled } : item)),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось изменить пак"));
    } finally {
      setBusy("");
    }
  };

  const openPreview = async (pack: PackInfo) => {
    setPreviewBusy(true);
    setError("");
    try {
      const detail = await getPack(pack.id);
      setPreview(detail);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось открыть пак"));
    } finally {
      setPreviewBusy(false);
    }
  };

  return (
    <article className="settings-card is-wide packs-card">
      <div className="settings-card-head">
        <span className="settings-icon">
          <Boxes size={16} />
        </span>
        <div>
          <b>{t("Контент-паки")}</b>
          <small>
            {t(
              "Скиллы, шаблоны задач и чеклисты. Пак не меняет стек проекта и его можно выключить.",
            )}
          </small>
        </div>
      </div>

      {error ? <div className="settings-note quality-gate-error">{error}</div> : null}

      <div className="packs-grid">
        {grouped.map((pack) => (
          <div
            className={`pack-card${pack.enabled ? " is-enabled" : ""}${
              pack.beta ? " is-beta" : ""
            }`}
            key={pack.id}
          >
            <div className="pack-card-head">
              <b>{pack.name}</b>
              {pack.beta ? <span className="pack-beta">{t("БЕТА")}</span> : null}
              <label className="style-toggle">
                <input
                  type="checkbox"
                  checked={pack.enabled}
                  disabled={busy === pack.id}
                  onChange={() => void toggle(pack)}
                />
                {pack.enabled ? t("Включён") : t("Выключен")}
              </label>
            </div>
            <p>{pack.description}</p>
            <div className="pack-meta">
              {pack.engines.map((engine) => (
                <span key={engine}>{engine}</span>
              ))}
              <span>v{pack.version}</span>
            </div>
            {pack.beta ? (
              <small className="pack-beta-note">
                <TriangleAlert size={12} />
                {t("Бета: мост может работать некорректно. Проверяй изменения в редакторе.")}
              </small>
            ) : null}
            <button
              type="button"
              className="btn btn-secondary"
              disabled={previewBusy}
              onClick={() => void openPreview(pack)}
            >
              <BookOpen size={13} />
              {t("Открыть описание")}
            </button>
          </div>
        ))}
      </div>

      <Modal
        opened={Boolean(preview)}
        onClose={() => setPreview(null)}
        title={preview?.name ?? ""}
        centered
        size="xl"
        classNames={{ content: "kh-modal", header: "kh-modal-head", title: "kh-modal-title" }}
      >
        {preview?.readme ? (
          <div
            className="kh-markdown pack-readme"
            dangerouslySetInnerHTML={{ __html: renderMarkdown(preview.readme) }}
          />
        ) : (
          <small>{t("Описание пока пустое.")}</small>
        )}
      </Modal>
    </article>
  );
}
