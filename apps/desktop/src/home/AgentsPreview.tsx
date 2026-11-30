import { useEffect, useState } from "react";
import { Button, Menu, Modal, Select, Text } from "@mantine/core";
import {
  Bot,
  Boxes,
  Check,
  ChevronDown,
  CircleHelp,
  KeyRound,
  Plus,
  Power,
  RefreshCw,
  Server,
  Settings2,
  Star,
  Store,
  Terminal,
} from "lucide-react";
import ProviderIcon from "../components/ProviderIcon";
import { providerBrand } from "../lib/brands";
import { checkProvider, updateProvider } from "../lib/coreClient";
import type { ProviderCatalogItem, ProviderInfo } from "../lib/types";
import AgentCreateModal from "./AgentCreateModal";
import ProviderAdvanced from "./ProviderAdvanced";
import ProviderCatalogModal from "./ProviderCatalogModal";

type Props = {
  providers: ProviderInfo[];
  defaultProvider: string;
  onRefresh: () => void;
  onOpenPackages?: (query?: string) => void;
};

function effortOptions(provider: ProviderInfo): string[] {
  const values =
    provider.id === "opencode"
      ? ["auto", "low", "medium", "high", "max"]
      : provider.id === "codex"
        ? ["auto", "low", "medium", "high", "xhigh"]
        : provider.id === "claude"
          ? ["auto", "low", "medium", "high", "xhigh", "max"]
          : ["auto"];
  if (provider.default_effort && !values.includes(provider.default_effort)) {
    values.push(provider.default_effort);
  }
  return values;
}

