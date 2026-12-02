import { t } from "../lib/i18n";

type JsonRow = Record<string, unknown>;

const TOOL_LABELS: Record<string, string> = {
  edit: "Правка",
  write: "Запись",
  read: "Чтение",
  shell: "Команда",
  grep: "Поиск",
  glob: "Поиск файлов",
  list: "Список",
  webfetch: "Запрос",
  todowrite: "План",
};

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function providerMessage(value: unknown): string {
  if (!value || typeof value !== "object") return "";
  const row = value as Record<string, unknown>;
  return text(row.message) || text(row.type);
}

export function friendlyRunError(error: string, raw: string): string {
  const haystack = `${error}\n${raw}`.toLowerCase();
  if (haystack.includes("free usage limit") || haystack.includes("provider.free-limit")) {
    return t("Лимит бесплатного провайдера исчерпан. Подключи другого провайдера или выбери другую модель.");
  }
  if (haystack.includes("freeusagelimiterror") || haystack.includes('"status":429')) {
    return t("Провайдер вернул ошибку 429: исчерпан лимит. Смени модель или провайдера.");
  }
  if (haystack.includes("invalid token")) {
    return t("Провайдер не смог авторизоваться в локальном API Kova.");
  }
  if (haystack.includes("context length") || haystack.includes("too many tokens")) {
    return t("Задача превысила контекст модели. Сократи цель или выбери модель с большим контекстом.");
  }
  return error || t("Запуск завершился ошибкой.");
}

export function formatRunLog(raw: string): string {
  const value = (raw || "").trim();
  if (!value) return t("Вывод запуска пуст.");
  const blocks: string[] = [];
  const seen = new Map<string, number>();
  const push = (id: string, line: string) => {
    if (!line) return;
    if (seen.has(id)) {
      blocks[seen.get(id) as number] = line;
    } else {
      seen.set(id, blocks.length);
      blocks.push(line);
    }
  };
  for (const [index, line] of value.split(/\r?\n/).entries()) {
    const trimmed = line.trim();
    if (!trimmed.startsWith("{") || !trimmed.endsWith("}")) continue;
    let row: JsonRow;
    try {
      row = JSON.parse(trimmed) as JsonRow;
    } catch {
      continue;
    }
    const kind = text(row.type);
    const part = (row.part && typeof row.part === "object" ? row.part : {}) as JsonRow;
    const partId = text(part.partID) || text(part.id) || `part-${index}`;
    if (kind === "error") {
      const err = row.error;
      const message = providerMessage(err) || text(row.message) || t("Ошибка провайдера");
      push(partId, `⚠ ${friendlyRunError(message, "")}`);
      continue;
    }
    if (kind === "text" || text(part.type) === "text") {
      push(partId, text(part.text));
      continue;
    }
    if (kind === "tool_use" || text(part.type) === "tool") {
      const tool = text(part.tool);
      const state = (part.state && typeof part.state === "object" ? part.state : {}) as JsonRow;
      const input = (state.input && typeof state.input === "object" ? state.input : {}) as JsonRow;
      const detail =
        text(input.filePath) ||
        text(input.path) ||
        text(input.file) ||
        text(input.command) ||
        text(input.query) ||
        text(input.pattern) ||
        text(input.url) ||
        text(state.title);
      const label = t(TOOL_LABELS[tool.toLowerCase()] || tool || "Действие");
      const status = text(state.status);
      const icon = status === "error" ? "✗" : status === "completed" ? "✓" : "→";
      push(partId, `${icon} ${label}${detail ? `: ${detail}` : ""}`);
    }
  }
  if (blocks.length) return blocks.join("\n\n");
  return value;
}
