import { useEffect, useRef, useState } from "react";
import { Modal } from "@mantine/core";
import { VolumeX } from "lucide-react";
import { getLanguage, t } from "../lib/i18n";
import type { DocsVideo } from "./docsVideos";

type Lang = "ru" | "en" | "uk";

type Props = {
  opened: boolean;
  video: DocsVideo | null;
  title: string;
  onClose: () => void;
};

const LANGS: Lang[] = ["ru", "en", "uk"];
const LABELS: Record<Lang, string> = { ru: "RU", en: "EN", uk: "UK" };

export default function DocsVideoPlayer({ opened, video, title, onClose }: Props) {
  const [lang, setLang] = useState<Lang>(() => {
    const current = getLanguage();
    return current === "en" ? "en" : current === "uk" ? "uk" : "ru";
  });
  const ref = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (!opened) return;
    const sync = () => {
      const element = ref.current;
      if (!element) return;
      for (let index = 0; index < element.textTracks.length; index += 1) {
        const track = element.textTracks[index];
        track.mode = track.language === lang ? "showing" : "disabled";
      }
    };
    sync();
    const timer = window.setTimeout(sync, 180);
    return () => window.clearTimeout(timer);
  }, [lang, opened, video?.url]);

  if (!video) return null;

  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title={`${t("Видео")}: ${title}`}
      centered
      size={980}
      classNames={{
        content: "kh-modal kh-docs-video-modal",
        header: "kh-modal-head",
        title: "kh-modal-title",
      }}
    >
      <div className="kh-docs-video-player">
        <div className="kh-docs-video-bar">
          <span>
            <VolumeX size={13} />
            {t("Без звука")}
          </span>
          <div>
            <small>{t("Субтитры")}</small>
            {LANGS.map((item) => (
              <button
                type="button"
                key={item}
                className={lang === item ? "is-active" : ""}
                onClick={() => setLang(item)}
              >
                {LABELS[item]}
              </button>
            ))}
          </div>
        </div>
        <video
          ref={ref}
          key={video.url}
          src={video.url}
          controls
          autoPlay
          muted
          playsInline
          preload="metadata"
          poster={video.poster}
          onLoadedMetadata={() => {
            const element = ref.current;
            if (!element) return;
            for (let index = 0; index < element.textTracks.length; index += 1) {
              const track = element.textTracks[index];
              track.mode = track.language === lang ? "showing" : "disabled";
            }
          }}
        >
          {LANGS.map((item) => (
            <track
              key={item}
              kind="subtitles"
              src={video.captions[item]}
              srcLang={item}
              label={LABELS[item]}
              default={item === lang}
            />
          ))}
        </video>
        <p className="kh-docs-video-hint">
          {t("Запись без озвучки. Переключай субтитры RU / EN / UK в верхней панели.")}
        </p>
      </div>
    </Modal>
  );
}
