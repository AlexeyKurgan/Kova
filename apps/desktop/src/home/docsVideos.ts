/**
 * Video library for the Docs screen.
 *
 * Videos are silent screen recordings. Subtitles are separate WebVTT files
 * and can be switched between Russian, English and Ukrainian in the player.
 *
 * Add a recording here when it is ready:
 *   readiness: { title: "Готовность проекта", url: "/videos/readiness.mp4", ... }
 *
 * Files live in `apps/desktop/public/videos` and are served from `/videos/...`.
 */
export type DocsVideo = {
  title: string;
  titleEn?: string;
  url: string;
  captions: {
    ru: string;
    en: string;
    uk: string;
  };
  poster?: string;
  duration?: string;
};

function video(id: string, title: string, duration: string): DocsVideo {
  return {
    title,
    url: `/videos/${id}.mp4`,
    captions: {
      ru: `/videos/${id}.ru.vtt`,
      en: `/videos/${id}.en.vtt`,
      uk: `/videos/${id}.uk.vtt`,
    },
    duration,
  };
}

const HOME = video("home", "Главная и готовность проекта", "0:31");
HOME.titleEn = "Home and project readiness";
const ONBOARDING = video("onboarding", "Онбординг и первый проект", "0:35");
ONBOARDING.titleEn = "Onboarding and the first project";
const AGENTS = video("agents", "Агенты, модели и CLI", "0:34");
AGENTS.titleEn = "Agents, models and CLI";
const CHAT = video("chat", "Чат, контекст и внутренние ссылки", "0:45");
CHAT.titleEn = "Chat, context and internal links";
const TASKS = video("tasks", "Задачи и Task Canvas", "0:34");
TASKS.titleEn = "Tasks and Task Canvas";
const ASSETS = video("assets", "Ассеты и паспорт", "0:30");
ASSETS.titleEn = "Assets and the passport";
const SNAPSHOTS = video("snapshots", "Снапшоты и Review", "0:31");
SNAPSHOTS.titleEn = "Snapshots and Review";
const NIGHT = video("night", "Ночная смена и DAG", "0:31");
NIGHT.titleEn = "Night Shift and DAG";
const DOCS = video("docs", "Документация и поиск", "0:31");
DOCS.titleEn = "Documentation and search";
const SETTINGS = video("settings", "Настройки и Doctor", "0:31");
SETTINGS.titleEn = "Settings and Doctor";

export const DOCS_VIDEOS: Record<string, DocsVideo> = {
  home: HOME,
  install: ONBOARDING,
  "first-project": ONBOARDING,
  readiness: HOME,
  chat: CHAT,
  agents: AGENTS,
  cli: AGENTS,
  api: AGENTS,
  tasks: TASKS,
  canvas: TASKS,
  assets: ASSETS,
  snapshots: SNAPSHOTS,
  review: SNAPSHOTS,
  night: NIGHT,
  docs: DOCS,
  faq: DOCS,
  settings: SETTINGS,
  doctor: SETTINGS,
};
