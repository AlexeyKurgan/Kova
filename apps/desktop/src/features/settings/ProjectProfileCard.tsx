import { useEffect, useState } from "react";
import { Layers, Plus, Save, Trash2 } from "lucide-react";
import {
  getProjectProfile,
  saveProjectProfile,
} from "../../lib/coreClient";
import type { ProjectProfileResponse } from "../../lib/types";
import { t } from "../../lib/i18n";

type Pair = { key: string; value: string };

function pairsFrom(value: Record<string, string>): Pair[] {
  return Object.entries(value).map(([key, item]) => ({ key, value: item }));
}

function pairsTo(rows: Pair[]): Record<string, string> {
  const result: Record<string, string> = {};
  for (const row of rows) {
    const key = row.key.trim();
    const value = row.value.trim();
    if (key && value) result[key] = value;
  }
  return result;
}

export default function ProjectProfileCard() {
  const [profile, setProfile] = useState<ProjectProfileResponse | null>(null);
  const [kind, setKind] = useState("other");
  const [summary, setSummary] = useState("");
  const [stack, setStack] = useState<Pair[]>([]);
  const [packs, setPacks] = useState("");
  const [validation, setValidation] = useState<Pair[]>([]);
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    getProjectProfile()
      .then((response) => {
        if (!alive) return;
        setProfile(response);
        setKind(response.profile.kind || "other");
        setSummary(response.profile.summary || "");
        setStack(pairsFrom(response.profile.stack || {}));
        setValidation(pairsFrom(response.profile.validation || {}));
        setPacks((response.profile.packs || []).join(", "));
        setNotes(response.profile.notes || "");
      })
      .catch((err) => {
        if (alive) {
          setError(
            err instanceof Error ? err.message : t("Не удалось загрузить профиль"),
          );
        }
      });
    return () => {
      alive = false;
    };
  }, []);

  const updatePair = (
    rows: Pair[],
    index: number,
    patch: Partial<Pair>,
    setter: (value: Pair[]) => void,
  ) => {
    setter(rows.map((row, position) => (position === index ? { ...row, ...patch } : row)));
    setSaved(false);
  };

  const save = async () => {
    setSaving(true);
    setError("");
    setSaved(false);
    try {
      const response = await saveProjectProfile({
        ...(profile?.profile ?? {}),
        kind,
        summary,
        stack: pairsTo(stack),
        validation: pairsTo(validation),
        packs: packs
          .split(/[,\n]+/)
          .map((item) => item.trim())
          .filter(Boolean),
        notes,
      });
      setProfile(response);
      setSaved(true);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : t("Не удалось сохранить профиль"),
      );
    } finally {
      setSaving(false);
    }
  };

  if (!profile) {
    return (
      <article className="settings-card is-wide">
        <div className="settings-card-head">
          <span className="settings-icon">
            <Layers size={16} />
          </span>
          <div>
            <b>{t("Профиль проекта")}</b>
            <small>{error || t("Загрузка профиля…")}</small>
          </div>
        </div>
      </article>
    );
  }

  const kinds = profile.kinds.length ? profile.kinds : ["other"];

  return (
    <article className="settings-card is-wide project-profile-card">
      <div className="settings-card-head">
        <span className="settings-icon">
          <Layers size={16} />
        </span>
        <div>
          <b>{t("Профиль проекта")}</b>
          <small>
            {t("Стек выбирает проект, а не Kova")}
            {profile.exists ? " · .hub/project-profile.json" : ""}
          </small>
        </div>
      </div>

      <div className="style-bible-grid">
        <label className="style-field">
          <span>{t("Тип проекта")}</span>
          <select
            value={kind}
            onChange={(event) => {
              setKind(event.currentTarget.value);
              setSaved(false);
            }}
          >
            {kinds.map((item) => (
              <option key={item} value={item}>
                {t(item)}
              </option>
            ))}
          </select>
        </label>
        <label className="style-field">
          <span>{t("Паки")}</span>
          <input
            value={packs}
            onChange={(event) => {
              setPacks(event.currentTarget.value);
              setSaved(false);
            }}
            placeholder="storefront, security, godot"
          />
        </label>
        <label className="style-field is-wide">
          <span>{t("Кратко о проекте")}</span>
          <textarea
            rows={2}
            value={summary}
            onChange={(event) => {
              setSummary(event.currentTarget.value);
              setSaved(false);
            }}
            placeholder={t("Что это за проект и для кого")}
          />
        </label>
      </div>

      <div className="project-profile-section">
        <div className="project-profile-section-head">
          <b>{t("Стек")}</b>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              setStack((current) => [...current, { key: "", value: "" }]);
              setSaved(false);
            }}
          >
            <Plus size={13} />
            {t("Добавить")}
          </button>
        </div>
        {stack.length === 0 ? (
          <small className="settings-note">
            {t("Пока пусто. Добавь framework, language, database, cms, payments и т.д.")}
          </small>
        ) : (
          stack.map((row, index) => (
            <div className="project-profile-pair" key={`stack-${index}`}>
              <input
                value={row.key}
                placeholder="framework"
                onChange={(event) =>
                  updatePair(stack, index, { key: event.currentTarget.value }, setStack)
                }
              />
              <input
                value={row.value}
                placeholder="Next.js"
                onChange={(event) =>
                  updatePair(stack, index, { value: event.currentTarget.value }, setStack)
                }
              />
              <button
                type="button"
                className="icon-btn"
                title={t("Удалить")}
                onClick={() => {
                  setStack((current) => current.filter((_, position) => position !== index));
                  setSaved(false);
                }}
              >
                <Trash2 size={13} />
              </button>
            </div>
          ))
        )}
      </div>

      <div className="project-profile-section">
        <div className="project-profile-section-head">
          <b>{t("Команды проверки")}</b>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              setValidation((current) => [...current, { key: "", value: "" }]);
              setSaved(false);
            }}
          >
            <Plus size={13} />
            {t("Добавить")}
          </button>
        </div>
        {validation.length === 0 ? (
          <small className="settings-note">
            {t("Например: lint, typecheck, test, build, smoke.")}
          </small>
        ) : (
          validation.map((row, index) => (
            <div className="project-profile-pair" key={`validation-${index}`}>
              <input
                value={row.key}
                placeholder="test"
                onChange={(event) =>
                  updatePair(
                    validation,
                    index,
                    { key: event.currentTarget.value },
                    setValidation,
                  )
                }
              />
              <input
                value={row.value}
                placeholder="npm test"
                onChange={(event) =>
                  updatePair(
                    validation,
                    index,
                    { value: event.currentTarget.value },
                    setValidation,
                  )
                }
              />
              <button
                type="button"
                className="icon-btn"
                title={t("Удалить")}
                onClick={() => {
                  setValidation((current) =>
                    current.filter((_, position) => position !== index),
                  );
                  setSaved(false);
                }}
              >
                <Trash2 size={13} />
              </button>
            </div>
          ))
        )}
      </div>

      <label className="style-field is-wide">
        <span>{t("Заметки")}</span>
        <textarea
          rows={2}
          value={notes}
          onChange={(event) => {
            setNotes(event.currentTarget.value);
            setSaved(false);
          }}
          placeholder={t("Ограничения, договорённости, ссылки на решения")}
        />
      </label>

      <div className="quality-gate-actions">
        <button type="button" className="btn btn-secondary" disabled={saving} onClick={() => void save()}>
          <Save size={14} />
          {saving ? t("Сохраняю…") : t("Сохранить профиль")}
        </button>
        {saved ? <span className="style-saved">{t("Сохранено")}</span> : null}
        {error ? <span className="settings-note quality-gate-error">{error}</span> : null}
      </div>
    </article>
  );
}
