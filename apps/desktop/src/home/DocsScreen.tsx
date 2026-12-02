import { useEffect, useMemo, useState } from "react";
import {
  BookOpen,
  Bot,
  Box,
  Brain,
  CalendarDays,
  Camera,
  CircleHelp,
  Code2,
  Download,
  FileText,
  FolderKanban,
  FolderOpen,
  Gamepad2,
  KeyRound,
  Layers,
  ListChecks,
  MessageSquare,
  Mic,
  Moon,
  Paperclip,
  Play,
  Puzzle,
  Rocket,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Star,
  Stethoscope,
  Terminal,
  Users,
  Workflow,
} from "lucide-react";
import { Button } from "@mantine/core";
import type { LucideIcon } from "lucide-react";
import { getLanguage, t } from "../lib/i18n";
import { DOCS_EN } from "./docsEn";
import { DOCS_UK } from "./docsUk";
import { DOCS_VIDEOS } from "./docsVideos";
import DocsVideoPlayer from "./DocsVideoPlayer";

type Props = {
  onStartOnboarding: () => void;
  focusTopic?: string | null;
  focusVideo?: string | null;
};

type Topic = {
  id: string;
  group: "Старт" | "Работа" | "Проект" | "Инструменты";
  title: string;
  icon: LucideIcon;
  summary: string;
  steps: string[];
};

const GROUPS: Array<Topic["group"] | "Все"> = [
  "Все",
  "Старт",
  "Работа",
  "Проект",
  "Инструменты",
];

