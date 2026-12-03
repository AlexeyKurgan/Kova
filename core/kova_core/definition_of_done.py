"""Definition of Done templates.

A task gets a short, evidence-oriented checklist. Review cannot accept the task
while mandatory items are open, unless the human explicitly forces acceptance.
The content is deliberately generic; stack-specific evidence belongs to packs.
"""
from __future__ import annotations

from typing import Any

from .domain.task import DefinitionItem, Task

TEMPLATES: dict[str, list[str]] = {
    "code": [
        "Изменение соответствует задаче и не выходит за её границы.",
        "Нет мусора, временных файлов, мёртвого кода и дублей компонентов.",
        "Тесты покрывают поведение и регрессию.",
        "Lint, typecheck, тесты и сборка проходят или исключение объяснено.",
        "Публичный API и документация обновлены, если менялись.",
        "Diff небольшой и реально прочитан.",
    ],
    "document": [
        "Документ отвечает на вопросы кто, что, зачем и как.",
        "Команды копируются, ссылки открываются.",
        "Скриншоты и примеры соответствуют текущему состоянию.",
        "Факты проверены, секретов и персональных данных нет.",
    ],
    "design": [
        "Спроектированы состояния загрузки, пустоты, ошибки и успеха.",
        "Проверены клавиатура, фокус и экранный диктор.",
        "Макет работает на поддерживаемых размерах экрана.",
        "Компоненты дизайн-системы переиспользованы, а не скопированы.",
    ],
    "model": [
        "Бюджеты треугольников, материалов и текстур соответствуют контракту движка.",
        "Масштаб, оси и пивот корректны.",
        "UV, нормали и тангенсы валидны.",
        "LOD и коллизия есть, где требуется.",
        "Есть QA-рендер и метрики.",
        "У ассета есть паспорт и лицензия.",
    ],
    "texture": [
        "Разрешение, формат и цветовое пространство соответствуют контракту движка.",
        "Нет видимых швов, бандинга и лишней альфы.",
        "Текстура используется нужным материалом.",
        "У ассета есть паспорт и лицензия.",
    ],
    "animation": [
        "У клипа понятные начало, конец и поведение зацикливания.",
        "Root motion намеренный.",
        "События и окна попадания задокументированы.",
        "Риг и профиль ретаргета соответствуют целевому движку.",
        "Анимация просмотрена и прошла QA.",
    ],
    "effect": [
        "У эффекта есть понятная игровая или визуальная цель.",
        "Overdraw, количество частиц и бюджет текстур приемлемы.",
        "Эффект работает на целевой дистанции камеры.",
        "Эффект просмотрен и прошёл QA.",
    ],
    "level": [
        "Путь игрока и метрики проверены.",
        "Коллизия и навигация завершены.",
        "Освещение и производительность в бюджете.",
        "Уровень открывается без ошибок и проходит smoke-проверку.",
        "Изменение проверено в редакторе движка.",
    ],
    "export": [
        "Пресет экспорта закоммичен и проверен.",
        "Сборка запускается на чистом checkout.",
        "Целевая платформа стартует и доходит до главного экрана.",
        "Версия, иконка и метаданные корректны.",
        "Артефакт проверен на целевом устройстве.",
    ],
    "generic": [
        "Результат соответствует критериям задачи.",
        "Изменение проверено, а не просто сгенерировано.",
        "Не добавлены мусор и посторонние файлы.",
        "Есть доказательства проверки.",
    ],
}

TEMPLATE_LABELS = {
    "code": "Code",
    "document": "Document",
    "design": "Design",
    "model": "Model",
    "texture": "Texture",
    "animation": "Animation",
    "effect": "Effect",
    "level": "Level",
    "export": "Export",
    "generic": "Generic",
}


def template_key(task: Task) -> str:
    value = task.type.value if task.type is not None else "generic"
    return value if value in TEMPLATES else "generic"


def items_for(task: Task) -> list[DefinitionItem]:
    key = template_key(task)
    return [
        DefinitionItem(text=text, template=key)
        for text in TEMPLATES.get(key, TEMPLATES["generic"])
    ]


def seed_task(task: Task) -> Task:
    if not task.definition:
        task.definition = items_for(task)
    return task


def apply_template(task: Task, key: str | None = None) -> Task:
    chosen = key if key in TEMPLATES else template_key(task)
    existing_done = {item.text: item.done for item in task.definition if item.done}
    task.definition = [
        DefinitionItem(text=text, template=chosen, done=existing_done.get(text, False))
        for text in TEMPLATES.get(chosen, TEMPLATES["generic"])
    ]
    return task


def pending(task: Task) -> list[DefinitionItem]:
    return [item for item in task.definition if not item.done]


def summary(task: Task) -> dict[str, Any]:
    done = len([item for item in task.definition if item.done])
    total = len(task.definition)
    return {
        "template": template_key(task),
        "done": done,
        "total": total,
        "complete": total > 0 and done == total,
        "pending": [item.text for item in task.definition if not item.done],
    }
