import puppeteer from "puppeteer-core";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const axePath = require.resolve("axe-core/axe.min.js");
const DEBUG_URL = process.env.KOVA_DEBUG_URL || "http://127.0.0.1:9229";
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

const clickNav = async (label) => {
  await page.evaluate((text) => {
    const node = [...document.querySelectorAll(".kh-nav-item")].find(
      (item) => (item.textContent || "").trim().startsWith(text),
    );
    node?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  }, label);
  await sleep(700);
};

const audit = async (name, selector) => {
  await page.waitForSelector(selector, { timeout: 15000 });
  await page.addScriptTag({ path: axePath });
  const result = await page.evaluate(async () =>
    await window.axe.run(document, {
      runOnly: {
        type: "tag",
        values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"],
      },
    }),
  );
  const violations = result.violations.map((item) => ({
    id: item.id,
    impact: item.impact,
    help: item.help,
    nodes: item.nodes.length,
    targets: item.nodes.slice(0, 4).map((node) => node.target.join(" ")),
  }));
  console.log(
    `[${violations.length ? "FAIL" : "ok"}] ${name}: ${violations.length} нарушений`,
  );
  for (const item of violations) {
    console.log(
      `  ${item.impact} · ${item.id} · ${item.nodes} · ${item.help}`,
    );
    for (const target of item.targets) console.log(`    ${target}`);
  }
  return violations;
};

await clickNav("Главная");

const screens = [];
screens.push({
  name: "Главная",
  violations: await audit("Главная", ".kh-hero"),
});

await clickNav("Агенты");
screens.push({
  name: "Агенты",
  violations: await audit("Агенты", ".kh-agents-head"),
});

await clickNav("Review");
screens.push({
  name: "Review",
  violations: await audit("Review", ".kh-review-head"),
});

await clickNav("Снапшоты");
screens.push({
  name: "Снапшоты",
  violations: await audit("Снапшоты", ".kh-snapshots-head"),
});

await page.evaluate(() => {
  const node = [...document.querySelectorAll(".kh-nav-item")].find((item) =>
    (item.textContent || "").trim().startsWith("Ночная смена"),
  );
  node?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
});
await sleep(700);
screens.push({
  name: "Ночная смена",
  violations: await audit("Ночная смена", ".night-screen"),
});

await clickNav("Чаты");
screens.push({
  name: "Чат",
  violations: await audit("Чат", ".chat-main, .chat-empty"),
});

await clickNav("Документация");
screens.push({
  name: "Документация",
  violations: await audit("Документация", ".kh-docs"),
});

await clickNav("Главная");

const theme = await page.evaluate(() => document.documentElement.dataset.theme || "dark");
if (theme === "light") {
  await page.evaluate(() => {
    const button = document.querySelector('button[aria-label="Включить тёмную тему"]');
    button?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
  await sleep(400);
}

const lightToggled = await page.evaluate(() => {
  const button = document.querySelector('button[aria-label="Включить светлую тему"]');
  button?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  return Boolean(button);
});
if (lightToggled) {
  await sleep(400);
  screens.push({
    name: "Главная (светлая)",
    violations: await audit("Главная (светлая)", ".kh-hero"),
  });
  await clickNav("Агенты");
  screens.push({
    name: "Агенты (светлая)",
    violations: await audit("Агенты (светлая)", ".kh-agents-head"),
  });
  await clickNav("Review");
  screens.push({
    name: "Review (светлая)",
    violations: await audit("Review (светлая)", ".kh-review-head"),
  });
  await clickNav("Снапшоты");
  screens.push({
    name: "Снапшоты (светлая)",
    violations: await audit("Снапшоты (светлая)", ".kh-snapshots-head"),
  });
  await page.evaluate(() => {
    const node = [...document.querySelectorAll(".kh-nav-item")].find((item) =>
      (item.textContent || "").trim().startsWith("Ночная смена"),
    );
    node?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
  await sleep(700);
  screens.push({
    name: "Ночная смена (светлая)",
    violations: await audit("Ночная смена (светлая)", ".night-screen"),
  });
  await clickNav("Чаты");
  screens.push({
    name: "Чат (светлая)",
    violations: await audit("Чат (светлая)", ".chat-main, .chat-empty"),
  });
  await clickNav("Документация");
  screens.push({
    name: "Документация (светлая)",
    violations: await audit("Документация (светлая)", ".kh-docs"),
  });
  await page.evaluate(() => {
    const button = document.querySelector('button[aria-label="Включить тёмную тему"]');
    button?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
  await clickNav("Главная");
}

await browser.disconnect();

const failed = screens.filter((screen) => screen.violations.length > 0);
console.log("");
console.log(
  `Итого: ${screens.length - failed.length}/${screens.length} экранов без нарушений`,
);
if (failed.length) process.exit(1);
