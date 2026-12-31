import { strict as assert } from "node:assert";
import { inputFile } from "./input.mjs";

const bytes = (v) => [...inputFile(v).buffer];
const missing = bytes(2);
missing[Buffer.from(missing).indexOf("Test 1") + 5] = 88;

export async function checkUpdates(browser, url) {
  const page = await browser.newPage();
  page.setDefaultTimeout(8000);
  const $ = (s) => page.locator(s);
  const failures = [];
  const check = (ok, label) => {
    if (!ok) failures.push(label);
  };
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: async (s) => (window.copied = s) },
    });
    window.showOpenFilePicker = async () => [
      {
        getFile: async () => {
          window.reads++;
          return new File([new Uint8Array(window.data)], "test.glb", {
            lastModified: window.stamp,
          });
        },
      },
    ];
  });
  await page.goto(url);
  const set = (data, stamp) =>
    page.evaluate(
      ({ data, stamp }) => {
        Object.assign(window, { data, stamp, reads: 0 });
      },
      { data, stamp },
    );
  await set(bytes(1), 1);
  await $("#open").click();
  await $(".cell:not(.empty)").first().waitFor();
  const previews = () => $(".cell .cut").allTextContents();
  const before = await previews();
  await $("#watch").uncheck();
  await set(missing, 2);
  await $("#newVer").click();
  await $("#toast")
    .filter({ hasText: /缺少|已载入新版/ })
    .waitFor();
  check(
    JSON.stringify(before) === JSON.stringify(await previews()) &&
      (await $("#toast").textContent()).includes("缺少"),
    "manual missing clip",
  );
  await page.reload();
  await set(bytes(1), 1);
  await $("#open").click();
  await $("#note").fill("落地意见");
  await $("#note").blur();
  await $("#tagButton").click();
  await $("#tags").fill("仅原版");
  await $("#tagForm .accent").click();
  await set(missing, 2);
  await $("#toast")
    .filter({ hasText: /缺少|文件已更新/ })
    .waitFor();
  check(
    JSON.stringify(before) === JSON.stringify(await previews()) &&
      (await $("#toast").textContent()).includes("缺少"),
    "watch missing clip",
  );
  await set(bytes(3), 3);
  await $(".bottom .cut").first().filter({ hasText: /V2/ }).waitFor();
  await $("#tagButton").click();
  assert.equal(await $("#tags").inputValue(), "");
  await $("#cancelTags").click();
  check(await $("#history").isVisible(), "watch lost feedback");
  if (await $("#history").isVisible()) {
    assert.equal(await $("#note").inputValue(), "");
    await $("#history").click();
    await $("#copyDraft").click();
    await page.waitForFunction(() => window.copied);
    assert.match(
      await page.evaluate(() => window.copied),
      /V1[\s\S]*Test 1[\s\S]*落地意见/,
    );
  }
  await $("#compare").click();
  const pair = async () =>
    (await $(".bottom .cut").allTextContents()).slice(0, 2);
  const expected = ["test.glb · V1", "test.glb · V2"];
  assert.deepEqual(await pair(), expected);
  await $("#note").fill("第二版意见");
  await $("#note").blur();
  await set(bytes(3), 4);
  await page.waitForFunction(() => window.reads >= 3);
  assert.deepEqual(await pair(), expected);
  assert.equal(await $("#note").inputValue(), "第二版意见");
  await set([1, 2, 3], 5);
  await $("#toast")
    .filter({ hasText: /未能打开/ })
    .waitFor();
  assert.deepEqual(await pair(), expected);
  await set(bytes(6), 6);
  await $(".bottom .cut").nth(1).filter({ hasText: /V3/ }).waitFor();
  assert.deepEqual(await pair(), ["test.glb · V2", "test.glb · V3"]);
  await $("#history").click();
  assert.match(await $("#draftText").inputValue(), /V2[\s\S]*第二版意见/);
  await $("#draftList").selectOption({ index: 1 });
  assert.match(await $("#draftText").inputValue(), /V1[\s\S]*落地意见/);
  await page.addInitScript(() => {
    window.isTauri = true;
    const tags = JSON.parse(localStorage.mockTags || "{}");
    window.__TAURI_INTERNALS__ = {
      invoke: async (cmd, args) => {
        switch (cmd) {
          case "next_job":
            if (window.job?.op === "watch" && !args.watch) return;
            const job = window.job;
            window.job = null;
            return job;
          case "job_bytes":
            return new Uint8Array(window.data).buffer;
          case "job_done":
            window.done = args.result;
            return;
          case "load_tags":
            return tags[args.asset] || {};
          case "load_notes":
            if (window.blockRead) {
              await new Promise((resolve) => (window.releaseRead = resolve));
              window.blockRead = false;
            }
            return [];
          case "save_tags":
            (tags[args.asset] ??= {})[args.clip] = args.labels;
            localStorage.mockTags = JSON.stringify(tags);
            return;
          default:
            throw Error(cmd);
        }
      },
    };
  });
  const run = async (op, data, tags = []) => {
    await page.evaluate(
      ({ op, data, tags }) => {
        window.data = data;
        window.done = null;
        window.job = {
          op,
          id: "test",
          name: "test.glb",
          picks: [0, 1],
          tags,
          watch: true,
          paused: true,
        };
      },
      { op, data, tags },
    );
    await page.waitForFunction(() => window.done);
    return page.evaluate(() => window.done);
  };
  for (const op of ["watch", "refresh"]) {
    await page.reload();
    const v = op === "watch" ? 4 : 5;
    await run("show", bytes(v), ["新版专属"]);
    const original = await run("show", bytes(1), ["旧版"]);
    await $("#note").fill("桌面评审");
    await $("#note").blur();
    assert.match((await run(op, missing)).error, /缺少/);
    assert.deepEqual((await run("status")).slots, original.slots);
    const updated = await run(op, bytes(v));
    assert.equal(await $("#note").inputValue(), "");
    await $("#history").click();
    assert.match(await $("#draftText").inputValue(), /V1[\s\S]*桌面评审/);
    await $("#closeDrafts").click();
    check(
      updated.slots.every((s) => s.tags.join(",") === "新版专属"),
      op + " inherited tags",
    );
    await page.reload();
    check(
      (await run("show", bytes(v))).slots.every(
        (s) => s.tags.join(",") === "新版专属",
      ),
      op + " reopened tags",
    );
    assert.deepEqual((await run("show", bytes(1))).slots[0].tags, ["旧版"]);
  }
  await page.evaluate(() => (window.blockRead = true));
  const refreshing = run("watch", bytes(7));
  await page.waitForFunction(() => window.releaseRead);
  await $("#note").fill("正在输入");
  await page.evaluate(() => window.releaseRead());
  const deferred = await refreshing;
  assert.equal(deferred.deferred, true);
  assert.equal(deferred.slots[0].version, 1);
  assert.equal(await $("#note").inputValue(), "正在输入");
  await $("#note").blur();
  assert.equal((await run("watch", bytes(7))).slots[0].version, 2);
  await $("#history").click();
  assert.match(await $("#draftText").inputValue(), /正在输入/);
  await page.close();
  assert.deepEqual(failures, []);
  console.log("Passed: browser and desktop version updates");
}
