import { EN as EN_LOCALE } from "./locales/en";
import { UK } from "./locales/uk";

export type Language = "ru" | "en" | "uk";

let language: Language = "ru";

const EN = EN_LOCALE;

export function setLanguage(value: Language): void {
  language = value === "en" ? "en" : value === "uk" ? "uk" : "ru";
  if (typeof document !== "undefined") {
    document.documentElement.lang = language;
  }
}

export function getLanguage(): Language {
  return language;
}

export function t(
  text: string,
  values?: Record<string, string | number>,
): string {
  const template =
    language === "en"
      ? EN[text] ?? text
      : language === "uk"
        ? UK[text] ?? EN[text] ?? text
        : text;
  if (!values) return template;
  return template.replace(/\{(\w+)\}/g, (match, key) =>
    key in values ? String(values[key]) : match,
  );
}


const UK_PLURALS: Record<string, [string, string, string]> = {
  asset: ["асет", "асети", "асетів"],
  task: ["завдання", "завдання", "завдань"],
  snapshot: ["снапшот", "снапшоти", "снапшотів"],
  file: ["файл", "файли", "файлів"],
  criterion: ["критерій", "критерії", "критеріїв"],
  step: ["крок", "кроки", "кроків"],
  model: ["модель", "моделі", "моделей"],
  provider: ["провайдер", "провайдери", "провайдерів"],
  skill: ["скіл", "скіли", "скілів"],
  character: ["персонаж", "персонажі", "персонажів"],
  workflow: ["workflow", "workflow", "workflow"],
  token: ["токен", "токени", "токенів"],
  line: ["рядок", "рядки", "рядків"],
  day: ["день", "дні", "днів"],
};

function pluralUk(count: number, forms: [string, string, string]): string {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return forms[0];
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 10 || mod100 >= 20)) return forms[1];
  return forms[2];
}

export function tp(
  count: number,
  ru: [string, string, string],
  enOne: string,
  enMany: string,
): string {
  if (language === "en") return count === 1 ? enOne : enMany;
  if (language === "uk") {
    const key = enOne.toLowerCase().replace(/s$/, "");
    const forms = UK_PLURALS[key];
    return forms ? pluralUk(count, forms) : count === 1 ? enOne : enMany;
  }
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return ru[0];
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 10 || mod100 >= 20)) return ru[1];
  return ru[2];
}
