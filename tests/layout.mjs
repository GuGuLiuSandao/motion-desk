import { placeClips } from "./choose.mjs";
import { strict as assert } from "node:assert";
import { inputFile } from "./input.mjs";

// Measure the populated state. A sparse workspace misses controls that only
// appear for saved/draft feedback, watched files or multiple revisions.
export async function checkLayout(browser, url) {
  const page = await browser.newPage();
  const $ = (s) => page.locator(s);
  await page.addInitScript(
    ([old, updated]) => {
      window.showOpenFilePicker = async () => {
        const bytes = window.loaded ? updated : old;
        window.loaded = true;
        const f = new File(
          [new Uint8Array(bytes)],
          "character_long_version_name_for_layout_test.glb",
        );
        return [{ getFile: async () => f }];
      };
    },
    [[...inputFile(1, 3).buffer], [...inputFile(2, 4.7).buffer]],
  );
  await page.goto(url);
  await $("#open").click();
  await placeClips(page,6);
  await $(".cellPlay").nth(5).waitFor();
  await $("#note").fill("切换版本前的意见");
  await $("#newVer").click();
  await $("#compare").waitFor();
  await $("#trail").click();
  await $("#note").fill("新版意见");
  await $("#note").blur();
  const widths = [
    320, 360, 375, 390, 400, 420, 430, 431, 480, 535, 556, 640, 710, 760, 761,
    780, 800, 821, 840, 860, 890, 920, 951, 990, 1040, 1061, 1100, 1181, 1260,
    1440, 1920,
  ];
  const issues = [];
  for (const width of widths) {
    const height = width <= 760 ? 720 : width <= 1024 ? 570 : 790;
    await page.setViewportSize({ width, height });
    const found = await page.evaluate(async () => {
      await new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve)),
      );
      const errors = [];
      if (
        document.body.scrollWidth > innerWidth + 1 ||
        document.body.scrollHeight > innerHeight + 1
      )
        errors.push(
          "body " +
            document.body.scrollWidth +
            "×" +
            document.body.scrollHeight,
        );
      for (const s of [
        "header",
        "#toolbar",
        ".controls",
        ".scopeLine",
        ".feedback",
      ]) {
        const bar = document.querySelector(s);
        const box = bar.getBoundingClientRect();
        if (bar.scrollWidth > bar.clientWidth + 1)
          errors.push(s + " +" + (bar.scrollWidth - bar.clientWidth));
        const children = [
          ...bar.querySelectorAll("button,select,input"),
        ].filter((e) => e.getBoundingClientRect().width);
        for (let i = 0; i < children.length; i++) {
          const node = children[i],
            r = node.getBoundingClientRect();
          if (r.right > box.right + 1 || r.left < box.left - 1)
            errors.push(s + " " + (node.id || node.textContent) + " outside");
          if (node.id === "note" && r.width < 60)
            errors.push("note " + Math.round(r.width));
          for (const other of children.slice(i + 1)) {
            const b = other.getBoundingClientRect();
            if (
              r.left < b.right - 1 &&
              r.right > b.left + 1 &&
              r.top < b.bottom - 1 &&
              r.bottom > b.top + 1
            )
              errors.push(
                (node.id || node.textContent) +
                  " overlaps " +
                  (other.id || other.textContent),
              );
          }
        }
      }
      return errors;
    });
    if (found.length) issues.push([width, found]);
  }
  await page.close();
  assert.deepEqual(issues, [], JSON.stringify(issues));
  console.log(
    "Passed: " +
      widths.length +
      " populated layouts with file watch, versions, trails and drafts",
  );
}
