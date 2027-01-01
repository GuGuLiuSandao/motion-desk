import { strict as assert } from "node:assert";
import { inputFile } from "./input.mjs";

export async function checkVariants(browser, url) {
  const page = await browser.newPage();
  page.setDefaultTimeout(10000);
  const $ = (s) => page.locator(s);
  const pick = async (file) => {
    const opening = page.waitForEvent("filechooser");
    await $("#newVer").click();
    await (await opening).setFiles(file);
  };
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(() => {
    Object.defineProperty(window, "showOpenFilePicker", { value: undefined });
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: async (s) => (window.copied = s) },
    });
  });
  await page.goto(url);
  await $("#file").setInputFiles(
    inputFile(1, 1, ["侧移", "侧移", "转身", "登阶"]),
  );
  await $(".cellPlay").nth(3).waitFor();
  await $('[data-slot="1"]').click();
  await $("#bar").fill("7500");
  await $('[data-slot="1"]').dblclick();
  await pick(inputFile(2, 1.5, ["侧移", "侧移", "转身"]));
  await $("#toast").filter({ hasText: "缺少动作「登阶」" }).waitFor();
  assert.equal(await $(".src").count(), 1);
  await pick(inputFile(2, 1.5, ["侧移", "转身", "登阶"]));
  await $("#toast").filter({ hasText: "同名动作数量" }).waitFor();
  assert.equal(await $(".src").count(), 1);
  await pick(inputFile(2, 1.5, ["侧移", "转身", "侧移", "登阶"]));
  await $("#compare").waitFor();
  await $("#note").fill("检查第二段侧移");
  await $("#copy").click();
  assert.match(
    await page.evaluate(() => window.copied),
    /B 格 · 侧移（片段 3）/,
  );
  await $("#compare").click();
  assert.equal(await $(".cell").count(), 2);
  await $("#compare").click();
  assert.equal(await $(".cell").count(), 1);
  await page.keyboard.press("Escape");
  assert.deepEqual(await $(".handle .cut").allTextContents(), [
    "侧移",
    "侧移",
    "转身",
    "登阶",
  ]);
  assert.equal(await $("#note").inputValue(), "检查第二段侧移");

  await page.reload();
  await $("#file").setInputFiles([
    { ...inputFile(1, 1, []), name: "static.glb" },
    { ...inputFile(1, 1, [undefined]), name: "unnamed.glb" },
    { ...inputFile(1, 3, ["走"]), name: "walk.glb" },
  ]);
  await $(".cellPlay").nth(1).waitFor();
  assert.deepEqual(await $(".handle .cut").allTextContents(), [
    "静态模型",
    "动作 1",
    "走",
  ]);
  assert.equal(await $("#bar").isDisabled(), true);
  assert.equal(await $("#trail").isDisabled(), true);
  await $("#note").fill("静态模型意见");
  await $("#saveNote").click();
  await $("#copy").click();
  assert.doesNotMatch(await page.evaluate(() => window.copied), /时间：/);
  await page.selectOption("#sync", "progress");
  await $("#bar").fill("5000");
  assert.deepEqual(await $(".readout").allTextContents(), [
    "静态",
    "0.50 / 1.00 s",
    "1.50 / 3.00 s",
  ]);
  assert.equal(await $("#pins button").count(), 0);
  await $('[data-slot="1"]').click();
  await page.selectOption("#sync", "time");
  await $("#bar").fill("7500");
  await $("#note").fill("对照长动作检查尾帧");
  await $("#saveNote").click();
  await $("#bar").fill("0");
  await $(".point").click();
  assert.equal(await $("#bar").inputValue(), "7500");
  assert.deepEqual(await $(".readout").allTextContents(), [
    "静态",
    "1.00 / 1.00 s",
    "2.25 / 3.00 s",
  ]);
  await $("#copy").click();
  assert.match(await page.evaluate(() => window.copied), /联动总时间：2.25/);
  await $("#bar").fill("5000");
  await $("#newNote").click();
  await $("#note").fill("前一处尾帧");
  await $("#saveNote").click();
  await $("#bar").fill("6000");
  await page.keyboard.press("]");
  assert.equal(await $("#bar").inputValue(), "7500");
  await page.keyboard.press("[");
  assert.equal(await $("#bar").inputValue(), "5000");
  await page.selectOption("#sync", "progress");
  await $(".point").click();
  assert.equal(await $("#bar").inputValue(), "10000");
  await page.keyboard.press("g");
  await page.keyboard.press("Home");
  assert.equal(await $(".trailLegend .past:visible").count(), 0);
  assert.equal(await $(".trailLegend .future:visible").count(), 1);
  await page.keyboard.press("End");
  assert.equal(await $(".trailLegend .past:visible").count(), 1);
  assert.equal(await $(".trailLegend .future:visible").count(), 0);
  await $('[data-slot="2"] .actions button').last().click();
  assert.equal(await $("#sync").inputValue(), "single");
  assert.equal(await $("#sync").isDisabled(), true);

  // Reload the same asset under two different names. Opening a saved note on
  // a clip in the other copy must not leave a second, unsaved marker.
  await page.reload();
  const original = inputFile(1, 2, ["跑", "跳"]);
  await $("#file").setInputFiles(original);
  await $(".cellPlay").nth(1).waitFor();
  await page.keyboard.press("2");
  await $("#note").fill("同源记录");
  await $("#saveNote").click();
  await page.keyboard.press("1");
  await $("#file").setInputFiles({ ...original, name: "copy.glb" });
  await $(".src").nth(1).waitFor();
  await $("#reviews").click();
  await $(".reviewLoad").click();
  assert.equal(await $("#letter").textContent(), "B");
  assert.equal(await $("#note").inputValue(), "同源记录");
  assert.equal(await $("#saveNote.saved").count(), 1);
  assert.equal(await $(".point.draft").count(), 0);
  await page.evaluate(() => {
    navigator.clipboard.writeText = async () => {
      throw new DOMException("Denied", "NotAllowedError");
    };
  });
  await $("#copy").click();
  await $("#manual[open]").waitFor();
  assert.match(await $("#text").inputValue(), /同源记录/);
  await $("#close").click();
  const partial = { ...original, buffer: original.buffer.subarray(0, 56) };
  await pick(partial);
  await $("#toast")
    .filter({ hasText: /长度不符.*保留原版/ })
    .waitFor();
  assert.equal(await $("#note").inputValue(), "同源记录");
  assert.equal(await $(".src").count(), 2);
  await page.evaluate(() => {
    const note = Object.keys(localStorage).find(
      (key) =>
        key.startsWith("review/") &&
        JSON.parse(localStorage[key]).note === "同源记录",
    );
    const asset = note.split("/")[2];
    localStorage.setItem("review/1/" + asset + "/invalid", "{");
    localStorage.setItem(
      "tags/" + asset,
      JSON.stringify({ 0: { invalid: true }, 1: ["校对", null] }),
    );
  });
  await page.reload();
  await $("#file").setInputFiles([partial, original]);
  await $(".cellPlay").nth(1).waitFor();
  assert.match(
    await $("#toast").textContent(),
    /长度不符.*已导入 1 个有效文件/,
  );
  assert.equal(await $(".src").count(), 1);
  assert.equal(await $("#reviews b").textContent(), "1");
  await page.keyboard.press("2");
  await $("#tagButton").click();
  assert.equal(await $("#tags").inputValue(), "校对");
  await $("#cancelTags").click();
  assert.deepEqual(errors, []);
  await page.close();
  console.log(
    "Passed: hidden slots, duplicate/unnamed clips, static/animated assets, held markers, same bytes, partial imports and denied clipboard",
  );
}
