import { useCallback, useEffect, useState } from "react";
import { ActionIcon, Popover } from "@mantine/core";
import {
  Box,
  Code2,
  Gamepad2,
  GitBranch,
  Loader2,
  RefreshCw,
  Server,
  ShieldCheck,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { getBlenderStatus, getRobloxStatus } from "../lib/coreClient";
import { readEditorStatus, type EditorStatus } from "../lib/editorStatus";
import type {
  BlenderStatus,
  ProjectResponse,
  RobloxStatus,
} from "../lib/types";
import { t } from "../lib/i18n";

type Props = {
  coreOnline: boolean;
  project: ProjectResponse | null;
  onRefreshCore: () => Promise<unknown> | void;
  onOpenDoctor: () => void;
};

type Tone = "ok" | "warn" | "bad" | "muted";

type ConnectionRow = {
  id: string;
  label: string;
  detail: string;
  status: string;
  tone: Tone;
  icon: LucideIcon;
};

export default function ConnectionsPopover({
  coreOnline,
  project,
  onRefreshCore,
  onOpenDoctor,
}: Props) {
  const [opened, setOpened] = useState(false);
  const [busy, setBusy] = useState(false);
  const [blender, setBlender] = useState<BlenderStatus | null>(null);
  const [roblox, setRoblox] = useState<RobloxStatus | null>(null);
  const [editor, setEditor] = useState<EditorStatus | null>(null);

  const refresh = useCallback(async () => {
    setBusy(true);
    try {
      const [blenderStatus, robloxStatus, editorStatus] = await Promise.all([
        getBlenderStatus().catch(() => null),
        getRobloxStatus().catch(() => null),
        readEditorStatus(),
      ]);
      setBlender(blenderStatus);
      setRoblox(robloxStatus);
      setEditor(editorStatus);
      await onRefreshCore();
    } finally {
      setBusy(false);
    }
  }, [onRefreshCore]);

  useEffect(() => {
    void Promise.all([
      getBlenderStatus().catch(() => null),
      getRobloxStatus().catch(() => null),
      readEditorStatus(),
    ]).then(([blenderStatus, robloxStatus, editorStatus]) => {
      setBlender(blenderStatus);
      setRoblox(robloxStatus);
      setEditor(editorStatus);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project?.path]);

  const rows: ConnectionRow[] = [
    {
      id: "core",
      label: "Kova Core",
      detail: "127.0.0.1:8765",
      status: coreOnline ? "online" : "offline",
      tone: coreOnline ? "ok" : "bad",
      icon: Server,
    },
    {
      id: "blender",
      label: "Blender",
      detail: blender
        ? `${blender.version || t("версия неизвестна")} · ${blender.addon_installed ? t("аддон есть") : t("аддона нет")}`
        : t("статус не получен"),
      status: blender
        ? blender.connected
          ? t("подключён")
          : blender.installed
            ? t("не запущен")
            : t("не найден")
        : t("неизвестно"),
      tone: blender
        ? blender.connected
          ? "ok"
          : blender.installed
            ? "warn"
            : "bad"
        : "muted",
      icon: Box,
    },
    {
      id: "roblox",
      label: "Roblox Studio",
      detail: roblox
        ? roblox.plugin_installed
          ? `${t("плагин")} ${roblox.plugin_version || t("установлен")}`
          : t("плагин не установлен")
        : t("статус не получен"),
      status: roblox
        ? roblox.connected
          ? t("подключён")
          : roblox.plugin_installed || roblox.studio_installed
            ? t("не запущен")
            : t("не найден")
        : t("неизвестно"),
      tone: roblox
        ? roblox.connected
          ? "ok"
          : roblox.plugin_installed || roblox.studio_installed
            ? "warn"
            : "bad"
        : "muted",
      icon: Gamepad2,
    },
    {
      id: "git",
      label: "Git",
      detail: project?.git_repo ? project.path : t("проект не в Git-репозитории"),
      status: project?.git_repo ? t("репозиторий найден") : t("не используется"),
      tone: project?.git_repo ? "ok" : "muted",
      icon: GitBranch,
    },
    {
      id: "editor",
      label: "Kova Editor",
      detail: editor?.version ? `${t("версия")} ${editor.version}` : t("редактор Kova"),
      status: editor
        ? editor.running
          ? t("запущен")
          : editor.installed
            ? t("установлен")
            : t("не установлен")
        : t("не удалось проверить"),
      tone: editor ? (editor.running ? "ok" : editor.installed ? "warn" : "bad") : "muted",
      icon: Code2,
    },
  ];

  const healthy = rows.filter((row) => row.tone === "ok").length;

  return (
    <Popover
      opened={opened}
      onChange={setOpened}
      position="top-start"
      width={332}
      shadow="md"
    >
      <Popover.Target>
        <button
          type="button"
          className={`kh-connections-trigger${coreOnline ? " is-online" : " is-offline"}`}
          onClick={() => setOpened((value) => !value)}
          title={t("Подключения проекта")}
        >
          <i />
          <span>{t("Подключения")}</span>
          <small>
            {healthy}/{rows.length}
          </small>
        </button>
      </Popover.Target>
      <Popover.Dropdown className="kh-connections-popover">
        <div className="kh-connections-head">
          <div>
            <b>{t("Подключения")}</b>
            <span>{project?.project.name ?? t("Проект не открыт")}</span>
          </div>
          <ActionIcon
            variant="subtle"
            color="gray"
            size="sm"
            aria-label={t("Проверить подключения")}
            onClick={() => void refresh()}
          >
            {busy ? (
              <Loader2 size={14} className="kh-spin" />
            ) : (
              <RefreshCw size={14} />
            )}
          </ActionIcon>
        </div>

        <div className="kh-connections-list">
          {rows.map((row) => {
            const Icon = row.icon;
            return (
              <div className="kh-connection-row" key={row.id}>
                <span className="kh-connection-icon">
                  <Icon size={14} />
                </span>
                <span className="kh-connection-copy">
                  <b>{row.label}</b>
                  <small>{row.detail}</small>
                </span>
                <span className={`kh-connection-state is-${row.tone}`}>
                  <i />
                  {row.status}
                </span>
              </div>
            );
          })}
        </div>

        <div className="kh-connections-actions">
          <button type="button" onClick={() => void refresh()}>
            <RefreshCw size={12} />
            
            {t("Проверить всё")}
          </button>
          <button
            type="button"
            onClick={() => {
              setOpened(false);
              onOpenDoctor();
            }}
          >
            <ShieldCheck size={12} />
            Doctor
          </button>
        </div>
      </Popover.Dropdown>
    </Popover>
  );
}
