import { useState } from "react";
import { Button } from "@mantine/core";
import { Check, Copy, ExternalLink, KeyRound, Terminal } from "lucide-react";
import type { ProviderInfo } from "../lib/types";
import { t } from "../lib/i18n";

type Props = {
  provider: ProviderInfo;
  busy: string;
  onSave: (
    provider: ProviderInfo,
    patch: Record<string, unknown>,
    key: string,
  ) => Promise<void>;
};

export default function ProviderAdvanced({ provider, busy, onSave }: Props) {
  const [command, setCommand] = useState(provider.command);
  const [args, setArgs] = useState(provider.args.join("\n"));
  const [timeoutMin, setTimeoutMin] = useState(
    Math.max(1, Math.round((provider.timeout || 1800) / 60)),
  );
  const [budget, setBudget] = useState(provider.token_budget || 0);
  const [outputMode, setOutputMode] = useState(provider.output_mode || "auto");
  const [sessionRegex, setSessionRegex] = useState(provider.session_regex || "");
  const [apiUrl, setApiUrl] = useState(provider.api_url || "");
  const [apiModel, setApiModel] = useState(provider.api_model || "");
  const [apiStyle, setApiStyle] = useState<string>(provider.api_style || "openai");
  const [apiMax, setApiMax] = useState(provider.api_max_tokens || 4096);
  const [apiKey, setApiKey] = useState("");
  const [deleteKey, setDeleteKey] = useState(false);
  const [gcpProject, setGcpProject] = useState(provider.gcp_project || "");
  const [gcpRegion, setGcpRegion] = useState(provider.gcp_region || "us-central1");
  const [awsRegion, setAwsRegion] = useState(provider.aws_region || "us-east-1");
  const [copied, setCopied] = useState("");
  const isApi = provider.kind === "api";

  const copy = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(value);
      window.setTimeout(() => setCopied(""), 1600);
    } catch {
      setCopied("");
    }
  };

  const openUrl = async () => {
    if (!provider.url) return;
    try {
      const { open } = await import("@tauri-apps/plugin-shell");
      await open(provider.url);
    } catch {
      window.open(provider.url, "_blank");
    }
  };

  const save = () => {
    const patch: Record<string, unknown> = {
      command: command.trim(),
      args: args
        .split("\n")
        .map((item) => item.trim())
        .filter(Boolean),
      timeout: Math.max(1, Math.round(timeoutMin)) * 60,
      token_budget: Math.max(0, Math.round(budget)),
      output_mode: outputMode,
      session_regex: sessionRegex,
    };
    if (isApi) {
      patch.api_url = apiUrl.trim();
      patch.api_model = apiModel.trim();
      patch.api_style = apiStyle;
      patch.api_max_tokens = Math.max(1, Math.round(apiMax));
      patch.gcp_project = gcpProject.trim();
      patch.gcp_region = gcpRegion.trim();
      patch.aws_region = awsRegion.trim();
      if (apiKey.trim()) patch.api_key = apiKey.trim();
      if (deleteKey) patch.delete_key = true;
    }
    void onSave(provider, patch, `advanced-${provider.id}`);
  };

  return (
    <div className="kh-agent-advanced">
      <div className="kh-agent-advanced-head">
        <b>
          <Terminal size={13} />
          {t("Запуск CLI")}
        </b>
        {provider.url ? (
          <button type="button" onClick={() => void openUrl()}>
            <ExternalLink size={12} />
            {provider.installed ? t("Документация") : t("Установить CLI")}
          </button>
        ) : null}
      </div>
      <div className="kh-agent-advanced-grid">
        <label>
          <span>{t("Команда")}</span>
          <input
            value={command}
            onChange={(event) => setCommand(event.currentTarget.value)}
            placeholder={provider.command || "claude"}
          />
        </label>
        <label>
          <span>{t("Timeout, мин")}</span>
          <input
            type="number"
            min={1}
            max={1440}
            value={timeoutMin}
            onChange={(event) =>
              setTimeoutMin(Number(event.currentTarget.value || 1))
            }
          />
        </label>
        <label>
          <span>{t("Токены на запуск")}</span>
          <input
            type="number"
            min={0}
            step={1000}
            value={budget}
            onChange={(event) => setBudget(Number(event.currentTarget.value || 0))}
          />
        </label>
        <label>
          <span>{t("Формат вывода")}</span>
          <select
            value={outputMode}
            onChange={(event) => setOutputMode(event.currentTarget.value)}
          >
            <option value="auto">auto</option>
            <option value="jsonl-auto">jsonl-auto</option>
            <option value="claude-json">claude-json</option>
            <option value="codex-jsonl">codex-jsonl</option>
          </select>
        </label>
        <label className="is-wide">
          <span>{t("Аргументы · по одному на строку")}</span>
          <textarea
            value={args}
            onChange={(event) => setArgs(event.currentTarget.value)}
            rows={4}
            placeholder={"run\n--auto\n{model}"}
          />
        </label>
        <label className="is-wide">
          <span>Session regex</span>
          <input
            value={sessionRegex}
            onChange={(event) => setSessionRegex(event.currentTarget.value)}
            placeholder={'"sessionID"\\s*:\\s*"([^"]+)"'}
          />
        </label>
      </div>

      {!isApi && provider.auth_command ? (
        <div className="kh-agent-auth-row">
          <span>{t("Авторизация")}</span>
          <code>{provider.auth_command}</code>
          <button
            type="button"
            onClick={() => void copy(provider.auth_command)}
            title={t("Скопировать команду авторизации")}
          >
            {copied === provider.auth_command ? <Check size={13} /> : <Copy size={13} />}
          </button>
        </div>
      ) : null}

      {isApi ? (
        <>
          <div className="kh-agent-advanced-head">
            <b>
              <KeyRound size={13} />
              API
            </b>
            {provider.has_key ? (
              <span className="kh-agent-key-state">{t("ключ сохранён")}</span>
            ) : null}
          </div>
          <div className="kh-agent-advanced-grid">
            <label className="is-wide">
              <span>API URL</span>
              <input
                value={apiUrl}
                onChange={(event) => setApiUrl(event.currentTarget.value)}
                placeholder="https://api.example.com/v1"
              />
            </label>
            <label>
              <span>{t("Модель")}</span>
              <input
                value={apiModel}
                onChange={(event) => setApiModel(event.currentTarget.value)}
                placeholder="gpt-4.1"
              />
            </label>
            <label>
              <span>{t("Стиль API")}</span>
              <select
                value={apiStyle}
                onChange={(event) => setApiStyle(event.currentTarget.value)}
              >
                <option value="openai">openai</option>
                <option value="anthropic">anthropic</option>
                <option value="google">google</option>
                <option value="azure">azure</option>
                <option value="vertex">vertex</option>
                <option value="bedrock">bedrock</option>
              </select>
            </label>
            <label>
              <span>Max tokens</span>
              <input
                type="number"
                min={1}
                value={apiMax}
                onChange={(event) =>
                  setApiMax(Number(event.currentTarget.value || 4096))
                }
              />
            </label>
            <label className="is-wide">
              <span>{t("API-ключ")}</span>
              <input
                value={apiKey}
                onChange={(event) => {
                  setApiKey(event.currentTarget.value);
                  setDeleteKey(false);
                }}
                type="password"
                autoComplete="off"
                placeholder={
                  provider.has_key ? t("оставь пустым, чтобы не менять") : t("вставь ключ")
                }
              />
            </label>
            {provider.has_key ? (
              <label className="kh-agent-check">
                <input
                  type="checkbox"
                  checked={deleteKey}
                  onChange={(event) => {
                    setDeleteKey(event.currentTarget.checked);
                    if (event.currentTarget.checked) setApiKey("");
                  }}
                />
                <span>{t("Удалить сохранённый ключ")}</span>
              </label>
            ) : null}
            {apiStyle === "vertex" || apiStyle === "google" ? (
              <>
                <label>
                  <span>GCP project</span>
                  <input
                    value={gcpProject}
                    onChange={(event) => setGcpProject(event.currentTarget.value)}
                  />
                </label>
                <label>
                  <span>GCP region</span>
                  <input
                    value={gcpRegion}
                    onChange={(event) => setGcpRegion(event.currentTarget.value)}
                  />
                </label>
              </>
            ) : null}
            {apiStyle === "bedrock" ? (
              <label>
                <span>AWS region</span>
                <input
                  value={awsRegion}
                  onChange={(event) => setAwsRegion(event.currentTarget.value)}
                />
              </label>
            ) : null}
          </div>
        </>
      ) : null}

      <div className="kh-agent-advanced-actions">
        <Button
          color="kova"
          size="xs"
          loading={busy === `advanced-${provider.id}`}
          onClick={save}
        >
          {t("Сохранить настройки")}
        </Button>
        <span>
          {provider.path
            ? `${t("Найден")}: ${provider.path}`
            : t("CLI не найден в PATH — укажи команду или установи его.")}
        </span>
      </div>
    </div>
  );
}
