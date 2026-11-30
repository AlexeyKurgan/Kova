export type McpPresetMode =
  | "ready"
  | "input"
  | "docker"
  | "sse"
  | "native"
  | "custom";

export type McpPresetCategory = "core" | "data" | "team" | "engines" | "extra";

export type McpPreset = {
  id: string;
  name: string;
  category: McpPresetCategory;
  description: string;
  mode: McpPresetMode;
  command?: string;
  args?: string[];
  envKeys?: string[];
  note?: string;
};

export const MCP_PRESET_CATEGORIES: Array<[McpPresetCategory, string]> = [
  ["core", "Основные"],
  ["data", "Данные"],
  ["team", "Команда и дизайн"],
  ["engines", "Движки"],
  ["extra", "Дополнительно"],
];

export const MCP_PRESETS: McpPreset[] = [
  {
    id: "browser",
    name: "Browser",
    category: "core",
    description: "Playwright: открыть сайт, клики, формы, скриншоты, localhost.",
    mode: "ready",
    command: "npx",
    args: ["-y", "@playwright/mcp@latest"],
    note: "Первый запуск может скачать браузер. Для локальных страниц используй http://localhost:…",
  },
  {
    id: "git",
    name: "Git",
    category: "core",
    description: "Статус, diff, история, ветки и коммиты локального репозитория.",
    mode: "input",
    command: "uvx",
    args: ["mcp-server-git", "--repository", "{project}"],
    note: "Нужен uvx (пакет uv) и Git. {project} подставится автоматически.",
  },
  {
    id: "fetch",
    name: "Fetch",
    category: "core",
    description: "Прочитать страницу или документацию по URL.",
    mode: "input",
    command: "uvx",
    args: ["mcp-server-fetch"],
    note: "Нужен uvx (пакет uv).",
  },
  {
    id: "filesystem-project",
    name: "Filesystem: проект",
    category: "core",
    description: "Доступ к папке активного проекта через файловый MCP.",
    mode: "input",
    command: "npx",
    args: ["-y", "@modelcontextprotocol/server-filesystem", "{project}"],
    note: "Для обычной работы не нужен: Kova уже умеет читать проект. Полезен для проверки MCP.",
  },
  {
    id: "filesystem-extra",
    name: "Filesystem: папка",
    category: "core",
    description: "Доступ к папке вне проекта: референсы, текстуры, старые версии.",
    mode: "input",
    command: "npx",
    args: ["-y", "@modelcontextprotocol/server-filesystem", "{folder}"],
    note: "Замени {folder} на путь к папке. Лучше использовать read-only режим.",
  },
  {
    id: "everything",
    name: "Everything",
    category: "core",
    description: "Демо-сервер со множеством tools для проверки MCP.",
    mode: "ready",
    command: "npx",
    args: ["-y", "@modelcontextprotocol/server-everything"],
    note: "Только для тестов.",
  },
  {
    id: "sqlite",
    name: "SQLite",
    category: "data",
    description: "Схема и запросы к SQLite-базе.",
    mode: "input",
    command: "uvx",
    args: ["mcp-server-sqlite", "--db-path", "{project}/.hub/local/mcp.sqlite3"],
    note: "Нужен uvx. Замени путь, если база лежит в другом месте.",
  },
  {
    id: "postgres",
    name: "PostgreSQL",
    category: "data",
    description: "Схема и запросы к PostgreSQL.",
    mode: "input",
    command: "npx",
    args: ["-y", "@modelcontextprotocol/server-postgres", "postgresql://user:password@localhost:5432/database"],
    note: "Замени DSN на строку подключения. Пароль лучше хранить в env, если сервер это поддерживает.",
  },
  {
    id: "github",
    name: "GitHub",
    category: "team",
    description: "Issues, pull requests, checks и review comments.",
    mode: "docker",
    command: "docker",
    args: [
      "run",
      "-i",
      "--rm",
      "-e",
      "GITHUB_PERSONAL_ACCESS_TOKEN",
      "ghcr.io/github/github-mcp-server",
    ],
    envKeys: ["GITHUB_PERSONAL_ACCESS_TOKEN"],
    note: "Нужен Docker и GitHub token с нужными правами.",
  },
  {
    id: "figma",
    name: "Figma",
    category: "team",
    description: "Макеты, цвета, размеры и структура фреймов.",
    mode: "sse",
    note: "Figma MCP работает через HTTP/SSE. Kova пока поддерживает только stdio.",
  },
  {
    id: "notion",
    name: "Notion",
    category: "team",
    description: "Документы, базы и задачи Notion.",
    mode: "sse",
    note: "Обычно HTTP/SSE. Нужна поддержка SSE.",
  },
  {
    id: "linear",
    name: "Linear",
    category: "team",
    description: "Задачи, проекты и циклы Linear.",
    mode: "sse",
    note: "Обычно HTTP/SSE. Нужна поддержка SSE.",
  },
  {
    id: "slack",
    name: "Slack",
    category: "team",
    description: "Каналы, сообщения и поиск по Slack.",
    mode: "sse",
    note: "Обычно HTTP/SSE. Нужна поддержка SSE.",
  },
  {
    id: "sentry",
    name: "Sentry",
    category: "team",
    description: "Ошибки, stack traces и релизы.",
    mode: "sse",
    note: "Обычно HTTP/SSE. Нужна поддержка SSE.",
  },
  {
    id: "godot",
    name: "Godot MCP",
    category: "engines",
    description: "Live-контроль редактора Godot: сцены, узлы, запуск.",
    mode: "custom",
    note: "Community-сервер. Установи отдельно и укажи команду вручную; встроенный пакет Kova уже умеет детект и импорт.",
  },
  {
    id: "unity",
    name: "Unity MCP",
    category: "engines",
    description: "Live-контроль Unity Editor: сцены, тесты, скриншоты.",
    mode: "custom",
    note: "Community-сервер. Нужен установленный Unity-пакет и команда сервера.",
  },
  {
    id: "unreal",
    name: "Unreal MCP",
    category: "engines",
    description: "Live-контроль Unreal Editor: ассеты и blueprint-проверки.",
    mode: "custom",
    note: "Community-сервер. Требует установленного плагина/команды.",
  },
  {
    id: "blender-native",
    name: "Blender",
    category: "engines",
    description: "Инспекция, QA, экспорт и скиллы Blender.",
    mode: "native",
    note: "У Kova уже есть свой Blender bridge и MCP-инструменты. Внешний Blender MCP не нужен.",
  },
  {
    id: "roblox-native",
    name: "Roblox Studio",
    category: "engines",
    description: "Bridge, place builder, MeshPart и playtest.",
    mode: "native",
    note: "У Kova уже есть нативный Roblox bridge. Внешний MCP нужен только для Open Cloud.",
  },
  {
    id: "rpgmaker-native",
    name: "RPG Maker",
    category: "engines",
    description: "Project-файлы и раскладка PNG/аудио.",
    mode: "native",
    note: "Нормального MCP нет; используется встроенный импорт Kova.",
  },
  {
    id: "memory",
    name: "Memory",
    category: "extra",
    description: "Граф памяти между вызовами.",
    mode: "ready",
    command: "npx",
    args: ["-y", "@modelcontextprotocol/server-memory"],
    note: "Kova запускает сервер на каждый вызов. Состояние может не сохраняться без файла.",
  },
  {
    id: "sequential",
    name: "Sequential Thinking",
    category: "extra",
    description: "Пошаговое рассуждение как отдельный tool.",
    mode: "ready",
    command: "npx",
    args: ["-y", "@modelcontextprotocol/server-sequential-thinking"],
    note: "Обычно не нужно: это делает сама модель.",
  },
  {
    id: "lighthouse",
    name: "Lighthouse / axe",
    category: "extra",
    description: "Performance и accessibility-аудит веб-страниц.",
    mode: "custom",
    note: "Community-серверы. Установи отдельно; Playwright уже даёт базовые скриншоты и проверки.",
  },
  {
    id: "docker",
    name: "Docker",
    category: "extra",
    description: "Контейнеры, compose и логи.",
    mode: "custom",
    note: "Нужен Docker MCP gateway или отдельный community-сервер.",
  },
  {
    id: "elevenlabs",
    name: "ElevenLabs",
    category: "extra",
    description: "Озвучка и звук для игр.",
    mode: "custom",
    note: "Обычно HTTP/API; нужна отдельная настройка.",
  },
];