export default function AgentsPreview({
  providers,
  defaultProvider,
  onRefresh,
  onOpenPackages,
}: Props) {
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [expanded, setExpanded] = useState("");
  const [catalogOpen, setCatalogOpen] = useState(false);
  const [createMode, setCreateMode] = useState<"cli" | "api" | null>(null);
  const [createPreset, setCreatePreset] = useState<ProviderCatalogItem | null>(
    null,
  );
  const [createApiUrl, setCreateApiUrl] = useState("");
  const [notice, setNotice] = useState("");
  const [noticeHelp, setNoticeHelp] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(""), 4000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const openCreate = (mode: "cli" | "api", apiUrl = "") => {
    setCreatePreset(null);
    setCreateApiUrl(apiUrl);
    setCreateMode(mode);
  };

  const openCatalogPreset = (preset: ProviderCatalogItem) => {
    setCreatePreset(preset);
    setCreateApiUrl(preset.api_url);
    setCreateMode("api");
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
      setError(err instanceof Error ? err.message : "Не удалось сохранить настройки");
    } finally {
      setBusy("");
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
          `${provider.name} не найден. Если CLI уже установлен — полностью перезапусти Kova: PATH читается при старте.`,
        );
        setNoticeHelp(true);
      } else {
        setNotice(`${provider.name} доступен.`);
        setNoticeHelp(false);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Проверка не удалась");
    } finally {
      setBusy("");
    }
  };

  return (
    <section className="kh-agents">
      <header className="kh-agents-head">
        <div>
          <span className="kh-eyebrow">
            <Bot size={13} />
            ИНСТРУМЕНТЫ
          </span>
          <h1>Агенты</h1>
          <p>
            Модель, effort и статус провайдеров. Для конкретной задачи профиль
            можно переопределить в Task Canvas.
          </p>
        </div>
        <div className="kh-agents-actions">
          <Menu position="bottom-end" width={300} shadow="md">
            <Menu.Target>
              <Button
                color="kova"
                leftSection={<Plus size={14} />}
                rightSection={<ChevronDown size={13} />}
              >
                Добавить
              </Button>
            </Menu.Target>
            <Menu.Dropdown className="kh-menu kh-add-menu">
              <Menu.Label>Интеграции</Menu.Label>
              <Menu.Item
                leftSection={<Store size={15} />}
                onClick={() => setCatalogOpen(true)}
              >
                <span className="kh-add-item">
                  <b>Из каталога</b>
                  <small>OpenAI, Anthropic, Google и другие</small>
                </span>
              </Menu.Item>
              <Menu.Item
                leftSection={<Terminal size={15} />}
                onClick={() => openCreate("cli")}
              >
                <span className="kh-add-item">
                  <b>CLI-агент</b>
                  <small>Codex, Claude, OpenCode или своя команда</small>
                </span>
              </Menu.Item>
              <Menu.Item
                leftSection={<KeyRound size={15} />}
                onClick={() => openCreate("api")}
              >
                <span className="kh-add-item">
                  <b>API-провайдер</b>
                  <small>OpenAI-совместимый endpoint и ключ</small>
                </span>
              </Menu.Item>
              <Menu.Item
                leftSection={<Server size={15} />}
                onClick={() =>
                  openCreate("api", "http://127.0.0.1:11434/v1/chat/completions")
                }
              >
                <span className="kh-add-item">
                  <b>Локальный коннектор</b>
                  <small>Ollama / LM Studio на localhost, без ключа</small>
                </span>
              </Menu.Item>
              <Menu.Divider />
              <Menu.Item
                leftSection={<Boxes size={15} />}
                onClick={() => onOpenPackages?.("mcp")}
              >
                <span className="kh-add-item">
                  <b>MCP-интеграции</b>
                  <small>Установить MCP-мост из каталога пакетов</small>
                </span>
              </Menu.Item>
            </Menu.Dropdown>
          </Menu>
          <Button
            variant="subtle"
            leftSection={<CircleHelp size={14} />}
            onClick={() => setHelpOpen(true)}
          >
            Не видит CLI?
          </Button>
          <Button
            variant="default"
            leftSection={<RefreshCw size={14} />}
            onClick={onRefresh}
          >
            Обновить
          </Button>
        </div>
      </header>

      {error ? <div className="kh-files-error">{error}</div> : null}
      {notice ? (
        <div className="kh-agent-notice">
          <span>{notice}</span>
          {noticeHelp ? (
            <button type="button" onClick={() => setHelpOpen(true)}>
              Как исправить
            </button>
          ) : null}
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
          const options = effortOptions(provider);
          const modelOptions = provider.models.map((model) => ({
            value: model,
            label: model.split("/").pop() || model,
          }));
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
                    {provider.installed ? "доступен" : "не найден"}
                    {provider.version ? ` · ${provider.version}` : ""}
                  </small>
                </div>
                {main ? (
                  <span className="kh-agent-default">
                    <Star size={11} />
                    Основной
                  </span>
                ) : null}
              </div>

              <div className="kh-agent-fields">
                <label>
                  <span>Модель по умолчанию</span>
                  <Select
                    data={modelOptions}
                    value={provider.default_model || null}
                    searchable
                    disabled={!provider.installed || !modelOptions.length}
                    placeholder="Выбери модель"
                    onChange={(value) =>
                      value &&
                      void save(
                        provider,
                        { default_model: value },
                        `model-${provider.id}`,
                      )
                    }
                    classNames={{ dropdown: "kh-select-dropdown", option: "kh-select-option" }}
                  />
                </label>
                <label>
                  <span>Effort</span>
                  <Select
                    data={options}
                    value={provider.default_effort || "auto"}
                    allowDeselect={false}
                    disabled={!provider.installed}
                    onChange={(value) =>
                      value &&
                      void save(
                        provider,
                        { default_effort: value },
                        `effort-${provider.id}`,
                      )
                    }
                    classNames={{ dropdown: "kh-select-dropdown", option: "kh-select-option" }}
                  />
                </label>
              </div>

              <div className="kh-agent-meta">
                <span>{provider.models.length} моделей</span>
                <span>
                  timeout {Math.round((provider.timeout || 0) / 60)} мин
                </span>
                {provider.token_budget > 0 ? (
                  <span>бюджет {provider.token_budget.toLocaleString("ru-RU")}</span>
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
                    Сделать основным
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
                  {provider.enabled ? "Выключить" : "Включить"}
                </Button>
                <Button
                  variant="default"
                  size="xs"
                  leftSection={<Settings2 size={13} />}
                  loading={busy === `check-${provider.id}`}
                  onClick={() => void check(provider)}
                >
                  Проверить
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
                  Настроить
                </Button>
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
          Установил CLI? Перезапусти Kova — PATH читается при старте, «Обновить»
          его не перечитывает. API-ключ хранится локально и не показывается после
          сохранения. MCP-серверы подключаются пакетами с типом «MCP».
        </span>
      </div>

      <ProviderCatalogModal
        opened={catalogOpen}
        onClose={() => setCatalogOpen(false)}
        onPick={openCatalogPreset}
        onOpenProvider={openProvider}
        onCustom={() => openCreate("api")}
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
              ? `${provider.name} добавлен и доступен.`
              : `${provider.name} добавлен, но CLI не найден. Если он уже установлен — полностью перезапусти Kova или укажи полный путь в «Настроить».`,
          );
          setNoticeHelp(!provider.installed);
          onRefresh();
        }}
      />

      <Modal
        opened={helpOpen}
        onClose={() => setHelpOpen(false)}
        title="Kova не видит CLI?"
        centered
        size="md"
        classNames={{
          content: "kh-modal",
          header: "kh-modal-head",
          title: "kh-modal-title",
        }}
      >
        <Text className="kh-modal-hint">
          Kova не устанавливает CLI и не ищет их по сайтам. Она запускает уже
          установленную команду, которую находит в PATH Windows.
        </Text>
        <div className="kh-cli-help">
          <div>
            <b>1</b>
            <span>
              Проверь команду в новом терминале:{" "}
              <code>opencode --version</code>. Если версия не выводится, CLI ещё
              не установлен или не попал в PATH.
            </span>
          </div>
          <div>
            <b>2</b>
            <span>
              <strong>Полностью закрой и снова открой Kova.</strong> PATH читается
              при запуске приложения; кнопка «Обновить» перечитывает только
              список провайдеров.
            </span>
          </div>
          <div>
            <b>3</b>
            <span>
              Узнай путь командой <code>where.exe opencode</code>. В карточке
              провайдера нажми «Настроить» и вставь полный путь в поле
              «Команда». Для <code>.cmd</code> и <code>.bat</code> это нормально.
            </span>
          </div>
          <div>
            <b>4</b>
            <span>
              Если это совсем новый CLI — «Добавить → CLI-агент»: имя, команда и
              аргументы запуска. Для OpenCode, Codex, Claude и остальных из
              списка аргументы уже настроены в готовых карточках.
            </span>
          </div>
        </div>
        <Text className="kh-cli-help-note">
          CLI, установленный внутри WSL, Windows-версия Kova не увидит. Нужен
          Windows-бинарник или отдельный агент с командой <code>wsl</code>.
        </Text>
        <div className="kh-modal-actions">
          <Button color="kova" onClick={() => setHelpOpen(false)}>
            Понятно
          </Button>
        </div>
      </Modal>
    </section>
  );
}
