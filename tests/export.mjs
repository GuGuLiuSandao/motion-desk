import { strict as assert } from "node:assert";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { performer } from "./performer.mjs";
import { planExport } from "../src/export.js";
import { arrange } from "../src/panes.js";

export async function checkExport(browser, url) {
  const panes = [1, 4, 2].map((d, id) => ({
    id,
    rect: [0, 0, 400, 220],
    chosen: id !== 1,
    mode: "single",
    clock: { d, rate: 1 },
    item: { d },
  }));
  const snap = {
    tree: arrange([0, 1, 2]),
    panes,
    focus: 0,
    width: 800,
    height: 440,
    gap: 8,
  };
  const chosen = planExport(snap, "selected", false, 640, 15);
  assert.equal(chosen.tracks.length, 2);
  assert.equal(chosen.frames, 30);
  assert.equal(chosen.tracks[0].at(1.5), 1);
  panes[0].clock = { d: 4, start: 1, end: 3, rate: 0.5 };
  panes[0].mode = "progress";
  const linked = planExport(snap, "focus", false, 1280, 30);
  assert.equal(linked.frames, 120);
  assert.equal(linked.tracks[0].at(1), 0.375);
  const page = await browser.newPage({
    viewport: { width: 1180, height: 770 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(15000);
  try {
    const $ = (s) => page.locator(s);
    await page.goto(url);
    assert.equal(await $("#export").isDisabled(), true);
    await $("#file").setInputFiles(await performer());
    await $(".cellPlay").nth(3).waitFor();
    await $(".cell")
      .nth(2)
      .click({ modifiers: ["Shift"] });
    await $("#sync").selectOption("progress");
    await $("#bar").fill("2500");
    await $("#markIn").click();
    await $("#bar").fill("7500");
    await $("#markOut").click();
    await $("#speed").selectOption("1.5");
    const times = await $(".readout").allTextContents();
    for (const type of ["mp4", "gif"]) {
      await $("#export").click();
      assert.equal(await $("#exportScope").inputValue(), "selected");
      assert.equal(await $("#exportRange").inputValue(), "marks");
      await $('input[value="' + type + '"]').check();
      if (type === "gif") await $("#exportScope").selectOption("focus");
      const summary = await $("#exportSummary").textContent();
      assert.match(
        summary,
        type === "mp4" ? /1280 .*0.80 秒.*24 帧/ : /640 .*0.80 秒.*12 帧/,
      );
      const download = page.waitForEvent("download", { timeout: 30000 });
      await $("#startExport").click();
      let file;
      try {
        file = await download;
      } catch (e) {
        throw Error((await $("#exportStatus").textContent()) + " " + e.message);
      }
      const bytes = await readFile(await file.path());
      assert.ok(bytes.length > 2500);
      if (type === "mp4") {
        assert.equal(bytes.toString("ascii", 4, 8), "ftyp");
        assert.ok(bytes.includes("avc1"));
      } else assert.equal(bytes.toString("ascii", 0, 6), "GIF89a");
      if (process.env.EXPORT_CHECK_DIR)
        await file.saveAs(join(process.env.EXPORT_CHECK_DIR, "review." + type));
      assert.deepEqual(await $(".readout").allTextContents(), times);
      assert.equal(await $(".selected.cell").count(), 2);
    }
    await $("#export").click();
    await $("#exportRange").selectOption("full");
    await $("#exportScope").selectOption("all");
    await $("#startExport").click();
    await $("#cancelExport").click();
    await $("#exportStatus").filter({ hasText: "已停止导出" }).waitFor();
    await page.keyboard.press("Escape");
    assert.deepEqual(await $(".readout").allTextContents(), times);
    assert.deepEqual(errors, []);
    console.log(
      "Passed: GIF and H.264 downloads, selection, ranges, speed, pause and cancellation",
    );
  } finally {
    await page.close();
  }
}
