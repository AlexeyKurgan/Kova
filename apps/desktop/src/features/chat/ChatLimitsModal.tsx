import { useEffect, useState } from "react";
import { Button, Loader, Modal, Text } from "@mantine/core";
import { Gauge, RefreshCw } from "lucide-react";
import { getProviderLimits } from "../../lib/coreClient";
import type { ProviderInfo, ProviderLimits } from "../../lib/types";
import { t } from "../../lib/i18n";
import { uiLocale } from "../../lib/format";

type Props = {
  opened: boolean;
  provider: ProviderInfo | null;
  model: string;
  onClose: () => void;
};

function number(value: number | null | undefined): string {
  if (value === null || value === undefined) return "—";
  return value.toLocaleString(uiLocale());
}

function percent(used: number | null | undefined, limit: number | null | undefined) {
  if (typeof used !== "number" || typeof limit !== "number" || limit <= 0) return null;
  return Math.max(0, Math.min(100, Math.round((used / limit) * 100)));
}

export default function ChatLimitsModal({ opened, provider, model, onClose }: Props) {
  const [data, setData] = useState<ProviderLimits | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const load = () => {
    if (!provider) return;
    setLoading(true);
    setError("");
    setData(null);
    void getProviderLimits(provider.id, model)
      .then(setData)
      .catch((err) => {
        setData(null);
        setError(err instanceof Error ? err.message : t("Не удалось загрузить расход"));
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    if (!opened || !provider) return;
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opened, provider?.id, model]);

  if (!provider) return null;

  const budgetPercent = data ? percent(data.project.used, data.project.budget) : null;
  const windows = data?.windows
    ? [
        { label: t("1 час"), value: data.windows.hour.tokens },
        { label: t("Сегодня"), value: data.windows.day.tokens },
        { label: t("30 дней"), value: data.windows.month.tokens },
      ]
    : [];
  const hasTokens = Boolean(
    data && (data.local.used > 0 || windows.some((row) => row.value > 0)),
  );

  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title={t("Расход")}
      centered
      size="md"
      classNames={{ content: "kh-modal", header: "kh-modal-head", title: "kh-modal-title" }}
    >
      <div className="kh-limits">
        <div className="kh-limits-head">
          <span className="kh-limits-icon">
            <Gauge size={18} />
          </span>
          <div>
            <b>{provider.name}</b>
            <small>{data?.model || model || t("Модель не выбрана")}</small>
          </div>
          <Button
            variant="subtle"
            size="compact-sm"
            leftSection={<RefreshCw size={12} />}
            loading={loading}
            onClick={load}
          >
            {t("Обновить")}
          </Button>
        </div>

        {error ? <p className="modal-error">{error}</p> : null}

        {loading && !data ? (
          <div className="kh-limits-loading">
            <Loader size="sm" color="kova" />
            <span>{t("Собираю расход…")}</span>
          </div>
        ) : null}

        {data ? (
          <>
            <section className="kh-limits-card">
              <div className="kh-limits-row">
                <span>{t("Токены")}</span>
                <b>{number(data.local.used)}</b>
              </div>
              {windows.map((row) => (
                <div className="kh-limits-row" key={row.label}>
                  <span>{row.label}</span>
                  <b>{number(row.value)}</b>
                </div>
              ))}
              {!hasTokens ? (
                <Text className="kh-limits-note">
                  {t("Пока нет данных о расходе токенов.")}
                </Text>
              ) : null}
            </section>

            <section className="kh-limits-card">
              <div className="kh-limits-row">
                <span>{t("Бюджет проекта")}</span>
                <b>
                  {data.project.budget > 0
                    ? `${number(data.project.used)} / ${number(data.project.budget)}`
                    : t("не задан")}
                </b>
              </div>
              {data.project.budget > 0 ? (
                <>
                  <div className="kh-limits-bar">
                    <i
                      className={data.project.exhausted ? "is-danger" : ""}
                      style={{ width: `${budgetPercent ?? 0}%` }}
                    />
                  </div>
                  <div className="kh-limits-sub">
                    <span>{t("Осталось:")} {number(data.project.remaining)}</span>
                    <span>{budgetPercent ?? 0}{t("% использовано")}</span>
                  </div>
                </>
              ) : (
                <Text className="kh-limits-note">
                  {t("Бюджет не задан. Его можно установить в разделе «Агенты → Использование».")}
                </Text>
              )}
            </section>
          </>
        ) : null}
      </div>
    </Modal>
  );
}
