import { strict as assert } from "node:assert";
import { inputFile } from "./input.mjs";

export async function checkPanes(browser, url) {
  const page = await browser.newPage({
    viewport: { width: 1360, height: 850 },
  });
  page.setDefaultTimeout(6500);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(() =>
    Object.defineProperty(window, "showOpenFilePicker", { value: undefined }),
  );
  const $ = (s) => page.locator(s),
    pane = (i) => $('[data-slot="' + i + '"]'),
    box = (i) => pane(i).boundingBox();
  const shift = (i) => pane(i).click({ modifiers: ["Shift"] });
  const count = async (n) => {
    assert.equal(await $(".cell").count(), n);
    assert.equal(await $(".divider").count(), n - 1);
  };
  const drag = async (from, to, side) => {
    const { width: w, height: h } = await box(to);
    const [x, y] = {
      left: [9, h / 2],
      right: [w - 9, h / 2],
      top: [w / 2, 9],
      bottom: [w / 2, h - 9],
      center: [w / 2, h / 2],
    }[side];
    await from.dragTo(pane(to), { targetPosition: { x, y } });
  };
  const slide = async (el, dx, dy) => {
    const r = await el.boundingBox();
    const x = r.x + r.width / 2,
      y = r.y + r.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx, y + dy, { steps: 5 });
    await page.mouse.up();
  };
  const times = async () =>
    Promise.all(
      [0, 1, 2].map(async (i) =>
        parseFloat(await pane(i).locator(".readout").textContent()),
      ),
    );
  const row = (i) => $(".librow").nth(i);
  const file = (i, d) => ({
    ...inputFile(i, d, ["Clip " + i]),
    name: "test-" + i + ".glb",
  });
  await page.goto(url);
  await $("#file").setInputFiles([file(1, 2), file(2, 4)]);
  await pane(1).waitFor();
  await count(2);
  await drag(row(0), 0, "bottom");
  await count(3);
  assert.ok(
    (await box(2)).y > (await box(0)).y &&
      (await box(2)).x === (await box(0)).x,
  );
  const start = await box(0);
  await slide($(".divider.x"), 90, 0);
  await slide($(".divider.y"), 0, -38);
  const resized = await box(0);
  assert.ok(
    resized.width > start.width + 80 && resized.height < start.height - 30,
  );
  await $(".divider.x").focus();
  await page.keyboard.press("ArrowLeft");
  assert.equal((await box(0)).width, resized.width - 8);
  await $(".divider.x").dblclick();
  assert.equal((await box(0)).width, start.width);
  await drag(row(1), 2, "center");
  await count(3);
  assert.equal(await pane(2).locator(".handle .cut").textContent(), "Clip 1");
  await drag(pane(2).locator(".handle"), 1, "top");
  await count(3);
  assert.equal((await box(2)).x, (await box(1)).x);
  assert.ok((await box(2)).y < (await box(1)).y);
  await drag(row(0), 0, "left");
  await drag(row(1), 0, "right");
  await count(5);
  assert.ok(
    (await box(3)).x < (await box(0)).x && (await box(4)).x > (await box(0)).x,
  );
  for (const i of [3, 4]) {
    await pane(i).hover();
    await pane(i).locator(".actions button").last().click();
  }
  await count(3);
  assert.equal((await box(0)).width, start.width);
  await pane(0).click();
  await shift(1);
  assert.equal(await $(".cell.selected").count(), 2);
  await $("#side").click();
  await $("#bar").fill("2500");
  assert.deepEqual(await times(), [0.5, 1, 0]);
  await page.keyboard.press("ArrowRight");
  assert.deepEqual(await times(), [0.53, 1.03, 0]);
  await $("#speed").selectOption("1.5");
  await page.keyboard.press("Space");
  await page.waitForFunction(
    () => document.querySelectorAll(".cell.running").length === 2,
  );
  await page.keyboard.press("Space");
  assert.equal(await $(".cell.running").count(), 0);
  assert.equal((await times())[2], 0);
  await $("#sync").selectOption("time");
  await $("#bar").fill("3750");
  assert.deepEqual(await times(), [1.5, 1.5, 0]);
  await $("#sync").selectOption("progress");
  assert.deepEqual(await times(), [0.75, 1.5, 0]);
  await $("#sync").selectOption("single");
  await slide(pane(1), 42, 20);
  await pane(0).dispatchEvent("wheel", { deltaY: -120 });
  assert.equal(await $(".cell.selected").count(), 2);
  const info = await $("#cameraInfo").textContent();
  assert.match(info, /自定义/);
  assert.ok(parseInt(info.split(" · ")[1]) > 100);
  await shift(2);
  await shift(1);
  assert.equal(await $(".cell.selected").count(), 2);
  await page.keyboard.press("Escape");
  assert.equal(await $(".cell.selected").count(), 1);
  assert.equal(await $("#cameraInfo").textContent(), "100%");
  assert.equal(await $("#speed").inputValue(), "1");
  for (const i of [0, 1]) {
    await pane(i).click();
    assert.equal(await $("#cameraInfo").textContent(), info);
    assert.equal(await $("#speed").inputValue(), "1.5");
  }
  await shift(0);
  const old = await box(2);
  const chooser = page.waitForEvent("filechooser");
  await $("#newVer").click();
  await (await chooser).setFiles(file(1, 3));
  await $("#compare").click();
  await count(2);
  await slide($(".divider"), -40, 0);
  await page.keyboard.press("Escape");
  assert.deepEqual(await box(2), old);
  assert.equal(await $(".cell.selected").count(), 2);
  await pane(2).click();
  await $("#splitBelow").click();
  await $("#splitRight").click();
  await count(5);
  await $("#arrange").click();
  await count(5);
  await page.keyboard.press("Shift+Digit1");
  assert.equal(await $(".cell.selected").count(), 2);
  await $("#clearSelection").click();
  assert.equal(await $(".cell.selected").count(), 1);
  await row(1).click({ modifiers: ["Shift"] });
  if (await page.locator("#place").isDisabled()) await row(0).click();
  await $("#place").click();
  await count(2);
  assert.equal(await $(".cell.selected").count(), 2);
  assert.equal(await $(".cell.running").count(), 2);
  await page.keyboard.press("Space");
  assert.equal(await $(".cell.running").count(), 0);
  await page.keyboard.press("Escape");
  for (let i = 0; i < 5; i++)
    await $(i % 2 ? "#splitBelow" : "#splitRight").click();
  await count(7);
  await $("#arrange").click();
  await count(7);
  assert.deepEqual(errors, []);
  await page.close();
  console.log(
    "Passed: nested four-edge docking, replace, move, resize, selection, scoped cameras and transport, comparison restore",
  );
}