const TOPICS: Topic[] = [
  {
    id: "home",
    group: "Старт",
    title: "Главная",
    icon: Layers,
    summary:
      "Точка входа: быстрый запрос к Kova, выбор модели, вложения и избранные инструменты.",
    steps: [
      "Опиши задачу или вопрос в поле «Что делаем сегодня?».",
      "Выбери провайдера, модель и effort в пилюле рядом с отправкой.",
      "Прикрепи файлы или вставь скриншот через Ctrl+V.",
      "Настрой свой набор инструментов кнопкой «Настроить вид».",
    ],
  },
  {
    id: "install",
    group: "Старт",
    title: "Установка и обновление",
    icon: Download,
    summary:
      "Установщик, обновление поверх, сохранение проектов и что делать с предупреждением Windows.",
    steps: [
      "Скачай установщик из GitHub Releases и сверь SHA256 с манифестом релиза.",
      "Установщик пока без цифровой подписи: Windows SmartScreen может показать предупреждение. Это ожидаемо.",
      "Для самой Kova не нужны Node.js, Python или пакеты — её core уже внутри установщика.",
      "Обновление ставится поверх старой версии: проекты, `.hub` и настройки сохраняются.",
      "Перед крупным обновлением сделай снапшот или резервную копию проекта.",
      "Удаление Kova не удаляет папки проектов — они лежат отдельно.",
    ],
  },
  {
    id: "first-project",
    group: "Старт",
    title: "Первый проект",
    icon: Rocket,
    summary:
      "Создать проект, открыть ZIP или git clone, проверить готовность и сделать первый шаг.",
    steps: [
      "На Главной нажми «Создать проект» или «Открыть папку».",
      "Можно открыть уже скачанный ZIP-архив после распаковки или папку после git clone.",
      "Kova создаст служебную папку `.hub`, но не будет менять файлы проекта без запуска задачи.",
      "Посмотри карточку «Готовность проекта»: она покажет стек, инструменты и зависимости.",
      "Поставь недостающие инструменты и выполни команды установки зависимостей в терминале.",
      "Создай задачу или задай вопрос в чате. Перед изменениями сделай снапшот.",
    ],
  },
  {
    id: "chat",
    group: "Старт",
    title: "Чат с Kova",
    icon: MessageSquare,
    summary:
      "Основной диалог по проекту. Kova видит память проекта, задачи, ассеты и выбранные скиллы.",
    steps: [
      "Создай новый чат или продолжи последний.",
      "Меняй провайдера, модель и effort прямо в композере.",
      "Первый запрос к внешнему провайдеру попросит подтверждение отправки данных.",
      "Следи за таймером и потоком ответа. При 503 нажми «Сменить модель».",
      "Кнопка «Лимиты» покажет локальный расход токенов и лимиты провайдера.",
      "Если уйти на другую страницу, Kova пришлёт уведомление о готовом ответе.",
      "Добавляй контекст задачами через кнопку «Весь проект».",
      "История чатов доступна в правой панели и в разделе «Сессии».",
    ],
  },
  {
    id: "attachments",
    group: "Старт",
    title: "Вложения и скриншоты",
    icon: Paperclip,
    summary:
      "До 20 файлов на сообщение: код, документы, изображения, видео и архивы.",
    steps: [
      "Нажми скрепку или просто вставь файл/скриншот через Ctrl+V.",
      "Большой вставленный текст автоматически станет файлом-вложением.",
      "Нажми на карточку, чтобы прочитать файл до отправки.",
      "Лимиты: 12 МБ на файл и 60 МБ на сообщение.",
    ],
  },
  {
    id: "voice",
    group: "Старт",
    title: "Голосовой ввод",
    icon: Mic,
    summary:
      "Диктовка сообщений на русском или английском через системное распознавание WebView2.",
    steps: [
      "Нажми микрофон в Home или в чате.",
      "Разреши доступ к микрофону при первом запуске.",
      "Говори — распознанный текст появится в поле ввода.",
      "Повторное нажатие останавливает запись.",
    ],
  },
  {
    id: "tasks",
    group: "Работа",
    title: "Задачи",
    icon: ListChecks,
    summary:
      "Список задач с модулями, цепочками, фильтрами и переходом в Task Canvas.",
    steps: [
      "Создай задачу с целью, критериями и ограничениями.",
      "Сгруппируй задачи по модулю или направлению.",
      "Открой задачу в Canvas для запуска и приёмки.",
      "Связанные задачи показываются деревом с отступом.",
    ],
  },
  {
    id: "canvas",
    group: "Работа",
    title: "Task Canvas",
    icon: Workflow,
    summary:
      "Рабочее место задачи: профиль запуска, живой прогресс, результат, Review и следующая задача.",
    steps: [
      "Выбери агента, модель, effort, лимит времени и токенов.",
      "Запусти задачу и следи за шагами агента.",
      "После завершения сначала смотри результат, технические шаги — по кнопке.",
      "Прими Review или создай следующую задачу в цепочке.",
    ],
  },
  {
    id: "review",
    group: "Работа",
    title: "Review",
    icon: Star,
    summary:
      "Очередь результатов: quality gates, комментарии, приёмка и отправка на доработку.",
    steps: [
      "Открой очередь Review или архив.",
      "Проверь результат и quality gates.",
      "Оставь комментарий или отправь задачу на доработку.",
      "Прими результат; при ошибках gates доступно осознанное «Принять всё равно».",
    ],
  },
  {
    id: "workflows",
    group: "Работа",
    title: "Workflows",
    icon: Workflow,
    summary:
      "Повторяемые сценарии задач: шаги, роли, скиллы и шаблоны под движок.",
    steps: [
      "Выбери готовый workflow или создай свой.",
      "Настрой шаги, агента и критерии.",
      "Запусти workflow и получи цепочку связанных задач.",
      "Результаты проходят обычный Review.",
    ],
  },
  {
    id: "night",
    group: "Работа",
    title: "Ночная смена",
    icon: Moon,
    summary:
      "Автономная очередь задач на ночь с лимитом запусков и остановкой при ошибке.",
    steps: [
      "Добавь задачи в очередь.",
      "Выбери провайдера, время старта и максимум задач.",
      "Включи смену и оставь Kova открытой.",
      "Утром проверь отчёт и Review.",
    ],
  },
  {
    id: "engines",
    group: "Проект",
    title: "Движки",
    icon: Gamepad2,
    summary:
      "Godot, Unity, Unreal, Roblox, Blender и Web: что установить отдельно и как Kova определяет стек.",
    steps: [
      "Godot: проект содержит `project.godot`. Скачай Godot 4 с godotengine.org и добавь папку с `godot.exe` в PATH.",
      "Unity: проект содержит `ProjectSettings/ProjectVersion.txt`. Поставь Unity Hub и нужную версию редактора.",
      "Unreal: проект содержит `*.uproject`. Поставь Epic Games Launcher и Unreal Engine.",
      "Roblox: проект содержит `default.project.json` или `.rbxlx`. Поставь Roblox Studio, Rojo и плагин Rojo.",
      "Blender: проект содержит `.blend`. Скачай Blender и укажи путь в настройках Kova.",
      "Web: проект содержит `package.json`. Поставь Node.js LTS и выполни `npm install`.",
      "Kova не устанавливает движки и не запускает установщики — это делает человек.",
    ],
  },
  {
    id: "files",
    group: "Проект",
    title: "Файлы",
    icon: FolderOpen,
    summary:
      "Дерево проекта, просмотр кода, Markdown, изображений и быстрый поиск.",
    steps: [
      "Открой файл в дереве проекта.",
      "Markdown отображается как документ, код — с подсветкой.",
      "Открывай файлы во внешнем редакторе при необходимости.",
      "Кнопка «Открыть в файлах» есть в задаче и ассете.",
    ],
  },
  {
    id: "memory",
    group: "Проект",
    title: "Память проекта",
    icon: Brain,
    summary:
      "Project Brief, модули, задачи, индекс файлов и Context Pack для агентов.",
    steps: [
      "Смотри бриф и направления проекта.",
      "Проверяй, какие файлы попадут в контекст задачи.",
      "Открывай связанные задачи и исходные артефакты.",
      "Recap собирает короткую сводку по проекту.",
    ],
  },
  {
    id: "assets",
    group: "Проект",
    title: "Ассеты",
    icon: Box,
    summary:
      "Библиотека моделей, текстур, анимаций и звука с версиями, превью и проверками.",
    steps: [
      "Импортируй файлы или перетащи их в окно.",
      "Открой ассет: 3D-превью, метрики, проверки и версии.",
      "Свяжи ассет с задачами.",
      "Запусти проверки и активируй нужную версию.",
    ],
  },
  {
    id: "snapshots",
    group: "Проект",
    title: "Снапшоты",
    icon: Camera,
    summary:
      "Точки отката проекта с созданием, сравнением, восстановлением и очисткой.",
    steps: [
      "Создай снапшот перед крупной правкой.",
      "Открой снапшот и посмотри отличия от текущего проекта.",
      "Восстанови состояние одной кнопкой.",
      "Старые снапшоты можно очистить, сохранив последние.",
    ],
  },
  {
    id: "safety",
    group: "Проект",
    title: "Защита",
    icon: ShieldCheck,
    summary:
      "Изоляция запусков, сетевые ограничения и резервные копии проекта.",
    steps: [
      "Выбери direct, worktree или sandbox.",
      "Включи локальный режим или egress guard при необходимости.",
      "Создавай снапшоты и резервные копии `.kovaproj`.",
      "Копию можно открыть через «Проекты → Импорт».",
    ],
  },
  {
    id: "projects",
    group: "Проект",
    title: "Проекты",
    icon: FolderKanban,
    summary:
      "Все проекты Kova: создание, открытие, дублирование, обложки и корзина.",
    steps: [
      "Создай проект или открой существующую папку.",
      "Переключайся между проектами в списке.",
      "Импортируй и экспортируй `.kovaproj`.",
      "Удалённые проекты можно восстановить из корзины.",
    ],
  },
  {
    id: "team",
    group: "Проект",
    title: "Команда",
    icon: Users,
    summary:
      "Срезы проекта через общую папку или Git, конфликты и откат применений.",
    steps: [
      "Подключи пространство и укажи своё имя.",
      "Публикуй срезы с сообщением.",
      "Проверяй входящие изменения и разрешай конфликты.",
      "Применяй срез или откатывай последнее применение.",
    ],
  },
  {
    id: "readiness",
    group: "Проект",
    title: "Готовность проекта",
    icon: FolderOpen,
    summary:
      "Проверка стека, инструментов и зависимостей: что уже есть, чего не хватает и какие команды выполнить.",
    steps: [
      "Открой проект — Kova определит стек по файлам: package.json, project.godot, .uproject, ProjectSettings и другим.",
      "На Главной появится карточка «Готовность проекта»: зелёная — всё есть, жёлтая — нужны зависимости, красная — не хватает инструментов.",
      "Нажми на карточку, чтобы увидеть путь к инструментам, версии и ссылки на установку.",
      "Скопируй команды установки зависимостей в терминал. Kova не ставит их автоматически.",
      "Kova работает сразу после установки — Node.js, Python и пакеты нужны только самому проекту.",
    ],
  },
  {
    id: "cli",
    group: "Инструменты",
    title: "CLI-провайдеры",
    icon: Terminal,
    summary:
      "OpenCode, Codex, Claude Code и другие программы-агенты: установка, вход, PATH и проверка.",
    steps: [
      "Установи CLI отдельно: команда установки показана на карточке провайдера в разделе «Агенты».",
      "Выполни команду входа, например «opencode auth login» или «codex login».",
      "Полностью перезапусти Kova: PATH читается при старте, кнопка «Обновить» его не перечитывает.",
      "Нажми «Проверить» на карточке — Kova покажет путь, версию и доступность.",
      "CLI-агент читает файлы проекта сам, поэтому для работы с кодом он подходит лучше API-чата.",
    ],
  },
  {
    id: "api",
    group: "Инструменты",
    title: "API-провайдеры и лимиты",
    icon: KeyRound,
    summary:
      "Ключи Google, OpenAI, Anthropic, OpenRouter, DeepSeek и локальных моделей; лимиты, 503 и 400.",
    steps: [
      "Открой «Агенты → Добавить → Подключить по API-ключу» и выбери провайдера.",
      "Вставь ключ: он хранится локально и не показывается после сохранения.",
      "Выбери модель и при необходимости задай лимит токенов на запуск.",
      "Кнопка «Лимиты» в чате показывает локальный расход и данные провайдера.",
      "503 — внешняя перегрузка сервиса. Подожди или смени модель/провайдера.",
      "400 про system instruction — Kova повторяет запрос без системной инструкции, если провайдер её не поддерживает.",
      "Локальные модели: Ollama или LM Studio на localhost, ключ не нужен.",
    ],
  },
  {
    id: "agents",
    group: "Инструменты",
    title: "Агенты",
    icon: Bot,
    summary:
      "Провайдеры, модели, effort, CLI-команды, API-ключи и бюджеты.",
    steps: [
      "Проверь установленные провайдеры.",
      "Выбери основную модель и effort по умолчанию.",
      "Настрой команду CLI и аргументы.",
      "Для API-модели добавь ключ и модель через «Добавить → Подключить по API-ключу».",
    ],
  },
  {
    id: "integrations",
    group: "Инструменты",
    title: "AI-модели и MCP",
    icon: KeyRound,
    summary:
      "Модель думает, MCP даёт ей инструменты. Как подключить Google, OpenAI, CLI, локальную модель и не перепутать эти понятия.",
    steps: [
      "Готовый сервис (Google, OpenAI, Claude, OpenRouter, DeepSeek): Агенты → Добавить → Подключить по API-ключу → выбери провайдера → вставь ключ.",
      "Провайдера нет в каталоге: Агенты → Добавить → Своя API-модель. Укажи endpoint, формат API, модель и ключ.",
      "AI уже установлен как программа: Агенты → Добавить → Установленный CLI (OpenCode, Codex, Claude Code, Gemini CLI).",
      "Нужна локальная модель без облака: Агенты → Добавить → Локальная модель (Ollama или LM Studio, ключ не нужен).",
      "MCP — это инструменты, а не модель: Агенты → Добавить → MCP-инструменты. Браузер, Git, файлы, база данных.",
      "Не уверен, что выбрать? Нажми «Помоги выбрать» в меню «Добавить» — Kova покажет четыре понятных варианта.",
    ],
  },
  {
    id: "skills",
    group: "Инструменты",
    title: "Скиллы",
    icon: Sparkles,
    summary:
      "Инструкции для AI по Blender, коду, Roblox и другим движкам.",
    steps: [
      "Найди скилл по категории или поиску.",
      "Открой карточку и прочитай инструкции.",
      "Создай или импортируй свой скилл.",
      "Выбирай нужные скиллы в задаче — остальные не тратят контекст.",
    ],
  },
  {
    id: "packages",
    group: "Инструменты",
    title: "Пакеты",
    icon: Puzzle,
    summary:
      "Движки, инструменты, шаблоны задач, проверки и расширения проекта.",
    steps: [
      "Открой установленные или доступные пакеты.",
      "Включи нужный пакет движка.",
      "Проверь разрешения перед установкой.",
      "Обновляй и отключай пакеты без удаления данных.",
    ],
  },
  {
    id: "editor",
    group: "Инструменты",
    title: "Редактор",
    icon: Code2,
    summary:
      "Kova Editor с задачами и чатом: проект открывается сразу, расширения ставятся из интерфейса.",
    steps: [
      "Установи Kova Editor и открой проект.",
      "Выбери расширения или готовый набор.",
      "Пользуйся контекстом файла и строки в чате.",
      "Обновляй редактор из этого же экрана.",
    ],
  },
  {
    id: "doctor",
    group: "Инструменты",
    title: "Doctor",
    icon: Stethoscope,
    summary:
      "Проверка окружения, структуры проекта, безопасности, Git, Blender и портов.",
    steps: [
      "Открой Doctor и посмотри проблемы.",
      "Нажми «Починить» для автоматических исправлений.",
      "Экспортируй диагностику в JSON.",
      "Повторная проверка покажет актуальное состояние.",
    ],
  },
  {
    id: "diary",
    group: "Инструменты",
    title: "Дневник",
    icon: CalendarDays,
    summary:
      "История проекта по дням: задачи, ассеты, Review и снапшоты.",
    steps: [
      "Выбери диапазон 7, 14 или 30 дней.",
      "Смотри график активности и сводку.",
      "Открой конкретный день в календаре.",
      "Проверь события и результаты этапа.",
    ],
  },
  {
    id: "faq",
    group: "Инструменты",
    title: "Частые вопросы",
    icon: CircleHelp,
    summary:
      "Почему CLI читает файлы, где хранятся данные, как сделать бэкап и почему установщик без подписи.",
    steps: [
      "Почему OpenCode читает папку? CLI-агент получает инструменты чтения и сам исследует проект. API-чат читает только текст контекста.",
      "Почему Kova не знает весь проект? В промпт попадают карта проекта, задачи, память, последние сообщения и несколько релевантных документов. Для точного чтения нужен CLI-агент.",
      "Где данные? Проект и `.hub` — в папке проекта; настройки — в `%APPDATA%\\KovaHub`.",
      "Как сделать бэкап? Снапшоты в Kova или экспорт проекта в `.kovaproj`.",
      "Почему установщик без подписи? Код-сигнинг отложен; сверяй SHA256 с релизом.",
      "Почему нет видео? Видео запишем после стабилизации интерфейса; сейчас в документации пошаговые текстовые инструкции.",
    ],
  },
  {
    id: "settings",
    group: "Инструменты",
    title: "Настройки",
    icon: Settings,
    summary:
      "Внешний вид, размер текста, чат, резервные копии и Style Bible.",
    steps: [
      "Открой настройки кнопкой-шестерёнкой в хедере.",
      "Настрой размер текста и параметры чата.",
      "Проверь резервные копии и sandbox.",
      "Style Bible задаёт палитру и бюджеты ассетов.",
    ],
  },
];

