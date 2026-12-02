/**
 * Visual localization audit.
 *
 * Connects to the running Kova window, switches to the requested language and
 * collects UI strings that still contain Cyrillic (English mode) or Russian-only
 * characters (Ukrainian mode). User content such as chat messages is included;
 * review the output manually.
 *
 * Usage:
 *   LANG=en node scripts/i18n-audit.mjs
 *   LANG=uk node scripts/i18n-audit.mjs
 */
import puppeteer from "puppeteer-core";

const DEBUG_URL = process.env.KOVA_DEBUG_URL || "http://127.0.0.1:9229";
const LANG = process.env.LANG === "uk" ? "uk" : "en";
const SLEEP = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const NAV = {
  en: {
    home: "Home",
    agents: "Agents",
    tasks: "Tasks",
    snapshots: "Snapshots",
    chats: "Chats",
    night: "Night Shift",
    docs: "Documentation",
    doctor: "Doctor",
    assets: "Assets",
    review: "Review",
    files: "Files",
    memory: "Memory",
    team: "Team",
    safety: "Safety",
    workflows: "Workflows",
    diary: "Diary",
    packages: "Packages",
    skills: "Skills",
    editor: "Editor",
  },
  uk: {
    home: "Головна",
    agents: "Агенти",
    tasks: "Завдання",
    snapshots: "Снапшоти",
    chats: "Чати",
    night: "Нічна зміна",
    docs: "Документація",
    doctor: "Doctor",
    assets: "Асети",
    review: "Review",
    files: "Файли",
    memory: "Пам'ять",
    team: "Команда проєкту",
    safety: "Захист",
    workflows: "Workflows",
    diary: "Щоденник",
    packages: "Пакети",
    skills: "Скіли",
    editor: "Редактор",
  },
};

const browser = await puppeteer.connect({
  browserURL: DEBUG_URL,
  protocolTimeout: 120_000,
}).catch((error) => {
  console.error(`Не удалось подключиться к ${DEBUG_URL}: ${error.message}`);
  process.exit(2);
});
const pages = await browser.pages();
const page = pages.find((item) => item.url().includes("tauri")) ?? pages[0];
if (!page) throw new Error("Tauri page not found");

await page.evaluate((language) => {
  const raw = window.localStorage.getItem("kova-app-preferences");
  const preferences = raw ? JSON.parse(raw) : {};
  preferences.language = language;
  window.localStorage.setItem("kova-app-preferences", JSON.stringify(preferences));
  window.localStorage.setItem("kova-onboarding-v1-done", "1");
}, LANG);
await page.reload({ waitUntil: "domcontentloaded" });
await SLEEP(2400);

async function audit(screen) {
  return page.evaluate(
    ({ language, screen }) => {
      const root = document.querySelector(".kh-app");
      if (!root) return { text: [], attrs: [] };
      const bad = (value) =>
        language === "uk"
          ? /[ыэъёЫЭЪЁ]/.test(value) ||
            /(проект|настройк|задач[аи]|сохран|удал[а-я]+|открыт[а-я]+)/i.test(value)
          : /[А-Яа-яЁё]/.test(value);
      const text = [];
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      let node = walker.nextNode();
      while (node) {
        const value = (node.textContent || "").trim();
        const parent = node.parentElement;
        if (value.length >= 2 && parent && parent.checkVisibility?.() !== false) {
          const style = getComputedStyle(parent);
          const content = parent.closest(
            ".chat-bubble-text, .chat-message, .chat-title, .chat-sidebar, .kh-task-row, .kh-dock-row, .kh-dock-cta-copy, .kh-session-item, .kh-doc-card p, .kh-doc-card li, [data-i18n-skip]",
          );
          if (!content && style.display !== "none" && style.visibility !== "hidden" && bad(value)) {
            text.push(value.replace(/\s+/g, " ").slice(0, 140));
          }
        }
        node = walker.nextNode();
      }
      const attrs = [];
      for (const element of root.querySelectorAll("[placeholder],[title],[aria-label]")) {
        if (element.checkVisibility?.() === false) continue;
        if (element.closest(".chat-sidebar, .kh-dock-row, [data-i18n-skip]")) continue;
        for (const name of ["placeholder", "title", "aria-label"]) {
          const value = element.getAttribute(name);
          if (value && bad(value)) attrs.push(`${name}: ${value}`);
        }
      }
      return {
        screen,
        text: [...new Set(text)].slice(0, 40),
        attrs: [...new Set(attrs)].slice(0, 30),
      };
    },
    { language: LANG, screen },
  );
}

const output = [];
output.push(await audit("Home"));
for (const [key, label] of Object.entries(NAV[LANG])) {
  if (key === "home") continue;
  const clicked = await page.evaluate((label) => {
    const node = [...document.querySelectorAll(".kh-nav-item")].find((item) =>
      (item.textContent || "").trim().startsWith(label),
    );
    node?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    return Boolean(node);
  }, label);
  await SLEEP(900);
  if (clicked) output.push(await audit(label));
}

console.log(JSON.stringify({ language: LANG, screens: output }, null, 2));
const total = output.reduce((sum, row) => sum + row.text.length + row.attrs.length, 0);
console.log(`\nНайдено строк/атрибутов: ${total}`);
await browser.disconnect();
