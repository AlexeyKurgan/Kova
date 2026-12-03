const LABELS: Record<string, string> = {
  forbidden_folder: "Запрещённая папка",
  unlisted_folder: "Папка не описана в правилах",
  forbidden_boundary: "Файл за запрещённой границей",
  outside_boundary: "Файл вне разрешённых путей",
  junk_system: "Системный файл",
  junk_backup: "Резервная или временная копия",
  junk_log: "Лог или дамп",
  junk_database: "Локальная база данных",
  junk_copy: "Копия с лишним именем",
  junk_secret: "Возможный секрет в проекте",
  junk_unexpected_binary: "Неожиданный бинарный файл",
  empty: "Пустой файл",
  duplicate: "Дубликат",
  empty_dir: "Пустая папка",
  naming: "Нарушение имени",
  unmanaged_asset: "Ассет без паспорта",
  possibly_unused: "Возможно, не используется",
  budget_files: "Превышен лимит файлов",
  budget_lines: "Превышен лимит строк",
  budget_binary: "Превышен лимит бинарных файлов",
  dependency_change: "Изменены зависимости проекта",
  unrequested_deletion: "Удаление, которого не было в задаче",
  split_task: "Задача слишком большая — разбей её",
  architecture: "Нарушение архитектуры",
  unity_meta_missing: "У ассета Unity нет .meta",
  unity_meta_orphan: "Удалён .meta, но ассет остался",
  secret: "Возможный секрет",
};

export function qualityViolationLabel(kind: string): string {
  return LABELS[kind] ?? kind;
}
