import { strict as assert } from "node:assert";
import { inputFile } from "./input.mjs";

export async function checkPrecision(browser, url) {
  const page = await browser.newPage({ viewport: { width: 860, height: 570 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(9000);
  const $ = (s) => page.locator(s);
  const key = (k) => page.keyboard.press(k);
  const frame = async (f) =>
    assert.equal(await $("#frame").inputValue(), String(f));
  const go = async (f) => {
    await $("#frame").fill(String(f));
    await key("Enter");
    await frame(f);
  };
  await page.goto(url);
  await $('[data-grid="2"]').click();
  await $("#file").setInputFiles([
    { ...inputFile(1, 72.012, ["慢动作"]), name: "long.glb" },
    { ...inputFile(2, 1, ["快动作"]), name: "short.glb" },
  ]);
  await $(".cellPlay").nth(1).waitFor();
  await go(1080);
  await key("z");
  assert.equal(await $("#detail").getAttribute("aria-pressed"), "true");
  assert.equal(await $("#overview").isVisible(), true);
  const ticks = () => $("#ticks span").allTextContents();
  const labels = await ticks();
  assert.equal(labels[0], "F1060");
  assert.equal(labels.at(-1), "F1100");
  const rail = await $("#rail").boundingBox();
  const bar = await $("#bar").boundingBox();
  await page.mouse.click(
    rail.x + rail.width * (15.24 / 40),
    bar.y + bar.height / 2,
  );
  await frame(1075);
  assert.deepEqual(await ticks(), labels);
  await key("i");
  await key("Shift+ArrowRight");
  await key("o");
  await frame(1085);
  const range = await $("#rangeInfo").textContent();
  assert.match(range, /35.83.*36.17/);
  await key("ArrowRight");
  await frame(1075);
  await $("#note").fill("在第 1075 帧检查长动作");
  await $("#saveNote").click();
  await $("#saveNote.saved").waitFor();
  await $("#overview").fill("9000");
  await frame(1944);
  assert.equal(await $("#window").isVisible(), false);
  assert.equal(await $(".point").count(), 0);
  await key("[");
  await frame(1075);
  assert.equal(await $("#window").isVisible(), true);
  assert.equal(await $(".point").count(), 1);
  await key("n");
  await $("#note").fill("同一帧再次检查手腕");
  await $("#saveNote").click();
  await $("#saveNote.saved").waitFor();
  assert.equal(await $(".point.stacked").textContent(), "2");
  await $(".point.stacked").click();
  assert.equal(await $("#note").inputValue(), "在第 1075 帧检查长动作");
  await $(".point.stacked").click();
  assert.equal(await $("#note").inputValue(), "同一帧再次检查手腕");
  await $("#trimStart").click();
  await frame(1075);
  await key("z");
  assert.equal(await $("#rangeInfo").textContent(), range);
  assert.match((await ticks())[0], /^0s/);
  await $("#detail").click();
  await key("x");
  await key("End");
  await frame(2161);
  assert.equal((await ticks()).at(-1), "F2161");
  await key("ArrowLeft");
  await frame(2160);
  assert.equal(await $("#time b").textContent(), "72.00");
  await key("ArrowRight");
  await frame(2161);
  await key("ArrowRight");
  await frame(0);
  await page.selectOption("#sync", "time");
  await go(900);
  await key("2");
  assert.equal(await $("#focusTime").textContent(), "B 格　1.00 s · F30");
  await $("#fps").selectOption("60");
  await frame(1800);
  await key("ArrowRight");
  await frame(1801);
  await page.selectOption("#sync", "progress");
  await key("Home");
  assert.equal((await ticks())[0], "F0");
  await go(2160);
  assert.equal(await $("#focusTime").textContent(), "B 格　0.50 s · F30");
  await key("i");
  await key("Shift+ArrowRight");
  await key("o");
  for (const width of [320, 400, 640, 860, 1080, 1440]) {
    await page.setViewportSize({ width, height: width < 760 ? 720 : 570 });
    const valid = await page.evaluate(async () => {
      // ResizeObserver runs after animation-frame callbacks. Measure the
      // reflowed ruler on the following painted frame in both browsers.
      await new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve)),
      );
      const s = document.querySelector(".scopeLine");
      const labels = [
        ...document.querySelectorAll("#ticks span:not([hidden])"),
      ];
      const nodes = labels.map((e) => e.getBoundingClientRect());
      const frameAt = (el) => Number(el.textContent.slice(1));
      return {
        spacing:
          document.querySelector("#rail").clientWidth /
          (frameAt(labels.at(-1)) - frameAt(labels[0])),
        overflow: s.scrollWidth - s.clientWidth,
        overlap: nodes.slice(1).some((e, i) => e.left <= nodes[i].right),
        labels: labels.map((el, i) => [
          el.textContent,
          nodes[i].left,
          nodes[i].right,
        ]),
        sizes: [...s.children]
          .filter((e) => e.offsetWidth)
          .map((e) => [e.id, e.offsetWidth]),
      };
    });
    assert.ok(
      valid.overflow <= 1 && !valid.overlap && valid.spacing >= 16,
      "Frame ruler labels/controls at " + width + " " + JSON.stringify(valid),
    );
    await frame(2170);
  }
  assert.deepEqual(errors, []);
  await page.close();
  console.log(
    "Passed: 72.012s frame ruler, scrub snapping, overview, linked FPS, range, fractional tail and 6 widths",
  );
}
