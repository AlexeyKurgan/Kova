import { Button, Modal } from "@mantine/core";
import { Boxes, KeyRound, Server, Terminal } from "lucide-react";
import { t } from "../lib/i18n";

type Props = {
  opened: boolean;
  onClose: () => void;
  onCatalog: () => void;
  onCli: () => void;
  onLocal: () => void;
  onMcp: () => void;
};

const CHOICES = [
  {
    id: "catalog",
    group: "AI-модель",
    icon: KeyRound,
    title: "У меня есть API-ключ",
    text: "Google AI Studio, OpenAI, Claude, OpenRouter, DeepSeek и другие. Нужно только вставить ключ.",
    action: "onCatalog" as const,
    label: "Подключить по ключу",
  },
  {
    id: "cli",
    group: "AI-модель",
    icon: Terminal,
    title: "У меня установлен CLI",
    text: "OpenCode, Codex, Claude Code, Gemini CLI, Aider. Kova будет запускать уже установленную программу.",
    action: "onCli" as const,
    label: "Добавить CLI",
  },
  {
    id: "local",
    group: "AI-модель",
    icon: Server,
    title: "Хочу локальную модель",
    text: "Ollama или LM Studio на этом компьютере. Без облака и без API-ключа.",
    action: "onLocal" as const,
    label: "Локальная модель",
  },
  {
    id: "mcp",
    group: "Инструмент",
    icon: Boxes,
    title: "Нужны инструменты для агента",
    text: "Браузер, Git, файлы, база данных, чтение веб-страниц. MCP — это не модель, а инструменты.",
    action: "onMcp" as const,
    label: "MCP-инструменты",
  },
];

export default function ProviderChooserModal({
  opened,
  onClose,
  onCatalog,
  onCli,
  onLocal,
  onMcp,
}: Props) {
  const actions = { onCatalog, onCli, onLocal, onMcp };

  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title={t("Что нужно подключить?")}
      centered
      size="lg"
      classNames={{ content: "kh-modal", header: "kh-modal-head", title: "kh-modal-title" }}
    >
      <p className="kh-modal-hint">
        
        {t("Сначала выбери AI-модель. MCP-инструменты добавляются отдельно — они не дают модель, а дают агенту руки: браузер, Git, файлы и базу.")}
      </p>
      <div className="kh-provider-choices">
        {CHOICES.map((choice) => {
          const Icon = choice.icon;
          return (
            <article className={`kh-provider-choice is-${choice.group === "Инструмент" ? "tool" : "model"}`} key={choice.id}>
              <span className="kh-provider-choice-icon">
                <Icon size={18} />
              </span>
              <div>
                <small>{t(choice.group)}</small>
                <b>{t(choice.title)}</b>
                <p>{t(choice.text)}</p>
              </div>
              <Button
                size="xs"
                variant={choice.group === "Инструмент" ? "default" : "light"}
                onClick={() => {
                  actions[choice.action]();
                  onClose();
                }}
              >
                {t(choice.label)}
              </Button>
            </article>
          );
        })}
      </div>
    </Modal>
  );
}
