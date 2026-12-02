import { useEffect, useMemo, useState } from "react";
import { Modal } from "@mantine/core";
import { Check } from "lucide-react";
import { getModelCatalog, updateProvider } from "../lib/coreClient";
import type { ModelCatalogGroup, ProviderInfo } from "../lib/types";
import { t } from "../lib/i18n";

type Props = {
  opened: boolean;
  provider: ProviderInfo | null;
  onClose: () => void;
  onSaved: () => void;
};

function effortLabel(value: string): string {
  return value === "auto" ? "Auto" : value;
}

function fallbackEfforts(providerId: string): string[] {
  if (providerId === "opencode") return ["low", "medium", "high", "max"];
  if (providerId === "codex") return ["low", "medium", "high", "xhigh"];
  if (providerId === "claude") return ["low", "medium", "high", "xhigh", "max"];
  return [];
}

export default function AgentModelPicker({
  opened,
  provider,
  onClose,
  onSaved,
}: Props) {
  const [catalog, setCatalog] = useState<ModelCatalogGroup[]>([]);
  const [query, setQuery] = useState("");
  const [model, setModel] = useState("");
  const [effort, setEffort] = useState("auto");
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!opened || !provider) return;
    setQuery("");
    setModel(provider.default_model || "");
    setEffort(provider.default_effort || "auto");
    setError("");
    setLoading(true);
    void getModelCatalog(provider.id)
      .then((rows) => setCatalog(rows))
      .catch(() => setCatalog([]))
      .finally(() => setLoading(false));
  }, [opened, provider?.id]);

  const groups = useMemo(() => {
    if (!provider) return [];
    const source: ModelCatalogGroup[] = catalog.length
      ? catalog
      : [
          {
            id: provider.id,
            label: provider.name,
            count: provider.models.length,
            models: provider.models.map((id) => ({
              id,
              name: id.split("/").pop() || id,
              free: false,
              efforts: fallbackEfforts(provider.id),
              modalities: [],
              attachment: false,
            })),
          },
        ];
    const value = query.trim().toLowerCase();
    return source
      .map((group) => ({
        ...group,
        models: group.models.filter((item) =>
          `${item.name} ${item.id}`.toLowerCase().includes(value),
        ),
      }))
      .filter((group) => group.models.length > 0);
  }, [catalog, provider, query]);

  const allModels = useMemo(() => groups.flatMap((group) => group.models), [groups]);
  const catalogModel = allModels.find((item) => item.id === model);
  const efforts = [
    "auto",
    ...(catalogModel?.efforts?.length
      ? catalogModel.efforts
      : provider
        ? fallbackEfforts(provider.id)
        : []),
  ];

  const apply = async (patch: Record<string, unknown>) => {
    if (!provider) return;
    setBusy(true);
    setError("");
    try {
      await updateProvider(provider.id, patch);
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось сохранить модель"));
    } finally {
      setBusy(false);
    }
  };

  const chooseModel = (next: string) => {
    const found = allModels.find((item) => item.id === next);
    const keep = effort === "auto" || Boolean(found?.efforts.includes(effort));
    const nextEffort = keep ? effort : "auto";
    setModel(next);
    setEffort(nextEffort);
    void apply({ default_model: next, default_effort: nextEffort });
  };

  const chooseEffort = (next: string) => {
    setEffort(next);
    void apply({ default_effort: next });
  };

  const reset = () => {
    if (!provider) return;
    const first = allModels[0]?.id || provider.models[0] || "";
    setModel(first);
    setEffort("auto");
    void apply({ default_model: first, default_effort: "auto" });
  };

  if (!provider) return null;

  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title={t("Модель и рассуждение")}
      centered
      size={480}
      classNames={{
        content: "kh-modal",
        header: "kh-modal-head",
        title: "kh-modal-title",
      }}
    >
      <div className="kh-agent-model-picker">
        <label className="chat-picker-label">
          {t("Провайдер")}
          <select value={provider.id} disabled>
            <option value={provider.id}>{provider.name}</option>
          </select>
        </label>
        <label className="chat-picker-label">
          {t("Модель")}
          <input
            type="search"
            value={query}
            placeholder={t("Поиск модели…")}
            onChange={(event) => setQuery(event.currentTarget.value)}
          />
        </label>

        <div className="chat-model-list">
          {loading ? <small>{t("Загрузка моделей…")}</small> : null}
          {!loading &&
            groups.map((group) => (
              <div className="chat-model-group" key={group.id}>
                <div className="chat-model-group-head">
                  <span>{group.label}</span>
                  <b>{group.models.length}</b>
                </div>
                {group.models.map((item) => (
                  <button
                    type="button"
                    key={item.id}
                    className={item.id === model ? "is-active" : ""}
                    onClick={() => chooseModel(item.id)}
                  >
                    <span>{item.name}</span>
                    {item.free ? <em>Free</em> : null}
                    {item.id === model ? <Check size={13} /> : null}
                  </button>
                ))}
              </div>
            ))}
          {!loading && groups.length === 0 ? (
            <small>
              {catalog.length === 0
                ? t("У провайдера нет списка моделей — используется модель по умолчанию.")
                : t("Ничего не найдено.")}
            </small>
          ) : null}
        </div>

        <div className="chat-effort">
          <small>Effort</small>
          {efforts.length > 1 ? (
            <div className="chat-effort-buttons">
              {efforts.map((item) => (
                <button
                  type="button"
                  key={item}
                  className={effort === item ? "is-active" : ""}
                  onClick={() => chooseEffort(item)}
                >
                  {effortLabel(item)}
                </button>
              ))}
            </div>
          ) : (
            <small className="chat-effort-note">
              {t("У этой модели нет отдельных уровней effort — используется Auto.")}
            </small>
          )}
        </div>

        <button type="button" className="chat-reset-defaults" onClick={reset}>
          {t("Сбросить к настройкам по умолчанию")}
        </button>

        {busy ? <small className="kh-agent-picker-busy">{t("Сохраняю…")}</small> : null}
        {error ? <p className="modal-error">{error}</p> : null}
      </div>
    </Modal>
  );
}
