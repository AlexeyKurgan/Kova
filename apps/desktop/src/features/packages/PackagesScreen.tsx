import { useEffect, useMemo, useState } from "react";
import {
  Activity,
  Box,
  CheckCircle2,
  Clock3,
  Download,
  ExternalLink,
  Gamepad2,
  Globe2,
  Package,
  Power,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  Store,
  Trash2,
  Upload,
  Workflow,
  Wrench,
} from "lucide-react";
import { Modal } from "@mantine/core";
import {
  exportGodotProject,
  getEnginePaths,
  getGodotScene,
  getGodotScenes,
  getPackageMarketplace,
  getUnrealBridge,
  getUnityBridge,
  installUnrealBridge,
  installUnityBridge,
  importPackage,
  installPackage,
  installRemotePackage,
  listLedger,
  listPackages,
  runUnrealBridge,
  runUnityBridge,
  saveEnginePath,
  setPackageEnabled,
  uninstallPackage,
} from "../../lib/coreClient";
import { formatDate } from "../../lib/format";
import { t, tp } from "../../lib/i18n";
import { pickFile } from "../../lib/dialogs";
import { ENGINE_LABELS } from "../../lib/labels";
import type {
  Engine,
  GodotScene,
  GodotSceneIndex,
  KovaPackage,
  LedgerEvent,
  PackageMarketplace,
  RemotePackage,
  UnityBridgeStatus,
} from "../../lib/types";

type View = "installed" | "available" | "all" | "market";
type Sort = "status" | "name" | "tools" | "checks";
type Range = "day" | "week" | "month" | "year" | "all";

const TYPE_LABELS: Record<string, string> = {
  engine: "Движок",
  tool_adapter: "Инструмент",
  ai_provider: "AI-провайдер",
  check: "Проверки",
  task_template: "Шаблоны задач",
  importer_exporter: "Импорт/экспорт",
  ui_extension: "UI",
  mcp_bridge: "MCP",
  style: "Стиль",
  asset_pack: "Ассеты",
};

const PERMISSION_LABELS: Record<string, string> = {
  "project.read": "Чтение проекта",
  "project.write": "Запись в проект",
  "blender.run": "Запуск Blender",
  "engine.run": "Запуск движка",
  "cli.run": "Запуск CLI",
  network: "Сеть",
  clipboard: "Буфер обмена",
  notifications: "Уведомления",
  secrets: "Секреты",
  background: "Фон",
  ui: "UI",
};

const STATUS_LABELS: Record<KovaPackage["status"], string> = {
  installed: "Установлен",
  disabled: "Выключен",
  available: "Доступен",
  coming_soon: "Скоро",
};

const EVENT_LABELS: Record<string, string> = {
  "package.installed": "Установлен",
  "package.uninstalled": "Удалён",
  "package.enabled": "Включён",
  "package.disabled": "Выключен",
};

const INDEX_KEY = "kova.packageIndex";
const DEFAULT_INDEX_URL =
  "https://raw.githubusercontent.com/AlexeyKurgan/Kova/main/packages/index.json";

const RANGES: Array<[Range, string, number]> = [
  ["day", "24 часа", 86400_000],
  ["week", "7 дней", 7 * 86400_000],
  ["month", "30 дней", 30 * 86400_000],
  ["year", "Год", 365 * 86400_000],
  ["all", "Всё", 0],
];

const DONUT_COLORS = {
  installed: "#5cc8a1",
  available: "#6aa9ff",
  coming: "#d8a657",
};

function packageIcon(item: { type: string; id: string }) {
  if (item.type === "engine") return Gamepad2;
  if (item.type === "style") return Sparkles;
  if (item.type === "task_template") return Wrench;
  if (item.id === "kova-core") return ShieldCheck;
  return Package;
}

