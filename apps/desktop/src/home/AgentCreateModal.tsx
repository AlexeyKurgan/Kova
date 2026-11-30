import { useEffect, useState } from "react";
import {
  Button,
  Checkbox,
  Modal,
  Select,
  Text,
  TextInput,
} from "@mantine/core";
import { KeyRound, Terminal } from "lucide-react";
import { createProvider } from "../lib/coreClient";
import type { ProviderCatalogItem, ProviderInfo } from "../lib/types";

type Mode = "cli" | "api";

type Props = {
  opened: boolean;
  mode: Mode;
  preset?: ProviderCatalogItem | null;
  defaultApiUrl?: string;
  onClose: () => void;
  onCreated: (provider: ProviderInfo) => void;
};

const API_STYLES = [
  { value: "openai", label: "OpenAI-совместимый" },
  { value: "anthropic", label: "Anthropic Messages" },
  { value: "google", label: "Google Gemini" },
  { value: "azure", label: "Azure OpenAI" },
  { value: "vertex", label: "Google Vertex AI" },
  { value: "bedrock", label: "AWS Bedrock (Claude)" },
];

function parseArgs(text: string) {
  const matches = text.match(/(?:[^\s"]+|"[^"]*")+/g) ?? [];
  return matches.map((item) => item.replace(/^"|"$/g, ""));
}

const DEFAULT_API_MODELS: Record<string, string> = {
  google: "gemini-2.5-flash",
  openai: "gpt-4o-mini",
  anthropic: "claude-sonnet-4-5",
  deepseek: "deepseek-chat",
  openrouter: "openai/gpt-4o-mini",
  xai: "grok-3-mini",
  zai: "glm-4.5",
};

function apiPlaceholder(style: string) {
  if (style === "anthropic") return "https://api.anthropic.com/v1/messages";
  if (style === "google")
    return "https://generativelanguage.googleapis.com/v1beta";
  if (style === "azure")
    return "https://<resource>.openai.azure.com/openai/deployments/<deployment>/chat/completions?api-version=2024-10-21";
  return "https://api.openai.com/v1/chat/completions";
}

export default function AgentCreateModal({
  opened,
  mode,
  preset,
  defaultApiUrl,
  onClose,
  onCreated,
}: Props) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [timeoutMin, setTimeoutMin] = useState(30);
  const [budget, setBudget] = useState(0);
  const [setDefault, setSetDefault] = useState(false);
  const [command, setCommand] = useState("");
  const [args, setArgs] = useState("{prompt}");
  const [models, setModels] = useState("");
  const [readOnlyArgs, setReadOnlyArgs] = useState("");
  const [resumeArgs, setResumeArgs] = useState("");
  const [sessionRegex, setSessionRegex] = useState("");
  const [outputMode, setOutputMode] = useState("auto");
  const [apiStyle, setApiStyle] = useState("openai");
  const [apiUrl, setApiUrl] = useState("");
  const [apiModel, setApiModel] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [gcpProject, setGcpProject] = useState("");
  const [gcpRegion, setGcpRegion] = useState("us-central1");
  const [awsRegion, setAwsRegion] = useState("us-east-1");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!opened) return;
    setBusy(false);
    setError("");
    setName(preset?.name ?? "");
    setDescription(preset?.description ?? "");
    setTimeoutMin(30);
    setBudget(0);
    setSetDefault(false);
    setCommand("");
    setArgs(mode === "cli" ? "{prompt}" : "");
    setModels("");
    setReadOnlyArgs("");
    setResumeArgs("");
    setSessionRegex("");
    setOutputMode("auto");
    setApiStyle(preset?.style || "openai");
    setApiUrl(preset?.api_url || defaultApiUrl || "");
    setApiModel(preset ? DEFAULT_API_MODELS[preset.id] ?? "" : "");
    setApiKey("");
    setGcpProject("");
    setGcpRegion("us-central1");
    setAwsRegion("us-east-1");
  }, [opened, mode, preset?.id, defaultApiUrl]);

  const isApi = mode === "api";
  const isLocal =
    !!defaultApiUrl && /127\.0\.0\.1|localhost/i.test(defaultApiUrl);
  const title = preset
    ? `Подключить ${preset.name}`
    : isLocal
      ? "Локальный коннектор"
      : isApi
        ? "Свой API-провайдер"
        : "Свой CLI-агент";
  const needsEndpoint =
    isApi && apiStyle !== "vertex" && apiStyle !== "bedrock";
  const canSubmit =
    !!name.trim() &&
    (isApi
      ? !!apiModel.trim() &&
        (apiStyle === "vertex"
          ? !!gcpProject.trim()
          : apiStyle === "bedrock"
            ? !!awsRegion.trim()
            : !!apiUrl.trim())
      : !!command.trim());

  const submit = async () => {
    if (!canSubmit || busy) return;
    setBusy(true);
    setError("");
    try {
      const created = await createProvider({
        name: name.trim(),
        command: isApi ? "" : command.trim(),
        args: isApi ? [] : parseArgs(args),
        description: description.trim(),
        timeout: Math.max(1, Math.round(timeoutMin)) * 60,
        token_budget: Math.max(0, Math.round(budget)),
        models: isApi
          ? []
          : models
              .split(",")
              .map((item) => item.trim())
              .filter(Boolean),
        read_only_args: isApi ? [] : parseArgs(readOnlyArgs),
        resume_args: isApi ? [] : parseArgs(resumeArgs),
        session_regex: isApi ? "" : sessionRegex,
        output_mode: isApi ? "auto" : outputMode,
        kind: mode,
        api_url: isApi ? apiUrl.trim() : "",
        api_model: isApi ? apiModel.trim() : "",
        api_style: apiStyle as
          | "openai"
          | "anthropic"
          | "google"
          | "azure"
          | "vertex"
          | "bedrock",
        catalog_id: preset?.id ?? "",
        gcp_project: gcpProject.trim(),
        gcp_region: gcpRegion.trim(),
        aws_region: awsRegion.trim(),
        api_key: isApi ? apiKey.trim() : "",
        set_default: setDefault,
      });
      onCreated(created);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Не удалось добавить провайдера",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      opened={opened}
      onClose={() => !busy && onClose()}
      title={title}
      centered
      size="lg"
      classNames={{
        content: "kh-modal",
        header: "kh-modal-head",
        title: "kh-modal-title",
      }}
    >
      <Text className="kh-modal-hint">
        {isLocal
          ? "Локальный endpoint без ключа: Ollama, LM Studio или другой OpenAI-совместимый сервер."
          : isApi
            ? "Endpoint и ключ хранятся локально. После сохранения Kova загрузит список моделей."
            : "Команда запускается в неинтерактивном режиме. Модели и флаги можно уточнить позже."}
      </Text>
      {!isApi ? (
        <Text className="kh-cli-form-note">
          Уже установил CLI, но Kova его не видит? Полностью перезапусти Kova —
          PATH читается при старте. Кнопка «Обновить» PATH не обновляет.
        </Text>
      ) : null}

      <div className="kh-agent-form">
        <div className="kh-form-row">
          <TextInput
            label="Название"
            value={name}
            onChange={(event) => setName(event.currentTarget.value)}
            placeholder={
              isApi ? "Например: DeepSeek API" : "Например: DeepSeek CLI"
            }
            data-autofocus
          />
          <TextInput
            label="Описание"
            value={description}
            onChange={(event) => setDescription(event.currentTarget.value)}
            placeholder="Для чего этот провайдер"
          />
        </div>

        {isApi ? (
          <>
            <div className="kh-form-row">
              <Select
                label="Формат API"
                data={API_STYLES}
                value={apiStyle}
                allowDeselect={false}
                onChange={(value) => value && setApiStyle(value)}
                disabled={!!preset}
                classNames={{
                  dropdown: "kh-select-dropdown",
                  option: "kh-select-option",
                }}
              />
              <TextInput
                label={apiStyle === "azure" ? "Deployment" : "Модель API"}
                value={apiModel}
                onChange={(event) => setApiModel(event.currentTarget.value)}
                placeholder={
                  apiStyle === "azure"
                    ? "например: gpt-4o"
                    : apiStyle === "bedrock"
                      ? "anthropic.claude-3-5-sonnet-20241022-v2:0"
                      : apiStyle === "vertex"
                        ? "например: gemini-2.5-flash"
                        : "например: gpt-4o-mini"
                }
              />
            </div>

            {needsEndpoint ? (
              <TextInput
                label="Endpoint"
                value={apiUrl}
                onChange={(event) => setApiUrl(event.currentTarget.value)}
                placeholder={apiPlaceholder(apiStyle)}
              />
            ) : null}

            {apiStyle === "vertex" ? (
              <div className="kh-form-row">
                <TextInput
                  label="GCP project"
                  value={gcpProject}
                  onChange={(event) => setGcpProject(event.currentTarget.value)}
                  placeholder="my-gcp-project"
                />
                <TextInput
                  label="Регион"
                  value={gcpRegion}
                  onChange={(event) => setGcpRegion(event.currentTarget.value)}
                  placeholder="us-central1"
                />
              </div>
            ) : null}

            {apiStyle === "bedrock" ? (
              <TextInput
                label="AWS region"
                value={awsRegion}
                onChange={(event) => setAwsRegion(event.currentTarget.value)}
                placeholder="us-east-1"
              />
            ) : null}

            {apiStyle !== "bedrock" ? (
              <TextInput
                label="API-ключ"
                type="password"
                value={apiKey}
                onChange={(event) => setApiKey(event.currentTarget.value)}
                placeholder={
                  apiStyle === "vertex"
                    ? "или задай GOOGLE_ACCESS_TOKEN"
                    : "sk-…"
                }
              />
            ) : null}

            <div className="kh-agent-form-note">
              <KeyRound size={13} />
              <span>
                Ключ шифруется Windows DPAPI и не возвращается через API. Для
                локального endpoint ключ можно оставить пустым.
                {preset?.id === "google" ? (
                  <>
                    {" "}
                    Ключ Google AI Studio: aistudio.google.com/apikey. Для Gemini
                    подойдёт модель <code>gemini-2.5-flash</code>.
                  </>
                ) : null}
              </span>
            </div>
          </>
        ) : (
          <>
            <div className="kh-form-row">
              <TextInput
                label="Команда запуска"
                value={command}
                onChange={(event) => setCommand(event.currentTarget.value)}
                placeholder="codex или полный путь к .exe/.cmd"
              />
              <TextInput
                label="Модели через запятую"
                value={models}
                onChange={(event) => setModels(event.currentTarget.value)}
                placeholder="gpt-5-codex, o3"
              />
            </div>
            <TextInput
              label="Аргументы"
              value={args}
              onChange={(event) => setArgs(event.currentTarget.value)}
              placeholder={'exec --sandbox workspace-write "{prompt}"'}
            />
            <div className="kh-agent-form-note">
              <Terminal size={13} />
              <span>
                {"{prompt}"} заменяется на текст задачи. Если плейсхолдера нет,
                промпт добавится в конец.
              </span>
            </div>

            <details className="kh-agent-form-advanced">
              <summary>Дополнительно: безопасный режим и сессии</summary>
              <TextInput
                label="Безопасный режим (только чтение)"
                value={readOnlyArgs}
                onChange={(event) => setReadOnlyArgs(event.currentTarget.value)}
                placeholder={'--sandbox read-only "{prompt}"'}
              />
              <TextInput
                label="Продолжение сессии"
                value={resumeArgs}
                onChange={(event) => setResumeArgs(event.currentTarget.value)}
                placeholder={'exec resume {session} "{prompt}"'}
              />
              <div className="kh-form-row">
                <TextInput
                  label="ID сессии (regex)"
                  value={sessionRegex}
                  onChange={(event) => setSessionRegex(event.currentTarget.value)}
                  placeholder={'"session_id"\\s*:\\s*"([^"]+)"'}
                />
                <Select
                  label="Формат вывода"
                  data={["auto", "claude-json", "codex-jsonl", "jsonl-auto"]}
                  value={outputMode}
                  allowDeselect={false}
                  onChange={(value) => value && setOutputMode(value)}
                  classNames={{
                    dropdown: "kh-select-dropdown",
                    option: "kh-select-option",
                  }}
                />
              </div>
            </details>
          </>
        )}

        <div className="kh-form-row">
          <TextInput
            label="Лимит, мин"
            type="number"
            min={1}
            max={7200}
            value={String(timeoutMin)}
            onChange={(event) =>
              setTimeoutMin(Number(event.currentTarget.value) || 1)
            }
          />
          <TextInput
            label="Токены на запуск"
            type="number"
            min={0}
            value={String(budget)}
            onChange={(event) =>
              setBudget(Number(event.currentTarget.value) || 0)
            }
            placeholder="0 — без лимита"
          />
        </div>

        <Checkbox
          color="kova"
          label="Сделать основным"
          checked={setDefault}
          onChange={(event) => setSetDefault(event.currentTarget.checked)}
        />

        {error ? <p className="modal-error">{error}</p> : null}
      </div>

      <div className="kh-modal-actions">
        <Button variant="default" onClick={onClose} disabled={busy}>
          Отмена
        </Button>
        <Button
          color="kova"
          loading={busy}
          disabled={!canSubmit}
          onClick={() => void submit()}
        >
          Добавить
        </Button>
      </div>
    </Modal>
  );
}
