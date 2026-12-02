import { useEffect, useRef, useState } from "react";
import { ActionIcon, Button, Menu, Modal, Text, Tooltip } from "@mantine/core";
import {
  Bot,
  Boxes,
  Check,
  ChevronDown,
  CircleHelp,
  Copy,
  ExternalLink,
  Gauge,
  History,
  KeyRound,
  Plus,
  Power,
  RefreshCw,
  Route,
  Server,
  Settings2,
  Sparkles,
  Star,
  Terminal,
  Trash2,
} from "lucide-react";
import ProviderIcon from "../components/ProviderIcon";
import { useConfirm } from "../components/ConfirmProvider";
import { providerBrand } from "../lib/brands";
import {
  checkProvider,
  cleanupAgentHistory,
  deleteProvider,
  getAgentRouting,
  getAgentUsage,
  listRecentAiRuns,
  saveAgentRouting,
  updateProvider,
  updateProject,
} from "../lib/coreClient";
import { formatDate, uiLocale } from "../lib/format";
import type {
  AgentRouting,
  AgentUsage,
  AiRun,
  ProjectResponse,
  ProviderCatalogItem,
  ProviderInfo,
} from "../lib/types";
import AgentCreateModal from "./AgentCreateModal";
import AgentModelPicker from "./AgentModelPicker";
import McpPanel from "./McpPanel";
import ProviderAdvanced from "./ProviderAdvanced";
import ProviderCatalogModal from "./ProviderCatalogModal";
import ProviderChooserModal from "./ProviderChooserModal";
import ProviderConnectModal from "./ProviderConnectModal";
import { t } from "../lib/i18n";

type AgentsTab = "providers" | "routing" | "usage" | "history" | "mcp";

type Props = {
  providers: ProviderInfo[];
  defaultProvider: string;
  project?: ProjectResponse | null;
  onRefresh: () => Promise<unknown> | void;
  onOpenPackages?: (query?: string) => void;
  onOpenTask?: (taskId: string) => void;
};

const RUN_LABELS: Record<string, string> = {
  queued: "В очереди",
  running: "Выполняется",
  waiting_approval: "Ждёт подтверждения",
  succeeded: "Готово",
  failed: "Ошибка",
  cancelled: "Отменён",
  interrupted: "Прерван",
};


