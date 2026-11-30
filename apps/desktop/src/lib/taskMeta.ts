import type { Task, TaskType } from "./types";

const MODULE_BY_TYPE: Record<TaskType, string> = {
  model: "Модели",
  animation: "Анимации",
  effect: "Эффекты",
  texture: "Текстуры",
  code: "Код",
  level: "Уровни",
  export: "Экспорт",
  design: "Дизайн",
  document: "Документация",
};

export function taskModule(task: Task | null | undefined): string {
  if (!task) return "";
  return (task.module || "").trim() || MODULE_BY_TYPE[task.type] || "";
}