export default function PackagesScreen({
  initialQuery = "",
}: {
  initialQuery?: string;
}) {
  const [packages, setPackages] = useState<KovaPackage[]>([]);
  const [ledger, setLedger] = useState<LedgerEvent[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [view, setView] = useState<View>(initialQuery ? "all" : "installed");
  const [engine, setEngine] = useState("all");
  const [query, setQuery] = useState(initialQuery);
  const [sort, setSort] = useState<Sort>("status");
  const [range, setRange] = useState<Range>("all");
  const [eventsOpen, setEventsOpen] = useState(false);
  const [market, setMarket] = useState<PackageMarketplace | null>(null);
  const [marketUrl, setMarketUrl] = useState(
    () => window.localStorage.getItem(INDEX_KEY) ?? "",
  );
  const [marketLoading, setMarketLoading] = useState(false);
  const [marketError, setMarketError] = useState("");
  const [remoteBusy, setRemoteBusy] = useState<string | null>(null);
  const [scenesOpen, setScenesOpen] = useState(false);
  const [scenes, setScenes] = useState<GodotSceneIndex | null>(null);
  const [sceneDetail, setSceneDetail] = useState<GodotScene | null>(null);
  const [sceneBusy, setSceneBusy] = useState(false);
  const [sceneError, setSceneError] = useState("");
  const [godotPreset, setGodotPreset] = useState("Windows Desktop");
  const [godotOutput, setGodotOutput] = useState("build/game.exe");
  const [godotExportBusy, setGodotExportBusy] = useState(false);
  const [godotExportResult, setGodotExportResult] = useState("");
  const [godotExportError, setGodotExportError] = useState("");
  const [godotPath, setGodotPath] = useState("");
  const [godotPathBusy, setGodotPathBusy] = useState(false);
  const [godotPathSaved, setGodotPathSaved] = useState("");
  const [unityOpen, setUnityOpen] = useState(false);
  const [unityStatus, setUnityStatus] = useState<UnityBridgeStatus | null>(null);
  const [unityPath, setUnityPath] = useState("");
  const [unityData, setUnityData] = useState<unknown>(null);
  const [unityBusy, setUnityBusy] = useState("");
  const [unityError, setUnityError] = useState("");
  const [unrealOpen, setUnrealOpen] = useState(false);
  const [unrealStatus, setUnrealStatus] = useState<UnityBridgeStatus | null>(null);
  const [unrealData, setUnrealData] = useState<unknown>(null);
  const [unrealBusy, setUnrealBusy] = useState("");
  const [unrealError, setUnrealError] = useState("");

  useEffect(() => {
    if (!initialQuery) return;
    setQuery(initialQuery);
    setView("all");
  }, [initialQuery]);

  const refresh = async () => {
    setLoading(true);
    setError(null);
    try {
      const [rows, events] = await Promise.all([
        listPackages(),
        listLedger(300).catch(() => []),
      ]);
      setPackages(rows);
      setLedger(events);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось загрузить пакеты"));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => void refresh(), 25000);
    return () => window.clearInterval(timer);
  }, []);

  const loadMarket = async (value: string) => {
    setMarketLoading(true);
    setMarketError("");
    try {
      const data = await getPackageMarketplace(value.trim());
      setMarket(data);
      if (!value.trim()) setMarketUrl(data.index_url);
    } catch (err) {
      setMarket(null);
      setMarketError(
        err instanceof Error ? err.message : t("Не удалось загрузить индекс пакетов"),
      );
    } finally {
      setMarketLoading(false);
    }
  };

  const openMarket = () => {
    setView("market");
    if (!market && !marketLoading) void loadMarket(marketUrl);
  };

  const applyIndex = () => {
    const value = marketUrl.trim();
    if (value) window.localStorage.setItem(INDEX_KEY, value);
    else window.localStorage.removeItem(INDEX_KEY);
    void loadMarket(value);
  };

  const installRemote = async (item: RemotePackage) => {
    if (remoteBusy) return;
    setRemoteBusy(item.id);
    setMarketError("");
    try {
      await installRemotePackage({
        packageId: item.id,
        url: item.download_url,
        sha256: item.sha256,
        version: item.version,
      });
      await refresh();
      await loadMarket(market?.index_url ?? marketUrl);
    } catch (err) {
      setMarketError(
        err instanceof Error ? err.message : t("Не удалось установить пакет"),
      );
    } finally {
      setRemoteBusy(null);
    }
  };

  const engines = useMemo(
    () => [...new Set(packages.flatMap((item) => item.engines))].sort(),
    [packages],
  );

  const filtered = useMemo(() => {
    const search = query.trim().toLowerCase();
    const rows = packages.filter((item) => {
      if (view === "installed" && !item.installed) return false;
      if (view === "available" && item.installed) return false;
      if (engine !== "all" && !item.engines.includes(engine as Engine)) return false;
      if (!search) return true;
      return `${item.name} ${item.id} ${item.description} ${item.engines.join(" ")}`
        .toLowerCase()
        .includes(search);
    });
    return [...rows].sort((left, right) => {
      if (sort === "name") return left.name.localeCompare(right.name, "ru");
      if (sort === "tools") return right.tools.length - left.tools.length;
      if (sort === "checks") return right.checks.length - left.checks.length;
      const rank = (item: KovaPackage) =>
        item.status === "installed" ? 0 : item.status === "disabled" ? 1 : item.status === "available" ? 2 : 3;
      return rank(left) - rank(right) || left.name.localeCompare(right.name, "ru");
    });
  }, [engine, packages, query, sort, view]);

  const marketRows = useMemo(() => {
    if (!market) return [];
    const search = query.trim().toLowerCase();
    return market.packages.filter((item) => {
      if (engine !== "all" && !item.engines.includes(engine as Engine)) return false;
      if (!search) return true;
      return `${item.name} ${item.id} ${item.description} ${item.author} ${item.engines.join(" ")}`
        .toLowerCase()
        .includes(search);
    });
  }, [engine, market, query]);

  const installed = packages.filter((item) => item.installed);
  const available = packages.filter((item) => !item.installed && item.available);
  const coming = packages.filter((item) => !item.available);
  const updates = packages.filter((item) => item.update_available).length;
  const total = Math.max(1, packages.length);

  const donut = `conic-gradient(
    ${DONUT_COLORS.installed} 0 ${(installed.length / total) * 100}%,
    ${DONUT_COLORS.available} ${(installed.length / total) * 100}% ${((installed.length + available.length) / total) * 100}%,
    ${DONUT_COLORS.coming} ${((installed.length + available.length) / total) * 100}% 100%
  )`;

  const coverage = engines
    .map((value) => ({
      engine: value,
      count: installed.filter((item) => item.id !== "kova-core" && item.engines.includes(value)).length,
    }))
    .filter((item) => item.count > 0)
    .sort((left, right) => right.count - left.count)
    .slice(0, 6);
  const coverageMax = Math.max(1, ...coverage.map((item) => item.count));

  const packageEvents = useMemo(() => {
    const limit = RANGES.find(([value]) => value === range)?.[2] ?? 0;
    const now = Date.now();
    return ledger
      .filter((event) => event.type.startsWith("package."))
      .filter((event) => {
        if (limit === 0) return true;
        const stamp = Date.parse(event.at);
        return !Number.isNaN(stamp) && now - stamp <= limit;
      })
      .slice(0, 40);
  }, [ledger, range]);

  const importFromFile = async () => {
    if (importing) return;
    setError("");
    const path = await pickFile(t("Пакет Kova (.zip)"), ["zip"]);
    if (!path) return;
    setImporting(true);
    try {
      await importPackage(path);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось импортировать пакет"));
    } finally {
      setImporting(false);
    }
  };

  const run = async (id: string, action: () => Promise<unknown>) => {
    setBusy(id);
    setError(null);
    try {
      await action();
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Действие не выполнено"));
    } finally {
      setBusy(null);
    }
  };

  const openGodotScenes = async () => {
    setScenesOpen(true);
    setSceneDetail(null);
    setSceneError("");
    setSceneBusy(true);
    try {
      setScenes(await getGodotScenes());
      const paths = await getEnginePaths();
      setGodotPath(paths.paths.godot || "");
      setGodotPathSaved("");
    } catch (err) {
      setSceneError(err instanceof Error ? err.message : t("Не удалось прочитать сцены"));
    } finally {
      setSceneBusy(false);
    }
  };

  const openGodotScene = async (path: string) => {
    setSceneBusy(true);
    setSceneError("");
    try {
      setSceneDetail(await getGodotScene(path));
    } catch (err) {
      setSceneError(err instanceof Error ? err.message : t("Не удалось прочитать сцену"));
    } finally {
      setSceneBusy(false);
    }
  };

  const openUnityBridge = async () => {
    setUnityOpen(true);
    setUnityError("");
    setUnityBusy("status");
    try {
      setUnityStatus(await getUnityBridge());
    } catch (err) {
      setUnityError(err instanceof Error ? err.message : t("Не удалось открыть Unity bridge"));
    } finally {
      setUnityBusy("");
    }
  };

  const installUnity = async () => {
    setUnityBusy("install");
    setUnityError("");
    try {
      await installUnityBridge();
      setUnityStatus(await getUnityBridge());
    } catch (err) {
      setUnityError(err instanceof Error ? err.message : t("Не удалось установить Unity bridge"));
    } finally {
      setUnityBusy("");
    }
  };

  const runUnity = async (command: "project" | "scene" | "prefab") => {
    setUnityBusy(command);
    setUnityError("");
    setUnityData(null);
    try {
      const result = await runUnityBridge(command, command === "project" ? "" : unityPath.trim());
      setUnityData(result.data);
    } catch (err) {
      setUnityError(err instanceof Error ? err.message : t("Unity bridge не ответил"));
    } finally {
      setUnityBusy("");
    }
  };

  const openUnrealBridge = async () => {
    setUnrealOpen(true);
    setUnrealError("");
    setUnrealBusy("status");
    try {
      setUnrealStatus(await getUnrealBridge());
    } catch (err) {
      setUnrealError(err instanceof Error ? err.message : t("Не удалось открыть Unreal bridge"));
    } finally {
      setUnrealBusy("");
    }
  };

  const installUnreal = async () => {
    setUnrealBusy("install");
    setUnrealError("");
    try {
      await installUnrealBridge();
      setUnrealStatus(await getUnrealBridge());
    } catch (err) {
      setUnrealError(err instanceof Error ? err.message : t("Не удалось установить Unreal bridge"));
    } finally {
      setUnrealBusy("");
    }
  };

  const runUnreal = async (command: "project_info" | "level_actors" | "assets") => {
    setUnrealBusy(command);
    setUnrealError("");
    setUnrealData(null);
    try {
      const result = await runUnrealBridge(command);
      setUnrealData(result.data);
    } catch (err) {
      setUnrealError(err instanceof Error ? err.message : t("Unreal bridge не ответил"));
    } finally {
      setUnrealBusy("");
    }
  };

  const saveGodotPath = async () => {
    setGodotPathBusy(true);
    setGodotPathSaved("");
    setSceneError("");
    try {
      await saveEnginePath("godot", godotPath.trim());
      setGodotPathSaved(t("Путь сохранён."));
      setScenes(await getGodotScenes());
    } catch (err) {
      setSceneError(err instanceof Error ? err.message : t("Не удалось сохранить путь Godot"));
    } finally {
      setGodotPathBusy(false);
    }
  };

  const exportGodot = async () => {
    setGodotExportBusy(true);
    setGodotExportError("");
    setGodotExportResult("");
    try {
      const result = await exportGodotProject(godotPreset.trim(), godotOutput.trim());
      setGodotExportResult(
        result.ok
          ? t("Экспорт готов: {path} ({size} байт)", {
              path: result.output,
              size: result.size,
            })
          : t("Экспорт завершился с кодом {code}", { code: result.exit_code }),
      );
    } catch (err) {
      setGodotExportError(err instanceof Error ? err.message : t("Не удалось экспортировать Godot"));
    } finally {
      setGodotExportBusy(false);
    }
  };

  const sections: Array<[string, KovaPackage[]]> =
    view === "all"
      ? [
          [t("Установленные"), installed.filter((item) => filtered.includes(item))],
          [t("Доступные"), available.filter((item) => filtered.includes(item))],
          [t("Скоро"), coming.filter((item) => filtered.includes(item))],
        ]
      : [[view === "installed" ? t("Установленные") : t("Доступные"), filtered]];

  return (
    <section className="packages-screen pkg-v2">
      <div className="pkg-hero">
        <div className="pkg-hero-copy">
          <span className="pkg-kicker">
            <Package size={13} />
            {t("Пакеты проекта")}
          </span>
          <h1>{t("Инструменты под твой пайплайн")}</h1>
          <p>
            {t("Blender, Roblox и ядро уже включены. Остальные движки и расширения подключай по мере роста проекта — без лишних экранов.")}
          </p>
          <div className="pkg-hero-pills">
            <span>{installed.length} {t("установлено")}</span>
            <span>{available.length} {t("доступно")}</span>
            <span>{coming.length} {t("скоро")}</span>
            <span>{updates} {t("обновлений")}</span>
          </div>
        </div>
        <div className="pkg-hero-actions">
          <button
            type="button"
            className="btn btn-secondary"
            disabled={importing}
            onClick={() => void importFromFile()}
          >
            <Upload size={15} />
            {importing ? t("Импорт…") : t("Импорт пакета")}
          </button>
          <button type="button" className="btn btn-secondary" onClick={() => void refresh()}>
            <RefreshCw size={15} />
            {t("Проверить обновления")}
          </button>
        </div>
      </div>

      <div className="pkg-analytics">
        <article className="pkg-analytics-card pkg-donut-card">
          <div className="pkg-card-kicker">{t("Состав пакетов")}</div>
          <div className="pkg-donut-row">
            <div className="pkg-donut" style={{ background: donut }}>
              <div>
                <b>{packages.length}</b>
                <small>{t("пакетов")}</small>
              </div>
            </div>
            <div className="pkg-donut-legend">
              <span><i style={{ background: DONUT_COLORS.installed }} />{t("Установлено")} <b>{installed.length}</b></span>
              <span><i style={{ background: DONUT_COLORS.available }} />{t("Доступно")} <b>{available.length}</b></span>
              <span><i style={{ background: DONUT_COLORS.coming }} />{t("Скоро")} <b>{coming.length}</b></span>
            </div>
          </div>
        </article>

        <article className="pkg-analytics-card">
          <div className="pkg-card-kicker">
            <Gamepad2 size={12} />
            {t("Покрытие движков")}
          </div>
          <div className="pkg-coverage">
            {coverage.length === 0 ? (
              <p className="pkg-empty-inline">{t("Пока нет установленных engine-пакетов.")}</p>
            ) : (
              coverage.map((item) => (
                <div className="pkg-coverage-row" key={item.engine}>
                  <span>{ENGINE_LABELS[item.engine] ?? item.engine}</span>
                  <div>
                    <i style={{ width: `${(item.count / coverageMax) * 100}%` }} />
                  </div>
                  <b>{item.count}</b>
                </div>
              ))
            )}
          </div>
        </article>

        <article className="pkg-analytics-card">
          <div className="pkg-card-kicker">
            <Activity size={12} />
            {t("Активность пакетов")}
          </div>
          <div className="pkg-activity-summary">
            <b>{packageEvents.length}</b>
            <span>{t("событий за период")}</span>
          </div>
          <div className="pkg-range-chips">
            {RANGES.map(([value, label]) => (
              <button
                type="button"
                key={value}
                className={range === value ? "is-active" : ""}
                onClick={() => setRange(value)}
              >
                {t(label)}
              </button>
            ))}
          </div>
          <button type="button" className="agent-link pkg-events-link" onClick={() => setEventsOpen((value) => !value)}>
            {eventsOpen ? t("Скрыть журнал") : t("Открыть журнал")}
          </button>
        </article>
      </div>

      <div className="pkg-toolbar pkg-toolbar-v2">
        <div className="pkg-tabs">
          {(
            [
              ["installed", t("Установленные")],
              ["available", t("Доступные")],
              ["all", t("Все")],
              ["market", t("Маркетплейс")],
            ] as Array<[View, string]>
          ).map(([value, label]) => (
            <button
              type="button"
              key={value}
              className={`pkg-tab${view === value ? " is-active" : ""}`}
              onClick={() => (value === "market" ? openMarket() : setView(value))}
            >
              {t(label)}
            </button>
          ))}
        </div>
        <label className="pkg-search">
          <Search size={13} />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t("Найти пакет…")}
          />
        </label>
        <select
          className="filter-select"
          value={engine}
          onChange={(event) => setEngine(event.target.value)}
          aria-label={t("Движок пакета")}
        >
          <option value="all">{t("Все движки")}</option>
          {engines.map((value) => (
            <option key={value} value={value}>
              {ENGINE_LABELS[value as Engine] ?? value}
            </option>
          ))}
        </select>
        {view !== "market" ? (
          <select
            className="filter-select"
            value={sort}
            onChange={(event) => setSort(event.target.value as Sort)}
            aria-label={t("Сортировка пакетов")}
          >
            <option value="status">{t("По статусу")}</option>
            <option value="name">{t("По имени")}</option>
            <option value="tools">{t("По инструментам")}</option>
            <option value="checks">{t("По проверкам")}</option>
          </select>
        ) : null}
      </div>

      {initialQuery ? (
        <p className="pkg-focus-note">
          
          {t("Фильтр: «")}{initialQuery}{t("». MCP-серверы подключаются пакетами с типом MCP — установленный пакет появится в этом списке.")}
        </p>
      ) : null}

      {error ? <p className="modal-error resource-error">{error}</p> : null}
      {loading && packages.length === 0 ? (
        <p className="pkg-loading">{t("Загружаю пакеты…")}</p>
      ) : null}

      {eventsOpen ? (
        <div className="pkg-events">
          <div className="pkg-events-head">
            <span>{t("Журнал пакетов")}</span>
            <b>{packageEvents.length}</b>
          </div>
          {packageEvents.length === 0 ? (
            <p className="pkg-empty-inline">{t("Пока нет действий с пакетами за этот период.")}</p>
          ) : (
            <div className="pkg-events-list">
              {packageEvents.map((event) => (
                <div className="pkg-event-row" key={event.id}>
                  <span className="pkg-event-dot" />
                  <div>
                    <b>{String((event.data as { name?: string }).name || event.subject)}</b>
                    <small>{t(EVENT_LABELS[event.type] ?? event.type)}</small>
                  </div>
                  <span>{formatDate(event.at)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : null}

      {view === "market" ? (
        <section className="pkg-section pkg-market">
          <div className="pkg-section-head">
            <div>
              <h2>
                <Store size={13} /> {t("Маркетплейс")}
              </h2>
              <small>
                {market
                  ? `${market.name} · ${t("{count} из {total} пакетов", {
                      count: marketRows.length,
                      total: market.packages.length,
                    })}`
                  : t("Индекс сообщества по HTTPS")}
              </small>
            </div>
            <span>{market?.packages.length ?? 0}</span>
          </div>

          <div className="pkg-market-bar">
            <label>
              <Globe2 size={13} />
              <input
                value={marketUrl}
                placeholder={DEFAULT_INDEX_URL}
                onChange={(event) => setMarketUrl(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") applyIndex();
                }}
                aria-label={t("Адрес индекса пакетов")}
              />
            </label>
            <button
              type="button"
              className="btn btn-secondary btn-small"
              disabled={marketLoading}
              onClick={applyIndex}
            >
              <RefreshCw size={13} />
              {marketLoading ? t("Загрузка…") : t("Обновить индекс")}
            </button>
          </div>

          <p className="pkg-market-note">
            {t("Пакеты скачиваются только по HTTPS и проверяются по SHA256. Код пакетов не исполняется: манифест проходит ту же проверку, что и локальный импорт.")}
          </p>

          {marketError ? (
            <p className="modal-error resource-error">{marketError}</p>
          ) : null}
          {marketLoading && !market ? (
            <p className="pkg-loading">{t("Загружаю индекс…")}</p>
          ) : null}
          {market && marketRows.length === 0 ? (
            <p className="pkg-empty-inline">{t("В индексе пока нет подходящих пакетов.")}</p>
          ) : null}

          {marketRows.length > 0 ? (
            <div className="pkg-grid">
              {marketRows.map((item) => {
                const Icon = packageIcon(item);
                return (
                  <article className={`pkg-card is-${item.status}`} key={item.id}>
                    <div className="pkg-card-head">
                      <span className="pkg-icon">
                        <Icon size={20} />
                      </span>
                      <div className="pkg-title">
                        <b>{item.name}</b>
                        <small>
                          {t(TYPE_LABELS[item.type] ?? item.type)} · {item.author} ·{" "}
                          {item.version}
                        </small>
                      </div>
                      <span className="pkg-trust">
                        <Globe2 size={10} />
                        {item.builtin ? t("встроенный") : t("внешний")}
                      </span>
                    </div>

                    <p className="pkg-description">{t(item.description)}</p>

                    <div className="pkg-engines">
                      {item.engines.slice(0, 6).map((value) => (
                        <span key={value}>{ENGINE_LABELS[value] ?? value}</span>
                      ))}
                    </div>

                    <div className="pkg-permissions">
                      {item.permissions.slice(0, 5).map((value) => (
                        <span key={value}>{t(PERMISSION_LABELS[value] ?? value)}</span>
                      ))}
                    </div>

                    <div className="pkg-metrics">
                      <span>
                        <Wrench size={11} /> {item.tools.length} {t("инструментов")}
                      </span>
                      <span>
                        <ShieldCheck size={11} /> {item.checks.length} {t("проверок")}
                      </span>
                      <span>
                        <Box size={11} /> {item.templates.length} {t("шаблонов")}
                      </span>
                    </div>

                    <div className="pkg-market-meta">
                      <span>{t("SHA256 проверен")}</span>
                      {item.size ? (
                        <span>{(item.size / 1024).toFixed(1)} {t("КБ")}</span>
                      ) : null}
                      {item.homepage ? (
                        <a href={item.homepage} target="_blank" rel="noreferrer">
                          <ExternalLink size={11} /> {t("страница")}
                        </a>
                      ) : null}
                    </div>

                    <div className="pkg-actions">
                      {item.builtin ? (
                        <button
                          type="button"
                          className="btn btn-secondary btn-small"
                          disabled
                        >
                          <CheckCircle2 size={13} />
                          {t("Уже в Kova")}
                        </button>
                      ) : item.installed && !item.update_available ? (
                        <button
                          type="button"
                          className="btn btn-secondary btn-small"
                          disabled
                        >
                          <CheckCircle2 size={13} />
                          {t("Установлен {version}", { version: item.installed_version })}
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-primary btn-small"
                          disabled={remoteBusy !== null}
                          onClick={() => void installRemote(item)}
                        >
                          <Download size={13} />
                          {remoteBusy === item.id
                            ? t("Установка…")
                            : item.update_available
                              ? t("Обновить до {version}", { version: item.version })
                              : t("Установить")}
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          ) : null}
        </section>
      ) : null}

      {view !== "market" ? sections.map(([title, rows]) => (
        <section className="pkg-section" key={String(title)}>
          <div className="pkg-section-head">
            <div>
              <h2>{t(title)}</h2>
              <small>
                {rows.length}{" "}
                {tp(rows.length, ["пакет", "пакета", "пакетов"], "package", "packages")}
              </small>
            </div>
            <span>{rows.length}</span>
          </div>
          {rows.length === 0 ? (
            <p className="pkg-empty-inline">{t("Здесь пока пусто.")}</p>
          ) : (
            <div className="pkg-grid">
              {rows.map((item) => {
                const Icon = packageIcon(item);
                const coming = item.status === "coming_soon";
                const installedItem = item.installed;
                return (
                  <article className={`pkg-card is-${item.status}`} key={item.id}>
                    <div className="pkg-card-head">
                      <span className="pkg-icon">
                        <Icon size={20} />
                      </span>
                      <div className="pkg-title">
                        <b>{item.name}</b>
                        <small>
                          {t(TYPE_LABELS[item.type] ?? item.type)} · {item.author || "Kova"} · {item.version}
                          {item.trust === "remote"
                            ? ` · ${t("внешний")}`
                            : item.custom
                              ? ` · ${t("локальный")}`
                              : ""}
                        </small>
                      </div>
                      <span className={`pkg-status is-${item.status}`}>
                        {item.status === "installed" ? <CheckCircle2 size={11} /> : null}
                        {item.status === "coming_soon" ? <Clock3 size={11} /> : null}
                        {t(STATUS_LABELS[item.status])}
                      </span>
                    </div>

                    <p className="pkg-description">{t(item.description)}</p>

                    <div className="pkg-engines">
                      {item.engines.slice(0, 6).map((value) => (
                        <span key={value}>{ENGINE_LABELS[value] ?? value}</span>
                      ))}
                    </div>

                    <div className="pkg-permissions">
                      {item.permissions.slice(0, 5).map((value) => (
                        <span key={value}>{t(PERMISSION_LABELS[value] ?? value)}</span>
                      ))}
                    </div>

                    <div className="pkg-metrics">
                      <span><Wrench size={11} /> {item.tools.length} {t("инструментов")}</span>
                      <span><ShieldCheck size={11} /> {item.checks.length} {t("проверок")}</span>
                      <span><Box size={11} /> {item.templates.length} {t("шаблонов")}</span>
                    </div>

                    {item.engine_info ? (
                      <div
                        className={`pkg-engine-state${
                          item.engine_info.installed && item.engine_info.project_detected
                            ? " is-ready"
                            : item.engine_info.installed
                              ? " is-partial"
                              : ""
                        }`}
                        title={t(item.engine_info.message)}
                      >
                        <i />
                        <b>
                          {item.engine_info.installed
                            ? item.engine_info.version || t("Движок найден")
                            : t("Движок не найден")}
                        </b>
                        <small>
                          {item.engine_info.project_detected
                            ? t("проект найден")
                            : t("проект не найден")}
                        </small>
                        {item.engine_info.beta ? (
                          <span className="pkg-beta" title={t(item.engine_info.message)}>
                            {t("БЕТА")}
                          </span>
                        ) : null}
                      </div>
                    ) : null}

                    <div className="pkg-actions">
                      {coming ? (
                        <button type="button" className="btn btn-secondary btn-small" disabled>
                          <Clock3 size={13} />
                          {t("Скоро")}
                        </button>
                      ) : !installedItem ? (
                        <button
                          type="button"
                          className="btn btn-primary btn-small"
                          disabled={busy === item.id}
                          onClick={() => void run(item.id, () => installPackage(item.id))}
                        >
                          <Download size={13} />
                          {busy === item.id ? t("Установка…") : t("Установить")}
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            className="btn btn-secondary btn-small"
                            disabled={busy === item.id}
                            onClick={() => void run(item.id, () => setPackageEnabled(item.id, !item.enabled))}
                          >
                            <Power size={13} />
                            {item.enabled ? t("Выключить") : t("Включить")}
                          </button>
                          {item.id === "godot-core" ? (
                            <button
                              type="button"
                              className="btn btn-secondary btn-small"
                              onClick={() => void openGodotScenes()}
                            >
                              <Workflow size={13} />
                              {t("Сцены")}
                            </button>
                          ) : null}
                          {item.id === "unity-core" ? (
                            <button
                              type="button"
                              className="btn btn-secondary btn-small"
                              onClick={() => void openUnityBridge()}
                            >
                              <Workflow size={13} />
                              {t("Bridge")} · BETA
                            </button>
                          ) : null}
                          {item.id === "unreal-core" ? (
                            <button
                              type="button"
                              className="btn btn-secondary btn-small"
                              onClick={() => void openUnrealBridge()}
                            >
                              <Workflow size={13} />
                              {t("Bridge")} · BETA
                            </button>
                          ) : null}
                          {item.id !== "kova-core" ? (
                            <button
                              type="button"
                              className="btn btn-secondary btn-small"
                              disabled={busy === item.id}
                              onClick={() => void run(item.id, () => uninstallPackage(item.id))}
                            >
                              <Trash2 size={13} />
                              {t("Удалить")}
                            </button>
                          ) : null}
                        </>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )) : null}

      <Modal
        opened={scenesOpen}
        onClose={() => setScenesOpen(false)}
        title={t("Сцены Godot")}
        centered
        size="xl"
        classNames={{ content: "kh-modal", header: "kh-modal-head", title: "kh-modal-title" }}
      >
        <div className="godot-path">
          <label>
            <span>{t("Путь к Godot")}</span>
            <input
              value={godotPath}
              onChange={(event) => setGodotPath(event.currentTarget.value)}
              placeholder="C:\\Tools\\Godot\\Godot.exe"
            />
          </label>
          <button
            type="button"
            className="btn btn-secondary btn-small"
            disabled={godotPathBusy || !godotPath.trim()}
            onClick={() => void saveGodotPath()}
          >
            {godotPathBusy ? t("Сохраняю…") : t("Сохранить путь")}
          </button>
          {godotPathSaved ? <small>{godotPathSaved}</small> : null}
        </div>
        {sceneError ? <div className="kh-assets-error">{sceneError}</div> : null}
        {sceneBusy ? (
          <div className="kh-assets-empty">
            <RefreshCw size={16} className="kh-spin" />
            <span>{t("Читаю сцены…")}</span>
          </div>
        ) : null}
        {!sceneBusy && !sceneDetail && scenes ? (
          scenes.scenes.length === 0 ? (
            <small>{t("В проекте нет .tscn сцен.")}</small>
          ) : (
            <div className="godot-scene-list">
              {scenes.scenes.map((scene) => (
                <button
                  type="button"
                  className="godot-scene-row"
                  key={scene.path}
                  onClick={() => void openGodotScene(scene.path)}
                >
                  <b>{scene.path}</b>
                  <span>
                    {scene.nodes.length} {t("узлов")} · {scene.scripts.length}{" "}
                    {t("скриптов")} · {scene.instanced_scenes.length}{" "}
                    {t("инстансов")}
                  </span>
                </button>
              ))}
            </div>
          )
        ) : null}
        {sceneDetail ? (
          <div className="godot-scene-detail">
            <div className="godot-scene-detail-head">
              <button type="button" className="btn btn-secondary btn-small" onClick={() => setSceneDetail(null)}>
                {t("Назад к сценам")}
              </button>
              <b>{sceneDetail.path}</b>
            </div>
            <div className="godot-scene-tree">
              {sceneDetail.nodes.map((node) => (
                <div className="godot-scene-node" key={`${node.path}-${node.name}`}>
                  <code>{node.name}</code>
                  <span>{node.type || "Instance"}</span>
                  {node.script.kind ? <i>{t("скрипт")}</i> : null}
                  {node.instance.kind ? <i>{t("инстанс")}</i> : null}
                </div>
              ))}
            </div>
            {sceneDetail.connections.length ? (
              <div className="godot-scene-connections">
                <b>{t("Сигналы")}</b>
                {sceneDetail.connections.map((connection, index) => (
                  <code key={`${connection.signal}-${index}`}>
                    {connection.from} → {connection.to}.{connection.method} ({connection.signal})
                  </code>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
        <div className="godot-export">
          <b>{t("Экспорт Godot")}</b>
          <div className="project-profile-pair">
            <input
              value={godotPreset}
              onChange={(event) => setGodotPreset(event.currentTarget.value)}
              placeholder={t("Пресет")}
            />
            <input
              value={godotOutput}
              onChange={(event) => setGodotOutput(event.currentTarget.value)}
              placeholder="build/game.exe"
            />
            <button
              type="button"
              className="btn btn-secondary btn-small"
              disabled={godotExportBusy || !godotPreset.trim() || !godotOutput.trim()}
              onClick={() => void exportGodot()}
            >
              {godotExportBusy ? t("Экспортирую…") : t("Экспорт")}
            </button>
          </div>
          {godotExportError ? <div className="kh-assets-error">{godotExportError}</div> : null}
          {godotExportResult ? <small>{godotExportResult}</small> : null}
        </div>
      </Modal>

      <Modal
        opened={unityOpen}
        onClose={() => setUnityOpen(false)}
        title={`Unity Bridge · ${t("БЕТА")}`}
        centered
        size="lg"
        classNames={{ content: "kh-modal", header: "kh-modal-head", title: "kh-modal-title" }}
      >
        <div className="unity-bridge">
          <div className="unity-bridge-warning">
            {t("Мост только читает проект. Сцены и prefab'ы проверяй в Unity Editor.")}
          </div>
          {unityError ? <div className="kh-assets-error">{unityError}</div> : null}
          {unityBusy === "status" ? (
            <small>{t("Проверяю мост…")}</small>
          ) : unityStatus ? (
            <>
              <div className="dependency-summary">
                <span>
                  {t("Версия")}: {unityStatus.bridge_version}
                </span>
                <span>
                  {t("Установлен")}: {unityStatus.installed ? t("да") : t("нет")}
                </span>
              </div>
              <div className="kh-modal-actions">
                {!unityStatus.installed ? (
                  <button
                    type="button"
                    className="btn btn-primary btn-small"
                    disabled={Boolean(unityBusy)}
                    onClick={() => void installUnity()}
                  >
                    {unityBusy === "install" ? t("Устанавливаю…") : t("Установить мост")}
                  </button>
                ) : null}
                <button
                  type="button"
                  className="btn btn-secondary btn-small"
                  disabled={Boolean(unityBusy)}
                  onClick={() => void runUnity("project")}
                >
                  {unityBusy === "project" ? t("Читаю…") : t("Инфо проекта")}
                </button>
              </div>
              <label className="style-field is-wide">
                <span>{t("Путь к сцене или prefab")}</span>
                <input
                  value={unityPath}
                  onChange={(event) => setUnityPath(event.currentTarget.value)}
                  placeholder="Assets/Scenes/Main.unity"
                />
              </label>
              <div className="kh-modal-actions">
                <button
                  type="button"
                  className="btn btn-secondary btn-small"
                  disabled={Boolean(unityBusy) || !unityPath.trim()}
                  onClick={() => void runUnity("scene")}
                >
                  {unityBusy === "scene" ? t("Читаю…") : t("Дерево сцены")}
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-small"
                  disabled={Boolean(unityBusy) || !unityPath.trim()}
                  onClick={() => void runUnity("prefab")}
                >
                  {unityBusy === "prefab" ? t("Читаю…") : t("Дерево prefab")}
                </button>
              </div>
              {unityData ? (
                <pre className="unity-bridge-json">
                  {JSON.stringify(unityData, null, 2)}
                </pre>
              ) : null}
            </>
          ) : null}
        </div>
      </Modal>

      <Modal
        opened={unrealOpen}
        onClose={() => setUnrealOpen(false)}
        title={`Unreal Bridge · ${t("БЕТА")}`}
        centered
        size="lg"
        classNames={{ content: "kh-modal", header: "kh-modal-head", title: "kh-modal-title" }}
      >
        <div className="unity-bridge">
          <div className="unity-bridge-warning">
            {t("Мост только читает уровень и ассеты. Blueprints и уровни проверяй в Unreal Editor.")}
          </div>
          {unrealError ? <div className="kh-assets-error">{unrealError}</div> : null}
          {unrealBusy === "status" ? (
            <small>{t("Проверяю мост…")}</small>
          ) : unrealStatus ? (
            <>
              <div className="dependency-summary">
                <span>
                  {t("Версия")}: {unrealStatus.bridge_version}
                </span>
                <span>
                  {t("Установлен")}: {unrealStatus.installed ? t("да") : t("нет")}
                </span>
              </div>
              <div className="kh-modal-actions">
                {!unrealStatus.installed ? (
                  <button
                    type="button"
                    className="btn btn-primary btn-small"
                    disabled={Boolean(unrealBusy)}
                    onClick={() => void installUnreal()}
                  >
                    {unrealBusy === "install" ? t("Устанавливаю…") : t("Установить мост")}
                  </button>
                ) : null}
                <button
                  type="button"
                  className="btn btn-secondary btn-small"
                  disabled={Boolean(unrealBusy)}
                  onClick={() => void runUnreal("project_info")}
                >
                  {unrealBusy === "project_info" ? t("Читаю…") : t("Инфо проекта")}
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-small"
                  disabled={Boolean(unrealBusy)}
                  onClick={() => void runUnreal("level_actors")}
                >
                  {unrealBusy === "level_actors" ? t("Читаю…") : t("Акторы уровня")}
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-small"
                  disabled={Boolean(unrealBusy)}
                  onClick={() => void runUnreal("assets")}
                >
                  {unrealBusy === "assets" ? t("Читаю…") : t("Ассеты /Game")}
                </button>
              </div>
              {unrealData ? (
                <pre className="unity-bridge-json">
                  {JSON.stringify(unrealData, null, 2)}
                </pre>
              ) : null}
            </>
          ) : null}
        </div>
      </Modal>
    </section>
  );
}
