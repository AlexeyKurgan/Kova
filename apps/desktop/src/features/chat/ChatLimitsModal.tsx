import { useEffect, useState } from "react";
import { Button, Loader, Modal, Text } from "@mantine/core";
import { ExternalLink, Gauge, RefreshCw } from "lucide-react";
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

type RateWindow = {
  limit?: number | null;
  remaining?: number | null;
  reset?: string;
};

type ObservedLimits = {
  at?: string;
  requests?: RateWindow;
  tokens?: RateWindow;
  input_tokens?: RateWindow;
  output_tokens?: RateWindow;
};

function RateRow({
  label,
  window,
}: {
  label: string;
  window: RateWindow;
}) {
  if (window.limit == null && window.remaining == null) return null;
  const used =
    typeof window.limit === "number" && typeof window.remaining === "number"
      ? Math.max(0, window.limit - window.remaining)
      : null;
  const value = percent(used, window.limit);
  return (
    <div className="kh-limits-rate">
      <div className="kh-limits-row">
        <span>{label}</span>
        <b>
          {typeof window.remaining === "number"
            ? `${number(window.remaining)}${typeof window.limit === "number" ? ` / ${number(window.limit)}` : ""}`
            : "—"}
        </b>
      </div>
      {value !== null ? (
        <div className="kh-limits-bar">
          <i style={{ width: `${value}%` }} />
        </div>
      ) : null}
      {window.reset ? (
        <div className="kh-limits-sub">{t("Сброс:")} {window.reset}</div>
      ) : null}
    </div>
  );
}

async function openExternal(url: string) {
  try {
    const { open } = await import("@tauri-apps/plugin-shell");
    await open(url);
  } catch {
    window.open(url, "_blank");
  }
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
        setError(err instanceof Error ? err.message : t("Не удалось загрузить лимиты"));
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    if (!opened || !provider) return;
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opened, provider?.id, model]);

  if (!provider) return null;

  const remote = data?.remote ?? null;
  const observed = (remote?.observed ?? null) as ObservedLimits | null;
  const remotePercent =
    remote?.kind === "openrouter" ? percent(remote.used, remote.limit) : null;
  const budgetPercent = data ? percent(data.project.used, data.project.budget) : null;
  const cli = data?.provider.kind !== "api";

  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title={t("Лимиты и расход")}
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
            <span>{t("Собираю лимиты…")}</span>
          </div>
        ) : null}

        {data ? (
          <>
            <section className="kh-limits-card">
              <div className="kh-limits-row">
                <span>{t("В Kova")}</span>
                <b>{number(data.local.used)}  {t("токенов")}</b>
              </div>
              <div className="kh-limits-sub">
                <span>{t("Чаты:")} {number(data.local.chat_tokens)}</span>
                <span>{t("Запуски:")} {number(data.local.run_tokens)}</span>
                <span>{t("Сессий:")} {number(data.local.chats)}</span>
              </div>
              <Text className="kh-limits-note">
                
                {t("Это реальный локальный расход Kova. Провайдерские лимиты могут считаться отдельно.")}
              </Text>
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

            <section className="kh-limits-card">
              <div className="kh-limits-row">
                <span>{remote?.label || t("Лимит провайдера")}</span>
                <b>
                  {remote?.kind === "openrouter" && remote.limit
                    ? `${number(remote.used ?? 0)} / ${number(remote.limit)}`
                    : remote?.kind === "openrouter"
                      ? t("{count} использовано", { count: number(remote.used ?? 0) })
                      : remote?.kind === "headers"
                        ? t("из последнего ответа")
                        : t("нет данных")}
                </b>
              </div>
              {remotePercent !== null ? (
                <div className="kh-limits-bar">
                  <i style={{ width: `${remotePercent}%` }} />
                </div>
              ) : null}
              {remote?.kind === "openrouter" && remote.limit ? (
                <div className="kh-limits-sub">
                  <span>{t("Осталось:")} {number(remote.remaining)}</span>
                  <span>{remote.free ? "free tier" : t("платный ключ")}</span>
                </div>
              ) : null}
              {remote?.kind === "deepseek" && Array.isArray(remote.balances) ? (
                <div className="kh-limits-balances">
                  {remote.balances.map((item, index) => (
                    <div key={index}>
                      <span>{String(item.currency || t("Баланс"))}</span>
                      <b>{String(item.total_balance ?? "—")}</b>
                    </div>
                  ))}
                </div>
              ) : null}
              {remote?.kind === "headers" && observed ? (
                <div className="kh-limits-rates">
                  <RateRow label={t("Запросы")} window={observed.requests ?? {}} />
                  <RateRow label={t("Токены")} window={observed.tokens ?? {}} />
                  <RateRow label={t("Input-токены")} window={observed.input_tokens ?? {}} />
                  <RateRow label={t("Output-токены")} window={observed.output_tokens ?? {}} />
                  {observed.at ? (
                    <div className="kh-limits-sub">
                      
                      {t("Обновлено:")} {new Date(observed.at).toLocaleString(uiLocale())}
                    </div>
                  ) : null}
                </div>
              ) : null}
              {remote?.note ? <Text className="kh-limits-note">{remote.note}</Text> : null}
              {!remote && data.note ? <Text className="kh-limits-note">{data.note}</Text> : null}
            </section>

            {cli ? (
              <section className="kh-limits-card">
                <div className="kh-limits-row">
                  <span>{t("5-часовое окно подписки")}</span>
                  <b>{t("нет данных от CLI")}</b>
                </div>
                <div className="kh-limits-row">
                  <span>{t("Недельный лимит")}</span>
                  <b>{t("нет данных от CLI")}</b>
                </div>
                <Text className="kh-limits-note">{data.note}</Text>
              </section>
            ) : null}

            {data.links.length ? (
              <div className="kh-limits-links">
                {data.links.map((link) => (
                  <Button
                    key={link.url}
                    variant="default"
                    size="compact-sm"
                    leftSection={<ExternalLink size={12} />}
                    onClick={() => void openExternal(link.url)}
                  >
                    {link.label}
                  </Button>
                ))}
              </div>
            ) : null}
          </>
        ) : null}
      </div>
    </Modal>
  );
}
