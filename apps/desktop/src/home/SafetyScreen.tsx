import { useEffect, useState } from "react";
import {
  Camera,
  CheckCircle2,
  Copy,
  DatabaseBackup,
  FolderLock,
  GitBranch,
  Globe2,
  HardDriveDownload,
  Lock,
  ShieldCheck,
} from "lucide-react";
import { Button } from "@mantine/core";
import SandboxCard from "../features/settings/SandboxCard";
import {
  backupProject,
  createSnapshot,
  listSnapshots,
  updateProject,
} from "../lib/coreClient";
import { pickSaveFile } from "../lib/dialogs";
import { formatBytes, formatDate } from "../lib/format";
import type { IsolationMode, ProjectResponse, Snapshot } from "../lib/types";
import { t } from "../lib/i18n";

type Props = {
  project: ProjectResponse;
  onChanged: () => void;
  onOpenSnapshots: () => void;
};

const ISOLATION_MODES: Array<{
  id: IsolationMode;
  label: string;
  hint: string;
  icon: typeof ShieldCheck;
}> = [
  {
    id: "direct",
    label: "Прямо в проекте",
    hint: "Агент меняет файлы сразу. Быстро, но без отдельной песочницы.",
    icon: FolderLock,
  },
  {
    id: "worktree",
    label: "Git worktree",
    hint: "Отдельная рабочая копия. Изменения применяются после проверки.",
    icon: GitBranch,
  },
  {
    id: "sandbox",
    label: "Sandbox",
    hint: "Изолированная копия проекта для рискованных запусков.",
    icon: Lock,
  },
];

