import { strict as assert } from "node:assert";
import { inputFile } from "./input.mjs";

export async function checkPlayback(browser, url) {
  const page = await browser.newPage({
    viewport: { width: 1120, height: 720 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const $ = (s) => page.locator(s);
  await page.goto(url);
  await $('[data-grid="2"]').click();
  await $("#file").setInputFiles([
    { ...inputFile(1, 1), name: "short.glb" },
    { ...inputFile(2, 4), name: "long.glb" },
  ]);
  await $(".cellPlay").nth(1).waitFor();
  const clocks = () => $(".timing").allTextContents();
  const expectTime = async (a, b) =>
    assert.deepEqual(
      (await clocks()).map((t) =>
        Number(t.split(" / ")[0].split(" · ").at(-1)),
      ),
      [a, b],
    );
  const click = (s) => $(s).evaluate((el) => el.click());
  const key = (k) => page.keyboard.press(k);
  const select = (s, value) =>
    $(s).evaluate((el, v) => {
      el.value = v;
      el.dispatchEvent(new Event("change"));
    }, value);
  const seek = (value) =>
    $("#bar").evaluate((el, v) => {
      el.value = v;
      el.dispatchEvent(new Event("input"));
    }, value);
  const focus = (i) =>
    $(".cell")
      .nth(i)
      .dispatchEvent("pointerdown", { button: 0, pointerId: 1, bubbles: true });
  // Real mouse drag on the transport, before freezing the playback clock.
  const box = await $("#bar").boundingBox();
  await page.mouse.move(box.x + 8, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, {
    steps: 5,
  });
  await page.mouse.up();
  assert.match(await $("#seekHint").textContent(), /0.50 s · 50%/);
  assert.ok(Math.abs(Number(await $("#bar").inputValue()) - 5000) < 120);
  assert.match((await clocks())[1], /^0.00 \/ 4.00/);
  await seek(0);
  // Control frame timestamps without waiting for a particular GPU frame rate.
  await page.evaluate(() => {
    let now = 0,
      id = 0;
    const queue = new Map();
    performance.now = () => now;
    window.requestAnimationFrame = (cb) => {
      queue.set(++id, cb);
      return id;
    };
    window.cancelAnimationFrame = (id) => queue.delete(id);
    window.step = (ms) => {
      now += ms;
      const list = [...queue.values()];
      queue.clear();
      list.forEach((cb) => cb(now));
    };
  });
  const step = (ms) => page.evaluate((n) => window.step(n), ms);
  await click("#play");
  await step(250);
  await expectTime(0.25, 0);
  await click('[data-slot="1"] .cellPlay');
  await step(250);
  await expectTime(0.5, 0.25);
  await key("Space");
  await step(200);
  await expectTime(0.7, 0.25);
  await key("ArrowRight");
  await expectTime(0.7, 0.28);
  await key("ArrowLeft");
  await expectTime(0.7, 0.25);
  await key("Shift+Space");
  await step(150);
  await expectTime(0.7, 0.25);
  await key("Shift+Space");
  await step(400);
  await expectTime(0.1, 0.65);
  await click("#all");
  await select("#sync", "time");
  await seek(0);
  await click("#play");
  await step(1500);
  await expectTime(1, 1.5);
  assert.match((await clocks())[0], /尾帧/);
  await focus(0);
  await step(500);
  await expectTime(1, 2);
  await select("#sync", "progress");
  await expectTime(0.5, 2);
  await select("#sync", "time");
  await expectTime(1, 2);
  await click("#loop");
  await step(2200);
  await expectTime(1, 4);
  assert.equal(await $("#play").getAttribute("data-on"), "false");
  await click("#play");
  await step(250);
  await expectTime(0.25, 0.25);
  await click("#play");
  await select("#sync", "progress");
  await seek(5000);
  await expectTime(0.5, 2);
  assert.match((await clocks())[0], /0.25×/);
  await focus(1);
  await key("ArrowRight");
  await expectTime(0.51, 2.03);
  await key("End");
  await expectTime(1, 4);
  await key("Home");
  await expectTime(0, 0);
  await click("#loop");
  await click("#play");
  await step(4500);
  await expectTime(0.13, 0.5);
  await select("#sync", "single");
  await step(250);
  await expectTime(0.13, 0.5);
  await seek(5000);
  await $("#file").evaluate((el) => {
    el.click = () => {};
  });
  await click("#newVer");
  await $("#file").setInputFiles(inputFile(3, 6));
  await page.waitForFunction(() =>
    document.querySelectorAll(".timing")[1].textContent.includes("6.00"),
  );
  await expectTime(0.13, 3);
  await select("#speed", "2");
  await click("#play");
  await step(500);
  await expectTime(0.13, 4);
  await focus(0);
  assert.equal(await $("#speed").inputValue(), "1");
  await step(250);
  await expectTime(0.13, 4.5);
  await click("#all");
  assert.deepEqual(errors, []);
  await page.close();
  console.log(
    "Passed: independent playback, 1s/4s comparison, scrub, stepping, loops and 6s revision",
  );
}
