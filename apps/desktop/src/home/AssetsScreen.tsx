import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import {
  Box,
  CheckCircle2,
  Copy,
  ChevronRight,
  Download,
  FileAudio,
  Film,
  GitCompareArrows,
  History,
  Image as ImageIcon,
  LayoutGrid,
  Link2,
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
  HIDDEN_ENGINES,
} from "../lib/labels";
import type {
  AssetDependency,
  AssetMetrics,
  AssetPassport,
  AssetVersion,
  AssetVersionStatus,
  CheckResult,
  Engine,
  ExportProfile,
  ProjectResponse,
  SceneObject,
  Task,
} from "../lib/types";
import { t, tp } from "../lib/i18n";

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

const METRIC_ROWS: Array<[keyof AssetMetrics, string]> = [
  ["objects", "Объекты"],
  ["triangles", "Треугольники"],
  ["vertices", "Вершины"],
  ["materials", "Материалы"],
  ["textures", "Текстуры"],
  ["bones", "Кости"],
  ["animations", "Анимации"],
];

const DEPENDENCY_KINDS = [
  ["uses", "Использует"],
  ["texture", "Текстура"],
  ["source", "Исходник"],
  ["audio", "Звук"],
  ["animation", "Анимация"],
  ["reference", "Референс"],
];

const EXPORT_FORMATS = ["FBX", "GLB", "glTF", "OBJ", "USD", "USDZ", "RBXM", "RBXMX", "PNG"];

function sameNumbers(left: number[], right: number[]) {
  return (
    left.length === right.length &&
    left.every((value, index) => value === right[index])
  );
}

function sceneDiff(left: SceneObject[], right: SceneObject[]) {
  const before = new Map(left.map((item) => [item.name, item]));
  const after = new Map(right.map((item) => [item.name, item]));
  return [...new Set([...before.keys(), ...after.keys()])]
    .map((name) => {
      const a = before.get(name) ?? null;
      const b = after.get(name) ?? null;
      if (!a) return { name, status: "added" as const, fields: [] as string[] };
      if (!b) return { name, status: "removed" as const, fields: [] as string[] };
      const fields: string[] = [];
      if (a.type !== b.type) fields.push(t("тип"));
      if (a.parent !== b.parent) fields.push(t("родитель"));
      if (a.triangles !== b.triangles) fields.push(t("треугольники"));
      if (a.vertices !== b.vertices) fields.push(t("вершины"));
      if (a.materials.join(",") !== b.materials.join(",")) fields.push(t("материалы"));
      if (!sameNumbers(a.location, b.location)) fields.push(t("позиция"));
      if (!sameNumbers(a.rotation, b.rotation)) fields.push(t("поворот"));
      if (!sameNumbers(a.scale, b.scale)) fields.push(t("масштаб"));
      if (!sameNumbers(a.dimensions, b.dimensions)) fields.push(t("размеры"));
      return fields.length
        ? { name, status: "changed" as const, fields }
        : null;
    })
    .filter((row): row is { name: string; status: "added" | "removed" | "changed"; fields: string[] } => !!row)
    .sort((a, b) => a.name.localeCompare(b.name));
}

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

