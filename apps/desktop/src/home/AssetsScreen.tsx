import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import {
  Box,
  CheckCircle2,
  Copy,
  ChevronRight,
  FileAudio,
  Film,
  Image as ImageIcon,
  LayoutGrid,
  List,
  Loader2,
  Package,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  TriangleAlert,
  Upload,
} from "lucide-react";
import { Badge, Button, Modal, MultiSelect } from "@mantine/core";
import { useConfirm } from "../components/ConfirmProvider";
import {
  activateAssetVersion,
  addAssetVersion,
  deleteAsset,
  duplicateAsset,
  getAsset,
  getAssetChecks,
  importAsset,
  mediaUrl,
  runAssetChecks,
  updateAsset,
} from "../lib/coreClient";
import { pickFile, pickFiles } from "../lib/dialogs";
import { formatBytes, formatDate } from "../lib/format";
import {
  ASSET_TYPE_LABELS,
  ASSET_VERSION_STATUS_LABELS,
  ENGINE_LABELS,
} from "../lib/labels";
import type {
  AssetPassport,
  AssetVersionStatus,
  CheckResult,
  Engine,
  ProjectResponse,
  Task,
} from "../lib/types";

const AssetViewer3D = lazy(() => import("../features/assets/AssetViewer3D"));

const TYPE_ORDER = [
  "model",
  "texture",
  "animation",
  "effect",
  "audio",
  "video",
  "scene",
  "code",
  "other",
];

const TYPE_ICONS = {
  model: Box,
  texture: ImageIcon,
  animation: Film,
  effect: Sparkles,
  audio: FileAudio,
  video: Film,
  scene: Package,
  code: Package,
  other: TriangleAlert,
};

const ASSET_EXTENSIONS = [
  "blend",
  "fbx",
  "glb",
  "gltf",
  "obj",
  "rbxm",
  "rbxmx",
  "png",
  "jpg",
  "jpeg",
  "webp",
  "tga",
  "exr",
  "wav",
  "mp3",
  "ogg",
  "flac",
  "mp4",
  "mov",
  "webm",
];

function typeIcon(type: string) {
  return TYPE_ICONS[type as keyof typeof TYPE_ICONS] ?? Box;
}

function supports3d(path: string) {
  return /\.(glb|gltf|blend|fbx|obj)$/i.test(path);
}

function currentVersion(asset: AssetPassport) {
  return (
    asset.versions.find((item) => item.id === asset.current_version_id) ??
    asset.versions[asset.versions.length - 1] ??
    null
  );
}

function previewUrl(asset: AssetPassport): string {
  if (!asset.preview) return "";
  return mediaUrl(`/assets/${asset.id}/preview`, {
    version_id: currentVersion(asset)?.id,
    v: asset.updated_at,
  });
}

function viewerUrl(asset: AssetPassport): string {
  return mediaUrl(`/assets/${asset.id}/viewer`, {
    version_id: currentVersion(asset)?.id,
    v: currentVersion(asset)?.file_hash || asset.updated_at,
  });
}

type Props = {
  project: ProjectResponse;
  assets: AssetPassport[];
  tasks: Task[];
  onChanged: () => void;
  onOpenTask: (taskId: string) => void;
  onOpenFile: (path: string) => void;
};

