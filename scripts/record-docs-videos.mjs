/**
 * Records the Docs video library from the live Kova window.
 *
 * Usage:
 *   node scripts/record-docs-videos.mjs
 *   ONLY=home,agents node scripts/record-docs-videos.mjs
 *
 * The script uses a temporary demo project with seeded tasks, an asset, a
 * snapshot and a chat. The previously active project is restored at the end.
 * Videos are written to apps/desktop/public/videos together with RU/EN/UK VTT
 * subtitle tracks. No audio is recorded.
 */
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { execFileSync } from "node:child_process";
import puppeteer from "puppeteer-core";

const DEBUG_URL = process.env.KOVA_DEBUG_URL || "http://127.0.0.1:9229";
const ROOT = path.resolve(".");
const VIDEO_DIR = path.join(ROOT, "apps", "desktop", "public", "videos");
const DEMO = path.join(
  process.env.LOCALAPPDATA || "C:/Users/USER/AppData/Local",
  "Temp",
  "opencode",
  "kova-video-demo",
);
const PREV_FILE = path.join(
  process.env.LOCALAPPDATA || "C:/Users/USER/AppData/Local",
  "Temp",
  "opencode",
  "previous-project.txt",
);
const ONLY = new Set(
  (process.env.ONLY || "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean),
);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function coreToken() {
  const command =
    "(Get-CimInstance Win32_Process -Filter \"Name = 'kova-core.exe'\" | Select-Object -First 1).CommandLine";
  const output = execFileSync("powershell.exe", ["-NoProfile", "-Command", command], {
    encoding: "utf8",
  });
  const match = /--token\s+(\S+)/.exec(output);
  if (!match) throw new Error("Kova core token not found");
  return match[1];
}

const TOKEN = coreToken();

async function api(method, url, body) {
  const response = await fetch(`http://127.0.0.1:8765${url}`, {
    method,
    headers: {
      "X-Kova-Token": TOKEN,
      "Content-Type": "application/json",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  if (!response.ok) {
    throw new Error(`${method} ${url}: ${response.status} ${text}`);
  }
  return text ? JSON.parse(text) : null;
}

async function seedDemo() {
  const tasks = [
    {
      title: "Build the home page",
      goal: "Build the shop home page with a hero banner, catalog and responsive grid.",
      criteria: [
        "Hero and catalog are in place",
        "Mobile grid does not break",
        "npm run build passes",
      ],
      module: "Frontend",
      status: "working",
      next_step: "Connect product cards",
    },
    {
      title: "Connect payments",
      goal: "Connect a test payment provider and the checkout page.",
      criteria: ["Test payment succeeds", "Errors are shown to the user"],
      module: "Payments",
      status: "ready",
      next_step: "Create a test order",
      dependsOn: [0],
    },
    {
      title: "Check mobile layout",
      goal: "Check the mobile storefront at 375px and 768px.",
      criteria: ["No horizontal scroll", "Buttons are reachable on a phone"],
      module: "QA",
      status: "review",
      next_step: "Fix card spacing",
    },
    {
      title: "Export catalog",
      goal: "Prepare a CSV catalog export.",
      criteria: ["CSV opens in Excel", "UTF-8 encoding"],
      module: "Catalog",
      status: "done",
    },
  ];
  const ids = [];
  for (const item of tasks) {
    const created = await api("POST", "/tasks", {
      title: item.title,
      goal: item.goal,
      criteria: item.criteria,
      type: "code",
      engine: "web",
      module: item.module,
      depends_on: item.dependsOn ? [ids[item.dependsOn[0]]] : [],
    });
    ids.push(created.id);
    await api("PATCH", `/tasks/${created.id}`, {
      status: item.status,
      next_step: item.next_step || "",
    });
  }

  const cards = await api("GET", "/projects");
  const demoCard = cards.projects.find((item) => item.path === DEMO);
  if (demoCard && !demoCard.cover_url) {
    await api("POST", `/projects/${demoCard.id}/cover`, {
      path: path.join(DEMO, "public", "hero.png"),
    });
  }

  await api("POST", "/snapshots", { reason: "Before payment integration" });
  await api("POST", "/assets/import", {
    path: path.join(DEMO, "public", "hero.png"),
    name: "Hero Banner",
    type: "texture",
    engine: "web",
    license: "Demo",
  });

  const providerRows = await api("GET", "/providers");
  const chatProvider =
    providerRows.providers.find(
      (item) => item.id === "opencode" && item.installed && item.enabled,
    ) ||
    providerRows.providers.find((item) => item.installed && item.enabled) ||
    null;
  const chat = await api("POST", "/chats", {
    title: "Shop launch plan",
    scope: "project",
    provider_id: chatProvider?.id || "",
    model: chatProvider?.default_model || chatProvider?.models?.[0] || "",
    effort: "auto",
  });
  chat.messages = [
    {
      id: "m1",
      role: "user",
      content: "Where should I start with the shop launch?",
      attachments: [],
      created_at: "2026-12-01T18:00:00+03:00",
    },
    {
      id: "m2",
      role: "assistant",
      content:
        "Start with [project readiness](kova://docs/readiness): check the stack and dependencies. Then open [Agents](kova://screen/agents), choose a model and create the first task in [Task Canvas](kova://docs/canvas).",
      attachments: [],
      activity: [],
      created_at: "2026-12-01T18:00:01+03:00",
    },
  ];
  const chatFile = path.join(DEMO, ".hub", "chats", `${chat.id}.json`);
  await fsp.writeFile(chatFile, `${JSON.stringify(chat, null, 2)}\n`, "utf8");
}

let previousProject = "";
let uiSnapshot = null;
let settingsFontBefore = "15";
const VIDEO_TOOLS = ["task","asset","snapshots","review","chats","docs","agents","night","doctor","editor","packages","skills","memory","team","safety","workflows","diary","blender"];
async function enableEnglishUi() {
  uiSnapshot = await page.evaluate(() => ({
    prefs: localStorage.getItem("kova-app-preferences"),
    tools: localStorage.getItem("kova.home.tools"),
    preset: localStorage.getItem("kova.home.preset"),
    onboarding: localStorage.getItem("kova-onboarding-v1-done"),
  }));
  await page.evaluate((tools) => {
    localStorage.setItem(
      "kova-app-preferences",
      JSON.stringify({
        mode: "beginner",
        density: "comfortable",
        language: "en",
        autoSnapshots: true,
        confirmWrites: true,
        telemetryOptIn: false,
      }),
    );
    localStorage.setItem("kova.home.tools", JSON.stringify(tools));
    localStorage.setItem("kova.home.preset", "custom");
    localStorage.setItem("kova-onboarding-v1-done", "1");
  }, VIDEO_TOOLS);
}

async function restoreUi() {
  if (!uiSnapshot) return;
  await page.evaluate((snapshot) => {
    const restore = (key, value) => {
      if (value === null) localStorage.removeItem(key);
      else localStorage.setItem(key, value);
    };
    restore("kova-app-preferences", snapshot.prefs);
    restore("kova.home.tools", snapshot.tools);
    restore("kova.home.preset", snapshot.preset);
    restore("kova-onboarding-v1-done", snapshot.onboarding);
  }, uiSnapshot);
}

async function prepareDemo() {
  const current = await api("GET", "/project").catch(() => null);
  if (fs.existsSync(PREV_FILE)) {
    previousProject = (await fsp.readFile(PREV_FILE, "utf8")).trim();
  }
  if (!previousProject && current && current.path !== DEMO) {
    previousProject = current.path;
  }
  if (current && current.path === DEMO && previousProject) {
    await api("POST", "/project/open", {
      path: previousProject,
      name: path.basename(previousProject),
    });
  }
  await fsp.rm(path.join(DEMO, ".hub"), { recursive: true, force: true });
  await api("POST", "/project/open", {
    path: DEMO,
    name: "Demo Shop",
    engine: "web",
  });
  await seedDemo();
  if (!previousProject) {
    previousProject = "C:\\Users\\USER\\Downloads\\Opushka\\Opushka";
  }
  await fsp.writeFile(PREV_FILE, previousProject, "utf8");
  await enableEnglishUi();
}

async function restoreProject() {
  if (!previousProject) return;
  try {
    await api("POST", "/project/open", {
      path: previousProject,
      name: path.basename(previousProject),
    });
  } catch (error) {
    console.error(`[restore] ${error.message}`);
  }
}

function vttTime(ms) {
  const value = Math.max(0, Math.round(ms));
  const hours = Math.floor(value / 3_600_000);
  const minutes = Math.floor((value % 3_600_000) / 60_000);
  const seconds = Math.floor((value % 60_000) / 1000);
  const millis = value % 1000;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}.${String(millis).padStart(3, "0")}`;
}

function safeVtt(text) {
  return String(text || "")
    .replace(/\r?\n/g, " ")
    .replace(/-->/g, "→")
    .trim();
}

async function writeVtt(id, cues, duration) {
  for (const lang of ["ru", "en", "uk"]) {
    const lines = ["WEBVTT", ""];
    cues.forEach((cue, index) => {
      const end = Math.min(duration, Math.max(cue.end, cue.start + 700));
      lines.push(`${vttTime(cue.start)} --> ${vttTime(end)}`);
      lines.push(safeVtt(cue.text[lang]));
      if (index < cues.length - 1) lines.push("");
    });
    lines.push("");
    await fsp.writeFile(path.join(VIDEO_DIR, `${id}.${lang}.vtt`), lines.join("\n"), "utf8");
  }
}

const CURSOR_INIT = () => {
  const install = () => {
    if (document.getElementById("kv-cursor")) return;
    const style = document.createElement("style");
    style.id = "kv-cursor-style";
    style.textContent = `
      #kv-cursor{position:fixed;z-index:2147483647;width:20px;height:20px;border-radius:50%;
        border:2px solid #e0a45c;background:rgba(224,164,92,.28);
        box-shadow:0 0 0 9px rgba(224,164,92,.13);pointer-events:none;
        transform:translate(-50%,-50%);transition:left .42s cubic-bezier(.2,.7,.2,1),top .42s cubic-bezier(.2,.7,.2,1);
        left:80px;top:80px}
      #kv-ripple{position:fixed;z-index:2147483646;width:10px;height:10px;border-radius:50%;
        border:2px solid rgba(224,164,92,.9);pointer-events:none;transform:translate(-50%,-50%);
        animation:kv-ripple .5s ease-out forwards}
      @keyframes kv-ripple{to{width:64px;height:64px;opacity:0}}
    `;
    document.documentElement.appendChild(style);
    const cursor = document.createElement("div");
    cursor.id = "kv-cursor";
    document.documentElement.appendChild(cursor);
  };
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", install, { once: true });
  } else {
    install();
  }
};

async function ensureCursor() {
  await page.evaluate(() => {
    if (document.getElementById("kv-cursor")) return;
    const style = document.createElement("style");
    style.id = "kv-cursor-style";
    style.textContent = `
      #kv-cursor{position:fixed;z-index:2147483647;width:20px;height:20px;border-radius:50%;
        border:2px solid #e0a45c;background:rgba(224,164,92,.28);
        box-shadow:0 0 0 9px rgba(224,164,92,.13);pointer-events:none;
        transform:translate(-50%,-50%);transition:left .42s cubic-bezier(.2,.7,.2,1),top .42s cubic-bezier(.2,.7,.2,1);
        left:80px;top:80px}
      #kv-ripple{position:fixed;z-index:2147483646;width:10px;height:10px;border-radius:50%;
        border:2px solid rgba(224,164,92,.9);pointer-events:none;transform:translate(-50%,-50%);
        animation:kv-ripple .5s ease-out forwards}
      @keyframes kv-ripple{to{width:64px;height:64px;opacity:0}}
    `;
    document.documentElement.appendChild(style);
    const cursor = document.createElement("div");
    cursor.id = "kv-cursor";
    document.documentElement.appendChild(cursor);
  });
}

async function moveCursor(x, y) {
  await page.evaluate(
    (x, y) => {
      const cursor = document.getElementById("kv-cursor");
      if (!cursor) return;
      cursor.style.left = `${x}px`;
      cursor.style.top = `${y}px`;
    },
    x,
    y,
  );
}

async function ripple(x, y) {
  await page.evaluate(
    (x, y) => {
      const ring = document.createElement("div");
      ring.id = "kv-ripple";
      ring.style.left = `${x}px`;
      ring.style.top = `${y}px`;
      document.documentElement.appendChild(ring);
      window.setTimeout(() => ring.remove(), 520);
    },
    x,
    y,
  );
}

async function locate(target) {
  const box = await page.evaluate((target) => {
    const visible = (node) => {
      const rect = node.getBoundingClientRect();
      const style = getComputedStyle(node);
      return rect.width > 1 && rect.height > 1 && style.visibility !== "hidden" && style.display !== "none";
    };
    let nodes = target.selector
      ? [...document.querySelectorAll(target.selector)]
      : [...document.querySelectorAll("button, a, label")];
    nodes = nodes.filter(visible);
    if (target.text) {
      const needle = target.text;
      nodes = nodes.filter((node) =>
        target.startsWith
          ? (node.textContent || "").trim().startsWith(needle)
          : (node.textContent || "").trim() === needle,
      );
    }
    const node = nodes[target.index || 0];
    if (!node) return null;
    node.scrollIntoView({ block: "center", inline: "center" });
    const rect = node.getBoundingClientRect();
    return {
      x: Math.round(rect.left + rect.width / 2),
      y: Math.round(rect.top + rect.height / 2),
      text: (node.textContent || "").trim().slice(0, 80),
    };
  }, target);
  if (!box) throw new Error(`Target not found: ${JSON.stringify(target)}`);
  await sleep(220);
  return box;
}

async function clickTarget(target, after = 650) {
  const box = await locate(target);
  await moveCursor(box.x, box.y);
  await sleep(320);
  await page.mouse.click(box.x, box.y);
  await ripple(box.x, box.y);
  await sleep(after);
  return box;
}

async function typeTarget(target, text, delay = 85) {
  await clickTarget(target, 260);
  await page.keyboard.down("Control");
  await page.keyboard.press("A");
  await page.keyboard.up("Control");
  await page.keyboard.press("Backspace");
  await page.keyboard.type(text, { delay });
  await sleep(450);
}

async function wheelAt(x, y, deltaY, after = 850) {
  await moveCursor(x, y);
  await sleep(250);
  await page.mouse.wheel({ deltaY });
  await sleep(after);
}

async function closePanel() {
  await page.evaluate(() => {
    document
      .querySelector('button[aria-label="Скрыть боковую панель"]')
      ?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
  await sleep(350);
}

async function nav(label, close = true) {
  await clickTarget(
    { selector: ".kh-nav-item", text: label, startsWith: true },
    750,
  );
  if (close) await closePanel();
}

async function closeModal() {
  await page.keyboard.press("Escape");
  await sleep(600);
}

async function resetHome() {
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector(".kh-app", { timeout: 30_000 });
  await sleep(1400);
  await page.evaluate(() => {
    document
      .querySelector(".onboarding-modal .icon-btn")
      ?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    document
      .querySelector(".mantine-Modal-close")
      ?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
  await page.keyboard.press("Escape");
  await sleep(250);
  await ensureCursor();
}

async function openChat() {
  await nav("Chats", false);
  await clickTarget(
    { selector: ".kh-session-open", text: "Shop launch plan", startsWith: true },
    900,
  );
  await page.waitForSelector(".chat-bubble-text", { timeout: 10_000 });
}

async function openTask() {
  await page.waitForSelector(".kh-task-row-open", { timeout: 10_000 });
  await clickTarget(
    { selector: ".kh-task-title", text: "Build the home page", startsWith: true },
    1100,
  );
  await page.waitForSelector(".kh-canvas", { timeout: 10_000 });
}

async function openDocs() {
  await nav("Documentation");
  await page.waitForSelector(".kh-docs", { timeout: 10_000 });
}

async function openSettings() {
  await clickTarget({ selector: 'button[aria-label="Settings"]' }, 900);
  await closePanel();
  await page.waitForSelector(".settings-card", { timeout: 10_000 });
  // The video focuses on chat text size; keep the interface card out of frame.
  await page.addStyleTag({
    content: ".settings-card.is-wide:first-of-type { display: none !important; }",
  });
  await page.evaluate(() => {
    document.querySelectorAll("*").forEach((element) => {
      if (element.scrollTop > 0) element.scrollTop = 0;
    });
  });
  await sleep(350);
  await wheelAt(640, 430, 170, 450);
}

async function openProjects() {
  await clickTarget({ selector: ".kh-workspace" }, 500);
  await clickTarget(
    { selector: "button, a, [role=menuitem]", text: "All projects", startsWith: true },
    1000,
  );
  await closePanel();
  await page.waitForSelector(".project-card2", { timeout: 10_000 });
}

async function openFiles() {
  await nav("Files");
  await page.waitForSelector(".kh-files-grid", { timeout: 10_000 });
}

async function openMemory() {
  await nav("Memory");
  await page.waitForSelector(".kh-memory-grid", { timeout: 10_000 });
}

async function openTeam() {
  await nav("Team");
  await page.waitForSelector(".kh-team", { timeout: 10_000 });
}

async function openSafety() {
  await nav("Safety");
  await page.waitForSelector(".kh-safety", { timeout: 10_000 });
}

async function openWorkflows() {
  await nav("Workflows");
  await page.waitForSelector(".kh-wf-grid, .kh-wf-empty", { timeout: 10_000 });
}

async function openSkills() {
  await nav("Skills");
  await page.waitForSelector(".sk-workspace, .sk-empty", { timeout: 10_000 });
}

async function openEditor() {
  await nav("Editor");
  await page.waitForSelector(".editor-tabs", { timeout: 10_000 });
}

async function openDiary() {
  await nav("Diary");
  await page.waitForSelector(".diary-kpis", { timeout: 10_000 });
}

async function openPackages() {
  await nav("Packages");
  await page.waitForSelector(".pkg-grid, .pkg-hero", { timeout: 10_000 });
}

async function openDoctor() {
  await nav("Doctor");
  await page.waitForSelector(".doctor-screen", { timeout: 10_000 });
}

const scenarios = [
  {
    id: "home",
    sceneMs: 5800,
    scenes: [
      {
        caption: {
          ru: "Главная: проект, задачи, ассеты и быстрый чат.",
          en: "Home: project, tasks, assets and quick chat.",
          uk: "Головна: проєкт, завдання, асети й швидкий чат.",
        },
        run: async () => {
          const box = await locate({ selector: ".kh-hero h1" });
          await moveCursor(box.x, box.y);
          await sleep(2400);
        },
      },
      {
        caption: {
          ru: "Карточка готовности показывает стек и зависимости.",
          en: "The readiness card shows the stack and dependencies.",
          uk: "Картка готовності показує стек і залежності.",
        },
        run: async () => {
          const box = await locate({ selector: ".kh-readiness-card" });
          await moveCursor(box.x, box.y);
          await sleep(2600);
        },
      },
      {
        caption: {
          ru: "Kova уже работает — зависимости нужны только проекту.",
          en: "Kova is ready to run — dependencies belong to the project.",
          uk: "Kova вже працює — залежності потрібні лише проєкту.",
        },
        run: async () => {
          await clickTarget({ selector: ".kh-readiness-card" }, 900);
          await page.waitForSelector(".kh-readiness-modal", { timeout: 10_000 });
          const box = await locate({ selector: ".kh-readiness-note" });
          await moveCursor(box.x, box.y);
          await sleep(2200);
        },
      },
      {
        caption: {
          ru: "Команды установки можно скопировать в терминал.",
          en: "Copy the setup commands into your terminal.",
          uk: "Команди встановлення можна скопіювати в термінал.",
        },
        run: async () => {
          await wheelAt(640, 470, 360, 800);
          const box = await locate({ selector: ".kh-readiness-command" });
          await moveCursor(box.x, box.y);
          await sleep(2200);
        },
      },
      {
        caption: {
          ru: "Дальше — создать задачу или спросить Kova.",
          en: "Next: create a task or ask Kova.",
          uk: "Далі — створити завдання або запитати Kova.",
        },
        run: async () => {
          await closeModal();
          const box = await locate({ selector: ".kh-composer" });
          await moveCursor(box.x, box.y - 40);
          await sleep(2200);
        },
      },
    ],
  },
  {
    id: "onboarding",
    sceneMs: 4700,
    scenes: [
      {
        caption: {
          ru: "Онбординг открывается из документации.",
          en: "Onboarding opens from the documentation.",
          uk: "Онбординг відкривається з документації.",
        },
        run: async () => {
          await openDocs();
          const box = await locate({
            selector: "button",
            text: "Start onboarding",
            startsWith: true,
          });
          await moveCursor(box.x, box.y);
          await sleep(1800);
        },
      },
      {
        caption: {
          ru: "Шесть шагов: проект, готовность, окружение и AI.",
          en: "Six steps: project, readiness, environment and AI.",
          uk: "Шість кроків: проєкт, готовність, оточення та AI.",
        },
        run: async () => {
          await clickTarget(
            { selector: "button", text: "Start onboarding", startsWith: true },
            900,
          );
          await page.waitForSelector(".onboarding-modal", { timeout: 10_000 });
          const box = await locate({ selector: ".onb-progress" });
          await moveCursor(box.x, box.y);
          await sleep(1700);
        },
      },
      {
        caption: {
          ru: "Один проект — одна папка и служебный .hub.",
          en: "One project is one folder with a .hub folder.",
          uk: "Один проєкт — одна папка й службова .hub.",
        },
        run: async () => {
          await clickTarget(
            { selector: ".onb-footer button", text: "Next", startsWith: true },
            700,
          );
          const box = await locate({ selector: ".onb-card" });
          await moveCursor(box.x, box.y);
          await sleep(1700);
        },
      },
      {
        caption: {
          ru: "Готовность: что уже есть и чего не хватает.",
          en: "Readiness: what is present and what is missing.",
          uk: "Готовність: що вже є і чого бракує.",
        },
        run: async () => {
          await clickTarget(
            { selector: ".onb-footer button", text: "Next", startsWith: true },
            700,
          );
          const box = await locate({ selector: ".onb-readiness-list" });
          await moveCursor(box.x, box.y);
          await sleep(2100);
        },
      },
      {
        caption: {
          ru: "Окружение: Blender, Roblox, Git и sandbox.",
          en: "Environment: Blender, Roblox, Git and sandbox.",
          uk: "Оточення: Blender, Roblox, Git і sandbox.",
        },
        run: async () => {
          await clickTarget(
            { selector: ".onb-footer button", text: "Next", startsWith: true },
            700,
          );
          const box = await locate({ selector: ".onb-checks" });
          await moveCursor(box.x, box.y);
          await sleep(1800);
        },
      },
      {
        caption: {
          ru: "AI: CLI или API, одного провайдера достаточно.",
          en: "AI: CLI or API; one provider is enough.",
          uk: "AI: CLI або API; одного провайдера достатньо.",
        },
        run: async () => {
          await clickTarget(
            { selector: ".onb-footer button", text: "Next", startsWith: true },
            700,
          );
          const box = await locate({ selector: ".onb-card" });
          await moveCursor(box.x, box.y);
          await sleep(1700);
        },
      },
      {
        caption: {
          ru: "Правила: Review, снапшот и память в .hub.",
          en: "Rules: Review, snapshot and memory in .hub.",
          uk: "Правила: Review, снапшот і пам'ять у .hub.",
        },
        run: async () => {
          await clickTarget(
            { selector: ".onb-footer button", text: "Next", startsWith: true },
            700,
          );
          const box = await locate({ selector: ".onb-rules" });
          await moveCursor(box.x, box.y);
          await sleep(2000);
          await page.evaluate(() => {
            document
              .querySelector(".onboarding-modal .icon-btn")
              ?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
          });
        },
      },
    ],
  },
  {
    id: "agents",
    sceneMs: 5300,
    scenes: [
      {
        caption: {
          ru: "Агенты: CLI и API-провайдеры.",
          en: "Agents: CLI and API providers.",
          uk: "Агенти: CLI- та API-провайдери.",
        },
        run: async () => {
          await nav("Agents");
          await page.waitForSelector(".kh-agent-card", { timeout: 10_000 });
          const box = await locate({ selector: "#kh-agent-opencode" });
          await moveCursor(box.x, box.y);
          await sleep(1700);
        },
      },
      {
        caption: {
          ru: "Модель и рассуждение выбираются в одном окне.",
          en: "Choose the model and reasoning in one dialog.",
          uk: "Модель і рівень міркування обираються в одному вікні.",
        },
        run: async () => {
          await clickTarget(
            { selector: "#kh-agent-opencode .kh-agent-model-trigger" },
            900,
          );
          await page.waitForSelector(".kh-agent-model-picker", { timeout: 10_000 });
          const box = await locate({ selector: ".kh-agent-model-picker" });
          await moveCursor(box.x, box.y - 120);
          await sleep(1600);
        },
      },
      {
        caption: {
          ru: "Поиск по каталогу моделей.",
          en: "Search the model catalog.",
          uk: "Пошук у каталозі моделей.",
        },
        run: async () => {
          await typeTarget(
            { selector: ".kh-agent-model-picker input[type=search]" },
            "gemini",
            120,
          );
          await sleep(1500);
        },
      },
      {
        caption: {
          ru: "Effort: Auto, low, medium, high, max.",
          en: "Effort: Auto, low, medium, high, max.",
          uk: "Effort: Auto, low, medium, high, max.",
        },
        run: async () => {
          const box = await locate({ selector: ".chat-effort-buttons" });
          await moveCursor(box.x, box.y);
          await sleep(1800);
        },
      },
      {
        caption: {
          ru: "Для CLI видны установка, вход и документация.",
          en: "CLI cards show install, sign-in and docs.",
          uk: "Для CLI видно встановлення, вхід і документацію.",
        },
        run: async () => {
          await closeModal();
          await wheelAt(640, 520, 620, 800);
          const box = await locate({ selector: "#kh-agent-gemini" });
          await moveCursor(box.x, box.y);
          await sleep(1900);
        },
      },
      {
        caption: {
          ru: "Здесь путь, версия, аргументы и проверка.",
          en: "Here: path, version, arguments and check.",
          uk: "Тут: шлях, версія, аргументи й перевірка.",
        },
        run: async () => {
          await clickTarget(
            { selector: "#kh-agent-gemini button", text: "Configure", startsWith: true },
            800,
          );
          const box = await locate({ selector: "#kh-agent-gemini .kh-agent-advanced" });
          await moveCursor(box.x, box.y);
          await sleep(2000);
        },
      },
    ],
  },
  {
    id: "chat",
    sceneMs: 5300,
    scenes: [
      {
        caption: {
          ru: "Чаты хранят историю и контекст проекта.",
          en: "Chats keep history and project context.",
          uk: "Чати зберігають історію та контекст проєкту.",
        },
        run: async () => {
          await openChat();
          const box = await locate({ selector: ".chat-bubble-text" });
          await moveCursor(box.x, box.y);
          await sleep(1800);
        },
      },
      {
        caption: {
          ru: "Чат только читает: запись файлов, команды и сеть заблокированы.",
          en: "Chat is read-only: file writes, commands and network are blocked.",
          uk: "Чат лише читає: запис файлів, команди й мережа заблоковані.",
        },
        run: async () => {
          await clickTarget({ selector: ".chat-safety-badge" }, 900);
          await page.waitForSelector(".chat-access-panel", { timeout: 10_000 });
          const box = await locate({ selector: ".chat-access-panel" });
          await moveCursor(box.x, box.y - 60);
          await sleep(1700);
          await typeTarget(
            { selector: ".chat-access-panel textarea" },
            "C:/work/shared",
            110,
          );
          await sleep(1200);
          await clickTarget({ selector: ".chat-access-head button" }, 500);
        },
      },
      {
        caption: {
          ru: "В ответе — внутренние ссылки на разделы.",
          en: "Answers can contain internal links.",
          uk: "У відповіді — внутрішні посилання на розділи.",
        },
        run: async () => {
          const box = await locate({
            selector: ".chat-bubble-text a[data-kova-link]",
            index: 0,
          });
          await moveCursor(box.x, box.y);
          await sleep(1900);
        },
      },
      {
        caption: {
          ru: "Ссылка открывает готовность проекта.",
          en: "The link opens project readiness.",
          uk: "Посилання відкриває готовність проєкту.",
        },
        run: async () => {
          await clickTarget(
            { selector: ".chat-bubble-text a[data-kova-link]", index: 0 },
            1000,
          );
          await page.waitForSelector(".kh-doc-card.is-focused", { timeout: 10_000 });
          const box = await locate({ selector: ".kh-doc-card.is-focused" });
          await moveCursor(box.x, box.y);
          await sleep(1900);
        },
      },
      {
        caption: {
          ru: "Вернёмся в чат и проверим ссылку на экран.",
          en: "Return to chat and try a screen link.",
          uk: "Повернемося в чат і перевіримо посилання на екран.",
        },
        run: async () => {
          await openChat();
          const box = await locate({
            selector: ".chat-bubble-text a[data-kova-link]",
            index: 1,
          });
          await moveCursor(box.x, box.y);
          await sleep(1600);
        },
      },
      {
        caption: {
          ru: "Ссылки работают и на экраны приложения.",
          en: "Links also open app screens.",
          uk: "Посилання також відкривають екрани застосунку.",
        },
        run: async () => {
          await clickTarget(
            { selector: ".chat-bubble-text a[data-kova-link]", index: 1 },
            1000,
          );
          await page.waitForSelector(".kh-agent-card", { timeout: 10_000 });
          const box = await locate({ selector: ".kh-agents-head" });
          await moveCursor(box.x, box.y);
          await sleep(1700);
        },
      },
      {
        caption: {
          ru: "Модель, лимиты и контекст — под рукой.",
          en: "Model, limits and context are close at hand.",
          uk: "Модель, ліміти й контекст — під рукою.",
        },
        run: async () => {
          await openChat();
          await clickTarget({ selector: ".chat-limits-badge" }, 900);
          await page.waitForSelector(".kh-modal", { timeout: 10_000 });
          const box = await locate({ selector: ".kh-modal" });
          await moveCursor(box.x, box.y - 80);
          await sleep(1900);
          await closeModal();
        },
      },
    ],
  },
  {
    id: "tasks",
    sceneMs: 5300,
    scenes: [
      {
        caption: {
          ru: "Задачи: статус, модуль, критерии и зависимости.",
          en: "Tasks: status, module, criteria and dependencies.",
          uk: "Завдання: статус, модуль, критерії та залежності.",
        },
        run: async () => {
          await nav("Tasks");
          const box = await locate({ selector: ".kh-task-row-open" });
          await moveCursor(box.x, box.y);
          await sleep(1900);
        },
      },
      {
        caption: {
          ru: "Откроем задачу в Task Canvas.",
          en: "Open the task in Task Canvas.",
          uk: "Відкриємо завдання в Task Canvas.",
        },
        run: async () => {
          await openTask();
          const box = await locate({ selector: ".kh-canvas-head" });
          await moveCursor(box.x, box.y);
          await sleep(1800);
        },
      },
      {
        caption: {
          ru: "Бриф, критерии и текущий статус.",
          en: "Brief, criteria and current status.",
          uk: "Бриф, критерії та поточний статус.",
        },
        run: async () => {
          const box = await locate({ selector: ".kh-canvas-criteria, .kh-canvas" });
          await moveCursor(box.x, box.y);
          await sleep(1900);
        },
      },
      {
        caption: {
          ru: "Проверки, Review и снапшот — на одном экране.",
          en: "Checks, Review and snapshot on one screen.",
          uk: "Перевірки, Review і снапшот на одному екрані.",
        },
        run: async () => {
          await wheelAt(640, 520, 420, 900);
          const box = await locate({ selector: ".kh-canvas" });
          await moveCursor(box.x, box.y);
          await sleep(1800);
        },
      },
      {
        caption: {
          ru: "Перед запуском выбери модель, лимит и изоляцию.",
          en: "Before running, choose model, limit and isolation.",
          uk: "Перед запуском обери модель, ліміт та ізоляцію.",
        },
        run: async () => {
          await wheelAt(640, 520, 520, 900);
          const box = await locate({ selector: ".kh-canvas" });
          await moveCursor(box.x, box.y);
          await sleep(2000);
        },
      },
      {
        caption: {
          ru: "Результат появится в Review.",
          en: "The result will appear in Review.",
          uk: "Результат з'явиться в Review.",
        },
        run: async () => {
          await nav("Tasks");
          const box = await locate({ selector: ".kh-task-row-open" });
          await moveCursor(box.x, box.y);
          await sleep(1800);
        },
      },
    ],
  },
  {
    id: "assets",
    sceneMs: 7000,
    scenes: [
      {
        caption: {
          ru: "Ассеты: модели, текстуры, звук и версии.",
          en: "Assets: models, textures, audio and versions.",
          uk: "Асети: моделі, текстури, звук і версії.",
        },
        run: async () => {
          await nav("Assets");
          const box = await locate({ selector: ".kh-asset-card" });
          await moveCursor(box.x, box.y);
          await sleep(1900);
        },
      },
      {
        caption: {
          ru: "Откроем паспорт ассета.",
          en: "Open the asset passport.",
          uk: "Відкриємо паспорт асета.",
        },
        run: async () => {
          await clickTarget({ selector: ".kh-asset-card" }, 1000);
          await page.waitForSelector(".kh-modal", { timeout: 10_000 });
          const box = await locate({ selector: ".kh-modal" });
          await moveCursor(box.x, box.y - 100);
          await sleep(1900);
        },
      },
      {
        caption: {
          ru: "Здесь файл, версия, лицензия и проверки.",
          en: "Here: file, version, license and checks.",
          uk: "Тут: файл, версія, ліцензія та перевірки.",
        },
        run: async () => {
          await wheelAt(640, 500, 320, 800);
          const box = await locate({ selector: ".kh-modal" });
          await moveCursor(box.x, box.y);
          await sleep(1900);
          await closeModal();
        },
      },
      {
        caption: {
          ru: "Ассет можно связать с задачей.",
          en: "Link the asset to a task.",
          uk: "Асет можна пов'язати із завданням.",
        },
        run: async () => {
          const box = await locate({ selector: ".kh-assets-head" });
          await moveCursor(box.x, box.y);
          await sleep(1800);
        },
      },
    ],
  },
  {
    id: "snapshots",
    sceneMs: 5700,
    scenes: [
      {
        caption: {
          ru: "Снапшоты: точки отката проекта.",
          en: "Snapshots: project rollback points.",
          uk: "Снапшоти: точки відкату проєкту.",
        },
        run: async () => {
          await nav("Snapshots");
          const box = await locate({ selector: ".kh-snapshot-main" });
          await moveCursor(box.x, box.y);
          await sleep(1900);
        },
      },
      {
        caption: {
          ru: "Новый снапшот: причина и область.",
          en: "New snapshot: reason and scope.",
          uk: "Новий снапшот: причина й область.",
        },
        run: async () => {
          await clickTarget(
            { selector: ".kh-snapshots-head button", text: "Create snapshot", startsWith: true },
            800,
          );
          await page.waitForSelector(".kh-modal textarea", { timeout: 10_000 });
          const box = await locate({ selector: ".kh-modal textarea" });
          await moveCursor(box.x, box.y);
          await sleep(1700);
        },
      },
      {
        caption: {
          ru: "Пиши причину — так проще найти откат.",
          en: "Write a reason so the rollback is easy to find.",
          uk: "Пиши причину — так простіше знайти відкат.",
        },
        run: async () => {
          await typeTarget(
            { selector: ".kh-modal textarea" },
            "Before payment integration",
            105,
          );
          await sleep(1500);
        },
      },
      {
        caption: {
          ru: "Снапшот хранит файлы проекта.",
          en: "A snapshot stores the project files.",
          uk: "Снапшот зберігає файли проєкту.",
        },
        run: async () => {
          await closeModal();
          await clickTarget({ selector: ".kh-snapshot-main" }, 900);
          const box = await locate({ selector: ".kh-snapshot-body" });
          await moveCursor(box.x, box.y);
          await sleep(1900);
        },
      },
      {
        caption: {
          ru: "Review наполнится после запуска агента.",
          en: "Review fills up after an agent run.",
          uk: "Review наповниться після запуску агента.",
        },
        run: async () => {
          await nav("Review");
          const box = await locate({ selector: ".kh-review-head" });
          await moveCursor(box.x, box.y);
          await sleep(2000);
        },
      },
    ],
  },
  {
    id: "night",
    sceneMs: 5700,
    scenes: [
      {
        caption: {
          ru: "Ночная смена: очередь задач на ночь.",
          en: "Night Shift: an overnight task queue.",
          uk: "Нічна зміна: черга завдань на ніч.",
        },
        run: async () => {
          await nav("Night Shift");
          const box = await locate({ selector: ".night-layout" });
          await moveCursor(box.x, box.y);
          await sleep(1900);
        },
      },
      {
        caption: {
          ru: "Выбери задачи — зависимости добавятся в граф.",
          en: "Select tasks; dependencies appear in the graph.",
          uk: "Обери завдання — залежності додадуться в граф.",
        },
        run: async () => {
          for (const title of [
            "Build the home page",
            "Connect payments",
            "Check mobile layout",
          ]) {
            await clickTarget(
              { selector: ".night-task", text: title, startsWith: true },
              450,
            );
          }
          await sleep(900);
        },
      },
      {
        caption: {
          ru: "Задачи с зависимостями выполняются по порядку.",
          en: "Tasks with dependencies run in order.",
          uk: "Завдання із залежностями виконуються по черзі.",
        },
        run: async () => {
          await wheelAt(640, 540, 360, 900);
          const box = await locate({ selector: ".night-dag" });
          await moveCursor(box.x, box.y);
          await sleep(2000);
        },
      },
      {
        caption: {
          ru: "Настрой время старта, провайдера и лимит.",
          en: "Set start time, provider and task limit.",
          uk: "Налаштуй час старту, провайдера й ліміт.",
        },
        run: async () => {
          await wheelAt(640, 350, -420, 900);
          const box = await locate({ selector: ".night-form" });
          await moveCursor(box.x, box.y);
          await sleep(2000);
        },
      },
      {
        caption: {
          ru: "Утром проверь отчёт и Review.",
          en: "In the morning, check the report and Review.",
          uk: "Уранці перевір звіт і Review.",
        },
        run: async () => {
          const box = await locate({ selector: ".night-screen button", text: "Run now", startsWith: true });
          await moveCursor(box.x, box.y);
          await sleep(1900);
        },
      },
    ],
  },
  {
    id: "docs",
    sceneMs: 5700,
    scenes: [
      {
        caption: {
          ru: "Документация: разделы по экранам и инструментам.",
          en: "Docs: sections for screens and tools.",
          uk: "Документація: розділи про екрани та інструменти.",
        },
        run: async () => {
          await openDocs();
          const box = await locate({ selector: ".kh-docs-hero" });
          await moveCursor(box.x, box.y);
          await sleep(1800);
        },
      },
      {
        caption: {
          ru: "Поиск по разделам и действиям.",
          en: "Search sections and actions.",
          uk: "Пошук за розділами й діями.",
        },
        run: async () => {
          await typeTarget(
            { selector: ".kh-docs-search input" },
            "readiness",
            110,
          );
          await sleep(1500);
        },
      },
      {
        caption: {
          ru: "Откроем готовность проекта.",
          en: "Open project readiness.",
          uk: "Відкриємо готовність проєкту.",
        },
        run: async () => {
          await clickTarget({ selector: "#doc-readiness" }, 1000);
          const box = await locate({ selector: "#doc-readiness" });
          await moveCursor(box.x, box.y);
          await sleep(1800);
        },
      },
      {
        caption: {
          ru: "В карточке — пошаговая инструкция.",
          en: "Each card contains step-by-step instructions.",
          uk: "У картці — покрокова інструкція.",
        },
        run: async () => {
          await wheelAt(640, 500, 300, 800);
          const box = await locate({ selector: "#doc-readiness li" });
          await moveCursor(box.x, box.y);
          await sleep(1900);
        },
      },
      {
        caption: {
          ru: "Видео и подписи можно переключать.",
          en: "Switch video captions when needed.",
          uk: "Відео й субтитри можна перемикати.",
        },
        run: async () => {
          await typeTarget({ selector: ".kh-docs-search input" }, "", 10);
          await clickTarget(
            { selector: ".kh-docs-groups button", text: "Tools", startsWith: true },
            700,
          );
          const box = await locate({ selector: ".kh-doc-card" });
          await moveCursor(box.x, box.y);
          await sleep(2000);
        },
      },
    ],
  },
  {
    id: "settings",
    sceneMs: 5700,
    scenes: [
      {
        caption: {
          ru: "Настройки: интерфейс, чат и поведение.",
          en: "Settings: interface, chat and behavior.",
          uk: "Налаштування: інтерфейс, чат і поведінка.",
        },
        run: async () => {
          await openSettings();
          const box = await locate({ selector: ".settings-card.is-wide", index: 1 });
          await moveCursor(box.x, box.y);
          await sleep(1800);
        },
      },
      {
        caption: {
          ru: "Размер текста меняется сразу.",
          en: "Text size changes immediately.",
          uk: "Розмір тексту змінюється одразу.",
        },
        run: async () => {
          const selects = await page.$$(".settings-card.is-wide select");
          const select = selects[1] ?? null;
          if (select) {
            settingsFontBefore = await select.evaluate((element) => element.value);
            await select.select("18");
          }
          await sleep(1400);
          const box = await locate({ selector: ".settings-card.is-wide", index: 1 });
          await moveCursor(box.x, box.y);
          await sleep(1600);
        },
      },
      {
        caption: {
          ru: "Вернём привычный размер.",
          en: "Restore the usual size.",
          uk: "Повернемо звичний розмір.",
        },
        run: async () => {
          const selects = await page.$$(".settings-card.is-wide select");
          const select = selects[1] ?? null;
          if (select) await select.select(settingsFontBefore);
          await sleep(1200);
          const box = await locate({ selector: ".settings-card.is-wide", index: 1 });
          await moveCursor(box.x, box.y);
          await sleep(1400);
        },
      },
      {
        caption: {
          ru: "Doctor проверяет окружение и безопасность.",
          en: "Doctor checks the environment and safety.",
          uk: "Doctor перевіряє оточення й безпеку.",
        },
        run: async () => {
          await openDoctor();
          const box = await locate({ selector: ".doctor-screen" });
          await moveCursor(box.x, box.y);
          await sleep(1900);
        },
      },
      {
        caption: {
          ru: "Жёлтое — рекомендация, красное — проблема.",
          en: "Yellow is a recommendation, red is a problem.",
          uk: "Жовте — рекомендація, червоне — проблема.",
        },
        run: async () => {
          await wheelAt(640, 520, 420, 900);
          const box = await locate({ selector: ".doctor-screen" });
          await moveCursor(box.x, box.y);
          await sleep(2000);
        },
      },
    ],
  },
  {
    id: "projects",
    sceneMs: 5600,
    scenes: [
      {
        caption: {
          ru: "Проекты: все проекты Kova в одном месте.",
          en: "Projects: all Kova projects in one place.",
          uk: "Проєкти: усі проєкти Kova в одному місці.",
        },
        run: async () => {
          await openProjects();
          const box = await locate({ selector: ".project-card2" });
          await moveCursor(box.x, box.y);
          await sleep(2100);
        },
      },
      {
        caption: {
          ru: "Карточка показывает движок, задачи, ассеты и состояние папки.",
          en: "Each card shows the engine, tasks, assets and folder state.",
          uk: "Картка показує рушій, завдання, асети й стан папки.",
        },
        run: async () => {
          const cards = await page.$$(".project-card2");
          for (const card of cards.slice(1, 4)) {
            const box = await card.boundingBox();
            if (box) {
              await moveCursor(box.x + box.width / 2, box.y + box.height / 2);
              await sleep(650);
            }
          }
          await sleep(700);
        },
      },
      {
        caption: {
          ru: "Меню проекта: переименовать, обложка, экспорт, копия и удаление.",
          en: "Project menu: rename, cover, export, duplicate and delete.",
          uk: "Меню проєкту: перейменувати, обкладинка, експорт, копія й видалення.",
        },
        run: async () => {
          await clickTarget({ selector: ".project-card2 .project-menu-wrap .icon-btn" }, 400);
          const box = await locate({ selector: ".project-menu" });
          await moveCursor(box.x, box.y);
          await sleep(1900);
        },
      },
      {
        caption: {
          ru: "Обложку можно потянуть и выбрать лучший кадр.",
          en: "Drag the cover to choose the best crop.",
          uk: "Обкладинку можна потягнути й вибрати найкращий кадр.",
        },
        run: async () => {
          await clickTarget(
            { selector: ".project-menu button", text: "Cover", startsWith: true },
            900,
          );
          await page.waitForSelector(".cover-editor-stage", { timeout: 10_000 });
          const box = await locate({ selector: ".cover-editor-stage" });
          await sleep(400);
          await page.mouse.move(box.x, box.y);
          await page.mouse.down();
          await page.mouse.move(box.x - 36, box.y - 24, { steps: 7 });
          await page.mouse.up();
          await sleep(1700);
        },
      },
      {
        caption: {
          ru: "Положение сохраняется и применяется на карточке.",
          en: "The position is saved and applied to the card.",
          uk: "Позиція зберігається й застосовується на картці.",
        },
        run: async () => {
          await clickTarget(
            { selector: ".cover-dialog button", text: "Save position", startsWith: true },
            1100,
          );
          const box = await locate({ selector: ".project-card2" });
          await moveCursor(box.x, box.y);
          await sleep(1900);
        },
      },
    ],
  },
  {
    id: "review",
    sceneMs: 7000,
    scenes: [
      {
        caption: {
          ru: "Review собирает результаты агентов на приёмку.",
          en: "Review collects agent results for acceptance.",
          uk: "Review збирає результати агентів на приймання.",
        },
        run: async () => {
          await nav("Review");
          const box = await locate({ selector: ".kh-review-head" });
          await moveCursor(box.x, box.y);
          await sleep(1800);
        },
      },
      {
        caption: {
          ru: "Очередь и архив разделяют новые и принятые результаты.",
          en: "Queue and archive separate new and accepted results.",
          uk: "Черга й архів розділяють нові та прийняті результати.",
        },
        run: async () => {
          await clickTarget(
            { selector: ".kh-review-tabs button", text: "Archive", startsWith: true },
            700,
          );
          const box = await locate({ selector: ".kh-assets-empty" });
          await moveCursor(box.x, box.y);
          await sleep(1800);
        },
      },
      {
        caption: {
          ru: "Новые результаты появятся после запуска задачи.",
          en: "New results appear after a task run.",
          uk: "Нові результати з’являться після запуску завдання.",
        },
        run: async () => {
          await clickTarget(
            { selector: ".kh-review-tabs button", text: "Queue", startsWith: true },
            700,
          );
          const box = await locate({ selector: ".kh-assets-empty" });
          await moveCursor(box.x, box.y);
          await sleep(1800);
        },
      },
      {
        caption: {
          ru: "Здесь проверяют quality gates, комментарии и пины.",
          en: "Quality gates, comments and pins are checked here.",
          uk: "Тут перевіряють quality gates, коментарі й піни.",
        },
        run: async () => {
          await sleep(1700);
        },
      },
    ],
  },
  {
    id: "files",
    sceneMs: 7000,
    scenes: [
      {
        caption: {
          ru: "Файлы: код, документы и изображения проекта.",
          en: "Files: project code, documents and images.",
          uk: "Файли: код, документи й зображення проєкту.",
        },
        run: async () => {
          await openFiles();
          const box = await locate({ selector: ".kh-files-grid" });
          await moveCursor(box.x, box.y);
          await sleep(1800);
        },
      },
      {
        caption: {
          ru: "Нажми файл, чтобы открыть его справа.",
          en: "Click a file to open it on the right.",
          uk: "Натисни файл, щоб відкрити його праворуч.",
        },
        run: async () => {
          await clickTarget(
            { selector: ".kh-file-row", text: "README.md", startsWith: true },
            1000,
          );
          const box = await locate({ selector: ".kh-file-viewer" });
          await moveCursor(box.x, box.y);
          await sleep(1800);
        },
      },
      {
        caption: {
          ru: "Markdown показывается как документ, код — с подсветкой.",
          en: "Markdown is rendered as a document, code is highlighted.",
          uk: "Markdown показується як документ, код — із підсвіткою.",
        },
        run: async () => {
          await clickTarget(
            { selector: ".kh-file-row", text: "docs", startsWith: true },
            600,
          );
          await clickTarget(
            { selector: ".kh-file-row", text: "SETUP.md", startsWith: true },
            900,
          );
          const box = await locate({ selector: ".kh-file-viewer" });
          await moveCursor(box.x, box.y);
          await sleep(1900);
        },
      },
      {
        caption: {
          ru: "Поиск находит файлы по пути.",
          en: "Search finds files by path.",
          uk: "Пошук знаходить файли за шляхом.",
        },
        run: async () => {
          await typeTarget({ selector: ".kh-files-search input" }, "SETUP", 100);
          await sleep(1700);
        },
      },
    ],
  },
  {
    id: "memory",
    sceneMs: 7000,
    scenes: [
      {
        caption: {
          ru: "Память проекта: бриф, направления и индекс файлов.",
          en: "Project memory: brief, directions and file index.",
          uk: "Пам’ять проєкту: бриф, напрями й індекс файлів.",
        },
        run: async () => {
          await openMemory();
          const box = await locate({ selector: ".kh-memory-grid" });
          await moveCursor(box.x, box.y);
          await sleep(1800);
        },
      },
      {
        caption: {
          ru: "Project Brief добавляется в контекст новых запусков.",
          en: "The Project Brief is added to new run context.",
          uk: "Project Brief додається в контекст нових запусків.",
        },
        run: async () => {
          const box = await locate({ selector: ".kh-memory-brief" });
          await moveCursor(box.x, box.y);
          await sleep(1900);
        },
      },
      {
        caption: {
          ru: "Направления группируют задачи, агентов и файлы.",
          en: "Directions group tasks, agents and files.",
          uk: "Напрями групують завдання, агентів і файли.",
        },
        run: async () => {
          const box = await locate({ selector: ".kh-memory-side" });
          await moveCursor(box.x, box.y);
          await sleep(1900);
        },
      },
      {
        caption: {
          ru: "Индекс показывает, какие файлы видит агент.",
          en: "The index shows which files the agent can see.",
          uk: "Індекс показує, які файли бачить агент.",
        },
        run: async () => {
          await wheelAt(700, 500, 280, 800);
          const box = await locate({ selector: ".kh-memory-card" });
          await moveCursor(box.x, box.y);
          await sleep(1900);
        },
      },
    ],
  },
  {
    id: "team",
    sceneMs: 7000,
    scenes: [
      {
        caption: {
          ru: "Команда: общая папка или Git для срезов проекта.",
          en: "Team: a shared folder or Git for project bundles.",
          uk: "Команда: спільна папка або Git для зрізів проєкту.",
        },
        run: async () => {
          await openTeam();
          const box = await locate({ selector: ".kh-team-connect" });
          await moveCursor(box.x, box.y);
          await sleep(1900);
        },
      },
      {
        caption: {
          ru: "Git-ветка хранит срезы отдельно от основной истории.",
          en: "A Git branch keeps bundles away from the main history.",
          uk: "Git-гілка зберігає зрізи окремо від основної історії.",
        },
        run: async () => {
          await clickTarget(
            { selector: ".kh-team-kind button", text: "Git", startsWith: true },
            700,
          );
          const box = await locate({ selector: ".kh-team-form-grid" });
          await moveCursor(box.x, box.y);
          await sleep(1800);
        },
      },
      {
        caption: {
          ru: "Общая папка работает через OneDrive, Dropbox или NAS.",
          en: "A shared folder works through OneDrive, Dropbox or NAS.",
          uk: "Спільна папка працює через OneDrive, Dropbox або NAS.",
        },
        run: async () => {
          await clickTarget(
            { selector: ".kh-team-kind button", text: "Shared folder", startsWith: true },
            700,
          );
          const box = await locate({ selector: ".kh-team-form-grid" });
          await moveCursor(box.x, box.y);
          await sleep(1800);
        },
      },
      {
        caption: {
          ru: "Подключение требует имя, участника и папку или URL.",
          en: "Connecting needs a name, member and folder or URL.",
          uk: "Підключення потребує назви, учасника й папки або URL.",
        },
        run: async () => {
          const box = await locate({ selector: ".kh-team-connect button[type=submit]" });
          await moveCursor(box.x, box.y);
          await sleep(1900);
        },
      },
    ],
  },
  {
    id: "safety",
    sceneMs: 7000,
    scenes: [
      {
        caption: {
          ru: "Защита: изоляция запусков, сеть и резервные копии.",
          en: "Safety: run isolation, network and backups.",
          uk: "Захист: ізоляція запусків, мережа й резервні копії.",
        },
        run: async () => {
          await openSafety();
          const box = await locate({ selector: ".kh-safety-head" });
          await moveCursor(box.x, box.y);
          await sleep(1800);
        },
      },
      {
        caption: {
          ru: "Direct, worktree и sandbox решают, где агент меняет файлы.",
          en: "Direct, worktree and sandbox decide where the agent writes.",
          uk: "Direct, worktree і sandbox вирішують, де агент змінює файли.",
        },
        run: async () => {
          const box = await locate({ selector: ".kh-safety-modes" });
          await moveCursor(box.x, box.y);
          await sleep(1900);
        },
      },
      {
        caption: {
          ru: "Sandbox работает на копии, изменения применяются после Review.",
          en: "Sandbox works on a copy; changes apply after Review.",
          uk: "Sandbox працює на копії; зміни застосовуються після Review.",
        },
        run: async () => {
          await clickTarget(
            { selector: ".kh-safety-mode", text: "Sandbox", startsWith: true },
            800,
          );
          const box = await locate({ selector: ".kh-safety-modes" });
          await moveCursor(box.x, box.y);
          await sleep(1700);
        },
      },
      {
        caption: {
          ru: "Локальный режим и egress guard ограничивают сеть.",
          en: "Local-only mode and egress guard limit network access.",
          uk: "Локальний режим і egress guard обмежують мережу.",
        },
        run: async () => {
          const box = await locate({ selector: ".kh-safety-toggle" });
          await moveCursor(box.x, box.y);
          await sleep(1900);
        },
      },
      {
        caption: {
          ru: "Снапшоты и .kovaproj — точки возврата.",
          en: "Snapshots and .kovaproj are the rollback points.",
          uk: "Снапшоти й .kovaproj — точки повернення.",
        },
        run: async () => {
          await wheelAt(700, 560, 300, 800);
          const box = await locate({ selector: ".kh-safety-card.is-wide" });
          await moveCursor(box.x, box.y);
          await sleep(1900);
        },
      },
    ],
  },
  {
    id: "workflows",
    sceneMs: 7000,
    scenes: [
      {
        caption: {
          ru: "Workflows — повторяемые рецепты задач.",
          en: "Workflows are repeatable task recipes.",
          uk: "Workflows — повторювані рецепти завдань.",
        },
        run: async () => {
          await openWorkflows();
          const box = await locate({ selector: ".kh-wf-grid" });
          await moveCursor(box.x, box.y);
          await sleep(1900);
        },
      },
      {
        caption: {
          ru: "У каждого рецепта есть шаги, критерии и проверки.",
          en: "Each recipe has steps, criteria and checks.",
          uk: "Кожен рецепт має кроки, критерії й перевірки.",
        },
        run: async () => {
          const box = await locate({ selector: ".kh-wf-card" });
          await moveCursor(box.x, box.y);
          await sleep(1900);
        },
      },
      {
        caption: {
          ru: "Встроенные workflows покрывают персонажа, оружие, код и релиз.",
          en: "Built-in workflows cover characters, weapons, code and release.",
          uk: "Вбудовані workflows покривають персонажа, зброю, код і реліз.",
        },
        run: async () => {
          await clickTarget(
            { selector: ".kh-wf-tabs button", text: "Built-in", startsWith: true },
            700,
          );
          const box = await locate({ selector: ".kh-wf-grid" });
          await moveCursor(box.x, box.y);
          await sleep(1900);
        },
      },
      {
        caption: {
          ru: "Запуск workflow создаёт задачу, а не меняет проект сразу.",
          en: "Running a workflow creates a task, not an immediate project change.",
          uk: "Запуск workflow створює завдання, а не змінює проєкт одразу.",
        },
        run: async () => {
          await clickTarget(
            { selector: ".kh-wf-tabs button", text: "All", startsWith: true },
            700,
          );
          const box = await locate({ selector: ".kh-wf-actions" });
          await moveCursor(box.x, box.y);
          await sleep(1900);
        },
      },
    ],
  },
  {
    id: "skills",
    sceneMs: 7000,
    scenes: [
      {
        caption: {
          ru: "Скиллы — инструкции для AI по Blender, коду и движкам.",
          en: "Skills are AI instructions for Blender, code and engines.",
          uk: "Скіли — інструкції для AI з Blender, коду й рушіїв.",
        },
        run: async () => {
          await openSkills();
          const box = await locate({ selector: ".sk-head" });
          await moveCursor(box.x, box.y);
          await sleep(1800);
        },
      },
      {
        caption: {
          ru: "Категории помогают быстро найти нужный скилл.",
          en: "Categories help find the right skill quickly.",
          uk: "Категорії допомагають швидко знайти потрібний скіл.",
        },
        run: async () => {
          await clickTarget(
            { selector: ".sk-category", text: "All", startsWith: true },
            800,
          );
          const box = await locate({ selector: ".sk-workspace" });
          await moveCursor(box.x, box.y);
          await sleep(1800);
        },
      },
      {
        caption: {
          ru: "Открой карточку, чтобы прочитать полную инструкцию.",
          en: "Open a card to read the full instruction.",
          uk: "Відкрий картку, щоб прочитати повну інструкцію.",
        },
        run: async () => {
          await clickTarget({ selector: ".sk-row" }, 1000);
          const box = await locate({ selector: ".sk-detail" });
          await moveCursor(box.x, box.y);
          await sleep(1900);
        },
      },
      {
        caption: {
          ru: "В задаче выбираются только нужные скиллы — остальные не тратят контекст.",
          en: "Only the needed skills are selected in a task — the rest save context.",
          uk: "У завданні вибираються лише потрібні скіли — інші не витрачають контекст.",
        },
        run: async () => {
          await sleep(1900);
        },
      },
    ],
  },
  {
    id: "editor",
    sceneMs: 7000,
    scenes: [
      {
        caption: {
          ru: "Редактор: расширения и готовые наборы для движков.",
          en: "Editor: extensions and ready-made engine packs.",
          uk: "Редактор: розширення й готові набори для рушіїв.",
        },
        run: async () => {
          await openEditor();
          const box = await locate({ selector: ".editor-tabs" });
          await moveCursor(box.x, box.y);
          await sleep(1800);
        },
      },
      {
        caption: {
          ru: "Расширения добавляют язык, линтеры и интеграции.",
          en: "Extensions add languages, linters and integrations.",
          uk: "Розширення додають мову, лінтери й інтеграції.",
        },
        run: async () => {
          const box = await locate({ selector: ".ext-grid" });
          await moveCursor(box.x, box.y);
          await sleep(1900);
        },
      },
      {
        caption: {
          ru: "Наборы ставят сразу комплект под движок.",
          en: "Packs install a complete set for an engine.",
          uk: "Набори встановлюють одразу комплект під рушій.",
        },
        run: async () => {
          await clickTarget(
            { selector: ".editor-tab", text: "Packs", startsWith: true },
            800,
          );
          const box = await locate({ selector: ".pack-grid" });
          await moveCursor(box.x, box.y);
          await sleep(1900);
        },
      },
      {
        caption: {
          ru: "Всё устанавливается из интерфейса Kova.",
          en: "Everything installs from the Kova UI.",
          uk: "Усе встановлюється з інтерфейсу Kova.",
        },
        run: async () => {
          await sleep(1800);
        },
      },
    ],
  },
  {
    id: "doctor",
    sceneMs: 7000,
    scenes: [
      {
        caption: {
          ru: "Doctor проверяет окружение и безопасность.",
          en: "Doctor checks the environment and safety.",
          uk: "Doctor перевіряє оточення й безпеку.",
        },
        run: async () => {
          await openDoctor();
          const box = await locate({ selector: ".doctor-summary" });
          await moveCursor(box.x, box.y);
          await sleep(1900);
        },
      },
      {
        caption: {
          ru: "Зелёное — норма, жёлтое — рекомендация, красное — проблема.",
          en: "Green is normal, yellow is a recommendation, red is a problem.",
          uk: "Зелене — норма, жовте — рекомендація, червоне — проблема.",
        },
        run: async () => {
          const box = await locate({ selector: ".doctor-grid" });
          await moveCursor(box.x, box.y);
          await sleep(1900);
        },
      },
      {
        caption: {
          ru: "Проверяются проект, Git, Blender, Roblox, редактор, порты и диск.",
          en: "Project, Git, Blender, Roblox, editor, ports and disk are checked.",
          uk: "Перевіряються проєкт, Git, Blender, Roblox, редактор, порти й диск.",
        },
        run: async () => {
          await wheelAt(700, 540, 360, 800);
          const box = await locate({ selector: ".doctor-grid" });
          await moveCursor(box.x, box.y);
          await sleep(1900);
        },
      },
      {
        caption: {
          ru: "Warning — не всегда ошибка; смотри пояснение.",
          en: "A warning is not always an error — read the explanation.",
          uk: "Warning — не завжди помилка; дивись пояснення.",
        },
        run: async () => {
          const box = await locate({ selector: ".doctor-card.is-warn" });
          await moveCursor(box.x, box.y);
          await sleep(1900);
        },
      },
    ],
  },
  {
    id: "diary",
    sceneMs: 7000,
    scenes: [
      {
        caption: {
          ru: "Дневник показывает активность проекта по дням.",
          en: "Diary shows project activity by day.",
          uk: "Щоденник показує активність проєкту за днями.",
        },
        run: async () => {
          await openDiary();
          const box = await locate({ selector: ".diary-kpis" });
          await moveCursor(box.x, box.y);
          await sleep(1800);
        },
      },
      {
        caption: {
          ru: "События, задачи, ассеты, Review и снапшоты.",
          en: "Events, tasks, assets, Review and snapshots.",
          uk: "Події, завдання, асети, Review і снапшоти.",
        },
        run: async () => {
          await wheelAt(700, 540, 220, 800);
          const box = await locate({ selector: ".diary-chart" });
          await moveCursor(box.x, box.y);
          await sleep(1900);
        },
      },
      {
        caption: {
          ru: "Диапазон меняется на 7, 14 или 30 дней.",
          en: "The range switches between 7, 14 and 30 days.",
          uk: "Діапазон змінюється на 7, 14 або 30 днів.",
        },
        run: async () => {
          await page.evaluate(() => {
            document.querySelectorAll(".diary-range button").forEach((button) => {
              if ((button.textContent || "").includes("30")) {
                button.dispatchEvent(new MouseEvent("click", { bubbles: true }));
              }
            });
          });
          await sleep(1500);
          const box = await locate({ selector: ".diary-chart" });
          await moveCursor(box.x, box.y);
          await sleep(1700);
        },
      },
      {
        caption: {
          ru: "Календарь открывает конкретный день.",
          en: "The calendar opens a specific day.",
          uk: "Календар відкриває конкретний день.",
        },
        run: async () => {
          await wheelAt(700, 560, 260, 800);
          const box = await locate({ selector: ".diary-calendar-card" });
          await moveCursor(box.x, box.y);
          await sleep(1900);
        },
      },
    ],
  },
  {
    id: "packages",
    sceneMs: 7000,
    scenes: [
      {
        caption: {
          ru: "Пакеты добавляют движки, инструменты, проверки и шаблоны.",
          en: "Packages add engines, tools, checks and templates.",
          uk: "Пакети додають рушії, інструменти, перевірки й шаблони.",
        },
        run: async () => {
          await openPackages();
          const box = await locate({ selector: ".pkg-toolbar" });
          await moveCursor(box.x, box.y);
          await sleep(1800);
        },
      },
      {
        caption: {
          ru: "Установленные, доступные и маркетплейс разделены.",
          en: "Installed, available and marketplace are separated.",
          uk: "Встановлені, доступні й маркетплейс розділені.",
        },
        run: async () => {
          await clickTarget(
            { selector: ".pkg-tabs button", text: "Available", startsWith: true },
            800,
          );
          const box = await locate({ selector: ".pkg-grid" });
          await moveCursor(box.x, box.y);
          await sleep(1900);
        },
      },
      {
        caption: {
          ru: "Включай только то, что нужно проекту.",
          en: "Enable only what the project needs.",
          uk: "Увімкни лише те, що потрібно проєкту.",
        },
        run: async () => {
          const box = await locate({ selector: ".pkg-card" });
          await moveCursor(box.x, box.y);
          await sleep(1900);
        },
      },
      {
        caption: {
          ru: "Изменения пакетов видны в журнале.",
          en: "Package changes are visible in the activity log.",
          uk: "Зміни пакетів видно в журналі.",
        },
        run: async () => {
          await wheelAt(700, 560, 300, 800);
          const box = await locate({ selector: ".pkg-analytics" });
          await moveCursor(box.x, box.y);
          await sleep(1900);
        },
      },
    ],
  },
];

const browser = await puppeteer.connect({
  browserURL: DEBUG_URL,
  protocolTimeout: 180_000,
});
const pages = await browser.pages();
const page = pages.find((item) => item.url().includes("tauri")) ?? pages[0];
if (!page) throw new Error("Tauri page not found");
await page.setViewport({ width: 1280, height: 800, deviceScaleFactor: 1 });
await page.evaluateOnNewDocument(CURSOR_INIT);
await fsp.mkdir(VIDEO_DIR, { recursive: true });

try {
  await prepareDemo();
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForSelector(".kh-app", { timeout: 30_000 });
  await sleep(1600);

  for (const scenario of scenarios) {
    if (ONLY.size && !ONLY.has(scenario.id)) continue;
    await resetHome();
    const file = path.join(VIDEO_DIR, `${scenario.id}.mp4`);
    const recorder = await page.record({ path: file, overwrite: true });
    const started = Date.now();
    const cues = [];
    await sleep(400);
    for (const scene of scenario.scenes) {
      const start = Date.now() - started;
      const sceneStarted = Date.now();
      await scene.run();
      const elapsed = Date.now() - sceneStarted;
      const minimum = scenario.sceneMs || 5600;
      if (elapsed < minimum) await sleep(minimum - elapsed);
      const end = Date.now() - started;
      cues.push({ start, end, text: scene.caption });
      await sleep(220);
    }
    await sleep(450);
    await recorder.stop();
    const duration = Date.now() - started;
    await writeVtt(scenario.id, cues, duration);
    console.log(`[video] ${scenario.id}: ${(duration / 1000).toFixed(1)}s`);
  }
} finally {
  await restoreUi();
  await restoreProject();
  try {
    await page.reload({ waitUntil: "domcontentloaded" });
  } catch {
    // page may already be closed
  }
  await browser.disconnect();
}
