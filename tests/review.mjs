import { checkExport } from "./export.mjs";
import { checkPanes } from "./panes.mjs";
import { checkSizes } from "./viewport.mjs";
import { chromium } from "playwright-core";
import { createServer, preview } from "vite";
import { strict as assert } from "node:assert";
import { inputFile } from "./input.mjs";
import { checkUpdates } from "./updates.mjs";
import { checkPlayback } from "./playback.mjs";
import { checkWorkflow } from "./workflow.mjs";
import { checkTransport } from "./transport.mjs";
import { checkLayout } from "./layout.mjs";
import { checkVariants } from "./variants.mjs";
import { checkPrecision } from "./precision.mjs";

checkTransport();
const production = process.argv.includes("--dist");
const server = production
  ? await preview({ preview: { host: "127.0.0.1" } })
  : await createServer({
      server: { host: "127.0.0.1", watch: null, hmr: false },
      optimizeDeps: { entries: ["index.html"] },
    });
if (!production) await server.listen();
let browser;
try {
  browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || "chrome",
    headless: true,
    args: ["--enable-unsafe-swiftshader"],
  });
  console.log(
    "Browser:",
    process.env.BROWSER_CHANNEL || "chrome",
    browser.version(),
    production ? "dist" : "dev",
  );
  const page = await browser.newPage({
    viewport: { width: 1260, height: 790 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (e) => {
    if (e.type() === "error") errors.push(e.text());
  });
  page.setDefaultTimeout(15000);
  page.setDefaultNavigationTimeout(30000);
  await page.addInitScript(() => {
    Object.defineProperty(window, "showOpenFilePicker", { value: undefined });
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: async (s) => {
          window.copied = s;
        },
      },
    });
  });
  await page.goto(server.resolvedUrls.local[0]);
  const $ = (selector) => page.locator(selector),
    click = (id) => $("#" + id).click(),
    row = (i) => $(".librow").nth(i),
    cell = (i) => $(".cell").nth(i);
  const empty = async () => {
    await cell(0).waitFor();
    assert.equal(await $(".librow").count(), 0);
    assert.equal(await $(".cell.empty").count(), 1);
    assert.equal(await $("#play").isDisabled(), true);
    assert.equal(await $("#bar").inputValue(), "0");
  };
  const pick = async (id, file = inputFile()) => {
    const opening = page.waitForEvent("filechooser");
    await click(id);
    await (await opening).setFiles(file);
    await row(5).waitFor();
  };
  await empty();
  await pick("open");
  await click("tagButton");
  await $("#tags").fill("移动，测试，测试");
  await $("#tagForm .accent").click();
  await $("#tagDlg").waitFor({ state: "hidden" });
  await page.reload();
  await empty();
  await pick("open");
  await $("#search").fill("测试");
  assert.equal(await $(".librow").count(), 1);
  await $("#search").fill("");
  await click("multi");
  await row(4).click();
  await row(5).click();
  const target = await cell(3).boundingBox();
  await row(4).dragTo(cell(3), {
    targetPosition: { x: target.width - 8, y: target.height / 2 },
  });
  assert.equal(await $(".cell:not(.empty)").count(), 6);
  await cell(5).locator(".handle").dragTo(cell(2));
  await cell(2).click();
  await $("#note").fill("检查落地");
  await click("copy");
  assert.match(
    await page.evaluate(() => window.copied),
    /C 格 · Test 6[\s\S]*检查落地/,
  );
  await click("play");
  await page.waitForFunction(
    () => Number(document.querySelector("#bar").value) > 0,
  );
  await click("play");
  await cell(0).click();
  await pick("newVer", inputFile(2));
  await $("#compare").waitFor();
  await click("compare");
  assert.deepEqual((await $(".bottom .cut").allTextContents()).slice(0, 2), [
    "test.glb · V1",
    "test.glb · V2",
  ]);
  await $(".src button").first().click();
  await $(".src button").first().click();
  await empty();
  await cell(0).evaluate(
    (target, bytes) => {
      const dataTransfer = new DataTransfer();
      dataTransfer.items.add(new File([new Uint8Array(bytes)], "dropped.glb"));
      target.dispatchEvent(
        new DragEvent("drop", { bubbles: true, dataTransfer }),
      );
    },
    [...inputFile().buffer],
  );
  await row(5).waitFor();
  assert.equal(await $(".cell:not(.empty)").count(), 1);
  assert.equal(
    await cell(0).locator(".bottom .cut").textContent(),
    "dropped.glb · V1",
  );
  assert.deepEqual(errors, []);
  await page.close();
  await checkExport(browser, server.resolvedUrls.local[0]);
  await checkPanes(browser, server.resolvedUrls.local[0]);
  await checkPrecision(browser, server.resolvedUrls.local[0]);
  await checkVariants(browser, server.resolvedUrls.local[0]);
  await checkLayout(browser, server.resolvedUrls.local[0]);
  await checkWorkflow(browser, server.resolvedUrls.local[0]);
  await checkPlayback(browser, server.resolvedUrls.local[0]);
  await checkSizes(browser, server.resolvedUrls.local[0]);
  await checkUpdates(browser, server.resolvedUrls.local[0]);
  console.log(
    "Passed: metadata, six views, drag-and-drop, AI feedback, playback and version comparison",
  );
} finally {
  await browser?.close();
  await server.close();
}