export default function AssetsScreen({
  project,
  assets,
  tasks,
  onChanged,
  onOpenTask,
  onOpenFile,
}: Props) {
  const confirm = useConfirm();
  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [engineFilter, setEngineFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [sort, setSort] = useState("recent");
  const [view, setView] = useState<"grid" | "list">("grid");
  const [importing, setImporting] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const [detail, setDetail] = useState<AssetPassport | null>(null);
  const [checks, setChecks] = useState<CheckResult[]>([]);
  const [detailLoading, setDetailLoading] = useState(false);
  const [asset3d, setAsset3d] = useState(false);

  const selected = detail?.id === selectedId ? detail : null;

  const engines = useMemo(
    () => [...new Set(assets.map((asset) => asset.engine))].sort(),
    [assets],
  );

  const filtered = useMemo(() => {
    const search = query.trim().toLowerCase();
    const rows = assets.filter((asset) => {
      if (typeFilter !== "all" && asset.type !== typeFilter) return false;
      if (engineFilter !== "all" && asset.engine !== engineFilter) return false;
      if (statusFilter !== "all") {
        const version = currentVersion(asset);
        if (!version || version.status !== statusFilter) return false;
      }
      if (!search) return true;
      return `${asset.name} ${asset.path} ${asset.type} ${asset.origin}`
        .toLowerCase()
        .includes(search);
    });
    return [...rows].sort((left, right) => {
      if (sort === "name") return left.name.localeCompare(right.name, "ru");
      if (sort === "size") return right.file_size - left.file_size;
      return (right.updated_at || "").localeCompare(left.updated_at || "");
    });
  }, [assets, engineFilter, query, sort, statusFilter, typeFilter]);

  const refreshDetail = async (assetId: string) => {
    setDetailLoading(true);
    try {
      const [asset, rows] = await Promise.all([
        getAsset(assetId),
        getAssetChecks(assetId).catch(() => []),
      ]);
      setDetail(asset);
      setChecks(rows);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось открыть ассет");
      setSelectedId("");
    } finally {
      setDetailLoading(false);
    }
  };

  const openAsset = (assetId: string) => {
    setSelectedId(assetId);
    setDetail(assets.find((item) => item.id === assetId) ?? null);
    setAsset3d(false);
    void refreshDetail(assetId);
  };

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(""), 5000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const runImport = async () => {
    if (importing) return;
    setImporting(true);
    setError("");
    try {
      const paths = await pickFiles("Импорт ассетов", ASSET_EXTENSIONS);
      if (!paths.length) return;
      let first = "";
      for (const path of paths) {
        const asset = await importAsset({
          path,
          engine: project.project.engine,
        });
        if (!first) first = asset.id;
      }
      onChanged();
      if (first) {
        window.setTimeout(() => openAsset(first), 300);
      }
      setNotice(`Импортировано: ${paths.length}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось импортировать ассет");
    } finally {
      setImporting(false);
    }
  };

  const runChecks = async () => {
    if (!selected || busy) return;
    setBusy("checks");
    setError("");
    try {
      const rows = await runAssetChecks(selected.id);
      setChecks(rows);
      const failed = rows.filter((row) => row.status === "failed" || row.status === "error");
      setNotice(failed.length ? `Проверки: ошибок ${failed.length}` : "Проверки выполнены");
      onChanged();
      await refreshDetail(selected.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось выполнить проверки");
    } finally {
      setBusy("");
    }
  };

  const addVersion = async () => {
    if (!selected || busy) return;
    const path = await pickFile("Новая версия ассета", ASSET_EXTENSIONS);
    if (!path) return;
    setBusy("version");
    setError("");
    try {
      const updated = await addAssetVersion(
        selected.id,
        path,
        "Новая версия",
        true,
      );
      setDetail(updated);
      onChanged();
      setNotice("Версия добавлена");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось добавить версию");
    } finally {
      setBusy("");
    }
  };

  const activateVersion = async (versionId: string) => {
    if (!selected || busy) return;
    setBusy(versionId);
    setError("");
    try {
      const updated = await activateAssetVersion(selected.id, versionId);
      setDetail(updated);
      onChanged();
      setNotice("Версия сделана текущей");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось активировать версию");
    } finally {
      setBusy("");
    }
  };

  const duplicate = async () => {
    if (!selected || busy) return;
    setBusy("duplicate");
    setError("");
    try {
      const copy = await duplicateAsset(selected.id);
      onChanged();
      setSelectedId(copy.id);
      await refreshDetail(copy.id);
      setNotice("Ассет продублирован");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось продублировать ассет");
    } finally {
      setBusy("");
    }
  };

  const remove = async () => {
    if (!selected || busy) return;
    const ok = await confirm({
      title: "Удалить ассет?",
      message: `«${selected.name}» и его версии будут удалены из проекта.`,
      confirmLabel: "Удалить",
    });
    if (!ok) return;
    setBusy("delete");
    setError("");
    try {
      await deleteAsset(selected.id);
      setSelectedId("");
      setDetail(null);
      onChanged();
      setNotice("Ассет удалён");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось удалить ассет");
    } finally {
      setBusy("");
    }
  };

  const linkTasks = async (taskIds: string[]) => {
    if (!selected || busy) return;
    setBusy("tasks");
    setError("");
    try {
      const updated = await updateAsset(selected.id, { task_ids: taskIds });
      setDetail(updated);
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось связать задачи");
    } finally {
      setBusy("");
    }
  };

  const version = selected ? currentVersion(selected) : null;
  const has3d = selected ? supports3d(version?.path || selected.path) : false;

  return (
    <section className="kh-assets">
      <header className="kh-assets-head">
        <div>
          <span className="kh-eyebrow">
            <Box size={13} />
            БИБЛИОТЕКА
          </span>
          <h1>Ассеты</h1>
          <p>
            Модели, текстуры, анимации и звук проекта. Ассет хранит версии,
            проверки и связи с задачами.
          </p>
        </div>
        <Button
          color="kova"
          leftSection={importing ? <Loader2 size={15} className="kh-spin" /> : <Plus size={15} />}
          disabled={importing}
          onClick={() => void runImport()}
        >
          {importing ? "Импорт…" : "Импортировать"}
        </Button>
      </header>

      {error ? <div className="kh-assets-error">{error}</div> : null}
      {notice ? <div className="kh-assets-notice">{notice}</div> : null}

      <div className="kh-assets-toolbar">
        <label className="kh-assets-search">
          <Search size={14} />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.currentTarget.value)}
            placeholder="Поиск ассетов…"
          />
        </label>
        <select
          value={typeFilter}
          onChange={(event) => setTypeFilter(event.currentTarget.value)}
          aria-label="Тип"
        >
          <option value="all">Все типы</option>
          {TYPE_ORDER.map((type) => (
            <option value={type} key={type}>
              {ASSET_TYPE_LABELS[type] ?? type}
            </option>
          ))}
        </select>
        <select
          value={engineFilter}
          onChange={(event) => setEngineFilter(event.currentTarget.value)}
          aria-label="Движок"
        >
          <option value="all">Все движки</option>
          {engines.map((engine) => (
            <option value={engine} key={engine}>
              {ENGINE_LABELS[engine as Engine]}
            </option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(event) => setStatusFilter(event.currentTarget.value)}
          aria-label="Статус"
        >
          <option value="all">Все статусы</option>
          {(["draft", "review", "accepted", "archived"] as AssetVersionStatus[]).map(
            (status) => (
              <option value={status} key={status}>
                {ASSET_VERSION_STATUS_LABELS[status]}
              </option>
            ),
          )}
        </select>
        <select
          value={sort}
          onChange={(event) => setSort(event.currentTarget.value)}
          aria-label="Сортировка"
        >
          <option value="recent">Последние</option>
          <option value="name">По имени</option>
          <option value="size">По размеру</option>
        </select>
        <div className="kh-assets-view">
          <button
            type="button"
            className={view === "grid" ? "is-active" : ""}
            onClick={() => setView("grid")}
            title="Сетка"
          >
            <LayoutGrid size={15} />
          </button>
          <button
            type="button"
            className={view === "list" ? "is-active" : ""}
            onClick={() => setView("list")}
            title="Список"
          >
            <List size={15} />
          </button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="kh-assets-empty">
          <Box size={42} strokeWidth={1.1} />
          <b>{assets.length ? "Ничего не найдено" : "Библиотека пока пуста"}</b>
          <span>
            {assets.length
              ? "Попробуй другой запрос или сбрось фильтры."
              : "Импортируй первый ассет — Kova сохранит версии и проверки."}
          </span>
          {!assets.length ? (
            <Button color="kova" size="xs" onClick={() => void runImport()}>
              Импортировать ассет
            </Button>
          ) : null}
        </div>
      ) : view === "grid" ? (
        <div className="kh-assets-grid">
          {filtered.map((asset) => {
            const Icon = typeIcon(asset.type);
            const itemVersion = currentVersion(asset);
            const preview = previewUrl(asset);
            return (
              <button
                type="button"
                className="kh-asset-card"
                key={asset.id}
                onClick={() => openAsset(asset.id)}
              >
                <span className="kh-asset-thumb">
                  {preview ? (
                    <img src={preview} alt="" loading="lazy" />
                  ) : (
                    <Icon size={28} strokeWidth={1.3} />
                  )}
                </span>
                <span className="kh-asset-card-body">
                  <span className="kh-asset-card-head">
                    <b>{asset.name}</b>
                    {itemVersion ? (
                      <Badge
                        size="xs"
                        variant="light"
                        color={
                          itemVersion.status === "accepted"
                            ? "teal"
                            : itemVersion.status === "review"
                              ? "yellow"
                              : "gray"
                        }
                      >
                        {ASSET_VERSION_STATUS_LABELS[itemVersion.status]}
                      </Badge>
                    ) : null}
                  </span>
                  <span className="kh-asset-card-meta">
                    {ASSET_TYPE_LABELS[asset.type] ?? asset.type} ·{" "}
                    {ENGINE_LABELS[asset.engine]}
                  </span>
                  <span className="kh-asset-card-foot">
                    <small>{formatBytes(asset.file_size)}</small>
                    <small>
                      {asset.task_ids.length
                        ? `${asset.task_ids.length} задач`
                        : "свободен"}
                    </small>
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      ) : (
        <div className="kh-asset-table">
          <div className="kh-asset-row is-head">
            <span>Ассет</span>
            <span>Тип</span>
            <span>Статус</span>
            <span>Размер</span>
            <span>Обновлён</span>
            <span>Задачи</span>
            <span />
          </div>
          {filtered.map((asset) => {
            const Icon = typeIcon(asset.type);
            const itemVersion = currentVersion(asset);
            return (
              <div className="kh-asset-row" key={asset.id} onClick={() => openAsset(asset.id)}>
                <div className="kh-asset-name">
                  <span className="kh-asset-mini">
                    {asset.preview ? (
                      <img src={previewUrl(asset)} alt="" loading="lazy" />
                    ) : (
                      <Icon size={16} />
                    )}
                  </span>
                  <span>
                    <b>{asset.name}</b>
                    <small>{asset.path}</small>
                  </span>
                </div>
                <span>{ASSET_TYPE_LABELS[asset.type] ?? asset.type}</span>
                <span>
                  {itemVersion ? ASSET_VERSION_STATUS_LABELS[itemVersion.status] : "—"}
                </span>
                <span>{formatBytes(asset.file_size)}</span>
                <span>{formatDate(asset.updated_at)}</span>
                <span>{asset.task_ids.length || "—"}</span>
                <span>
                  <ChevronRight size={14} />
                </span>
              </div>
            );
          })}
        </div>
      )}

      <Modal
        opened={Boolean(selectedId)}
        onClose={() => setSelectedId("")}
        title={selected?.name ?? "Ассет"}
        centered
        size="xl"
        classNames={{ content: "kh-modal", header: "kh-modal-head", title: "kh-modal-title" }}
      >
        {detailLoading && !selected ? (
          <div className="kh-assets-empty">
            <Loader2 size={18} className="kh-spin" />
            <span>Открываю ассет…</span>
          </div>
        ) : selected ? (
          <div className="kh-asset-detail">
            <div className="kh-asset-detail-preview">
              {has3d && asset3d ? (
                <Suspense
                  fallback={
                    <div className="kh-asset-detail-empty">
                      <Loader2 size={18} className="kh-spin" />
                      Загрузка 3D…
                    </div>
                  }
                >
                  <AssetViewer3D url={viewerUrl(selected)} />
                </Suspense>
              ) : previewUrl(selected) ? (
                <img src={previewUrl(selected)} alt={selected.name} />
              ) : (
                <div className="kh-asset-detail-empty">
                  {(() => {
                    const Icon = typeIcon(selected.type);
                    return <Icon size={38} strokeWidth={1.1} />;
                  })()}
                  <span>Превью ещё нет</span>
                </div>
              )}
              {has3d ? (
                <button
                  type="button"
                  className="kh-asset-detail-toggle"
                  onClick={() => setAsset3d((value) => !value)}
                >
                  {asset3d ? "Рендер" : "3D"}
                </button>
              ) : null}
            </div>

            <div className="kh-asset-detail-meta">
              <span>{ASSET_TYPE_LABELS[selected.type] ?? selected.type}</span>
              <span>{ENGINE_LABELS[selected.engine]}</span>
              <span>{formatBytes(selected.file_size)}</span>
              {version ? <span>{version.label}</span> : null}
              <span>{formatDate(selected.updated_at)}</span>
            </div>

            <div className="kh-asset-detail-path">
              <code>{selected.path}</code>
              <button type="button" onClick={() => onOpenFile(selected.path)}>
                Открыть в файлах →
              </button>
            </div>

            <div className="kh-asset-detail-actions">
              <Button
                variant="default"
                size="xs"
                leftSection={<ShieldCheck size={13} />}
                loading={busy === "checks"}
                onClick={() => void runChecks()}
              >
                Проверить
              </Button>
              <Button
                variant="default"
                size="xs"
                leftSection={<Upload size={13} />}
                loading={busy === "version"}
                onClick={() => void addVersion()}
              >
                Новая версия
              </Button>
              <Button
                variant="default"
                size="xs"
                leftSection={<Copy size={13} />}
                loading={busy === "duplicate"}
                onClick={() => void duplicate()}
              >
                Дублировать
              </Button>
              <Button
                variant="subtle"
                color="red"
                size="xs"
                leftSection={<Trash2 size={13} />}
                loading={busy === "delete"}
                onClick={() => void remove()}
              >
                Удалить
              </Button>
            </div>

            <div className="kh-asset-detail-columns">
              <section className="kh-asset-panel">
                <h3>Связи</h3>
                <MultiSelect
                  data={tasks.map((task) => ({ value: task.id, label: task.title }))}
                  value={selected.task_ids}
                  searchable
                  placeholder="Связать с задачами"
                  disabled={busy === "tasks"}
                  onChange={(value) => void linkTasks(value)}
                  classNames={{ dropdown: "kh-select-dropdown", option: "kh-select-option" }}
                />
                <div className="kh-asset-task-links">
                  {selected.task_ids.map((taskId) => {
                    const task = tasks.find((item) => item.id === taskId);
                    return (
                      <button
                        type="button"
                        key={taskId}
                        onClick={() => onOpenTask(taskId)}
                      >
                        {task?.title ?? taskId}
                      </button>
                    );
                  })}
                  {!selected.task_ids.length ? <small>Задач пока нет.</small> : null}
                </div>
              </section>

              <section className="kh-asset-panel">
                <h3>Проверки</h3>
                {checks.length ? (
                  <div className="kh-asset-checks">
                    {checks.map((check) => (
                      <div
                        className={`kh-asset-check is-${check.status}`}
                        key={check.id}
                      >
                        <span>
                          {check.status === "passed" ? (
                            <CheckCircle2 size={12} />
                          ) : check.status === "warning" ? (
                            <TriangleAlert size={12} />
                          ) : (
                            <TriangleAlert size={12} />
                          )}
                        </span>
                        <b>{check.display_name || check.name}</b>
                        <small>{check.display_message || check.message}</small>
                      </div>
                    ))}
                  </div>
                ) : (
                  <small>Проверок пока нет. Запусти «Проверить».</small>
                )}
              </section>
            </div>

            <section className="kh-asset-panel">
              <h3>Версии</h3>
              <div className="kh-asset-versions">
                {selected.versions.map((item) => (
                  <div
                    className={`kh-asset-version${
                      item.id === selected.current_version_id ? " is-current" : ""
                    }`}
                    key={item.id}
                  >
                    <b>{item.label}</b>
                    <span>{ASSET_VERSION_STATUS_LABELS[item.status]}</span>
                    <span>{formatBytes(item.file_size)}</span>
                    <small>{formatDate(item.created_at)}</small>
                    {item.id !== selected.current_version_id ? (
                      <button
                        type="button"
                        disabled={busy === item.id}
                        onClick={() => void activateVersion(item.id)}
                      >
                        Сделать текущей
                      </button>
                    ) : (
                      <span className="kh-asset-version-current">Текущая</span>
                    )}
                  </div>
                ))}
              </div>
            </section>
          </div>
        ) : null}
      </Modal>
    </section>
  );
}
