import puppeteer from "puppeteer-core";

const DEBUG_URL = process.env.KOVA_DEBUG_URL || "http://127.0.0.1:9229";
const results = [];

function record(name, error = null) {
  results.push({ name, ok: !error, error: error ? String(error.message || error) : "" });
  const mark = error ? "FAIL" : "ok";
  console.log(`[${mark}] ${name}${error ? ` — ${error.message || error}` : ""}`);
}

async function check(name, fn) {
  try {
    await fn();
    record(name);
  } catch (error) {
    record(name, error);
  }
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const browser = await puppeteer.connect({
  browserURL: DEBUG_URL,
  protocolTimeout: 120000,
}).catch((error) => {
  console.error(
    `Не удалось подключиться к ${DEBUG_URL}. Запусти Kova с --remote-debugging-port=9229.`,
  );
  console.error(String(error.message || error));
  process.exit(2);
});

const pages = await browser.pages();
const page = pages.find((item) => item.url().includes("tauri")) ?? pages[0];
assert(page, "Не найдена страница Tauri");
const pageErrors = [];
page.on("pageerror", (error) => pageErrors.push(error.message));

const clickText = (text, selector = "button") =>
  page.evaluate(
    (needle, sel) => {
      const node = [...document.querySelectorAll(sel)].find((item) =>
        (item.textContent || "").trim().includes(needle),
      );
      if (!node) return false;
      node.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      return true;
    },
    text,
    selector,
  );

const clickNav = (label) => clickText(label, ".kh-nav-item");

const screen = () =>
  page.evaluate(() => document.querySelector(".kh-breadcrumbs b")?.textContent?.trim() || "");

const waitText = async (text, selector = "body", timeout = 15000) => {
  await page.waitForFunction(
    (needle, sel) => (document.querySelector(sel)?.textContent || "").includes(needle),
    { timeout },
    text,
    selector,
  );
};

const closeModal = async () => {
  await page.keyboard.press("Escape");
  await sleep(250);
};

await page.waitForSelector(".kh-app", { timeout: 30000 });

await check("Главная загружается", async () => {
  await clickNav("Главная");
  await page.waitForFunction(
    () => document.querySelector(".kh-breadcrumbs b")?.textContent?.trim() === "Главная",
    { timeout: 15000 },
  );
});

await check("Главная: готовность проекта", async () => {
  const card = await page.$(".kh-readiness-card");
  assert(card, "Нет карточки готовности проекта");
  await card.evaluate((node) =>
    node.dispatchEvent(new MouseEvent("click", { bubbles: true })),
  );
  await waitText("Готовность проекта", ".kh-modal-title");
  const note = await page.evaluate(
    () => document.querySelector(".kh-readiness-note")?.textContent || "",
  );
  assert(note.includes("Kova работает сразу после установки"), "Нет пояснения про Kova");
  await closeModal();
});

await check("Агенты: вкладки и меню «Добавить»", async () => {
  await clickNav("Агенты");
  await waitText("Провайдеры", ".kh-agents-tabs");
  const tabs = await page.evaluate(() =>
    [...document.querySelectorAll(".kh-agents-tabs button")].map((item) =>
      (item.textContent || "").trim(),
    ),
  );
  for (const expected of ["Провайдеры", "Маршрутизация", "Использование", "История", "MCP"]) {
    assert(tabs.some((item) => item.includes(expected)), `Нет вкладки «${expected}»`);
  }
  assert(await clickText("Добавить", ".kh-agents-head button"), "Нет кнопки «Добавить»");
  await sleep(250);
  const menu = await page.evaluate(() => ({
    labels: [...document.querySelectorAll(".kh-add-menu .mantine-Menu-label")].map(
      (item) => (item.textContent || "").trim(),
    ),
    items: [...document.querySelectorAll(".kh-add-menu .kh-add-item b")].map(
      (item) => (item.textContent || "").trim(),
    ),
  }));
  assert(menu.labels.includes("AI-модели"), "Нет группы «AI-модели»");
  assert(menu.labels.includes("Инструменты"), "Нет группы «Инструменты»");
  assert(menu.items.some((item) => item.includes("MCP-инструменты")), "Нет MCP-инструментов");
  await page.keyboard.press("Escape");
});

await check("MCP: список и обновление", async () => {
  await clickText("MCP", ".kh-agents-tabs button");
  await waitText("MCP-серверы", ".kh-agents-panel-head");
  const buttons = await page.evaluate(() =>
    [...document.querySelectorAll(".kh-mcp-head-actions button")].map((item) =>
      (item.textContent || "").trim(),
    ),
  );
  assert(buttons.some((item) => item.includes("Обновить")), "Нет кнопки обновления MCP");
  assert(buttons.some((item) => item.includes("Каталог")), "Нет каталога MCP");
  await page.waitForFunction(
    () => {
      const button = [...document.querySelectorAll(".kh-mcp-head-actions button")].find(
        (item) => (item.textContent || "").includes("Обновить"),
      );
      return Boolean(
        button &&
          !button.hasAttribute("disabled") &&
          !button.hasAttribute("data-loading") &&
          !button.querySelector(".mantine-Loader-root"),
      );
    },
    { timeout: 15000 },
  );
  assert(await clickText("Обновить", ".kh-mcp-head-actions button"), "Обновление MCP не нажалось");
  await waitText("Обновлено:", ".kh-assets-notice", 20000);
});

await check("Снапшоты: лимит причины 200", async () => {
  await clickNav("Снапшоты");
  await waitText("Снапшоты", ".kh-snapshots-head, .kh-main");
  assert(await clickText("Создать снапшот"), "Нет кнопки создания снапшота");
  await page.waitForSelector(".kh-modal textarea", { timeout: 10000 });
  const maxLength = await page.evaluate(
    () => document.querySelector(".kh-modal textarea")?.maxLength,
  );
  assert(maxLength === 200, `Ожидался maxLength=200, получено ${maxLength}`);
  await clickText("Отмена", ".kh-modal-actions button");
  await closeModal();
});

await check("Ночная смена: DAG и очередь", async () => {
  await page.waitForFunction(() => !document.querySelector(".kh-modal"), {
    timeout: 5000,
  });
  await sleep(300);
  const clicked = await page.evaluate(() => {
    const node = [...document.querySelectorAll(".kh-nav-item")].find((item) =>
      (item.textContent || "").trim().startsWith("Ночная смена"),
    );
    node?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    return Boolean(node);
  });
  assert(clicked, "В сайдбаре нет пункта «Ночная смена»");
  try {
    await page.waitForSelector(".night-screen", { timeout: 15000 });
  } catch (error) {
    const info = await page.evaluate(() => ({
      screen: document.querySelector(".kh-breadcrumbs b")?.textContent?.trim(),
      night: Boolean(document.querySelector(".night-screen")),
      modals: document.querySelectorAll(".kh-modal").length,
      body: document.body.innerText.slice(0, 220),
    }));
    throw new Error(
      `${error.message} | screen=${info.screen} night=${info.night} modals=${info.modals} errors=${pageErrors.join(" | ")} body=${info.body}`,
    );
  }
  const current = await screen();
  assert(current === "Ночная смена", `Открылся экран «${current}»`);
  await waitText("Граф очереди", ".night-dag");
  await waitText("Расписание", ".night-layout");
  await waitText("Очередь", ".night-layout");
});

await check("Чат: фильтр моделей и лимиты", async () => {
  await clickNav("Чаты");
  await sleep(900);
  const hasChat = await page.evaluate(() => Boolean(document.querySelector(".chat-model-pill")));
  if (!hasChat) {
    console.log("[skip] нет открытого чата");
    return;
  }
  assert(await clickText("Лимиты", ".chat-limits-badge"), "Нет кнопки «Лимиты»");
  await waitText("Лимиты и расход", ".kh-modal-title");
  await closeModal();

  await page.evaluate(() => {
    document.querySelector(".chat-model-pill")?.dispatchEvent(
      new MouseEvent("click", { bubbles: true }),
    );
  });
  await page.waitForSelector(".chat-model-list", { timeout: 10000 });
  const models = await page.evaluate(() =>
    [...document.querySelectorAll(".chat-model-list button span")].map(
      (item) => (item.textContent || "").trim(),
    ),
  );
  const bad = models.filter((name) =>
    /image|tts|transcribe|embedding|computer use|lyria|nano banana|antigravity|deep research/i.test(
      name,
    ),
  );
  assert(bad.length === 0, `В чате остались не-чат модели: ${bad.slice(0, 4).join(", ")}`);
  await closeModal();
});

await check("Документация: готовность и CLI", async () => {
  await clickNav("Документация");
  await waitText("Готовность проекта", ".kh-docs");
  await waitText("CLI-провайдеры", ".kh-docs");
  const cards = await page.evaluate(() =>
    [...document.querySelectorAll(".kh-doc-card h3")].map((item) =>
      (item.textContent || "").trim(),
    ),
  );
  assert(cards.includes("Готовность проекта"), "Нет раздела готовности");
  assert(cards.includes("CLI-провайдеры"), "Нет раздела CLI");
});

await check("Возврат на Главную", async () => {
  await clickNav("Главная");
  await page.waitForFunction(
    () => document.querySelector(".kh-breadcrumbs b")?.textContent?.trim() === "Главная",
    { timeout: 15000 },
  );
});

await browser.disconnect();
const failed = results.filter((item) => !item.ok);
console.log("");
console.log(`Итого: ${results.length - failed.length}/${results.length} проверок прошло`);
if (failed.length) process.exit(1);
