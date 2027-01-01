import { placeClips } from "./choose.mjs";
// Local before/after studies. Both sides use the same camera, source, time
// and window dimensions. The optional root can be a pre-edit working copy.
import { mkdir, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { strict as assert } from "node:assert";
import { join } from "node:path";
import { chromium } from "playwright-core";
import { createServer } from "vite";
import { performer } from "./performer.mjs";

const label = process.argv[2] || "current";
if (!/^[\w-]+$/.test(label)) throw Error("Use a simple capture name");
const dir = join("test-results", "review", label);
await mkdir(dir, { recursive: true });
const server = await createServer({
  root: process.argv.slice(3).find((arg) => !arg.startsWith("--")) || ".",
  server: { host: "127.0.0.1", watch: null, hmr: false },
  optimizeDeps: { entries: ["index.html"] },
});
await server.listen();
let browser;
try {
  browser = await chromium.launch({
    channel: process.env.BROWSER_CHANNEL || "chrome",
    args: ["--enable-unsafe-swiftshader"],
  });
  const page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(() => {
    Object.defineProperty(window, "showOpenFilePicker", { value: undefined });
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: async (s) => (window.copied = s) },
    });
  });
  const file = await performer(),
    revision = await performer(2);
  const shots = {
    browser: browser.version(),
    files: [file, revision].map(({ name, buffer }) => ({
      name,
      size: buffer.length,
      sha256: createHash("sha256").update(buffer).digest("hex"),
    })),
  };
  const shot = async (name) => {
    await page.mouse.move(1, 1);
    await page.evaluate(
      () =>
        new Promise((r) =>
          requestAnimationFrame(() =>
            requestAnimationFrame(() => requestAnimationFrame(r)),
          ),
        ),
    );
    const data = await page.evaluate(() => {
      const rect = (s) => document.querySelector(s).getBoundingClientRect();
      return {
        width: innerWidth,
        height: innerHeight,
        timeline: Math.round(rect("#bar").width),
        stage: Math.round(rect("#stage").height),
        times: [...document.querySelectorAll(".timing")].map(
          (e) => e.textContent,
        ),
        mode: document.querySelector("#sync").value,
      };
    });
    shots[name] = data;
    await page.screenshot({
      path: join(dir, name + ".png"),
      animations: "disabled",
    });
  };
  await page.goto(server.resolvedUrls.local[0]);
  await page.waitForSelector(".cell");
  await shot("empty");
  await page.setInputFiles("#file", file);
  await page.waitForSelector(".cellPlay");
  await page.selectOption("#sync", "time");
  await page.fill("#bar", "4200");
  await shot("seconds");
  await page.selectOption("#sync", "progress");
  await page.fill("#bar", "3750");
  await page.click('[data-slot="1"]');
  await page.fill("#note", "起跳时检查右膝，调整摆臂幅度");
  await shot("linked");
  await page.fill("#bar", "7500");
  await page.click("#copy");
  shots.copied = await page.evaluate(() => window.copied);
  await page
    .locator("#toast")
    .filter({ hasText: /已复制/ })
    .waitFor({ state: "hidden", timeout: 6500 });
  const picker = page.waitForEvent("filechooser");
  await page.click("#newVer");
  await (await picker).setFiles(revision);
  await page.click("#compare");
  await page.fill("#bar", "3750");
  await page
    .locator("#toast")
    .filter({ hasText: /./ })
    .waitFor({ state: "hidden", timeout: 6500 });
  await shot("versions");
  await page.reload();
  await page.setInputFiles("#file", file);
  await placeClips(page,6);
  await page.waitForSelector(".cellPlay");
  await page.selectOption("#sync", "progress");
  await page.fill("#bar", "3750");
  await shot("six");
  await page.setViewportSize({ width: 860, height: 570 });
  await shot("compact");
  if (await page.locator("#markIn").count()) {
    await page.fill("#bar", "2500");
    await page.click("#markIn");
    await page.fill("#bar", "5500");
    await page.click("#markOut");
    await page.fill("#bar", "3750");
    await page.click('[data-slot="1"]');
    await page.fill("#note", "右腿起跳时屈膝过早，向后调整两帧");
    await page.click("#saveNote");
    await page.waitForSelector("#saveNote.saved");
    await page.fill("#bar", "5125");
    await page.click("#newNote");
    await page.fill("#note", "检查左脚离地时的摆臂");
    await page.click("#saveNote");
    await page.waitForSelector("#saveNote.saved");
    await page
      .locator("#toast")
      .filter({ hasText: /./ })
      .waitFor({ state: "hidden", timeout: 6500 });
    await shot("compact-notes");
    await page.setViewportSize({ width: 400, height: 720 });
    await shot("mobile");
    await page.setViewportSize({ width: 1260, height: 790 });
    await shot("markers");
    await page.click("#detail");
    await shot("frames");
    await page.click("#detail");
    await page.click("#reviews");
    await shot("notes");
    await page.click("#closeReviews");
    await page.click("#clearRange");
    await page.dblclick(".cell.primary");
    await page.click("#side");
    await page.fill("#bar", "3500");
    await page.click("#trail");
    await page.selectOption("#trailStep", "5");
    await shot("trail");
    await page.keyboard.press("Escape");
    await page.setViewportSize({ width: 860, height: 570 });
    await page.selectOption("#sync", "time");
    await page.fill("#bar", "4250");
    await shot("compact-time");
  }
  if (process.argv.includes("--series")) {
    // Capture actual frames for an offline side-by-side time/progress study.
    // Read the displayed clocks independently and verify every captured pose.
    await page.setViewportSize({ width: 920, height: 670 });
    await page.reload();
    await page.waitForSelector("#welcome");
    await page.click("#railToggle");
    await page.setInputFiles("#file", file);
    await page.waitForSelector(".cellPlay");
    const durations = [0.8, 1.6, 2.4, 4];
    const series = { time: [], progress: [] };
    const path = join(dir, "alignment");
    await mkdir(path, { recursive: true });
    for (const mode of ["time", "progress"]) {
      await page.selectOption("#sync", mode);
      await page.mouse.move(1, 1);
      for (let i = 0; i <= 20; i++) {
        await page.fill("#bar", String(i * 500));
        const values = (await page.locator(".readout").allTextContents()).map(
          parseFloat,
        );
        const held = await page.locator(".holding .badge").allTextContents();
        const master = i / 5;
        const expected = durations.map((d) =>
          Number(
            (mode === "time" ? Math.min(master, d) : (d * i) / 20).toFixed(2),
          ),
        );
        assert.deepEqual(values, expected);
        assert.deepEqual(
          held,
          mode === "time"
            ? [..."ABC"].filter((_, k) => master >= durations[k])
            : [],
        );
        await page.locator("#stage").screenshot({
          path: join(path, mode + "-" + i + ".jpg"),
          type: "jpeg",
          quality: 90,
          animations: "disabled",
        });
        series[mode].push({ master, values, held });
      }
    }
    await writeFile(join(path, "series.json"), JSON.stringify(series, null, 2));
    console.log(
      "Passed: 42 captured pose sets and 168 individual playback times",
    );
  }
  assert.deepEqual(errors, []);
  await writeFile(
    join(dir, "measurements.json"),
    JSON.stringify(shots, null, 2),
  );
  console.log(label, JSON.stringify(shots));
} finally {
  await browser?.close();
  await server.close();
}
