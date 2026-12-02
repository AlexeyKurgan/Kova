import { useCallback, useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  FilePenLine,
  FilePlus2,
  FileX2,
  FolderOpen,
  FolderSync,
  GitBranch,
  Link2,
  Loader2,
  RefreshCw,
  RotateCcw,
  Send,
  Unplug,
  Users,
} from "lucide-react";
import { Button, Modal } from "@mantine/core";
import { useConfirm } from "../components/ConfirmProvider";
import {
  applyTeamBundle,
  connectTeam,
  getTeam,
  getTeamHistory,
  leaveTeam,
  listTeamIncoming,
  previewTeamBundle,
  publishTeam,
  rollbackTeam,
  setTeamMember,
} from "../lib/coreClient";
import { pickFolder } from "../lib/dialogs";
import { formatBytes, formatDate } from "../lib/format";
import type {
  TeamBundle,
  TeamChange,
  TeamHistoryRow,
  TeamPreview,
  TeamSpaceKind,
  TeamStatus,
} from "../lib/types";
import { t } from "../lib/i18n";

type Props = {
  onChanged: () => void;
};

const CHANGE_ICONS = {
  added: FilePlus2,
  modified: FilePenLine,
  deleted: FileX2,
};

const CHANGE_LABELS = {
  added: "Добавлен",
  modified: "Изменён",
  deleted: "Удалён",
};

