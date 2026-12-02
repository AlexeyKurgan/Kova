import { useEffect, useState } from "react";
import {
  Button,
  Checkbox,
  Modal,
  Text,
  TextInput,
} from "@mantine/core";
import { ExternalLink, KeyRound } from "lucide-react";
import ProviderIcon from "../components/ProviderIcon";
import { createProvider } from "../lib/coreClient";
import type { ProviderCatalogItem, ProviderInfo } from "../lib/types";
import {
  DEFAULT_API_MODELS,
  PROVIDER_KEY_URLS,
} from "./providerDefaults";
import { t } from "../lib/i18n";

type Props = {
  opened: boolean;
  preset: ProviderCatalogItem | null;
  onClose: () => void;
  onConnected: (provider: ProviderInfo) => void;
};

const API_STYLES = new Set([
  "openai",
  "anthropic",
  "google",
  "azure",
  "vertex",
  "bedrock",
]);

export default function ProviderConnectModal({
  opened,
  preset,
  onClose,
  onConnected,
}: Props) {
  const [apiKey, setApiKey] = useState("");
  const [model, setModel] = useState("");
  const [makeDefault, setMakeDefault] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!opened || !preset) return;
    setApiKey("");
    setModel(DEFAULT_API_MODELS[preset.id] ?? "");
    setMakeDefault(false);
    setBusy(false);
    setError("");
  }, [opened, preset?.id]);

  if (!preset) return null;

  const keyUrl = PROVIDER_KEY_URLS[preset.id];
  const canConnect = Boolean(apiKey.trim());

  const openKeyPage = async () => {
    if (!keyUrl) return;
    try {
      const { open } = await import("@tauri-apps/plugin-shell");
      await open(keyUrl);
    } catch {
      window.open(keyUrl, "_blank");
    }
  };

  const connect = async () => {
    if (!canConnect || busy) return;
    setBusy(true);
    setError("");
    try {
      const provider = await createProvider({
        name: preset.name,
        command: "",
        kind: "api",
        api_url: preset.api_url,
        api_model: model.trim(),
        api_style: (API_STYLES.has(preset.style) ? preset.style : "openai") as
          | "openai"
          | "anthropic"
          | "google"
          | "azure"
          | "vertex"
          | "bedrock",
        catalog_id: preset.id,
        api_key: apiKey.trim(),
        set_default: makeDefault,
        timeout: 1800,
      });
      onClose();
      onConnected(provider);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t("Не удалось подключить провайдера"),
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      opened={opened}
      onClose={() => !busy && onClose()}
      title={t("Подключить {name}", { name: preset.name })}
      centered
      size="md"
      classNames={{ content: "kh-modal", header: "kh-modal-head", title: "kh-modal-title" }}
    >
      <div className="kh-connect-provider">
        <div className="kh-connect-provider-head">
          <span className="kh-connect-provider-icon">
            <ProviderIcon id={preset.id} brand={preset.brand} size={24} />
          </span>
          <div>
            <b>{preset.name}</b>
            <small>{preset.description || t("API-провайдер")}</small>
          </div>
        </div>

        <Text className="kh-modal-hint">
          
          {t("Вставь API-ключ. Endpoint, формат API и модель Kova настроит сама. Ключ хранится через Windows DPAPI.")}
        </Text>

        <TextInput
          label={t("API-ключ")}
          type="password"
          value={apiKey}
          onChange={(event) => setApiKey(event.currentTarget.value)}
          placeholder={t("Вставь ключ")}
          leftSection={<KeyRound size={14} />}
          data-autofocus
        />
        {keyUrl ? (
          <button type="button" className="kh-provider-key-link" onClick={() => void openKeyPage()}>
            <ExternalLink size={12} />
            
            {t("Где взять ключ?")}
          </button>
        ) : null}

        <TextInput
          label={t("Модель")}
          value={model}
          onChange={(event) => setModel(event.currentTarget.value)}
          placeholder={t("Определится автоматически")}
        />
        <Text className="kh-connect-provider-note">
          {model.trim()
            ? t("Модель можно поменять позже в карточке провайдера.")
            : t("Оставь пустым — Kova выберет первую доступную модель после подключения.")}
        </Text>

        <Checkbox
          color="kova"
          label={t("Сделать основным")}
          checked={makeDefault}
          onChange={(event) => setMakeDefault(event.currentTarget.checked)}
        />

        {error ? <p className="modal-error">{error}</p> : null}

        <div className="kh-modal-actions">
          <Button variant="default" onClick={onClose} disabled={busy}>
            
            {t("Отмена")}
          </Button>
          <Button
            color="kova"
            loading={busy}
            disabled={!canConnect}
            onClick={() => void connect()}
          >
            
            {t("Подключить")}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