export default function AgentsPreview({
  providers,
  defaultProvider,
  project,
  onRefresh,
  onOpenPackages,
  onOpenTask,
}: Props) {
  const confirm = useConfirm();
  const [tab, setTab] = useState<AgentsTab>("providers");
  const [busy, setBusy] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [expanded, setExpanded] = useState("");
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [chooserOpen, setChooserOpen] = useState(false);
  const [connectPreset, setConnectPreset] = useState<ProviderCatalogItem | null>(
    null,
  );
  const [modelPickerProvider, setModelPickerProvider] = useState<ProviderInfo | null>(
    null,
  );
  const [createMode, setCreateMode] = useState<"cli" | "api" | null>(null);
  const [createPreset, setCreatePreset] = useState<ProviderCatalogItem | null>(
    null,
  );
  const [createApiUrl, setCreateApiUrl] = useState("");
  const [notice, setNotice] = useState("");
  const [noticeHelp, setNoticeHelp] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [copied, setCopied] = useState("");
  const [routing, setRouting] = useState<AgentRouting>({ rules: [], roles: [] });
  const [usage, setUsage] = useState<AgentUsage | null>(null);
  const [runs, setRuns] = useState<AiRun[]>([]);
  const [insightsBusy, setInsightsBusy] = useState(false);
  const [routingBusy, setRoutingBusy] = useState(false);
  const [routingNote, setRoutingNote] = useState("");
  const [ruleTag, setRuleTag] = useState("");
  const [ruleProvider, setRuleProvider] = useState("");
  const [roleName, setRoleName] = useState("");
  const [rolePrompt, setRolePrompt] = useState("");
  const [roleProvider, setRoleProvider] = useState("");
  const [budgetDraft, setBudgetDraft] = useState(
    project?.project.token_budget ?? 0,
  );
  const [slotsBusy, setSlotsBusy] = useState(false);
  const [cleanupBusy, setCleanupBusy] = useState(false);
  const [historyNote, setHistoryNote] = useState("");
  const [insightsVersion, setInsightsVersion] = useState(0);
  const [mcpRefreshKey, setMcpRefreshKey] = useState(0);
  const insightsManual = useRef(false);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(""), 4000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    setBudgetDraft(project?.project.token_budget ?? 0);
  }, [project?.project.token_budget]);

  useEffect(() => {
    let alive = true;
    setInsightsBusy(true);
    void Promise.all([
      getAgentRouting().catch(() => ({ rules: [], roles: [] })),
      getAgentUsage().catch(() => null),
      listRecentAiRuns(24).catch(() => []),
    ]).then(([routingData, usageData, runRows]) => {
      if (!alive) return;
      setRouting(routingData);
      setUsage(usageData);
      setRuns(runRows);
      setInsightsBusy(false);
      if (insightsManual.current) {
        insightsManual.current = false;
        setNotice(t("Данные обновлены."));
      }
    });
    return () => {
      alive = false;
    };
  }, [insightsVersion]);

  const providerName = (id: string) =>
    providers.find((provider) => provider.id === id)?.name || id;

  const persistRouting = async (next: AgentRouting) => {
    setRoutingBusy(true);
    setRoutingNote("");
    try {
      setRouting(await saveAgentRouting(next));
    } catch (err) {
      setRoutingNote(
        err instanceof Error ? err.message : t("Не удалось сохранить маршрутизацию"),
      );
    } finally {
      setRoutingBusy(false);
    }
  };

  const addRule = async () => {
    const providerId = ruleProvider || providers[0]?.id || "";
    if (!ruleTag.trim() || !providerId) return;
    await persistRouting({
      ...routing,
      rules: [
        ...routing.rules,
        { id: "", tag: ruleTag.trim(), provider_id: providerId },
      ],
    });
    setRuleTag("");
  };

  const addRole = async () => {
    if (!roleName.trim()) return;
    await persistRouting({
      ...routing,
      roles: [
        ...routing.roles,
        {
          id: "",
          name: roleName.trim(),
          prompt: rolePrompt.trim(),
          provider_id: roleProvider,
        },
      ],
    });
    setRoleName("");
    setRolePrompt("");
    setRoleProvider("");
  };

  const applySafeDefaults = async () => {
    if (!project) return;
    setSlotsBusy(true);
    setError("");
    try {
      await updateProject({
        isolation: project.git_repo ? "worktree" : "sandbox",
        max_parallel_runs: 1,
        token_budget: 0,
        local_only: false,
        egress_guard: true,
      });
      onRefresh();
      setNotice(
        t("Безопасные настройки применены: изоляция, 1 запуск, сетевой щит включён."),
      );
      setNoticeHelp(false);
      setInsightsVersion((value) => value + 1);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t("Не удалось применить настройки"),
      );
    } finally {
      setSlotsBusy(false);
    }
  };

  const saveBudget = async () => {
    setSlotsBusy(true);
    setError("");
    try {
      await updateProject({ token_budget: Math.max(0, Math.round(budgetDraft)) });
      onRefresh();
      setNotice(t("Лимит токенов проекта сохранён."));
      setInsightsVersion((value) => value + 1);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t("Не удалось сохранить лимит"),
      );
    } finally {
      setSlotsBusy(false);
    }
  };

  const refreshInsights = () => {
    insightsManual.current = true;
    setInsightsVersion((value) => value + 1);
  };

  const removeProvider = async (provider: ProviderInfo) => {
    const ok = await confirm({
      title: t("Удалить провайдера?"),
      message: t("«{name}» будет удалён из Kova.", { name: provider.name }),
      details:
        provider.kind === "api"
          ? [t("Сохранённый API-ключ будет удалён."), t("История запусков останется.")]
          : [t("CLI и его логин на компьютере не затрагиваются."), t("История запусков останется.")],
      confirmLabel: t("Удалить"),
      danger: true,
    });
    if (!ok) return;
    setError("");
    try {
      await deleteProvider(provider.id);
      onRefresh();
      setNotice(t("{name} удалён.", { name: provider.name }));
      setNoticeHelp(false);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t("Не удалось удалить провайдера"),
      );
    }
  };

  const cleanupHistory = async () => {
    const ok = await confirm({
      title: t("Очистить историю?"),
      message: t("Старые запуски, сессии, логи, патчи и worktree будут удалены."),
      details: [
        t("Останутся последние 50 запусков."),
        t("Снапшоты и файлы проекта не удаляются."),
      ],
      confirmLabel: t("Очистить"),
      danger: true,
    });
    if (!ok) return;
    setCleanupBusy(true);
    setHistoryNote("");
    try {
      const result = await cleanupAgentHistory(50);
      setHistoryNote(
        t("Удалено: запусков {runs}, сессий {sessions}, логов {logs}, патчей {patches}.", { runs: result.runs_removed, sessions: result.sessions_removed, logs: result.logs_removed, patches: result.diffs_removed }),
      );
      setInsightsVersion((value) => value + 1);
    } catch (err) {
      setHistoryNote(
        err instanceof Error ? err.message : t("Не удалось очистить историю"),
      );
    } finally {
      setCleanupBusy(false);
    }
  };

  const openCreate = (mode: "cli" | "api", apiUrl = "") => {
    setCreatePreset(null);
    setCreateApiUrl(apiUrl);
    setCreateMode(mode);
  };

  const openCatalogPreset = (preset: ProviderCatalogItem) => {
    setCatalogOpen(false);
    const local = ["ollama", "lmstudio", "vllm"].includes(preset.id);
    const simple = ["openai", "anthropic", "google"].includes(preset.style) && !local;
    if (!simple) {
      setCreatePreset(preset);
      setCreateApiUrl(preset.api_url);
      setCreateMode("api");
      return;
    }
    setConnectPreset(preset);
  };

  const openProvider = (providerId: string) => {
    setExpanded(providerId);
    window.setTimeout(() => {
      document
        .getElementById(`kh-agent-${providerId}`)
        ?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 80);
  };

  const save = async (provider: ProviderInfo, patch: Record<string, unknown>, key: string) => {
    setBusy(key);
    setError("");
    try {
      await updateProvider(provider.id, patch);
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось сохранить настройки"));
    } finally {
      setBusy("");
    }
  };

  const copy = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(value);
      window.setTimeout(() => setCopied(""), 1600);
    } catch {
      setCopied("");
    }
  };

  const openUrl = async (url: string) => {
    if (!url) return;
    try {
      const { open } = await import("@tauri-apps/plugin-shell");
      await open(url);
    } catch {
      window.open(url, "_blank");
    }
  };

  const check = async (provider: ProviderInfo) => {
    setBusy(`check-${provider.id}`);
    setError("");
    try {
      const checked = await checkProvider(provider.id);
      onRefresh();
      if (!checked.installed) {
        setNotice(
          t("{name} не найден. Если CLI уже установлен — полностью перезапусти Kova: PATH читается при старте.", { name: provider.name }),
        );
        setNoticeHelp(true);
      } else {
        setNotice(t("{name} доступен.", { name: provider.name }));
        setNoticeHelp(false);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Проверка не удалась"));
    } finally {
      setBusy("");
    }
  };

  const refreshAll = async () => {
    if (refreshing) return;
    setRefreshing(true);
    setError("");
    const started = Date.now();
    try {
      const result = await onRefresh();
      if (result === false) {
        setError(t("Не удалось обновить данные. Проверь соединение с ядром."));
        return;
      }
      const wait = Math.max(0, 450 - (Date.now() - started));
      if (wait > 0) {
        await new Promise<void>((resolve) => window.setTimeout(resolve, wait));
      }
      setNotice(t("Данные обновлены."));
      setNoticeHelp(false);
      setMcpRefreshKey((value) => value + 1);
      setInsightsVersion((value) => value + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось обновить данные"));
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <section className="kh-agents">
      <header className="kh-agents-head">
        <div>
          <span className="kh-eyebrow">
            <Bot size={13} />
            {t("ИНСТРУМЕНТЫ")}
          </span>
          <h1>{t("Агенты")}</h1>
          <p>
            {t("Модель, effort и статус провайдеров. Для конкретной задачи профиль можно переопределить в Task Canvas.")}
          </p>
          <button
            type="button"
            className="kh-agents-help-link"
            onClick={() => setHelpOpen(true)}
          >
            <CircleHelp size={12} />
            {t("Не видит CLI?")}
          </button>
        </div>
        <div className="kh-agents-actions">
          <Menu position="bottom-end" width={300} shadow="md">
            <Menu.Target>
              <Button
                color="kova"
                size="compact-md"
                leftSection={<Plus size={13} />}
                rightSection={<ChevronDown size={12} />}
              >
                {t("Добавить")}
              </Button>
            </Menu.Target>
            <Menu.Dropdown className="kh-menu kh-add-menu">
              <Menu.Label>{t("AI-модели")}</Menu.Label>
              <Menu.Item
                leftSection={<KeyRound size={15} />}
                onClick={() => setCatalogOpen(true)}
              >
                <span className="kh-add-item">
                  <b>{t("Подключить по API-ключу")}</b>
                  <small>{t("Google, OpenAI, Claude, DeepSeek и другие")}</small>
                </span>
              </Menu.Item>
              <Menu.Item
                leftSection={<Terminal size={15} />}
                onClick={() => openCreate("cli")}
              >
                <span className="kh-add-item">
                  <b>{t("Установленный CLI")}</b>
                  <small>OpenCode, Codex, Claude Code, Gemini CLI</small>
                </span>
              </Menu.Item>
              <Menu.Item
                leftSection={<Settings2 size={15} />}
                onClick={() => openCreate("api")}
              >
                <span className="kh-add-item">
                  <b>{t("Своя API-модель")}</b>
                  <small>{t("Свой endpoint, прокси, self-hosted")}</small>
                </span>
              </Menu.Item>
              <Menu.Item
                leftSection={<Server size={15} />}
                onClick={() =>
                  openCreate("api", "http://127.0.0.1:11434/v1/chat/completions")
                }
              >
                <span className="kh-add-item">
                  <b>{t("Локальная модель")}</b>
                  <small>{t("Ollama / LM Studio, без ключа")}</small>
                </span>
              </Menu.Item>
              <Menu.Divider />
              <Menu.Label>{t("Инструменты")}</Menu.Label>
              <Menu.Item
                leftSection={<Boxes size={15} />}
                onClick={() => setTab("mcp")}
              >
                <span className="kh-add-item">
                  <b>{t("MCP-инструменты")}</b>
                  <small>{t("Браузер, Git, файлы — не модель")}</small>
                </span>
              </Menu.Item>
              <Menu.Divider />
              <Menu.Item
                leftSection={<CircleHelp size={15} />}
                onClick={() => setChooserOpen(true)}
              >
                <span className="kh-add-item">
                  <b>{t("Помоги выбрать")}</b>
                  <small>{t("Подскажем, что подходит именно тебе")}</small>
                </span>
              </Menu.Item>
            </Menu.Dropdown>
          </Menu>
          <Button
            variant="default"
            size="compact-md"
            leftSection={<Sparkles size={13} />}
            loading={slotsBusy}
            disabled={!project}
            onClick={() => void applySafeDefaults()}
          >
            {t("Настроить за меня")}
          </Button>
          <Tooltip label={t("Обновить данные")}>
            <ActionIcon
              variant="default"
              size={30}
              loading={refreshing}
              aria-label={t("Обновить данные")}
              onClick={() => void refreshAll()}
            >
              <RefreshCw size={14} />
            </ActionIcon>
          </Tooltip>
        </div>
      </header>

      {error ? <div className="kh-files-error">{error}</div> : null}
      {notice ? (
        <div className="kh-agent-notice">
          <span>{notice}</span>
          {noticeHelp ? (
            <button type="button" onClick={() => setHelpOpen(true)}>
              {t("Как исправить")}
            </button>
          ) : null}
        </div>
      ) : null}

      <div className="kh-agents-tabs">
        {(
          [
            ["providers", t("Провайдеры"), Terminal],
            ["routing", t("Маршрутизация"), Route],
            ["usage", t("Использование"), Gauge],
            ["history", t("История"), History],
            ["mcp", "MCP", Server],
          ] as Array<[AgentsTab, string, typeof Terminal]>
        ).map(([id, label, Icon]) => (
          <button
            type="button"
            key={id}
            className={tab === id ? "is-active" : ""}
            onClick={() => setTab(id)}
          >
            <Icon size={14} />
            {t(label)}
            {id === "routing" && routing.rules.length + routing.roles.length > 0 ? (
              <i>{routing.rules.length + routing.roles.length}</i>
            ) : null}
          </button>
        ))}
      </div>

      {tab === "providers" ? (
        <>
      {providers.length === 0 ? (
        <div className="kh-agents-onboarding">
          <b>{t("С чего начать?")}</b>
          <p>
            
            {t("Сначала подключи AI-модель. MCP-инструменты можно добавить позже — для работы с проектом они не обязательны.")}
          </p>
          <div>
            <Button
              color="kova"
              size="xs"
              leftSection={<KeyRound size={13} />}
              onClick={() => setCatalogOpen(true)}
            >
              
              {t("Подключить по API-ключу")}
            </Button>
            <Button
              variant="default"
              size="xs"
              leftSection={<Terminal size={13} />}
              onClick={() => openCreate("cli")}
            >
              
              {t("У меня установлен CLI")}
            </Button>
            <Button
              variant="default"
              size="xs"
              leftSection={<Server size={13} />}
              onClick={() =>
                openCreate("api", "http://127.0.0.1:11434/v1/chat/completions")
              }
            >
              
              {t("Локальная модель")}
            </Button>
          </div>
        </div>
      ) : null}
      <div className="kh-agents-grid">
        {[...providers]
          .sort((left, right) => {
            const leftMain = left.id === defaultProvider || left.default;
            const rightMain = right.id === defaultProvider || right.default;
            if (leftMain !== rightMain) return leftMain ? -1 : 1;
            if (left.installed !== right.installed) return left.installed ? -1 : 1;
            return left.name.localeCompare(right.name);
          })
          .map((provider) => {
          const main = provider.id === defaultProvider || provider.default;
          return (
            <article
              id={`kh-agent-${provider.id}`}
              className={`kh-agent-card${main ? " is-default" : ""}${
                provider.enabled ? "" : " is-disabled"
              }`}
              key={provider.id}
            >
              <div className="kh-agent-card-head">
                <span className="kh-agent-logo">
                  <ProviderIcon
                    id={provider.catalog_id || provider.id}
                    brand={
                      providerBrand(provider.catalog_id || provider.id) ??
                      providerBrand(provider.id) ??
                      undefined
                    }
                    size={22}
                  />
                </span>
                <div>
                  <b>{provider.name}</b>
                  <small>
                    {provider.kind === "api" ? "API" : "CLI"} ·{" "}
                    {provider.installed ? t("доступен") : t("не найден")}
                    {provider.version ? ` · ${provider.version}` : ""}
                  </small>
                </div>
                {main ? (
                  <span className="kh-agent-default">
                    <Star size={11} />
                    {t("Основной")}
                  </span>
                ) : null}
              </div>

              {provider.kind !== "api" && !provider.installed ? (
                <div className="kh-agent-setup">
                  <b>{t("Как подключить")}</b>
                  {provider.install_command ? (
                    <button
                      type="button"
                      className="kh-agent-setup-row"
                      onClick={() => void copy(provider.install_command)}
                      title={t("Скопировать команду установки")}
                    >
                      <span>{t("Установка")}</span>
                      <code>{t(provider.install_command)}</code>
                      {copied === provider.install_command ? (
                        <Check size={12} />
                      ) : (
                        <Copy size={12} />
                      )}
                    </button>
                  ) : null}
                  {provider.auth_command ? (
                    <button
                      type="button"
                      className="kh-agent-setup-row"
                      onClick={() => void copy(provider.auth_command)}
                      title={t("Скопировать команду авторизации")}
                    >
                      <span>{t("Вход")}</span>
                      <code>{t(provider.auth_command)}</code>
                      {copied === provider.auth_command ? (
                        <Check size={12} />
                      ) : (
                        <Copy size={12} />
                      )}
                    </button>
                  ) : null}
                  {provider.url ? (
                    <button
                      type="button"
                      className="kh-agent-setup-docs"
                      onClick={() => void openUrl(provider.url)}
                    >
                      {t("Документация и установка")}
                      <ExternalLink size={12} />
                    </button>
                  ) : null}
                  <small>
                    {t("После установки полностью перезапусти Kova — PATH читается при старте.")}
                  </small>
                </div>
              ) : null}

              <button
                type="button"
                className="kh-agent-model-trigger"
                disabled={!provider.installed || !provider.models.length}
                onClick={() => setModelPickerProvider(provider)}
              >
                <span>{t("Модель и рассуждение")}</span>
                <b>{provider.default_model || t("Выбери модель")}</b>
                <small>
                  {provider.default_effort || "auto"} · {provider.models.length} {t("моделей")}
                </small>
                <ChevronDown size={14} />
              </button>

              <div className="kh-agent-meta">
                <span>{provider.models.length} {t("моделей")}</span>
                <span>
                  timeout {Math.round((provider.timeout || 0) / 60)} {t("мин")}
                </span>
                {provider.token_budget > 0 ? (
                  <span>{t("бюджет")} {provider.token_budget.toLocaleString(uiLocale())}</span>
                ) : null}
                {provider.path ? (
                  <span className="kh-agent-path" title={provider.path}>
                    {provider.path}
                  </span>
                ) : null}
              </div>

              <div className="kh-agent-actions">
                {!main ? (
                  <Button
                    variant="default"
                    size="xs"
                    leftSection={<Check size={13} />}
                    loading={busy === `default-${provider.id}`}
                    disabled={!provider.installed}
                    onClick={() =>
                      void save(
                        provider,
                        { set_default: true },
                        `default-${provider.id}`,
                      )
                    }
                  >
                    {t("Сделать основным")}
                  </Button>
                ) : null}
                <Button
                  variant="default"
                  size="xs"
                  leftSection={<Power size={13} />}
                  loading={busy === `enabled-${provider.id}`}
                  onClick={() =>
                    void save(
                      provider,
                      { enabled: !provider.enabled },
                      `enabled-${provider.id}`,
                    )
                  }
                >
                  {provider.enabled ? t("Выключить") : t("Включить")}
                </Button>
                <Button
                  variant="default"
                  size="xs"
                  leftSection={<Settings2 size={13} />}
                  loading={busy === `check-${provider.id}`}
                  onClick={() => void check(provider)}
                >
                  {t("Проверить")}
                </Button>
                <Button
                  variant={expanded === provider.id ? "light" : "subtle"}
                  size="xs"
                  leftSection={<Terminal size={13} />}
                  onClick={() =>
                    setExpanded((current) =>
                      current === provider.id ? "" : provider.id,
                    )
                  }
                >
                  {t("Настроить")}
                </Button>
                {!provider.builtin ? (
                  <ActionIcon
                    variant="subtle"
                    color="red"
                    size="sm"
                    title={t("Удалить провайдера")}
                    aria-label={t("Удалить провайдера")}
                    onClick={() => void removeProvider(provider)}
                  >
                    <Trash2 size={13} />
                  </ActionIcon>
                ) : null}
              </div>

              {expanded === provider.id ? (
                <ProviderAdvanced provider={provider} busy={busy} onSave={save} />
              ) : null}
            </article>
          );
        })}
      </div>

      <div className="kh-agents-foot">
        <Settings2 size={14} />
        <span>
          {t("Установил CLI? Перезапусти Kova — PATH читается при старте, «Обновить» его не перечитывает. API-ключ хранится локально и не показывается после сохранения. MCP-серверы подключаются пакетами с типом «MCP».")}
        </span>
      </div>
        </>
      ) : tab === "routing" ? (
        <div className="kh-agents-panel">
          <div className="kh-agents-panel-head">
            <div>
              <h2>{t("Маршрутизация и роли")}</h2>
              <p>
                
                {t("Правило даёт рекомендацию в задаче по тегу. Автопереключения провайдера нет.")}
              </p>
            </div>
            <Button
              variant="default"
              size="xs"
              leftSection={<RefreshCw size={13} />}
              loading={insightsBusy}
              onClick={refreshInsights}
            >
              
              {t("Обновить")}
            </Button>
          </div>

          <div className="kh-agents-panel-grid">
            <section className="kh-agents-subpanel">
              <div className="kh-agents-subhead">
                <h3>{t("Правила")}</h3>
                <span>{routing.rules.length}</span>
              </div>
              {routing.rules.length === 0 ? (
                <div className="kh-agents-empty">
                  
                  {t("Правил пока нет. Добавь тег и провайдера — рекомендация появится в задаче.")}
                </div>
              ) : (
                <div className="kh-agent-route-list">
                  {routing.rules.map((rule) => (
                    <div className="kh-agent-route-row" key={rule.id}>
                      <code>{rule.tag}</code>
                      <span>{providerName(rule.provider_id)}</span>
                      <button
                        type="button"
                        disabled={routingBusy}
                        onClick={() =>
                          void persistRouting({
                            ...routing,
                            rules: routing.rules.filter(
                              (item) => item.id !== rule.id,
                            ),
                          })
                        }
                      >
                        
                        {t("Удалить")}
                      </button>
                    </div>
                  ))}
                </div>
              )}
              <div className="kh-agents-form">
                <label>
                  <span>{t("Тег задачи")}</span>
                  <input
                    value={ruleTag}
                    placeholder={t("например: backend")}
                    onChange={(event) => setRuleTag(event.target.value)}
                  />
                </label>
                <label>
                  <span>{t("Провайдер")}</span>
                  <select
                    value={ruleProvider || providers[0]?.id || ""}
                    onChange={(event) => setRuleProvider(event.target.value)}
                  >
                    {providers.map((provider) => (
                      <option value={provider.id} key={provider.id}>
                        {provider.name}
                      </option>
                    ))}
                  </select>
                </label>
                <Button
                  size="xs"
                  leftSection={<Plus size={13} />}
                  disabled={routingBusy || !ruleTag.trim()}
                  onClick={() => void addRule()}
                >
                  {t("Добавить")}  {t("правило")}
                </Button>
              </div>
            </section>

            <section className="kh-agents-subpanel">
              <div className="kh-agents-subhead">
                <h3>{t("Роли")}</h3>
                <span>{routing.roles.length}</span>
              </div>
              {routing.roles.length === 0 ? (
                <div className="kh-agents-empty">
                  
                  {t("Роль добавляет инструкции к промпту агента. Например, строгий ревьюер или технический писатель.")}
                </div>
              ) : (
                <div className="kh-agent-route-list">
                  {routing.roles.map((role) => (
                    <div className="kh-agent-role-row" key={role.id}>
                      <div>
                        <b>{role.name}</b>
                        <small>{role.prompt || t("без инструкций")}</small>
                      </div>
                      <span>
                        {role.provider_id
                          ? providerName(role.provider_id)
                          : t("Любой CLI")}
                      </span>
                      <button
                        type="button"
                        disabled={routingBusy}
                        onClick={() =>
                          void persistRouting({
                            ...routing,
                            roles: routing.roles.filter(
                              (item) => item.id !== role.id,
                            ),
                          })
                        }
                      >
                        
                        {t("Удалить")}
                      </button>
                    </div>
                  ))}
                </div>
              )}
              <div className="kh-agents-form">
                <label>
                  <span>{t("Название роли")}</span>
                  <input
                    value={roleName}
                    placeholder={t("например: Строгий ревьюер")}
                    onChange={(event) => setRoleName(event.target.value)}
                  />
                </label>
                <label className="is-wide">
                  <span>{t("Инструкции")}</span>
                  <textarea
                    rows={2}
                    value={rolePrompt}
                    placeholder={t("Что проверять и в каком формате отвечать…")}
                    onChange={(event) => setRolePrompt(event.target.value)}
                  />
                </label>
                <label>
                  <span>{t("Провайдер")}</span>
                  <select
                    value={roleProvider}
                    onChange={(event) => setRoleProvider(event.target.value)}
                  >
                    <option value="">{t("Любой CLI")}</option>
                    {providers.map((provider) => (
                      <option value={provider.id} key={provider.id}>
                        {provider.name}
                      </option>
                    ))}
                  </select>
                </label>
                <Button
                  size="xs"
                  leftSection={<Plus size={13} />}
                  disabled={routingBusy || !roleName.trim()}
                  onClick={() => void addRole()}
                >
                  {t("Добавить")}  {t("роль")}
                </Button>
              </div>
            </section>
          </div>
          {routingNote ? (
            <div className="kh-agent-notice">
              <span>{routingNote}</span>
            </div>
          ) : null}
        </div>
      ) : tab === "usage" ? (
        <div className="kh-agents-panel">
          <div className="kh-agents-panel-head">
            <div>
              <h2>{t("Использование")}</h2>
              <p>
                
                {t("Токены из реальных ответов провайдеров. Запуски без данных считаются Unknown.")}
              </p>
            </div>
            <Button
              variant="default"
              size="xs"
              leftSection={<RefreshCw size={13} />}
              loading={insightsBusy}
              onClick={refreshInsights}
            >
              
              {t("Обновить")}
            </Button>
          </div>

          {!project ? (
            <div className="kh-agents-empty">{t("Открой проект, чтобы видеть лимиты.")}</div>
          ) : (
            <>
              <div className="kh-usage-cards">
                <article>
                  <span>{t("Использовано")}</span>
                  <b>{usage?.used.toLocaleString(uiLocale()) ?? "0"}</b>
                  <small>
                    {usage && usage.budget > 0
                      ? t("из {budget} токенов", { budget: usage.budget.toLocaleString(uiLocale()) })
                      : t("лимит не задан")}
                  </small>
                </article>
                <article>
                  <span>{t("Запусков с usage")}</span>
                  <b>{usage?.known_runs ?? 0}</b>
                  <small>{t("по реальным данным")}</small>
                </article>
                <article>
                  <span>{t("Без usage")}</span>
                  <b>{usage?.unknown_runs ?? 0}</b>
                  <small>{t("не выдумываем цифры")}</small>
                </article>
                <article>
                  <span>{t("Изоляция")}</span>
                  <b>{project.project.isolation}</b>
                  <small>
                    {project.project.egress_guard
                      ? t("сетевой щит включён")
                      : t("сетевой щит выключен")}
                  </small>
                </article>
              </div>

              {usage?.providers.length ? (
                <div className="kh-usage-providers">
                  {usage.providers.map((provider) => {
                    const max = Math.max(
                      1,
                      ...usage.providers.map((item) => item.used),
                    );
                    return (
                      <div className="kh-usage-provider" key={provider.id || provider.name}>
                        <div>
                          <b>{provider.name}</b>
                          <span>{provider.used.toLocaleString(uiLocale())}</span>
                        </div>
                        <div className="kh-usage-bar">
                          <i
                            style={{
                              width: `${Math.min(100, Math.round((provider.used / max) * 100))}%`,
                            }}
                          />
                        </div>
                        <small>
                          {provider.known_runs}  {t("с usage")}
                          {provider.unknown_runs > 0
                            ? t(" · {count} без usage", { count: provider.unknown_runs })
                            : ""}
                        </small>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="kh-agents-empty">
                  
                  {t("Запусков с usage пока нет.")}
                </div>
              )}

              <div className="kh-agents-budget">
                <label>
                  <span>{t("Лимит токенов проекта")}</span>
                  <input
                    type="number"
                    min={0}
                    value={budgetDraft}
                    onChange={(event) =>
                      setBudgetDraft(Number(event.currentTarget.value) || 0)
                    }
                  />
                  <small>{t("0 — без лимита")}</small>
                </label>
                <Button
                  size="xs"
                  loading={slotsBusy}
                  onClick={() => void saveBudget()}
                >
                  
                  {t("Сохранить лимит")}
                </Button>
                <Button
                  variant="default"
                  size="xs"
                  leftSection={<Sparkles size={13} />}
                  loading={slotsBusy}
                  onClick={() => void applySafeDefaults()}
                >
                  {t("Настроить за меня")}
                </Button>
              </div>
            </>
          )}
        </div>
      ) : tab === "mcp" ? (
        <McpPanel onOpenPackages={onOpenPackages} refreshKey={mcpRefreshKey} />
      ) : (
        <div className="kh-agents-panel">
          <div className="kh-agents-panel-head">
            <div>
              <h2>{t("История запусков")}</h2>
              <p>{t("Последние 24 запуска. Открой задачу, чтобы посмотреть детали.")}</p>
            </div>
            <Button
              variant="default"
              size="xs"
              leftSection={<Trash2 size={13} />}
              loading={cleanupBusy}
              onClick={() => void cleanupHistory()}
            >
              
              {t("Очистить старые")}
            </Button>
          </div>

          {historyNote ? (
            <div className="kh-agent-notice">
              <span>{historyNote}</span>
            </div>
          ) : null}

          {runs.length === 0 ? (
            <div className="kh-agents-empty">{t("Запусков пока нет.")}</div>
          ) : (
            <div className="kh-agent-runs">
              <div className="kh-agent-run-row is-head">
                <span>{t("Задача")}</span>
                <span>{t("Провайдер")}</span>
                <span>{t("Модель")}</span>
                <span>{t("Дата")}</span>
                <span>{t("Статус")}</span>
              </div>
              {runs.map((run) => (
                <button
                  type="button"
                  className="kh-agent-run-row"
                  key={run.id}
                  onClick={() => onOpenTask?.(run.task_id)}
                >
                  <span className="is-task">{run.task_title}</span>
                  <span>{run.provider_name}</span>
                  <span>{run.model || "CLI default"}</span>
                  <span>{formatDate(run.started_at || run.created_at)}</span>
                  <span className={`kh-agent-run-status is-${run.status}`}>
                    {t(RUN_LABELS[run.status] ?? run.status)}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      <AgentModelPicker
        opened={modelPickerProvider !== null}
        provider={modelPickerProvider}
        onClose={() => setModelPickerProvider(null)}
        onSaved={onRefresh}
      />

      <ProviderCatalogModal
        opened={catalogOpen}
        onClose={() => setCatalogOpen(false)}
        onPick={openCatalogPreset}
        onOpenProvider={openProvider}
        onCustom={() => openCreate("api")}
      />

      <ProviderConnectModal
        opened={connectPreset !== null}
        preset={connectPreset}
        onClose={() => setConnectPreset(null)}
        onConnected={(provider) => {
          setNotice(
            provider.models.length
              ? t("{name} подключён. Загружено моделей: {count}.", { name: provider.name, count: provider.models.length })
              : t("{name} сохранён, но модели не загрузились. Проверь ключ и доступ к API.", { name: provider.name }),
          );
          setNoticeHelp(provider.models.length === 0);
          onRefresh();
        }}
      />

      <ProviderChooserModal
        opened={chooserOpen}
        onClose={() => setChooserOpen(false)}
        onCatalog={() => setCatalogOpen(true)}
        onCli={() => openCreate("cli")}
        onLocal={() =>
          openCreate("api", "http://127.0.0.1:11434/v1/chat/completions")
        }
        onMcp={() => setTab("mcp")}
      />

      <AgentCreateModal
        opened={createMode !== null}
        mode={createMode ?? "cli"}
        preset={createPreset}
        defaultApiUrl={createApiUrl}
        onClose={() => {
          setCreateMode(null);
          setCreatePreset(null);
        }}
        onCreated={(provider) => {
          setNotice(
            provider.installed
              ? t("{name} добавлен и доступен.", { name: provider.name })
              : t("{name} добавлен, но CLI не найден. Если он уже установлен — полностью перезапусти Kova или укажи полный путь в «Настроить».", { name: provider.name }),
          );
          setNoticeHelp(!provider.installed);
          onRefresh();
        }}
      />

      <Modal
        opened={helpOpen}
        onClose={() => setHelpOpen(false)}
        title={t("Kova не видит CLI?")}
        centered
        size="md"
        classNames={{
          content: "kh-modal",
          header: "kh-modal-head",
          title: "kh-modal-title",
        }}
      >
        <Text className="kh-modal-hint">
          
          {t("Kova не устанавливает CLI и не ищет их по сайтам. Она запускает уже установленную команду, которую находит в PATH Windows.")}
        </Text>
        <div className="kh-cli-help">
          <div>
            <b>1</b>
            <span>
              
              {t("Проверь команду в новом терминале:")}{" "}
              <code>opencode --version</code>{t(". Если версия не выводится, CLI ещё не установлен или не попал в PATH.")}
            </span>
          </div>
          <div>
            <b>2</b>
            <span>
              <strong>{t("Полностью закрой и снова открой Kova.")}</strong>  {t("PATH читается при запуске приложения; кнопка «Обновить» перечитывает только список провайдеров.")}
            </span>
          </div>
          <div>
            <b>3</b>
            <span>
              
              {t("Узнай путь командой")} <code>where.exe opencode</code>{t(". В карточке провайдера нажми «Настроить» и вставь полный путь в поле «Команда». Для")} <code>.cmd</code> и <code>.bat</code>  {t("это нормально.")}
            </span>
          </div>
          <div>
            <b>4</b>
            <span>
              
              {t("Если это совсем новый CLI — «Добавить → Установленный CLI»: имя, команда и аргументы запуска. Для OpenCode, Codex, Claude и остальных из списка аргументы уже настроены в готовых карточках.")}
            </span>
          </div>
        </div>
        <Text className="kh-cli-help-note">
          
          {t("CLI, установленный внутри WSL, Windows-версия Kova не увидит. Нужен Windows-бинарник или отдельный агент с командой")} <code>wsl</code>.
        </Text>
        <div className="kh-modal-actions">
          <Button color="kova" onClick={() => setHelpOpen(false)}>
            
            {t("Понятно")}
          </Button>
        </div>
      </Modal>
    </section>
  );
}
