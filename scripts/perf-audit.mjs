import puppeteer from "puppeteer-core";

const DEBUG_URL = process.env.KOVA_DEBUG_URL || "http://127.0.0.1:9229";
const SCREEN_LIMIT_MS = 1000;
const RELOAD_LIMIT_MS = 3000;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const browser = await puppeteer.connect({
  browserURL: DEBUG_URL,
  protocolTimeout: 180000,
}).catch((error) => {
  console.error(
    `Не удалось подключиться к ${DEBUG_URL}. Запусти Kova с --remote-debugging-port=9229.`,
  );
  console.error(String(error.message || error));
  process.exit(2);
});

const pages = await browser.pages();
const page = pages.find((item) => item.url().includes("tauri")) ?? pages[0];
await page.waitForSelector(".kh-app", { timeout: 30000 });

const go = async (label, selector) => {
  await page.evaluate((text) => {
    const node = [...document.querySelectorAll(".kh-nav-item")].find(
      (item) => (item.textContent || "").trim() === text,
    );
    node?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  }, label);
  const started = Date.now();
  await page.waitForSelector(selector, { timeout: 15000 });
  return Date.now() - started;
};

await go("Главная", ".kh-hero");
const results = {};
results.agents = await go("Агенты", ".kh-agents-head");
results.agentsMcp = await (async () => {
  const started = Date.now();
  await page.evaluate(() => {
    const button = [...document.querySelectorAll(".kh-agents-tabs button")].find((item) =>
      (item.textContent || "").trim().includes("MCP"),
    );
    button?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
  await page.waitForSelector(".kh-agents-panel-head", { timeout: 15000 });
  return Date.now() - started;
})();
results.review = await go("Review", ".kh-review-head");
results.snapshots = await go("Снапшоты", ".kh-snapshots-head");
results.chat = await go("Чаты", ".chat-main, .chat-empty");
results.home = await go("Главная", ".kh-hero");

const navigation = await page.evaluate(() => {
  const entry = performance.getEntriesByType("navigation")[0];
  return entry
    ? {
        domContentLoaded: Math.round(entry.domContentLoadedEventEnd),
        load: Math.round(entry.loadEventEnd),
      }
    : null;
});
const heapMB = await page.evaluate(() =>
  performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null,
);

const reloadStarted = Date.now();
await page.reload({ waitUntil: "domcontentloaded" });
await page.waitForSelector(".kh-app", { timeout: 30000 });
results.reload = Date.now() - reloadStarted;

console.log(JSON.stringify({ results, navigation, heapMB }, null, 2));
await browser.disconnect();

const slow = Object.entries(results).filter(([key, value]) =>
  key === "reload" ? value > RELOAD_LIMIT_MS : value > SCREEN_LIMIT_MS,
);
if (slow.length) {
  console.error(
    `Слишком медленно: ${slow.map(([key, value]) => `${key}=${value}ms`).join(", ")}`,
  );
  process.exit(1);
}
console.log(
  `Производительность в норме: экраны < ${SCREEN_LIMIT_MS} мс, перезагрузка < ${RELOAD_LIMIT_MS} мс.`,
);
