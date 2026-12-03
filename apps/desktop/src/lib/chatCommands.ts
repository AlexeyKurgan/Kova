export const SLASH_COMMANDS = [
  { id: "skill", label: "/skill", hint: "Подключить скилл" },
  { id: "skills", label: "/skills", hint: "Активные скиллы" },
  { id: "grill", label: "/grill-me", hint: "Grill Me: интервью по проекту" },
  { id: "research", label: "/research", hint: "Поиск и разбор нескольких страниц" },
  { id: "skill-import", label: "/skill-import", hint: "Импортировать скилл по ссылке" },
  { id: "plan", label: "/plan", hint: "Составить план" },
  { id: "summary", label: "/summary", hint: "Краткое резюме чата" },
  { id: "review", label: "/review", hint: "Разобрать результат" },
  { id: "resume", label: "/resume", hint: "Напомнить, где остановились" },
  { id: "decision", label: "/decision", hint: "Записать решение в журнал" },
  { id: "model", label: "/model", hint: "Сменить модель" },
  { id: "task", label: "/task", hint: "Создать задачу из ответа" },
  { id: "help", label: "/help", hint: "Все команды" },
] as const;

export type SlashCommandId = (typeof SLASH_COMMANDS)[number]["id"];