function versionPreviewUrl(asset: AssetPassport, version: AssetVersion | null) {
  if (!version?.preview) return "";
  return mediaUrl(`/assets/${asset.id}/preview`, {
    version_id: version.id,
    v: version.preview,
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
  const [compareOpen, setCompareOpen] = useState(false);
  const [compareA, setCompareA] = useState("");
  const [compareB, setCompareB] = useState("");
  const [diffMode, setDiffMode] = useState<"metrics" | "scene">("metrics");
  const [depKind, setDepKind] = useState("uses");
  const [depTarget, setDepTarget] = useState("");
  const [depBusy, setDepBusy] = useState(false);
  const [exportEngine, setExportEngine] = useState<Engine>(project.project.engine);
  const [exportFormat, setExportFormat] = useState("GLB");
  const [exportBusy, setExportBusy] = useState(false);
  const [detailsBusy, setDetailsBusy] = useState(false);
  const [descriptionDraft, setDescriptionDraft] = useState("");
  const [licenseDraft, setLicenseDraft] = useState("");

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
      setDescriptionDraft(asset.description);
      setLicenseDraft(asset.license);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось открыть ассет"));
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
      const paths = await pickFiles(t("Импорт ассетов"), ASSET_EXTENSIONS);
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
      setNotice(t("Импортировано: {count}", { count: paths.length }));
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось импортировать ассет"));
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
      setNotice(failed.length ? `Проверки: ошибок ${failed.length}` : t("Проверки выполнены"));
      onChanged();
      await refreshDetail(selected.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось выполнить проверки"));
    } finally {
      setBusy("");
    }
  };

  const addVersion = async () => {
    if (!selected || busy) return;
    const path = await pickFile(t("Новая версия ассета"), ASSET_EXTENSIONS);
    if (!path) return;
    setBusy("version");
    setError("");
    try {
      const updated = await addAssetVersion(
        selected.id,
        path,
        t("Новая версия"),
        true,
      );
      setDetail(updated);
      onChanged();
      setNotice(t("Версия добавлена"));
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось добавить версию"));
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
      setNotice(t("Версия сделана текущей"));
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось активировать версию"));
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
      setNotice(t("Ассет продублирован"));
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось продублировать ассет"));
    } finally {
      setBusy("");
    }
  };

  const remove = async () => {
    if (!selected || busy) return;
    const ok = await confirm({
      title: t("Удалить ассет?"),
      message: t("«{name}» и его версии будут удалены из проекта.", { name: selected.name }),
      confirmLabel: t("Удалить"),
    });
    if (!ok) return;
    setBusy("delete");
    setError("");
    try {
      await deleteAsset(selected.id);
      setSelectedId("");
      setDetail(null);
      onChanged();
      setNotice(t("Ассет удалён"));
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось удалить ассет"));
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
      setError(err instanceof Error ? err.message : t("Не удалось связать задачи"));
    } finally {
      setBusy("");
    }
  };

  useEffect(() => {
    if (!selected) return;
    setDescriptionDraft(selected.description);
    setLicenseDraft(selected.license);
    if (selected.versions.length) {
      const latest = selected.versions[selected.versions.length - 1]?.id ?? "";
      const previous = selected.versions[selected.versions.length - 2]?.id ?? latest;
      setCompareA((current) =>
        selected.versions.some((item) => item.id === current) ? current : previous,
      );
      setCompareB((current) =>
        selected.versions.some((item) => item.id === current) ? current : latest,
      );
    }
  }, [selected?.id, selected?.versions.length]);

  const saveDetails = async () => {
    if (!selected) return;
    setDetailsBusy(true);
    setError("");
    try {
      const updated = await updateAsset(selected.id, {
        description: descriptionDraft.trim(),
        license: licenseDraft.trim(),
      });
      setDetail(updated);
      onChanged();
      setNotice(t("Паспорт ассета обновлён"));
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось сохранить паспорт"));
    } finally {
      setDetailsBusy(false);
    }
  };

  const addDependency = async () => {
    if (!selected || !depTarget || depTarget === selected.id) return;
    setDepBusy(true);
    setError("");
    const target = assets.find((item) => item.id === depTarget);
    const next: AssetDependency[] = [
      ...selected.dependencies,
      {
        kind: depKind,
        target_id: depTarget,
        label: target?.name ?? depTarget,
      },
    ];
    try {
      const updated = await updateAsset(selected.id, { dependencies: next });
      setDetail(updated);
      setDepTarget("");
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось добавить зависимость"));
    } finally {
      setDepBusy(false);
    }
  };

  const removeDependency = async (index: number) => {
    if (!selected) return;
    setDepBusy(true);
    try {
      const updated = await updateAsset(selected.id, {
        dependencies: selected.dependencies.filter((_, itemIndex) => itemIndex !== index),
      });
      setDetail(updated);
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось удалить зависимость"));
    } finally {
      setDepBusy(false);
    }
  };

  const addExportProfile = async () => {
    if (!selected) return;
    const format = exportFormat.trim();
    if (!format) return;
    if (
      selected.export_profiles.some(
        (profile) =>
          profile.engine === exportEngine &&
          profile.format.toLowerCase() === format.toLowerCase(),
      )
    ) {
      setError(t("Такой экспортный профиль уже есть"));
      return;
    }
    setExportBusy(true);
    setError("");
    const next: ExportProfile[] = [
      ...selected.export_profiles,
      { engine: exportEngine, format, options: {} },
    ];
    try {
      const updated = await updateAsset(selected.id, { export_profiles: next });
      setDetail(updated);
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось добавить профиль"));
    } finally {
      setExportBusy(false);
    }
  };

  const removeExportProfile = async (index: number) => {
    if (!selected) return;
    setExportBusy(true);
    try {
      const updated = await updateAsset(selected.id, {
        export_profiles: selected.export_profiles.filter(
          (_, itemIndex) => itemIndex !== index,
        ),
      });
      setDetail(updated);
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось удалить профиль"));
    } finally {
      setExportBusy(false);
    }
  };

  const version = selected ? currentVersion(selected) : null;
  const has3d = selected ? supports3d(version?.path || selected.path) : false;
  const versionA =
    selected?.versions.find((item) => item.id === compareA) ?? null;
  const versionB =
    selected?.versions.find((item) => item.id === compareB) ?? null;
  const sceneChanges = sceneDiff(versionA?.scene ?? [], versionB?.scene ?? []);
  const metricValue = (item: AssetVersion | null, key: keyof AssetMetrics) =>
    item?.metrics?.[key] ?? null;

  return (
    <section className="kh-assets">
      <header className="kh-assets-head">
        <div>
          <span className="kh-eyebrow">
            <Box size={13} />
            {t("БИБЛИОТЕКА")}
          </span>
          <h1>{t("Ассеты")}</h1>
          <p>
            {t("Модели, текстуры, анимации и звук проекта. Ассет хранит версии, проверки и связи с задачами.")}
          </p>
        </div>
        <Button
          color="kova"
          leftSection={importing ? <Loader2 size={15} className="kh-spin" /> : <Plus size={15} />}
          disabled={importing}
          onClick={() => void runImport()}
        >
          {importing ? t("Импорт…") : t("Импортировать")}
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
            placeholder={t("Поиск ассетов…")}
          />
        </label>
        <select
          value={typeFilter}
          onChange={(event) => setTypeFilter(event.currentTarget.value)}
          aria-label={t("Тип")}
        >
          <option value="all">{t("Все типы")}</option>
          {TYPE_ORDER.map((type) => (
            <option value={type} key={type}>
              {ASSET_TYPE_LABELS[type] ?? type}
            </option>
          ))}
        </select>
        <select
          value={engineFilter}
          onChange={(event) => setEngineFilter(event.currentTarget.value)}
          aria-label={t("Движок")}
        >
          <option value="all">{t("Все движки")}</option>
          {engines.map((engine) => (
            <option value={engine} key={engine}>
              {ENGINE_LABELS[engine as Engine]}
            </option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(event) => setStatusFilter(event.currentTarget.value)}
          aria-label={t("Статус")}
        >
          <option value="all">{t("Все статусы")}</option>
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
          aria-label={t("Сортировка")}
        >
          <option value="recent">{t("Последние")}</option>
          <option value="name">{t("По имени")}</option>
          <option value="size">{t("По размеру")}</option>
        </select>
        <div className="kh-assets-view">
          <button
            type="button"
            className={view === "grid" ? "is-active" : ""}
            onClick={() => setView("grid")}
            title={t("Сетка")}
          >
            <LayoutGrid size={15} />
          </button>
          <button
            type="button"
            className={view === "list" ? "is-active" : ""}
            onClick={() => setView("list")}
            title={t("Список")}
          >
            <List size={15} />
          </button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="kh-assets-empty">
          <Box size={42} strokeWidth={1.1} />
          <b>{assets.length ? t("Ничего не найдено") : t("Библиотека пока пуста")}</b>
          <span>
            {assets.length
              ? t("Попробуй другой запрос или сбрось фильтры.")
              : t("Импортируй первый ассет — Kova сохранит версии и проверки.")}
          </span>
          {!assets.length ? (
            <Button color="kova" size="xs" onClick={() => void runImport()}>
              {t("Импортировать ассет")}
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
                        ? `${asset.task_ids.length} ${tp(asset.task_ids.length, ["задача", "задачи", "задач"], "task", "tasks")}`
                        : t("свободен")}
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
            <span>{t("Ассет")}</span>
            <span>{t("Тип")}</span>
            <span>{t("Статус")}</span>
            <span>{t("Размер")}</span>
            <span>{t("Обновлён")}</span>
            <span>{t("Задачи")}</span>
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
        title={selected?.name ?? t("Ассет")}
        centered
        size="xl"
        classNames={{ content: "kh-modal", header: "kh-modal-head", title: "kh-modal-title" }}
      >
        {detailLoading && !selected ? (
          <div className="kh-assets-empty">
            <Loader2 size={18} className="kh-spin" />
            <span>{t("Открываю ассет…")}</span>
          </div>
        ) : selected ? (
          <div className="kh-asset-detail">
            <div className="kh-asset-detail-preview">
              {has3d && asset3d ? (
                <Suspense
                  fallback={
                    <div className="kh-asset-detail-empty">
                      <Loader2 size={18} className="kh-spin" />
                      
                      {t("Загрузка 3D…")}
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
                  <span>{t("Превью ещё нет")}</span>
                </div>
              )}
              {has3d ? (
                <button
                  type="button"
                  className="kh-asset-detail-toggle"
                  onClick={() => setAsset3d((value) => !value)}
                >
                  {asset3d ? t("Рендер") : "3D"}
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
                {t("Открыть в файлах")} →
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
                {t("Проверить")}
              </Button>
              <Button
                variant="default"
                size="xs"
                leftSection={<Upload size={13} />}
                loading={busy === "version"}
                onClick={() => void addVersion()}
              >
                {t("Новая версия")}
              </Button>
              <Button
                variant="default"
                size="xs"
                leftSection={<Copy size={13} />}
                loading={busy === "duplicate"}
                onClick={() => void duplicate()}
              >
                {t("Дублировать")}
              </Button>
              <Button
                variant="subtle"
                color="red"
                size="xs"
                leftSection={<Trash2 size={13} />}
                loading={busy === "delete"}
                onClick={() => void remove()}
              >
                {t("Удалить")}
              </Button>
            </div>

            <div className="kh-asset-detail-columns">
              <section className="kh-asset-panel">
                <h3>
                  <History size={14} />
                  {t("Паспорт")}
                </h3>
                <div className="kh-asset-provenance">
                  <div>
                    <span>{t("Происхождение")}</span>
                    <b>{selected.origin || "—"}</b>
                  </div>
                  <div>
                    <span>{t("Автор")}</span>
                    <b>{selected.agent || selected.human_author || t("Не указан")}</b>
                  </div>
                  <div>
                    <span>{t("Лицензия")}</span>
                    <b>{selected.license || t("Не указана")}</b>
                  </div>
                  <div>
                    <span>{t("Создан")}</span>
                    <b>{formatDate(selected.created_at)}</b>
                  </div>
                  <div>
                    <span>{t("Обновлён")}</span>
                    <b>{formatDate(selected.updated_at)}</b>
                  </div>
                  <div>
                    <span>{t("Файл")}</span>
                    <code title={selected.file_hash}>
                      {selected.file_hash.slice(0, 14)}…
                    </code>
                  </div>
                </div>
                <div className="kh-asset-edit-row">
                  <label>
                    <span>{t("Описание")}</span>
                    <input
                      value={descriptionDraft}
                      onChange={(event) => setDescriptionDraft(event.currentTarget.value)}
                      placeholder={t("Что это за ассет")}
                    />
                  </label>
                  <label>
                    <span>{t("Лицензия")}</span>
                    <input
                      value={licenseDraft}
                      onChange={(event) => setLicenseDraft(event.currentTarget.value)}
                      placeholder={t("например: CC0")}
                    />
                  </label>
                  <Button
                    variant="default"
                    size="xs"
                    loading={detailsBusy}
                    onClick={() => void saveDetails()}
                  >
                    {t("Сохранить")}
                  </Button>
                </div>
              </section>

              <section className="kh-asset-panel">
                <h3>{t("Метрики")}</h3>
                <div className="kh-asset-metrics">
                  {METRIC_ROWS.map(([key, label]) => (
                    <div key={key}>
                      <span>{t(label)}</span>
                      <b>{selected.metrics[key] ?? "—"}</b>
                    </div>
                  ))}
                  <div>
                    <span>{t("Размер")}</span>
                    <b>{formatBytes(selected.file_size)}</b>
                  </div>
                </div>
              </section>
            </div>

            <div className="kh-asset-detail-columns">
              <section className="kh-asset-panel">
                <h3>{t("Связи")}</h3>
                <MultiSelect
                  data={tasks.map((task) => ({ value: task.id, label: task.title }))}
                  value={selected.task_ids}
                  searchable
                  placeholder={t("Связать с задачами")}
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
                  {!selected.task_ids.length ? <small>{t("Задач пока нет.")}</small> : null}
                </div>
              </section>

              <section className="kh-asset-panel">
                <h3>{t("Проверки")}</h3>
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
                  <small>{t("Проверок пока нет. Запусти «Проверить».")}</small>
                )}
              </section>
            </div>

            <div className="kh-asset-detail-columns">
              <section className="kh-asset-panel">
                <h3>
                  <Link2 size={14} />
                  
                  {t("Зависимости")}
                </h3>
                <div className="kh-asset-deps">
                  {selected.dependencies.map((dependency, index) => (
                    <div key={`${dependency.target_id}-${index}`}>
                      <code>{dependency.kind}</code>
                      <button
                        type="button"
                        onClick={() => openAsset(dependency.target_id)}
                      >
                        {dependency.label || dependency.target_id}
                      </button>
                      <button
                        type="button"
                        className="kh-asset-remove"
                        title={t("Удалить зависимость")}
                        disabled={depBusy}
                        onClick={() => void removeDependency(index)}
                      >
                        <Trash2 size={11} />
                      </button>
                    </div>
                  ))}
                  {!selected.dependencies.length ? (
                    <small>{t("Связей с другими ассетами пока нет.")}</small>
                  ) : null}
                </div>
                <div className="kh-asset-inline-form">
                  <select
                    value={depKind}
                    onChange={(event) => setDepKind(event.currentTarget.value)}
                  >
                    {DEPENDENCY_KINDS.map(([value, label]) => (
                      <option value={value} key={value}>
                        {t(label)}
                      </option>
                    ))}
                  </select>
                  <select
                    value={depTarget}
                    onChange={(event) => setDepTarget(event.currentTarget.value)}
                  >
                    <option value="">{t("Выбери ассет…")}</option>
                    {assets
                      .filter((item) => item.id !== selected.id)
                      .map((item) => (
                        <option value={item.id} key={item.id}>
                          {item.name}
                        </option>
                      ))}
                  </select>
                  <Button
                    size="xs"
                    variant="default"
                    leftSection={<Plus size={12} />}
                    disabled={!depTarget || depBusy}
                    onClick={() => void addDependency()}
                  >
                    
                    {t("Добавить")}
                  </Button>
                </div>
              </section>

              <section className="kh-asset-panel">
                <h3>
                  <Download size={14} />
                  
                  {t("Экспорт")}
                </h3>
                <div className="kh-asset-exports">
                  {selected.export_profiles.map((profile, index) => (
                    <div key={`${profile.engine}-${profile.format}-${index}`}>
                      <span>{ENGINE_LABELS[profile.engine]}</span>
                      <b>{profile.format}</b>
                      <button
                        type="button"
                        title={t("Удалить профиль")}
                        disabled={exportBusy}
                        onClick={() => void removeExportProfile(index)}
                      >
                        <Trash2 size={11} />
                      </button>
                    </div>
                  ))}
                  {!selected.export_profiles.length ? (
                    <small>{t("Профилей экспорта пока нет.")}</small>
                  ) : null}
                </div>
                <div className="kh-asset-inline-form">
                  <select
                    value={exportEngine}
                    onChange={(event) =>
                      setExportEngine(event.currentTarget.value as Engine)
                    }
                  >
                    {Object.entries(ENGINE_LABELS)
                      .filter(([value]) => !HIDDEN_ENGINES.includes(value as Engine))
                      .map(([value, label]) => (
                        <option value={value} key={value}>
                          {label}
                        </option>
                      ))}
                  </select>
                  <select
                    value={exportFormat}
                    onChange={(event) => setExportFormat(event.currentTarget.value)}
                  >
                    {EXPORT_FORMATS.map((format) => (
                      <option value={format} key={format}>
                        {format}
                      </option>
                    ))}
                  </select>
                  <Button
                    size="xs"
                    variant="default"
                    leftSection={<Plus size={12} />}
                    disabled={exportBusy}
                    onClick={() => void addExportProfile()}
                  >
                    
                    {t("Добавить")}
                  </Button>
                </div>
              </section>
            </div>

            <section className="kh-asset-panel">
              <h3>{t("Версии")}</h3>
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
                        
                        {t("Сделать текущей")}
                      </button>
                    ) : (
                      <span className="kh-asset-version-current">{t("Текущая")}</span>
                    )}
                  </div>
                ))}
              </div>
            </section>

            <section className="kh-asset-panel">
              <div className="kh-asset-panel-head">
                <h3>
                  <GitCompareArrows size={14} />
                  
                  {t("Diff версий")}
                </h3>
                {selected.versions.length > 1 ? (
                  <button
                    type="button"
                    className="kh-asset-panel-action"
                    onClick={() => setCompareOpen((value) => !value)}
                  >
                    {compareOpen ? t("Скрыть") : t("Сравнить")}
                  </button>
                ) : null}
              </div>
              {selected.versions.length < 2 ? (
                <small>{t("Для сравнения нужно минимум две версии.")}</small>
              ) : !compareOpen ? (
                <small>
                  
                  {t("Сравни объекты, полигоны, материалы и размер между версиями.")}
                </small>
              ) : (
                <>
                  <div className="kh-asset-compare-pickers">
                    <label>
                      
                      {t("Было")}
                      <select
                        value={compareA}
                        onChange={(event) => setCompareA(event.currentTarget.value)}
                      >
                        {selected.versions.map((item) => (
                          <option value={item.id} key={item.id}>
                            {item.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      
                      {t("Стало")}
                      <select
                        value={compareB}
                        onChange={(event) => setCompareB(event.currentTarget.value)}
                      >
                        {selected.versions.map((item) => (
                          <option value={item.id} key={item.id}>
                            {item.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <div className="kh-asset-compare-mode">
                      <button
                        type="button"
                        className={diffMode === "metrics" ? "is-active" : ""}
                        onClick={() => setDiffMode("metrics")}
                      >
                        {t("Метрики")}
                      </button>
                      <button
                        type="button"
                        className={diffMode === "scene" ? "is-active" : ""}
                        onClick={() => setDiffMode("scene")}
                      >
                        
                        {t("Сцена")}
                      </button>
                    </div>
                  </div>

                  <div className="kh-asset-compare-previews">
                    {[versionA, versionB].map((item, index) => {
                      const src = versionPreviewUrl(selected, item);
                      return (
                        <figure key={index}>
                          {src ? (
                            <img src={src} alt={item?.label ?? ""} />
                          ) : (
                            <span>
                              <ImageIcon size={18} />
                              
                              {t("нет превью")}
                            </span>
                          )}
                          <figcaption>
                            {index === 0 ? t("Было") : t("Стало")} ·{" "}
                            {item?.label ?? "—"}
                          </figcaption>
                        </figure>
                      );
                    })}
                  </div>

                  {diffMode === "metrics" ? (
                    <div className="kh-asset-compare-table">
                      <div className="is-head">
                        <span>{t("Метрика")}</span>
                        <span>{versionA?.label ?? "A"}</span>
                        <span>{versionB?.label ?? "B"}</span>
                        <span>Δ</span>
                      </div>
                      {METRIC_ROWS.map(([key, label]) => {
                        const left = metricValue(versionA, key);
                        const right = metricValue(versionB, key);
                        const delta =
                          left === null || right === null ? null : right - left;
                        return (
                          <div key={key}>
                            <span>{t(label)}</span>
                            <span>{left ?? "—"}</span>
                            <span>{right ?? "—"}</span>
                            <span
                              className={
                                delta === null || delta === 0
                                  ? "is-flat"
                                  : delta > 0
                                    ? "is-up"
                                    : "is-down"
                              }
                            >
                              {delta === null
                                ? "—"
                                : delta > 0
                                  ? `+${delta}`
                                  : String(delta)}
                            </span>
                          </div>
                        );
                      })}
                      <div>
                        <span>{t("Размер файла")}</span>
                        <span>{formatBytes(versionA?.file_size ?? 0)}</span>
                        <span>{formatBytes(versionB?.file_size ?? 0)}</span>
                        <span
                          className={
                            versionA && versionB && versionB.file_size === versionA.file_size
                              ? "is-flat"
                              : versionA && versionB && versionB.file_size > versionA.file_size
                                ? "is-up"
                                : "is-down"
                          }
                        >
                          {versionA && versionB
                            ? `${versionB.file_size >= versionA.file_size ? "+" : ""}${formatBytes(
                                versionB.file_size - versionA.file_size,
                              )}`
                            : "—"}
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div className="kh-asset-compare-table is-scene">
                      <div className="is-head">
                        <span>{t("Объект")}</span>
                        <span>{t("Изменение")}</span>
                      </div>
                      {sceneChanges.length ? (
                        sceneChanges.slice(0, 60).map((change) => (
                          <div key={change.name}>
                            <span>{change.name}</span>
                            <span className={`is-${change.status}`}>
                              {change.status === "added"
                                ? t("добавлен")
                                : change.status === "removed"
                                  ? t("удалён")
                                  : change.fields.join(", ") || t("изменён")}
                            </span>
                          </div>
                        ))
                      ) : (
                        <div>
                          <span>{t("Сцена не изменилась")}</span>
                          <span className="is-flat">—</span>
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}
            </section>
          </div>
        ) : null}
      </Modal>
    </section>
  );
}
