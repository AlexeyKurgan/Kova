import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { Button } from "@mantine/core";
import {
  ChevronRight,
  Clipboard,
  ExternalLink,
  File as FileIcon,
  FileText,
  Folder,
  FolderOpen,
  Image as ImageIcon,
  Loader2,
  RefreshCw,
  Search,
} from "lucide-react";
import {
  acknowledgeChanges,
  getExternalChanges,
  listProjectFiles,
  projectFileUrl,
  readProjectFile,
} from "../lib/coreClient";
import { formatDate } from "../lib/format";
import { renderMarkdown } from "../lib/markdown";
import { extensionOf, highlightLine } from "../lib/syntax";
import type {
  ExternalChanges,
  ProjectFileContent,
  ProjectFileEntry,
  ProjectFileTree,
  ProjectResponse,
} from "../lib/types";
import { t } from "../lib/i18n";

const AssetViewer3D = lazy(() => import("../features/assets/AssetViewer3D"));

type Props = {
  project: ProjectResponse;
  initialPath?: string;
};

const IMAGE_EXTENSIONS = new Set(["png", "jpg", "jpeg", "gif", "webp", "bmp", "svg", "ico"]);
const MODEL_EXTENSIONS = new Set(["glb", "gltf"]);
const VIDEO_EXTENSIONS = new Set(["mp4", "webm", "mov", "mkv"]);
const AUDIO_EXTENSIONS = new Set(["mp3", "wav", "ogg", "flac", "m4a"]);

function dirname(path: string): string {
  const index = path.lastIndexOf("/");
  return index < 0 ? "" : path.slice(0, index);
}

function basename(path: string): string {
  const index = path.lastIndexOf("/");
  return index < 0 ? path : path.slice(index + 1);
}