export default function SafetyScreen({ project, onChanged, onOpenSnapshots }: Props) {
  const [isolation, setIsolation] = useState<IsolationMode>(
    project.project.isolation,
  );
  const [snapshots, setSnapshots] = useState<Snapshot[]>([]);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [backup, setBackup] = useState<{
    path: string;
    files: number;
    bytes: number;
  } | null>(null);

  useEffect(() => {
    setIsolation(project.project.isolation);
  }, [project.project.isolation]);

  useEffect(() => {
    void listSnapshots()
      .then((rows) =>
        setSnapshots(
          [...rows].sort((left, right) =>
            right.created_at.localeCompare(left.created_at),
          ),
        ),
      )
      .catch(() => setSnapshots([]));
  }, []);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(""), 5000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const latest = snapshots[0];

  const changeIsolation = async (mode: IsolationMode) => {
    if (mode === isolation || busy) return;
    setBusy(`isolation-${mode}`);
    setError("");
    try {
      await updateProject({ isolation: mode });
      setIsolation(mode);
      setNotice(t("Режим изоляции сохранён."));
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось изменить изоляцию"));
    } finally {
      setBusy("");
    }
  };

  const toggleGuard = async (patch: {
    local_only?: boolean;
    egress_guard?: boolean;
  }) => {
    if (busy) return;
    setBusy("guard");
    setError("");
    try {
      await updateProject(patch);
      setNotice(t("Настройки защиты сохранены."));
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось сохранить настройки"));
    } finally {
      setBusy("");
    }
  };

  const makeBackup = async () => {
    if (busy) return;
    const target = await pickSaveFile(
      t("Сохранить резервную копию"),
      `${project.project.name}-backup.kovaproj`,
      ["kovaproj"],
    );
    if (!target) return;
    setBusy("backup");
    setError("");
    try {
      const result = await backupProject(target);
      setBackup(result);
      setNotice(t("Резервная копия создана."));
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось создать копию"));
    } finally {
      setBusy("");
    }
  };

  const makeSnapshot = async () => {
    if (busy) return;
    setBusy("snapshot");
    setError("");
    try {
      await createSnapshot(t("Ручной снапшот из раздела «Защита»"));
      const rows = await listSnapshots();
      setSnapshots(
        [...rows].sort((left, right) =>
          right.created_at.localeCompare(left.created_at),
        ),
      );
      setNotice(t("Снапшот создан."));
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("Не удалось создать снапшот"));
    } finally {
      setBusy("");
    }
  };

  const copyPath = async () => {
    if (!backup) return;
    try {
      await navigator.clipboard.writeText(backup.path);
      setNotice(t("Путь скопирован."));
    } catch {
      // clipboard may be unavailable
    }
  };

  return (
    <section className="kh-safety">
      <header className="kh-safety-head">
        <div>
          <span className="kh-eyebrow">
            <ShieldCheck size={13} />
            {t("ЗАЩИТА ПРОЕКТА")}
          </span>
          <h1>{t("Защита")}</h1>
          <p>
            {t("Изоляция запусков, сетевые ограничения и резервные копии. Всё хранится локально.")}
          </p>
        </div>
        <Button
          color="kova"
          leftSection={<DatabaseBackup size={14} />}
          loading={busy === "backup"}
          onClick={() => void makeBackup()}
        >
          {t("Резервная копия")}
        </Button>
      </header>

      {error ? <div className="kh-assets-error">{error}</div> : null}
      {notice ? <div className="kh-assets-notice">{notice}</div> : null}

      <div className="kh-safety-grid">
        <section className="kh-safety-card is-wide">
          <div className="kh-safety-card-head">
            <span className="kh-safety-icon">
              <ShieldCheck size={17} />
            </span>
            <div>
              <b>{t("Изоляция запусков")}</b>
              <span>{t("Где агент меняет файлы проекта.")}</span>
            </div>
          </div>
          <div className="kh-safety-modes">
            {ISOLATION_MODES.map((mode) => {
              const Icon = mode.icon;
              const disabled = mode.id === "worktree" && !project.git_repo;
              return (
                <button
                  type="button"
                  key={mode.id}
                  className={`kh-safety-mode${
                    isolation === mode.id ? " is-active" : ""
                  }`}
                  disabled={disabled || Boolean(busy)}
                  onClick={() => void changeIsolation(mode.id)}
                  title={
                    disabled
                      ? t("Проект не является git-репозиторием")
                      : t(mode.hint)
                  }
                >
                  <Icon size={16} />
                  <b>{t(mode.label)}</b>
                  <span>{t(mode.hint)}</span>
                  {disabled ? <small>{t("нужен git-репозиторий")}</small> : null}
                  {isolation === mode.id ? (
                    <i>
                      <CheckCircle2 size={12} />
                      {t("выбрано")}
                    </i>
                  ) : null}
                </button>
              );
            })}
          </div>
          <p className="kh-safety-note">
            {t("Worktree и sandbox создают отдельную копию: результат применяется в проект только после проверки. Direct работает быстрее, но изменения появляются сразу.")}
          </p>
        </section>

        <section className="kh-safety-card">
          <div className="kh-safety-card-head">
            <span className="kh-safety-icon">
              <Globe2 size={17} />
            </span>
            <div>
              <b>{t("Сеть")}</b>
              <span>{t("Ограничения для агентов и чата.")}</span>
            </div>
          </div>
          <label className="kh-safety-toggle">
            <span>
              <b>{t("Только локальные модели")}</b>
              <small>{t("Запрещает удалённые API-провайдеры.")}</small>
            </span>
            <input
              type="checkbox"
              checked={project.project.local_only}
              disabled={busy === "guard"}
              onChange={(event) =>
                void toggleGuard({ local_only: event.currentTarget.checked })
              }
            />
          </label>
          <label className="kh-safety-toggle">
            <span>
              <b>Egress guard</b>
              <small>{t("Блокирует неожиданные сетевые запросы агентов.")}</small>
            </span>
            <input
              type="checkbox"
              checked={project.project.egress_guard}
              disabled={busy === "guard"}
              onChange={(event) =>
                void toggleGuard({ egress_guard: event.currentTarget.checked })
              }
            />
          </label>
        </section>

        <section className="kh-safety-card">
          <div className="kh-safety-card-head">
            <span className="kh-safety-icon">
              <Camera size={17} />
            </span>
            <div>
              <b>{t("Точки отката")}</b>
              <span>{t("Снапшоты проекта.")}</span>
            </div>
          </div>
          <div className="kh-safety-snapshot">
            <b>{snapshots.length}</b>
            <span>{t("снапшотов")}</span>
            <small>
              {latest
                ? `${t("Последний")}: ${formatDate(latest.created_at)}`
                : t("Снапшотов ещё нет.")}
            </small>
          </div>
          <div className="kh-safety-actions">
            <Button
              variant="default"
              size="xs"
              leftSection={<Camera size={13} />}
              loading={busy === "snapshot"}
              onClick={() => void makeSnapshot()}
            >
              {t("Создать")}
            </Button>
            <Button variant="subtle" size="xs" onClick={onOpenSnapshots}>
              {t("Открыть снапшоты")}
            </Button>
          </div>
        </section>

        <section className="kh-safety-card is-wide">
          <div className="kh-safety-card-head">
            <span className="kh-safety-icon">
              <HardDriveDownload size={17} />
            </span>
            <div>
              <b>{t("Резервная копия проекта")}</b>
              <span>
                {t("Портативный архив .kovaproj: проект, задачи, память и артефакты.")}
              </span>
            </div>
            <Button
              variant="default"
              size="xs"
              leftSection={<DatabaseBackup size={13} />}
              loading={busy === "backup"}
              onClick={() => void makeBackup()}
            >
              {t("Сохранить копию")}
            </Button>
          </div>
          {backup ? (
            <div className="kh-safety-backup">
              <div>
                <b>{formatBytes(backup.bytes)}</b>
                <span>{backup.files}  {t("файлов")}</span>
              </div>
              <code title={backup.path}>{backup.path}</code>
              <button type="button" onClick={() => void copyPath()}>
                <Copy size={12} />
                {t("Путь")}
              </button>
            </div>
          ) : (
            <p className="kh-safety-note">
              {t("Архив не включает .git, node_modules, кэши и секреты. Его можно открыть на другом устройстве через «Проекты → Импорт».")}
            </p>
          )}
        </section>
      </div>

      <div className="kh-safety-tools">
        <SandboxCard />
      </div>
    </section>
  );
}
