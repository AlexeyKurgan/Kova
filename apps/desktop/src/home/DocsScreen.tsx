import { useMemo, useState } from "react";
import {
  BookOpen,
  Bot,
  Box,
  Brain,
  CalendarDays,
  Camera,
  Code2,
  FileText,
  FolderKanban,
  FolderOpen,
  KeyRound,
  Layers,
  ListChecks,
  MessageSquare,
  Mic,
  Moon,
  Paperclip,
  Play,
  Puzzle,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Star,
  Stethoscope,
  Users,
  Workflow,
} from "lucide-react";
import { Button } from "@mantine/core";
import type { LucideIcon } from "lucide-react";

type Props = {
  onStartOnboarding: () => void;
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

export default function DocsScreen({ onStartOnboarding }: Props) {
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState<Topic["group"] | "Все">("Все");

  const visible = useMemo(() => {
    const value = query.trim().toLowerCase();
    return TOPICS.filter((topic) => {
      if (group !== "Все" && topic.group !== group) return false;
      if (!value) return true;
      return `${topic.title} ${topic.summary} ${topic.steps.join(" ")}`
        .toLowerCase()
        .includes(value);
    });
  }, [group, query]);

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
            БАЗА ЗНАНИЙ
          </span>
          <h1>Документация Kova</h1>
          <p>
            Полный справочник по экранам и инструментам. Начни с онбординга, а
            потом возвращайся сюда за деталями. Видео добавим позже.
          </p>
          <div className="kh-docs-hero-actions">
            <Button
              color="kova"
              leftSection={<Sparkles size={14} />}
              onClick={onStartOnboarding}
            >
              Пройти онбординг
            </Button>
            <span>{TOPICS.length} разделов</span>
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
            placeholder="Найти раздел, действие или инструмент…"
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
              {item}
            </button>
          ))}
        </div>
      </div>

      {visible.length === 0 ? (
        <div className="kh-assets-empty">
          <BookOpen size={40} strokeWidth={1.1} />
          <b>Ничего не найдено</b>
          <span>Попробуй другой запрос или сбрось фильтр категории.</span>
        </div>
      ) : (
        <div className="kh-docs-sections">
          {groups.map(([title, topics]) => (
            <section className="kh-docs-section" key={title}>
              <div className="kh-docs-section-head">
                <h2>{title}</h2>
                <span>{topics.length}</span>
              </div>
              <div className="kh-docs-grid">
                {topics.map((topic) => {
                  const Icon = topic.icon;
                  return (
                    <article className="kh-doc-card" key={topic.id}>
                      <header>
                        <span className="kh-doc-icon">
                          <Icon size={18} />
                        </span>
                        <div>
                          <small>{topic.group}</small>
                          <h3>{topic.title}</h3>
                        </div>
                      </header>
                      <p>{topic.summary}</p>
                      <ul>
                        {topic.steps.map((step) => (
                          <li key={step}>{step}</li>
                        ))}
                      </ul>
                      <div className="kh-doc-video">
                        <span>
                          <Play size={12} />
                        </span>
                        <div>
                          <b>Видео по разделу</b>
                          <small>Скоро</small>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      <footer className="kh-docs-foot">
        <FileText size={14} />
        <span>
          Это живая документация. Новые экраны и настройки добавляются сюда по
          мере развития Kova.
        </span>
      </footer>
    </section>
  );
}
