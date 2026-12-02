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
  titleUk?: string;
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
HOME.titleUk = "Головна й готовність проєкту";
const ONBOARDING = video("onboarding", "Онбординг и первый проект", "0:34");
ONBOARDING.titleEn = "Onboarding and the first project";
ONBOARDING.titleUk = "Онбординг і перший проєкт";
const AGENTS = video("agents", "Агенты, модели и CLI", "0:34");
AGENTS.titleEn = "Agents, models and CLI";
AGENTS.titleUk = "Агенти, моделі й CLI";
const CHAT = video("chat", "Чат, контекст и внутренние ссылки", "0:45");
CHAT.titleEn = "Chat, context and internal links";
CHAT.titleUk = "Чат, контекст і внутрішні посилання";
const TASKS = video("tasks", "Задачи и Task Canvas", "0:34");
TASKS.titleEn = "Tasks and Task Canvas";
TASKS.titleUk = "Завдання й Task Canvas";
const ASSETS = video("assets", "Ассеты и паспорт", "0:29");
ASSETS.titleEn = "Assets and the passport";
ASSETS.titleUk = "Асети й паспорт";
const SNAPSHOTS = video("snapshots", "Снапшоты и Review", "0:31");
SNAPSHOTS.titleEn = "Snapshots and Review";
SNAPSHOTS.titleUk = "Снапшоти й Review";
const NIGHT = video("night", "Ночная смена и DAG", "0:28");
NIGHT.titleEn = "Night Shift and DAG";
NIGHT.titleUk = "Нічна зміна й DAG";
const DOCS = video("docs", "Документация и поиск", "0:30");
DOCS.titleEn = "Documentation and search";
DOCS.titleUk = "Документація й пошук";
const SETTINGS = video("settings", "Настройки и Doctor", "0:30");
const PROJECTS = video("projects", "Проекты и обложки", "0:30");
PROJECTS.titleEn = "Projects and covers";
PROJECTS.titleUk = "Проєкти й обкладинки";
const REVIEW = video("review", "Review и качество", "0:29");
REVIEW.titleEn = "Review and quality";
REVIEW.titleUk = "Review і якість";
const FILES = video("files", "Файлы проекта", "0:30");
FILES.titleEn = "Project files";
FILES.titleUk = "Файли проєкту";
const MEMORY = video("memory", "Память проекта", "0:29");
MEMORY.titleEn = "Project memory";
MEMORY.titleUk = "Пам’ять проєкту";
const TEAM = video("team", "Команда и срезы", "0:29");
TEAM.titleEn = "Team and bundles";
TEAM.titleUk = "Команда й зрізи";
const SAFETY = video("safety", "Защита и бэкапы", "0:37");
SAFETY.titleEn = "Safety and backups";
SAFETY.titleUk = "Захист і резервні копії";
const WORKFLOWS = video("workflows", "Workflows", "0:29");
WORKFLOWS.titleEn = "Workflows";
WORKFLOWS.titleUk = "Workflows";
const SKILLS = video("skills", "Скиллы", "0:29");
SKILLS.titleEn = "Skills";
SKILLS.titleUk = "Скіли";
const EDITOR = video("editor", "Редактор и наборы", "0:28");
EDITOR.titleEn = "Editor and packs";
EDITOR.titleUk = "Редактор і набори";
const DOCTOR = video("doctor", "Doctor", "0:29");
DOCTOR.titleEn = "Doctor";
DOCTOR.titleUk = "Doctor";
const DIARY = video("diary", "Дневник", "0:29");
DIARY.titleEn = "Diary";
DIARY.titleUk = "Щоденник";
const PACKAGES = video("packages", "Пакеты", "0:29");
PACKAGES.titleEn = "Packages";
PACKAGES.titleUk = "Пакети";
SETTINGS.titleEn = "Settings and Doctor";
SETTINGS.titleUk = "Налаштування й Doctor";

export const DOCS_VIDEOS: Record<string, DocsVideo> = {
  home: HOME,
  install: ONBOARDING,
  "first-project": ONBOARDING,
  readiness: HOME,
  chat: CHAT,
  attachments: CHAT,
  voice: CHAT,
  agents: AGENTS,
  cli: AGENTS,
  api: AGENTS,
  tasks: TASKS,
  canvas: TASKS,
  assets: ASSETS,
  snapshots: SNAPSHOTS,
  review: REVIEW,
  night: NIGHT,
  docs: DOCS,
  faq: DOCS,
  settings: SETTINGS,
  doctor: DOCTOR,
  projects: PROJECTS,
  files: FILES,
  memory: MEMORY,
  team: TEAM,
  safety: SAFETY,
  workflows: WORKFLOWS,
  skills: SKILLS,
  editor: EDITOR,
  diary: DIARY,
  packages: PACKAGES,
  integrations: PACKAGES,
  engines: PACKAGES,
};
