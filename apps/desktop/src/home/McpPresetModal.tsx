import { useMemo, useState } from "react";
import { Badge, Button, Modal, TextInput } from "@mantine/core";
import {
  AlertTriangle,
  Box,
  Brain,
  Boxes,
  Container,
  Database,
  Download,
  FileText,
  FolderOpen,
  Gamepad2,
  Gauge,
  GitBranch,
  Globe2,
  Layers,
  ListChecks,
  MessageSquare,
  Mic,
  Search,
  Server,
  type LucideIcon,
} from "lucide-react";
import {
  MCP_PRESETS,
  MCP_PRESET_CATEGORIES,
  type McpPreset,
  type McpPresetMode,
} from "./mcpPresets";
import { t } from "../lib/i18n";

type Props = {
  opened: boolean;
  onClose: () => void;
  onPick: (preset: McpPreset) => void;
};

const ICONS: Record<string, LucideIcon> = {
  browser: Globe2,
  git: GitBranch,
  fetch: Download,
  "filesystem-project": FolderOpen,
  "filesystem-extra": FolderOpen,
  everything: Boxes,
  sqlite: Database,
  postgres: Database,
  github: GitBranch,
  figma: Layers,
  notion: FileText,
  linear: Box,
  slack: MessageSquare,
  sentry: AlertTriangle,
  godot: Gamepad2,
  unity: Gamepad2,
  unreal: Gamepad2,
  "blender-native": Layers,
  "roblox-native": Box,
  "rpgmaker-native": Gamepad2,
  memory: Brain,
  sequential: ListChecks,
  lighthouse: Gauge,
  docker: Container,
  elevenlabs: Mic,
};

const MODE_LABELS: Record<McpPresetMode, string> = {
  ready: "Готов",
  input: "Настроить",
  docker: "Docker",
  sse: "SSE",
  native: "Встроено",
  custom: "Вручную",
};

const MODE_COLORS: Record<McpPresetMode, string> = {
  ready: "teal",
  input: "kova",
  docker: "orange",
  sse: "gray",
  native: "blue",
  custom: "gray",
};

export default function McpPresetModal({ opened, onClose, onPick }: Props) {
  const [query, setQuery] = useState("");

  const groups = useMemo(() => {
    const value = query.trim().toLowerCase();
    return MCP_PRESET_CATEGORIES.map(([id, label]) => ({
      id,
      label,
      rows: MCP_PRESETS.filter(
        (preset) =>
          preset.id !== "unreal" &&
          preset.id !== "rpgmaker-native" &&
          preset.category === id &&
          `${preset.name} ${preset.description}`.toLowerCase().includes(value),
      ),
    })).filter((group) => group.rows.length > 0);
  }, [query]);

  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title={t("Каталог MCP-серверов")}
      centered
      size="xl"
      classNames={{ content: "kh-modal", header: "kh-modal-head", title: "kh-modal-title" }}
    >
      <p className="kh-modal-hint">
        
        {t("Готовые stdio-серверы для Kova. «Готов» и «Настроить» можно добавить сразу; SSE и встроенные интеграции показаны для полноты каталога.")}
      </p>
      <TextInput
        className="kh-tool-search"
        placeholder={t("Поиск MCP-сервера…")}
        leftSection={<Search size={14} />}
        value={query}
        onChange={(event) => setQuery(event.currentTarget.value)}
      />

      <div className="kh-mcp-catalog">
        {groups.map((group) => (
          <section className="kh-mcp-category" key={group.id}>
            <h3>{group.label}</h3>
            <div className="kh-mcp-preset-grid">
              {group.rows.map((preset) => {
                const Icon = ICONS[preset.id] ?? Server;
                const disabled = preset.mode === "sse" || preset.mode === "native";
                return (
                  <article className={`kh-mcp-preset is-${preset.mode}`} key={preset.id}>
                    <span className="kh-mcp-preset-icon">
                      <Icon size={16} />
                    </span>
                    <div className="kh-mcp-preset-copy">
                      <div>
                        <b>{preset.name}</b>
                        <Badge size="xs" variant="light" color={MODE_COLORS[preset.mode]}>
                          {t(MODE_LABELS[preset.mode])}
                        </Badge>
                      </div>
                      <p>{preset.description}</p>
                      {preset.note ? <small>{preset.note}</small> : null}
                    </div>
                    <Button
                      size="xs"
                      variant={disabled ? "subtle" : "light"}
                      disabled={disabled}
                      onClick={() => {
                        if (disabled) return;
                        onPick(preset);
                        onClose();
                      }}
                    >
                      {preset.mode === "native"
                        ? t("Не нужен")
                        : preset.mode === "sse"
                          ? t("Нужен SSE")
                          : preset.mode === "custom"
                            ? t("Своя команда")
                            : t("Использовать")}
                    </Button>
                  </article>
                );
              })}
            </div>
          </section>
        ))}
        {groups.length === 0 ? (
          <div className="kh-agents-empty">{t("Ничего не найдено.")}</div>
        ) : null}
      </div>
    </Modal>
  );
}