export default function TeamScreen({ onChanged }: Props) {
  const confirm = useConfirm();
  const [status, setStatus] = useState<TeamStatus | null>(null);
  const [incoming, setIncoming] = useState<TeamBundle[]>([]);
  const [history, setHistory] = useState<TeamHistoryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState("");

  const [kind, setKind] = useState<TeamSpaceKind>("folder");
  const [name, setName] = useState("");
  const [location, setLocation] = useState("");
  const [branch, setBranch] = useState("kova-team");
  const [token, setToken] = useState("");
  const [member, setMember] = useState("");
  const [memberDraft, setMemberDraft] = useState("");
  const [message, setMessage] = useState("");

  const [preview, setPreview] = useState<TeamPreview | null>(null);
  const [selectedBundle, setSelectedBundle] = useState("");
  const [resolutions, setResolutions] = useState<Record<string, "local" | "remote">>(
    {},
  );

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const value = await getTeam();
      setStatus(value);
      setMemberDraft(value.identity.member);
      if (value.connected) {
        const [rows, hist] = await Promise.all([
          listTeamIncoming(),
          getTeamHistory(),
        ]);
        setIncoming(rows.bundles);
        setHistory(hist.history);
        setStatus(rows.space);
      } else {
        setIncoming([]);
        setHistory([]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось загрузить команду"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(""), 5500);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const connect = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setBusy("connect");
    setError("");
    try {
      await connectTeam({
        kind,
        location: location.trim(),
        name: name.trim(),
        branch: kind === "git" ? branch.trim() : undefined,
        token: kind === "git" && token.trim() ? token.trim() : undefined,
        member: member.trim() || undefined,
      });
      setToken("");
      setNotice(t("Пространство подключено."));
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось подключиться"));
    } finally {
      setBusy("");
    }
  };

  const check = async () => {
    if (busy) return;
    setBusy("check");
    setError("");
    try {
      const value = await listTeamIncoming();
      setIncoming(value.bundles);
      setStatus(value.space);
      setNotice(
        value.bundles.length
          ? t("Новых срезов: {count}", { count: value.bundles.length })
          : t("Новых изменений нет."),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось проверить изменения"));
    } finally {
      setBusy("");
    }
  };

  const openPreview = async (bundle: TeamBundle) => {
    if (busy) return;
    setBusy(`preview-${bundle.id}`);
    setSelectedBundle(bundle.id);
    setPreview(null);
    setError("");
    try {
      const value = await previewTeamBundle(bundle.id);
      setPreview(value);
      const defaults: Record<string, "local" | "remote"> = {};
      for (const row of value.changes) {
        if (row.conflict) defaults[row.path] = "local";
      }
      setResolutions(defaults);
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось открыть изменения"));
    } finally {
      setBusy("");
    }
  };

  const apply = async () => {
    if (!preview || busy) return;
    const unresolved = preview.changes.filter(
      (row) => row.conflict && !resolutions[row.path],
    );
    if (unresolved.length) {
      setError(t("Выбери версию для каждого конфликта."));
      return;
    }
    setBusy("apply");
    setError("");
    try {
      const value = await applyTeamBundle(preview.bundle.id, resolutions);
      setNotice(
        t("Применено: {written} файлов, удалено: {deleted}.", { written: value.written, deleted: value.deleted }),
      );
      setPreview(null);
      setSelectedBundle("");
      onChanged();
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось применить изменения"));
    } finally {
      setBusy("");
    }
  };

  const publish = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setBusy("publish");
    setError("");
    try {
      const value = await publishTeam(message.trim());
      setMessage("");
      setNotice(
        t("Опубликовано: {files} файлов, {size}.", { files: value.bundle.files, size: formatBytes(value.bundle.bytes) }),
      );
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось опубликовать"));
    } finally {
      setBusy("");
    }
  };

  const saveMember = async () => {
    if (!memberDraft.trim() || busy) return;
    setBusy("member");
    setError("");
    try {
      const value = await setTeamMember(memberDraft.trim());
      setStatus(value);
      setNotice(t("Имя участника сохранено."));
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось сохранить имя"));
    } finally {
      setBusy("");
    }
  };

  const disconnect = async () => {
    if (busy) return;
    const ok = await confirm({
      title: t("Отключить командное пространство?"),
      message: t("Локальный проект останется на месте."),
      details: [t("Публикация и получение изменений станут недоступны.")],
      confirmLabel: t("Отключить"),
      danger: true,
    });
    if (!ok) return;
    setBusy("leave");
    try {
      await leaveTeam();
      setIncoming([]);
      setHistory([]);
      setPreview(null);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось отключиться"));
    } finally {
      setBusy("");
    }
  };

  const rollback = async () => {
    if (busy) return;
    const ok = await confirm({
      title: t("Откатить последнее применение?"),
      message: t("Файлы вернутся к состоянию до применения среза."),
      confirmLabel: t("Откатить"),
      danger: true,
    });
    if (!ok) return;
    setBusy("rollback");
    try {
      const value = await rollbackTeam();
      setNotice(
        t("Откат готов: восстановлено {restored}, удалено {removed}.", { restored: value.restored, removed: value.removed }),
      );
      onChanged();
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось откатить"));
    } finally {
      setBusy("");
    }
  };

  const conflictCount = useMemo(
    () => preview?.changes.filter((row) => row.conflict).length ?? 0,
    [preview],
  );

  return (
    <section className="kh-team">
      <header className="kh-team-head">
        <div>
          <span className="kh-eyebrow">
            <Users size={13} />
            {t("КОМАНДНОЕ ПРОСТРАНСТВО")}
          </span>
          <h1>{t("Команда проекта")}</h1>
          <p>
            {t("Общая папка или Git-ветка для срезов проекта. Изменения приходят списком файлов, с конфликтами и откатом.")}
          </p>
        </div>
        <div className="kh-team-head-actions">
          {status?.connected ? (
            <Button
              variant="default"
              leftSection={<RefreshCw size={14} />}
              loading={busy === "check"}
              onClick={() => void check()}
            >
              {t("Проверить изменения")}
            </Button>
          ) : null}
          {status?.can_rollback ? (
            <Button
              variant="default"
              leftSection={<RotateCcw size={14} />}
              loading={busy === "rollback"}
              onClick={() => void rollback()}
            >
              {t("Откатить")}
            </Button>
          ) : null}
          {status?.connected ? (
            <Button
              variant="subtle"
              color="red"
              leftSection={<Unplug size={14} />}
              loading={busy === "leave"}
              onClick={() => void disconnect()}
            >
              {t("Отключить")}
            </Button>
          ) : null}
        </div>
      </header>

      {error ? <div className="kh-assets-error">{error}</div> : null}
      {notice ? <div className="kh-assets-notice">{notice}</div> : null}

      {loading && !status ? (
        <div className="kh-assets-empty">
          <Loader2 size={18} className="kh-spin" />
          <span>{t("Загружаю пространство…")}</span>
        </div>
      ) : !status?.connected ? (
        <form className="kh-team-connect" onSubmit={(event) => void connect(event)}>
          <div className="kh-team-card-head">
            <Link2 size={17} />
            <div>
              <b>{t("Подключить пространство")}</b>
              <span>{t("Создай новое или подключись к существующему.")}</span>
            </div>
          </div>

          <div className="kh-team-kind">
            <button
              type="button"
              className={kind === "folder" ? "is-active" : ""}
              onClick={() => setKind("folder")}
            >
              <FolderSync size={13} />
              {t("Общая папка")}
            </button>
            <button
              type="button"
              className={kind === "git" ? "is-active" : ""}
              onClick={() => setKind("git")}
            >
              <GitBranch size={13} />
              Git
            </button>
          </div>

          <div className="kh-team-form-grid">
            <label>
              <span>{t("Название")}</span>
              <input
                value={name}
                onChange={(event) => setName(event.currentTarget.value)}
                placeholder={t("Команда проекта")}
                maxLength={80}
              />
            </label>
            <label>
              <span>{t("Твоё имя")}</span>
              <input
                value={member}
                onChange={(event) => setMember(event.currentTarget.value)}
                placeholder={status?.identity.member ?? ""}
                maxLength={60}
              />
            </label>
            <label className="is-wide">
              <span>{kind === "folder" ? t("Папка") : t("Git-адрес")}</span>
              <div className="kh-team-path">
                <input
                  value={location}
                  onChange={(event) => setLocation(event.currentTarget.value)}
                  placeholder={
                    kind === "folder"
                      ? "D:\\Kova Team\\Project"
                      : "https://github.com/team/kova-team.git"
                  }
                  required
                />
                {kind === "folder" ? (
                  <Button
                    variant="default"
                    size="xs"
                    leftSection={<FolderOpen size={13} />}
                    onClick={() => {
                      void pickFolder(t("Выбрать папку пространства")).then(
                        (selected) => {
                          if (!selected) return;
                          setLocation(selected);
                          if (!name.trim()) {
                            const parts = selected
                              .split(/[\\/]/)
                              .filter(Boolean);
                            setName(parts[parts.length - 1] ?? "");
                          }
                        },
                      );
                    }}
                  >
                    {t("Выбрать")}
                  </Button>
                ) : null}
              </div>
            </label>
            {kind === "git" ? (
              <>
                <label>
                  <span>{t("Ветка")}</span>
                  <input
                    value={branch}
                    onChange={(event) => setBranch(event.currentTarget.value)}
                    placeholder="kova-team"
                    maxLength={120}
                  />
                </label>
                <label>
                  <span>{t("Токен доступа")}</span>
                  <input
                    value={token}
                    onChange={(event) => setToken(event.currentTarget.value)}
                    type="password"
                    autoComplete="off"
                    placeholder={t("необязательно")}
                  />
                </label>
              </>
            ) : null}
          </div>

          <p className="kh-team-hint">
            {kind === "folder"
              ? t("Подойдёт OneDrive, Dropbox, NAS или сетевая папка. Файлы не покидают выбранное хранилище.")
              : t("Kova хранит срезы на отдельной ветке и не трогает основную историю проекта.")}
          </p>

          <Button
            type="submit"
            color="kova"
            leftSection={<Link2 size={14} />}
            loading={busy === "connect"}
            disabled={!location.trim()}
          >
            {t("Подключить")}
          </Button>
        </form>
      ) : (
        <div className="kh-team-layout">
          <section className="kh-team-space">
            <div className="kh-team-space-head">
              <span className="kh-team-space-mark">
                {status.space?.kind === "git" ? (
                  <GitBranch size={17} />
                ) : (
                  <FolderSync size={17} />
                )}
              </span>
              <div>
                <b>{status.space?.name ?? t("Пространство")}</b>
                <span>{status.space?.location}</span>
              </div>
              <span className="kh-team-connected">
                <CheckCircle2 size={12} />
                
                {t("подключено")}
              </span>
            </div>
            <div className="kh-team-pills">
              <span>{status.identity.member}</span>
              <span>{status.applied ?? 0}  {t("срезов")}</span>
              <span>{status.base_files ?? 0}  {t("файлов")}</span>
              {status.last_apply_at ? (
                <span>{t("обновлено")} {formatDate(status.last_apply_at)}</span>
              ) : null}
            </div>
            <div className="kh-team-member">
              <input
                value={memberDraft}
                onChange={(event) => setMemberDraft(event.currentTarget.value)}
                placeholder={t("Имя участника")}
                maxLength={60}
              />
              <Button
                variant="default"
                size="xs"
                loading={busy === "member"}
                onClick={() => void saveMember()}
              >
                
                {t("Сохранить имя")}
              </Button>
            </div>

            <form className="kh-team-publish" onSubmit={(event) => void publish(event)}>
              <input
                value={message}
                onChange={(event) => setMessage(event.currentTarget.value)}
                placeholder={t("Сообщение к срезу…")}
                maxLength={200}
              />
              <Button
                color="kova"
                size="xs"
                type="submit"
                leftSection={<Send size={13} />}
                loading={busy === "publish"}
              >
                
                {t("Опубликовать")}
              </Button>
            </form>
          </section>

          <section className="kh-team-incoming">
            <div className="kh-review-section-head">
              <h3>{t("Входящие срезы")}</h3>
              <span>{incoming.length}</span>
            </div>
            {incoming.length === 0 ? (
              <div className="kh-team-empty">
                <CheckCircle2 size={18} />
                <span>{t("Новых изменений нет.")}</span>
              </div>
            ) : (
              <div className="kh-team-bundles">
                {incoming.map((bundle) => (
                  <button
                    type="button"
                    className={`kh-team-bundle${
                      selectedBundle === bundle.id ? " is-active" : ""
                    }`}
                    key={bundle.id}
                    onClick={() => void openPreview(bundle)}
                  >
                    <span className="kh-team-bundle-icon">
                      <FilePlus2 size={14} />
                    </span>
                    <span>
                      <b>{bundle.message || t("Срез проекта")}</b>
                      <small>
                        {bundle.author} · {formatDate(bundle.created_at)} ·{" "}
                        {bundle.files}  {t("файлов")}
                      </small>
                    </span>
                    {busy === `preview-${bundle.id}` ? (
                      <Loader2 size={13} className="kh-spin" />
                    ) : (
                      <span className="kh-team-bundle-size">
                        {formatBytes(bundle.bytes)}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            )}

            <div className="kh-review-section-head">
              <h3>{t("История")}</h3>
              <span>{history.length}</span>
            </div>
            <div className="kh-team-history">
              {history.slice(0, 12).map((row) => (
                <div key={row.id}>
                  <span>{row.action === "publish" ? t("Публикация") : t("Применено")}</span>
                  <b>{row.message || "—"}</b>
                  <small>
                    {row.author} · {formatDate(row.at)} · {row.files}  {t("файлов")}
                  </small>
                </div>
              ))}
              {!history.length ? <small>{t("История пока пуста.")}</small> : null}
            </div>
          </section>
        </div>
      )}

      <Modal
        opened={Boolean(preview) || Boolean(selectedBundle && busy.startsWith("preview-"))}
        onClose={() => {
          setPreview(null);
          setSelectedBundle("");
        }}
        title={preview?.bundle.message || t("Входящий срез")}
        centered
        size="xl"
        classNames={{ content: "kh-modal", header: "kh-modal-head", title: "kh-modal-title" }}
      >
        {!preview ? (
          <div className="kh-assets-empty">
            <Loader2 size={18} className="kh-spin" />
            <span>{t("Сравниваю файлы…")}</span>
          </div>
        ) : (
          <div className="kh-team-preview">
            <div className="kh-team-preview-meta">
              <span>{preview.bundle.author}</span>
              <span>{preview.changes.length}  {t("файлов")}</span>
              <span>{preview.stats.added}  {t("добавлено")}</span>
              <span>{preview.stats.modified}  {t("изменено")}</span>
              <span>{preview.stats.deleted}  {t("удалено")}</span>
              {conflictCount ? (
                <span className="is-conflict">
                  <AlertTriangle size={12} />
                  {conflictCount}  {t("конфликтов")}
                </span>
              ) : null}
            </div>
            <div className="kh-team-changes">
              {preview.changes.map((change: TeamChange) => {
                const Icon = CHANGE_ICONS[change.status];
                return (
                  <div
                    className={`kh-team-change is-${change.status}${
                      change.conflict ? " is-conflict" : ""
                    }`}
                    key={change.path}
                  >
                    <Icon size={12} />
                    <span>{change.path}</span>
                    <small>{t(CHANGE_LABELS[change.status])}</small>
                    {change.conflict ? (
                      <div className="kh-team-resolution">
                        <button
                          type="button"
                          className={
                            resolutions[change.path] === "local" ? "is-active" : ""
                          }
                          onClick={() =>
                            setResolutions((current) => ({
                              ...current,
                              [change.path]: "local",
                            }))
                          }
                        >
                          
                          {t("Локальная")}
                        </button>
                        <button
                          type="button"
                          className={
                            resolutions[change.path] === "remote" ? "is-active" : ""
                          }
                          onClick={() =>
                            setResolutions((current) => ({
                              ...current,
                              [change.path]: "remote",
                            }))
                          }
                        >
                          
                          {t("Из среза")}
                        </button>
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
            <div className="kh-team-preview-actions">
              <Button
                variant="default"
                size="xs"
                onClick={() => {
                  setPreview(null);
                  setSelectedBundle("");
                }}
              >
                
                {t("Закрыть")}
              </Button>
              <Button
                color="kova"
                size="xs"
                loading={busy === "apply"}
                disabled={!preview.can_apply}
                onClick={() => void apply()}
              >
                
                {t("Применить срез")}
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </section>
  );
}
