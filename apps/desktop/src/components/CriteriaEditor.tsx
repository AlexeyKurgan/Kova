import { Plus, Sparkles, Trash2 } from "lucide-react";
import { t } from "../lib/i18n";

type Props = {
  value: string[];
  onChange: (value: string[]) => void;
  onAddStarter?: () => void;
  compact?: boolean;
};

export default function CriteriaEditor({
  value,
  onChange,
  onAddStarter,
  compact = false,
}: Props) {
  const update = (index: number, text: string) => {
    onChange(value.map((item, itemIndex) => (itemIndex === index ? text : item)));
  };
  return (
    <div className={`criteria-editor${compact ? " is-compact" : ""}`}>
      {value.length === 0 ? (
        <p className="criteria-editor-empty">
          {t("Критериев пока нет. Добавь проверяемые пункты приёмки.")}
        </p>
      ) : null}
      {value.map((item, index) => (
        <div className="criteria-editor-row" key={index}>
          <span className="criteria-editor-index">{index + 1}</span>
          <input
            type="text"
            value={item}
            placeholder={t("Что должно быть проверено")}
            onChange={(event) => update(index, event.currentTarget.value)}
          />
          <button
            type="button"
            className="criteria-editor-remove"
            title={t("Удалить критерий")}
            onClick={() => onChange(value.filter((_, itemIndex) => itemIndex !== index))}
          >
            <Trash2 size={13} />
          </button>
        </div>
      ))}
      <div className="criteria-editor-actions">
        <button
          type="button"
          className="btn btn-secondary btn-small"
          onClick={() => onChange([...value, ""])}
        >
          <Plus size={12} />
          {t("Добавить критерий")}
        </button>
        {onAddStarter ? (
          <button
            type="button"
            className="btn btn-secondary btn-small"
            onClick={onAddStarter}
          >
            <Sparkles size={12} />
            {t("Стартовые критерии")}
          </button>
        ) : null}
        <span className="criteria-editor-count">
          {t("{count} критериев", { count: value.length })}
        </span>
      </div>
    </div>
  );
}
