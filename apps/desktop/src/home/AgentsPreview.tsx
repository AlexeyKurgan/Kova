import { useState } from "react";
import { Button, Select } from "@mantine/core";
import {
  Bot,
  Check,
  Power,
  RefreshCw,
  Settings2,
  Star,
  Terminal,
} from "lucide-react";
import { checkProvider, updateProvider } from "../lib/coreClient";
import ProviderAdvanced from "./ProviderAdvanced";
import type { ProviderInfo } from "../lib/types";

type Props = {
  providers: ProviderInfo[];
  defaultProvider: string;
  onRefresh: () => void;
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

export default function AgentsPreview({ providers, defaultProvider, onRefresh }: Props) {
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [expanded, setExpanded] = useState("");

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
      await checkProvider(provider.id);
      onRefresh();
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
        <Button
          variant="default"
          leftSection={<RefreshCw size={14} />}
          onClick={onRefresh}
        >
          Обновить
        </Button>
      </header>

      {error ? <div className="kh-files-error">{error}</div> : null}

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
              className={`kh-agent-card${main ? " is-default" : ""}${
                provider.enabled ? "" : " is-disabled"
              }`}
              key={provider.id}
            >
              <div className="kh-agent-card-head">
                <span className="kh-agent-logo">
                  <Bot size={18} />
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
          Команда запуска и аргументы применяются к следующим запускам. API-ключ
          хранится локально и не показывается после сохранения.
        </span>
      </div>
    </section>
  );
}
