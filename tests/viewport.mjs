import { inputFile } from "./input.mjs";
import { strict as assert } from "node:assert";

// Use the actual raster scissor rectangles. Identical CSS boxes alone would
// not catch a WebGL coordinate mismatch on high-density displays.
export async function checkSizes(browser, url) {
  for (const ratio of [1, 1.25, 1.5, 2]) {
    const page = await browser.newPage({ deviceScaleFactor: ratio });
    await page.addInitScript(() => {
      const gl = WebGL2RenderingContext.prototype;
      const scissor = gl.scissor;
      window.rectangles = [];
      gl.scissor = function (...args) {
        window.rectangles.push(args);
        return scissor.apply(this, args);
      };
    });
    await page.goto(url);
    await page.locator(".cell").first().waitFor();
    await page.locator("#file").setInputFiles(inputFile());
    await page.locator(".librow").last().waitFor();
    await page.click("#multi");
    for (let i = 0; i < 6; i++) await page.locator(".librow").nth(i).click();
    await page.click("#place");
    await page.click("#play");
    for (const [width, height, n] of [
      [1260, 790, 4],
      [860, 570, 6],
      [910, 620, 2],
      [1430, 900, 1],
      [1184, 700, 4],
      [1280, 720, 6],
    ]) {
      await page.setViewportSize({ width, height });
      await page.click('[data-grid="' + n + '"]');
      const errors = await page.evaluate(async () => {
        await new Promise((r) =>
          requestAnimationFrame(() => requestAnimationFrame(r)),
        );
        const $ = (id) => document.querySelector(id);
        const stage = $("#stage").getBoundingClientRect(),
          cv = $("#cv"),
          box = cv.getBoundingClientRect();
        const problems = [];
        if (
          Math.abs(stage.width - box.width) > 1 ||
          Math.abs(stage.height - box.height) > 1 ||
          box.bottom > $(".transport").getBoundingClientRect().top + 1
        )
          problems.push("canvas outside stage");
        if (
          document.body.scrollWidth > innerWidth + 1 ||
          document.body.scrollHeight > innerHeight + 1
        )
          problems.push("window overflow");
        if ($("#layouts").getBoundingClientRect().right > innerWidth)
          problems.push("toolbar overflow");
        window.rectangles = [];
        $("#bar").dispatchEvent(new Event("input"));
        const cells = Array.from(document.querySelectorAll(".cell"));
        const sx = box.width / cv.width,
          sy = box.height / cv.height;
        const last = window.rectangles.slice(-cells.length);
        // A single view can reuse its last scissor without a new driver call.
        if (!last.length && cells.length === 1) {
          const gl = cv.getContext("webgl2");
          last.push(gl.getParameter(gl.SCISSOR_BOX));
        }
        cells.forEach((cell, i) => {
          const c = cell.getBoundingClientRect();
          if (!last[i]) return problems.push("missing scissor");
          const [x, y, w, h] = last[i];
          if (
            [
              box.left + x * sx - c.left,
              box.bottom - y * sy - c.bottom,
              w * sx - c.width,
              h * sy - c.height,
            ].some((d) => Math.abs(d) > 1.5)
          )
            problems.push("cell " + i + " mismatch");
        });
        return problems;
      });
      assert.deepEqual(
        errors,
        [],
        width + "x" + height + " at " + ratio + "x, " + n + " cells: " + errors,
      );
      if (process.env.CAPTURE && ratio === 2 && width === 1184)
        await page.screenshot({ path: "target/retina.png", scale: "css" });
    }
    await page.close();
  }
  console.log("Passed: 24 viewport, layout and display scale combinations");
  const mobile = await browser.newPage({
    viewport: { width: 400, height: 720 },
  });
  await mobile.goto(url);
  await mobile.click('[data-grid="6"]');
  await mobile.setInputFiles(
    "#file",
    [1, 4, 1.5, 2, 2.5, 3].map((d, i) => ({
      ...inputFile(1, d),
      name: "animation" + i + ".glb",
    })),
  );
  await mobile.locator(".cellPlay").nth(5).waitFor();
  for (const mode of ["single", "progress", "time"]) {
    await mobile.selectOption("#sync", mode);
    await mobile.fill("#bar", "6000");
    const fits = await mobile.locator(".readout").evaluateAll(
      (nodes) =>
        nodes.length === 6 &&
        nodes.every((n) => {
          const box = n.getBoundingClientRect(),
            cell = n.closest(".cell").getBoundingClientRect();
          return (
            box.right <= cell.right && box.left >= cell.left && box.height < 17
          );
        }),
    );
    assert.ok(fits, "six-cell timing overflow in " + mode);
  }
  await mobile.close();
}