function formatBytes(value: number): string {
  if (value < 1024) return `${value} ${t("Б")}`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(0)} ${t("КБ")}`;
  return `${(value / 1024 / 1024).toFixed(1)} ${t("МБ")}`;
}

function joinPath(root: string, relative: string): string {
  const cleanRoot = root.replace(/[\\/]+$/, "");
  const cleanRelative = relative.replace(/^[\\/]+/, "");
  if (!cleanRelative) return cleanRoot;
  return `${cleanRoot}\\${cleanRelative.replace(/\//g, "\\")}`;
}

export default function FilesScreen({ project, initialPath = "" }: Props) {
  const [dir, setDir] = useState(() => dirname(initialPath));
  const [selected, setSelected] = useState(initialPath);
  const [tree, setTree] = useState<ProjectFileTree | null>(null);
  const [content, setContent] = useState<ProjectFileContent | null>(null);
  const [loading, setLoading] = useState(false);
  const [fileLoading, setFileLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [query, setQuery] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  const [external, setExternal] = useState<ExternalChanges | null>(null);
  const [ackBusy, setAckBusy] = useState(false);

  useEffect(() => {
    if (!initialPath) return;
    setDir(dirname(initialPath));
    setSelected(initialPath);
  }, [initialPath]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(""), 4000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    let alive = true;
    const load = () => {
      void getExternalChanges()
        .then((next) => {
          if (alive) setExternal(next);
        })
        .catch(() => {
          if (alive) setExternal(null);
        });
    };
    load();
    const timer = window.setInterval(load, 30_000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [refreshKey]);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError("");
    void listProjectFiles(dir)
      .then((next) => {
        if (!alive) return;
        setTree(next);
      })
      .catch((err) => {
        if (!alive) return;
        setError(err instanceof Error ? t(err.message) : t("Не удалось открыть папку"));
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [dir, refreshKey]);

  useEffect(() => {
    if (!selected) {
      setContent(null);
      return;
    }
    let alive = true;
    setFileLoading(true);
    setError("");
    void readProjectFile(selected)
      .then((next) => {
        if (alive) setContent(next);
      })
      .catch((err) => {
        if (!alive) return;
        setContent(null);
        setError(err instanceof Error ? t(err.message) : t("Не удалось прочитать файл"));
      })
      .finally(() => {
        if (alive) setFileLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [selected, refreshKey]);

  const filtered = useMemo(() => {
    const value = query.trim().toLowerCase();
    const rows = tree?.entries ?? [];
    if (!value) return rows;
    return rows.filter((entry) => entry.name.toLowerCase().includes(value));
  }, [query, tree]);

  const openFolder = (entry: ProjectFileEntry) => {
    setDir(entry.path);
    setSelected("");
    setContent(null);
    setQuery("");
  };

  const openFile = (entry: ProjectFileEntry) => {
    setSelected(entry.path);
    setQuery("");
  };

  const openExternal = async () => {
    if (!selected) return;
    setError("");
    setNotice("");
    const path = joinPath(project.path, selected);
    try {
      const { open } = await import("@tauri-apps/plugin-shell");
      await open(path);
      setNotice(t("Открываю в системном приложении…"));
      return;
    } catch {
      // shell open may be blocked by the capability; try the native command
    }
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      await invoke("open_project_folder", { path });
      setNotice(t("Открываю в проводнике…"));
    } catch (err) {
      setError(err instanceof Error ? t(err.message) : t("Не удалось открыть файл"));
    }
  };

  const copyPath = async () => {
    if (!selected) return;
    setError("");
    try {
      await navigator.clipboard.writeText(joinPath(project.path, selected));
      setNotice(t("Путь скопирован в буфер обмена."));
    } catch {
      setError(t("Не удалось скопировать путь"));
    }
  };

  const refresh = () => {
    setError("");
    setNotice(t("Обновляю файлы…"));
    setRefreshKey((value) => value + 1);
  };

  const acknowledge = async () => {
    if (ackBusy) return;
    setAckBusy(true);
    setError("");
    try {
      await acknowledgeChanges();
      setExternal((current) =>
        current
          ? {
              ...current,
              total: 0,
              added: [],
              modified: [],
              deleted: [],
              counts: { added: 0, modified: 0, deleted: 0 },
            }
          : current,
      );
      setNotice(t("Индекс проекта обновлён."));
      setRefreshKey((value) => value + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось обновить индекс"));
    } finally {
      setAckBusy(false);
    }
  };

  const segments = dir ? dir.split("/") : [];
  const title = selected ? basename(selected) : dir ? basename(dir) : project.project.name;
  const extension = extensionOf(selected);
  const isModel = MODEL_EXTENSIONS.has(extension);
  const isVideo = VIDEO_EXTENSIONS.has(extension);
  const isAudio = AUDIO_EXTENSIONS.has(extension);
  const isImage = IMAGE_EXTENSIONS.has(extension) || content?.kind === "image";

  return (
    <section className="kh-files">
      <header className="kh-files-head">
        <div>
          <span className="kh-eyebrow">
            <FolderOpen size={13} />
            {t("ПРОЕКТ")}
          </span>
          <h1>{t("Файлы проекта")}</h1>
          <p>
            {t("Документы, сцены и всё, что Kova создаёт в папке проекта. Ассеты и скиллы остаются в своих разделах.")}
          </p>
        </div>
        <div className="kh-files-head-actions">
          <Button
            variant="default"
            leftSection={<RefreshCw size={14} />}
            loading={loading}
            onClick={refresh}
          >
            {t("Обновить")}
          </Button>
          {selected ? (
            <>
              <Button
                variant="default"
                leftSection={<Clipboard size={14} />}
                onClick={() => void copyPath()}
              >
                {t("Путь")}
              </Button>
              <Button
                variant="default"
                leftSection={<ExternalLink size={14} />}
                onClick={() => void openExternal()}
              >
                {t("В системе")}
              </Button>
            </>
          ) : null}
        </div>
      </header>

      {external && external.total > 0 ? (
        <div className="kh-files-external">
          <div>
            <b>
              {t("Изменено вне Kova: {count}", { count: external.total })}
            </b>
            <span>
              +{external.counts.added} · ~{external.counts.modified} · −
              {external.counts.deleted}
            </span>
            <small>
              {[
                ...external.added,
                ...external.modified,
                ...external.deleted,
              ]
                .slice(0, 3)
                .map((row) => row.path)
                .join(" · ")}
            </small>
          </div>
          <Button
            variant="default"
            size="xs"
            loading={ackBusy}
            onClick={() => void acknowledge()}
          >
            {t("Обновить индекс")}
          </Button>
        </div>
      ) : null}

      <div className="kh-files-toolbar">
        <div className="kh-files-crumbs">
          <button type="button" onClick={() => { setDir(""); setSelected(""); }}>
            {project.project.name}
          </button>
          {segments.map((segment, index) => {
            const path = segments.slice(0, index + 1).join("/");
            return (
              <span key={path}>
                <ChevronRight size={12} />
                <button type="button" onClick={() => { setDir(path); setSelected(""); }}>
                  {segment}
                </button>
              </span>
            );
          })}
          {selected ? (
            <span>
              <ChevronRight size={12} />
              <b>{basename(selected)}</b>
            </span>
          ) : null}
        </div>
        <label className="kh-files-search">
          <Search size={14} />
          <input
            value={query}
            onChange={(event) => setQuery(event.currentTarget.value)}
            placeholder={t("Поиск в папке…")}
          />
        </label>
      </div>

      {error ? <div className="kh-files-error">{error}</div> : null}
      {notice ? <div className="kh-assets-notice">{notice}</div> : null}

      <div className="kh-files-grid">
        <aside className="kh-files-list">
          {loading ? (
            <div className="kh-files-state">
              <Loader2 size={16} className="kh-spin" />
              {t("Загружаю…")}
            </div>
          ) : filtered.length === 0 ? (
            <div className="kh-files-state">
              <FolderOpen size={18} />
              {tree?.entries.length ? t("Ничего не найдено") : t("Папка пуста")}
            </div>
          ) : (
            filtered.map((entry) => (
              <button
                type="button"
                key={entry.path}
                className={`kh-file-row${selected === entry.path ? " is-active" : ""}${
                  entry.kind === "dir" ? " is-dir" : ""
                }`}
                onClick={() => (entry.kind === "dir" ? openFolder(entry) : openFile(entry))}
              >
                <span className="kh-file-icon">
                  {entry.kind === "dir" ? <Folder size={15} /> : <FileIcon size={15} />}
                </span>
                <span className="kh-file-copy">
                  <b>{entry.name}</b>
                  <small>
                    {entry.kind === "dir"
                      ? t("Папка")
                      : `${formatBytes(entry.size)}${entry.modified_at ? ` · ${formatDate(entry.modified_at)}` : ""}`}
                  </small>
                </span>
                {entry.kind === "dir" ? (
                  <ChevronRight size={13} className="kh-file-arrow" />
                ) : null}
              </button>
            ))
          )}
        </aside>

        <article className="kh-file-viewer">
          {!selected ? (
            <div className="kh-files-state is-large">
              <FolderOpen size={28} />
              <b>{title}</b>
              <span>{t("Выбери файл слева, чтобы открыть его здесь.")}</span>
            </div>
          ) : fileLoading ? (
            <div className="kh-files-state is-large">
              <Loader2 size={22} className="kh-spin" />
              {t("Читаю файл…")}
            </div>
          ) : content ? (
            <>
              <header className="kh-file-viewer-head">
                <span className="kh-file-viewer-icon">
                  {content.kind === "image" ? (
                    <ImageIcon size={16} />
                  ) : (
                    <FileText size={16} />
                  )}
                </span>
                <div>
                  <b>{content.name}</b>
                  <small>
                    {content.path} · {formatBytes(content.size)}
                    {content.modified_at ? ` · ${formatDate(content.modified_at)}` : ""}
                  </small>
                </div>
              </header>
              {content.kind === "markdown" ? (
                <div
                  className="kh-file-markdown"
                  dangerouslySetInnerHTML={{ __html: renderMarkdown(content.text) }}
                />
              ) : isModel ? (
                <div className="kh-file-model">
                  <Suspense
                    fallback={
                      <div className="kh-files-state">
                        <Loader2 size={18} className="kh-spin" />
                        {t("Загружаю 3D-модель…")}
                      </div>
                    }
                  >
                    <AssetViewer3D
                      url={projectFileUrl(selected, content.modified_at)}
                    />
                  </Suspense>
                </div>
              ) : content.kind === "text" ? (
                <div className="kh-file-code">
                  {content.text
                    .replace(/\r\n/g, "\n")
                    .split("\n")
                    .map((line, index) => (
                      <div className="kh-file-code-line" key={index}>
                        <span className="kh-file-code-no">{index + 1}</span>
                        <code>{highlightLine(line, extension)}</code>
                      </div>
                    ))}
                </div>
              ) : isImage ? (
                <div className="kh-file-image">
                  <img
                    src={projectFileUrl(selected, content.modified_at)}
                    alt={content.name}
                  />
                </div>
              ) : isVideo ? (
                <div className="kh-file-media">
                  <video
                    src={projectFileUrl(selected, content.modified_at)}
                    controls
                  />
                </div>
              ) : isAudio ? (
                <div className="kh-file-media">
                  <audio
                    src={projectFileUrl(selected, content.modified_at)}
                    controls
                  />
                </div>
              ) : (
                <div className="kh-files-state is-large">
                  <FileIcon size={24} />
                  <b>{t("Бинарный файл")}</b>
                  <span>{t("Его нельзя показать как текст. Открой в системе.")}</span>
                </div>
              )}
            </>
          ) : null}
        </article>
      </div>
    </section>
  );
}
