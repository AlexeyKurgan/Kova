import { useEffect, useMemo, useState } from "react";
import { Button, Loader, Modal, Text, TextInput } from "@mantine/core";
import { Plus, Search } from "lucide-react";
import ProviderIcon from "../components/ProviderIcon";
import { getProviderCatalog } from "../lib/coreClient";
import type { ProviderCatalogItem } from "../lib/types";
import { t, tp } from "../lib/i18n";

type Props = {
  opened: boolean;
  onClose: () => void;
  onPick: (preset: ProviderCatalogItem) => void;
  onOpenProvider: (providerId: string) => void;
  onCustom: () => void;
};

export default function ProviderCatalogModal({
  opened,
  onClose,
  onPick,
  onOpenProvider,
  onCustom,
}: Props) {
  const [catalog, setCatalog] = useState<ProviderCatalogItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (!opened) return;
    let alive = true;
    setLoading(true);
    setError("");
    void getProviderCatalog()
      .then((data) => {
        if (alive) setCatalog(data.providers);
      })
      .catch((err) => {
        if (alive) {
          setCatalog([]);
          setError(
            err instanceof Error ? err.message : t("Не удалось загрузить каталог"),
          );
        }
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [opened]);

  const filtered = useMemo(() => {
    const value = query.trim().toLowerCase();
    return catalog.filter((item) =>
      `${item.name} ${item.description}`.toLowerCase().includes(value),
    );
  }, [catalog, query]);

  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title={t("Подключить провайдера")}
      centered
      size="lg"
      classNames={{
        content: "kh-modal",
        header: "kh-modal-head",
        title: "kh-modal-title",
      }}
    >
      <Text className="kh-modal-hint">
        
        {t("Готовые API-подключения. Ключ хранится через Windows DPAPI и не показывается после сохранения.")}
      </Text>

      <div className="kh-catalog-toolbar">
        <TextInput
          className="kh-tool-search"
          placeholder={t("Поиск провайдера…")}
          leftSection={<Search size={14} />}
          value={query}
          onChange={(event) => setQuery(event.currentTarget.value)}
        />
        <Button
          variant="default"
          leftSection={<Plus size={13} />}
          onClick={() => {
            onClose();
            onCustom();
          }}
        >
          
          {t("Свой endpoint")}
        </Button>
      </div>

      {error ? <p className="modal-error">{error}</p> : null}

      {loading ? (
        <div className="kh-catalog-loading">
          <Loader size="sm" color="kova" />
          <span>{t("Загружаю каталог…")}</span>
        </div>
      ) : (
        <div className="kh-provider-catalog">
          {filtered.map((item) => {
            const connected = item.connected;
            const configured = item.configured && !!item.provider_id;
            return (
              <article
                className={`kh-provider-catalog-card${
                  item.available ? "" : " is-disabled"
                }`}
                key={item.id}
              >
                <div className="kh-provider-catalog-head">
                  <span className="kh-provider-catalog-icon">
                    <ProviderIcon
                      id={item.id}
                      brand={item.brand}
                      size={22}
                    />
                  </span>
                  <div>
                    <b>{item.name}</b>
                    <small>
                      {connected
                        ? t("подключён")
                        : configured
                          ? t("нужно донастроить")
                          : item.available
                            ? t("готов к подключению")
                            : t("нужен отдельный адаптер")}
                    </small>
                  </div>
                </div>
                <p>{item.description}</p>
                <div className="kh-provider-catalog-foot">
                  <small>
                    {connected || configured
                      ? item.models_count > 0
                        ? `${item.models_count} ${tp(item.models_count, ["модель", "модели", "моделей"], "model", "models")}`
                        : t("ключ сохранён")
                      : item.available
                        ? t("модели загрузятся после ключа")
                        : t("скоро")}
                  </small>
                  <Button
                    size="xs"
                    variant={connected || configured ? "default" : "light"}
                    disabled={!item.available}
                    onClick={() => {
                      if (item.provider_id) {
                        onClose();
                        onOpenProvider(item.provider_id);
                      } else {
                        onClose();
                        onPick(item);
                      }
                    }}
                  >
                    {connected
                      ? t("Открыть")
                      : configured
                        ? t("Донастроить")
                        : item.available
                          ? t("Подключить")
                          : t("Позже")}
                  </Button>
                </div>
              </article>
            );
          })}
          {filtered.length === 0 ? (
            <Text className="kh-modal-hint">{t("Ничего не найдено.")}</Text>
          ) : null}
        </div>
      )}
    </Modal>
  );
}