function localizedTopic(topic: Topic): Topic {
  const language = getLanguage();
  if (language === "ru") return topic;
  const translated =
    language === "uk"
      ? DOCS_UK[topic.id] ?? DOCS_EN[topic.id]
      : DOCS_EN[topic.id];
  return translated ? { ...topic, ...translated } : topic;
}

function groupLabel(value: string): string {
  if (value === "Старт") {
    if (getLanguage() === "en") return "Start";
    if (getLanguage() === "uk") return "Початок";
  }
  return t(value);
}

export default function DocsScreen({ onStartOnboarding, focusTopic, focusVideo }: Props) {
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState<Topic["group"] | "Все">("Все");
  const [videoTopic, setVideoTopic] = useState<Topic | null>(null);
  const localized = useMemo(() => TOPICS.map(localizedTopic), []);

  useEffect(() => {
    if (!focusTopic) return;
    setGroup("Все");
    setQuery("");
    const timer = window.setTimeout(() => {
      document
        .getElementById(`doc-${focusTopic}`)
        ?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 120);
    return () => window.clearTimeout(timer);
  }, [focusTopic, localized]);

  useEffect(() => {
    if (!focusVideo) return;
    const topic = localized.find((item) => item.id === focusVideo);
    if (topic && DOCS_VIDEOS[topic.id]) setVideoTopic(topic);
  }, [focusVideo, localized]);

  const visible = useMemo(() => {
    const value = query.trim().toLowerCase();
    return localized.filter((topic) => {
      if (group !== "Все" && topic.group !== group) return false;
      if (!value) return true;
      return `${topic.title} ${topic.summary} ${topic.steps.join(" ")}`
        .toLowerCase()
        .includes(value);
    });
  }, [localized, group, query]);

  const groups = useMemo(() => {
    const map = new Map<string, Topic[]>();
    for (const topic of visible) {
      const rows = map.get(topic.group) ?? [];
      rows.push(topic);
      map.set(topic.group, rows);
    }
    return [...map.entries()];
  }, [visible]);

  return (
    <section className="kh-docs">
      <header className="kh-docs-hero">
        <div>
          <span className="kh-eyebrow">
            <BookOpen size={13} />
            {t("БАЗА ЗНАНИЙ")}
          </span>
          <h1>{t("Документация Kova")}</h1>
          <p>
            {t("Полный справочник по экранам и инструментам. Начни с онбординга, а потом возвращайся сюда за деталями. Видео — с субтитрами RU / EN / UK.")}
          </p>
          <div className="kh-docs-hero-actions">
            <Button
              color="kova"
              leftSection={<Sparkles size={14} />}
              onClick={onStartOnboarding}
            >
              {t("Пройти онбординг")}
            </Button>
            <span>{t("{count} разделов", { count: localized.length })}</span>
          </div>
        </div>
      </header>

      <div className="kh-docs-toolbar">
        <label className="kh-docs-search">
          <Search size={14} />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.currentTarget.value)}
            placeholder={t("Найти раздел, действие или инструмент…")}
          />
        </label>
        <div className="kh-docs-groups">
          {GROUPS.map((item) => (
            <button
              type="button"
              key={item}
              className={group === item ? "is-active" : ""}
              onClick={() => setGroup(item)}
            >
              {groupLabel(item)}
            </button>
          ))}
        </div>
      </div>

      {visible.length === 0 ? (
        <div className="kh-assets-empty">
          <BookOpen size={40} strokeWidth={1.1} />
          <b>{t("Ничего не найдено")}</b>
          <span>{t("Попробуй другой запрос или сбрось фильтр категории.")}</span>
        </div>
      ) : (
        <div className="kh-docs-sections">
          {groups.map(([title, topics]) => (
            <section className="kh-docs-section" key={title}>
              <div className="kh-docs-section-head">
                <h2>{groupLabel(title)}</h2>
                <span>{topics.length}</span>
              </div>
              <div className="kh-docs-grid">
                {topics.map((topic) => {
                  const Icon = topic.icon;
                  const video = DOCS_VIDEOS[topic.id];
                  return (
                    <article
                      className={`kh-doc-card${focusTopic === topic.id ? " is-focused" : ""}`}
                      id={`doc-${topic.id}`}
                      key={topic.id}
                    >
                      <header>
                        <span className="kh-doc-icon">
                          <Icon size={18} />
                        </span>
                        <div>
                          <small>{groupLabel(topic.group)}</small>
                          <h3>{topic.title}</h3>
                        </div>
                      </header>
                      <p>{topic.summary}</p>
                      <ul>
                        {topic.steps.map((step) => (
                          <li key={step}>{step}</li>
                        ))}
                      </ul>
                      {video ? (
                        <button
                          type="button"
                          className="kh-doc-video is-ready"
                          onClick={() => setVideoTopic(topic)}
                        >
                          <span>
                            <Play size={12} />
                          </span>
                          <div>
                            <b>{getLanguage() === "ru"
                              ? video.title
                              : getLanguage() === "uk"
                                ? video.titleUk ?? video.titleEn ?? video.title
                                : video.titleEn ?? video.title}</b>
                            <small>
                              {video.duration ? `${video.duration} · ` : ""}
                              RU / EN / UK
                            </small>
                          </div>
                        </button>
                      ) : (
                        <div className="kh-doc-video">
                          <span>
                            <Play size={12} />
                          </span>
                          <div>
                            <b>{t("Видео по разделу")}</b>
                            <small>{t("Скоро")}</small>
                          </div>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      <DocsVideoPlayer
        opened={videoTopic !== null}
        video={videoTopic ? DOCS_VIDEOS[videoTopic.id] ?? null : null}
        title={videoTopic?.title ?? ""}
        onClose={() => setVideoTopic(null)}
      />

      <footer className="kh-docs-foot">
        <FileText size={14} />
        <span>
          {t("Это живая документация. Новые экраны и настройки добавляются сюда по мере развития Kova.")}
        </span>
      </footer>
    </section>
  );
}
