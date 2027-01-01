import { placeClips } from "./choose.mjs";
import { strict as assert } from "node:assert";
import { performer } from "./performer.mjs";

export async function checkWorkflow(browser, url) {
  const first = await performer(),
    revision = await performer(2);
  const page = await browser.newPage({
    viewport: { width: 1360, height: 820 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(12000);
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
  const $ = (s) => page.locator(s);
  const click = (s) => $(s).click();
  const key = (k) => page.keyboard.press(k);
  const cell = (i) => $('[data-slot="' + i + '"]');
  const times = async () =>
    (await $(".readout").allTextContents()).map(parseFloat);
  const at = async (...expected) => assert.deepEqual(await times(), expected);
  const direct = async (value) => page.fill("#bar", String(value));
  const go = async (f) => {
    await $("#frame").fill(String(f));
    await key("Enter");
  };
  const pick = async (selector, data) => {
    const pending = page.waitForEvent("filechooser");
    await click(selector);
    await (await pending).setFiles(data);
  };
  const notes = () =>
    page.evaluate(() =>
      Object.keys(localStorage)
        .filter((s) => s.startsWith("review/"))
        .map((k) => JSON.parse(localStorage[k])),
    );
  const titleList = () => $(".handle .cut").allTextContents();
  await page.goto(url);
  await $("#welcome").waitFor();
  assert.equal(await $(".drop:visible").count(), 0);
  await pick("#welcomeOpen", first);
  await placeClips(page,6);
  await cell(5).locator(".cellPlay").waitFor();
  assert.equal(await $("#bones").isEnabled(), true);
  const names = await titleList();
  assert.equal(new Set(names).size, 6);
  assert.deepEqual(
    (await $(".readout").allTextContents()).map((s) =>
      parseFloat(s.split("/")[1]),
    ),
    [0.8, 1.6, 2.4, 4, 1.2, 3.2],
  );
  await key("2");
  await go(18);
  await at(0, 0.6, 0, 0, 0, 0);
  await page.selectOption("#fps", "60");
  assert.equal(await $("#frame").inputValue(), "36");
  await key("ArrowRight");
  await at(0, 0.62, 0, 0, 0, 0);
  await key("Shift+ArrowLeft");
  await at(0, 0.45, 0, 0, 0, 0);
  await page.selectOption("#fps", "30");
  await cell(3).locator(".cellBar").fill("5000");
  await at(0, 0.45, 0, 2, 0, 0);
  const size = await $("#stage").boundingBox();
  await key("l");
  assert.equal(await $("#sync").inputValue(), "time");
  assert.deepEqual(await $("#stage").boundingBox(), size);
  await at(0.8, 1.6, 2, 2, 1.2, 2);
  assert.equal(await $(".holding").count(), 3);
  await $(".stop").first().click();
  await at(0.8, 0.8, 0.8, 0.8, 0.8, 0.8);
  await cell(1).locator(".cellBar").fill("7500");
  await at(0.8, 1.2, 1.2, 1.2, 1.2, 1.2);
  await direct(6500);
  await cell(0).dblclick();
  assert.equal(await $(".cell").count(), 1);
  await key("Escape");
  assert.equal(await $("#sync").inputValue(), "time");
  await at(0.8, 1.6, 2.4, 2.6, 1.2, 2.6);
  await key("l");
  assert.equal(await $("#sync").inputValue(), "progress");
  await direct(2500);
  await key("i");
  await direct(5000);
  await key("o");
  assert.match(await $("#rangeInfo").textContent(), /1.00.*2.00/);
  await key("ArrowRight");
  await at(0.2, 0.4, 0.6, 1, 0.3, 0.8);
  await key("ArrowLeft");
  await at(0.4, 0.8, 1.2, 2, 0.6, 1.6);
  await key("i");
  assert.match(await $("#toast").textContent(), /入点必须/);
  const rail = await $("#rail").boundingBox(),
    left = await $("#trimStart").boundingBox();
  await page.mouse.move(left.x + left.width / 2, left.y + left.height / 2);
  await page.mouse.down();
  await page.mouse.move(rail.x + 0.3 * rail.width, left.y + left.height / 2, {
    steps: 6,
  });
  await page.mouse.up();
  assert.match(await $("#rangeInfo").textContent(), /1.20.*2.00/);
  await key("Shift+o");
  await at(0.4, 0.8, 1.2, 2, 0.6, 1.6);
  await key("Shift+i");
  await at(0.24, 0.48, 0.72, 1.2, 0.36, 0.96);
  await $("#trimEnd").focus();
  await key("ArrowLeft");
  assert.match(await $("#rangeInfo").textContent(), /1.20.*1.97/);
  await $("#trimEnd").blur();
  await key("x");
  assert.equal(await $("#window").isHidden(), true);
  await cell(1).locator(".cellBar").fill("3750");
  await at(0.3, 0.6, 0.9, 1.5, 0.45, 1.2);
  await click("#side");
  // Compare only the rendered pose, without the changing legend or controls.
  const bodyCrop = async (i) => {
    const { x, y, width, height } = await cell(i).boundingBox();
    return page.screenshot({
      clip: {
        x: x + width * 0.25,
        y: y + height * 0.25,
        width: width * 0.5,
        height: height * 0.55,
      },
    });
  };
  // Ignore subpixel rounding in antialiased edges between GPU passes.
  const changedPixels = (a, b) =>
    page.evaluate(
      async (pngs) => {
        const canvas = document.createElement("canvas");
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        const read = async (src) => {
          const img = new Image();
          img.src = "data:image/png;base64," + src;
          await img.decode();
          canvas.width = img.width;
          canvas.height = img.height;
          ctx.drawImage(img, 0, 0);
          return ctx.getImageData(0, 0, img.width, img.height).data;
        };
        const first = await read(pngs[0]),
          second = await read(pngs[1]);
        let count = 0;
        for (let i = 0; i < first.length; i += 4)
          if (
            [0, 1, 2].some((j) => Math.abs(first[i + j] - second[i + j]) > 12)
          )
            count++;
        return count;
      },
      [a.toString("base64"), b.toString("base64")],
    );
  const currentPose = await bodyCrop(1);
  const neighbor = await bodyCrop(2);
  await key("g");
  await page.selectOption("#trailStep", "5");
  assert.equal(await $(".trailLegend:visible").count(), 1);
  assert.equal(await $(".trailLegend:visible .past").textContent(), "前5 帧");
  const ghosts = await changedPixels(await bodyCrop(1), currentPose);
  const spill = await changedPixels(await bodyCrop(2), neighbor);
  await key("g");
  const residue = await changedPixels(await bodyCrop(1), currentPose);
  console.log("Trail pixel delta", { ghosts, spill, residue });
  assert.ok(
    ghosts > 150 && spill < 5 && residue < 5,
    "Trails must only alter the selected pose while enabled",
  );
  await at(0.3, 0.6, 0.9, 1.5, 0.45, 1.2);
  await click("#bones");
  await click("#gridFloor");
  await key("n");
  await page.keyboard.type("Check landing 1 in/out");
  await key("Escape");
  await direct(7500);
  await click("#front");
  await click("#copy");
  assert.match(
    await page.evaluate(() => window.copied),
    /B 格 · 起跳[\s\S]*0.60 秒[\s\S]*F18[\s\S]*侧面[\s\S]*Check landing 1 in\/out/,
  );
  await click(".point.draft");
  await at(0.3, 0.6, 0.9, 1.5, 0.45, 1.2);
  assert.equal(await $("#note").inputValue(), "Check landing 1 in/out");
  assert.equal(await $("#side").getAttribute("aria-pressed"), "true");
  assert.equal(await $("#bones").getAttribute("aria-pressed"), "true");
  assert.equal(await $("#gridFloor").getAttribute("aria-pressed"), "false");
  await $("#note").focus();
  await key("Control+Enter");
  await $("#saveNote.saved").waitFor();
  assert.equal((await notes()).length, 1);
  await direct(5000);
  await key("n");
  await $("#note").fill("落地缓冲");
  await click("#saveNote");
  assert.equal((await notes()).length, 2);
  assert.equal(await $(".point").count(), 2);
  const saved = (await notes()).find((n) => n.note === "落地缓冲");
  await direct(7000);
  await $("#note").fill("");
  assert.equal(await $("#saveNote").isDisabled(), true);
  await $("#note").fill("落地缓冲二次修订");
  await click("#saveNote");
  assert.equal((await notes()).length, 2);
  const updated = (await notes()).find((n) => n.id === saved.id);
  assert.equal(updated.time, saved.time);
  assert.equal(updated.note, "落地缓冲二次修订");
  await click("#pin");
  await key("[");
  assert.equal(await $("#note").inputValue(), "Check landing 1 in/out");
  await key("]");
  assert.equal(await $("#note").inputValue(), "落地缓冲二次修订");
  await pick("#newVer", first);
  await $("#toast").filter({ hasText: /相同/ }).waitFor();
  assert.equal(await $("#compare").isHidden(), true);
  assert.equal(await $("#note").inputValue(), "落地缓冲二次修订");
  await key("3");
  await $("#note").fill("侧踢，保留未保存草稿");
  await key("Escape");
  await key("2");
  await pick("#newVer", revision);
  await $("#compare").waitFor();
  assert.equal(await $("#reviews b").textContent(), "0");
  assert.equal(await $(".point").count(), 0);
  await click("#compare");
  assert.equal(await $(".cell").count(), 2);
  await at(0.8, 1);
  await direct(3750);
  await key("Escape");
  assert.deepEqual(await titleList(), names);
  await at(0.38, 0.75, 1.13, 1.88, 0.56, 1.5);
  assert.equal(await $("#sync").inputValue(), "progress");
  await click("#switchVersion");
  assert.match(
    await cell(1).locator(".bottom .cut").textContent(),
    /Studio-1.*V1/,
  );
  assert.equal(await $("#reviews b").textContent(), "2");
  await key("v");
  assert.match(
    await cell(1).locator(".bottom .cut").textContent(),
    /Studio-2.*V2/,
  );
  await key("Shift+v");
  assert.equal(await $(".revision").count(), 2);
  await key("Shift+v");
  assert.deepEqual(await titleList(), names);
  await key("v");
  assert.equal(await $("#reviews b").textContent(), "2");
  await click("#history");
  assert.match(await $("#draftText").inputValue(), /侧踢，保留未保存草稿/);
  await click("#restoreDraft");
  assert.equal(await $("#note").inputValue(), "侧踢，保留未保存草稿");
  assert.match(await $("#target").textContent(), /侧踢/);
  await page.reload();
  await $("#welcome").waitFor();
  assert.equal(await $("#history").isVisible(), false);
  await pick("#open", { ...first, name: "renamed.glb" });
  await cell(3).locator(".cellPlay").waitFor();
  assert.equal(await $("#reviews b").textContent(), "2");
  await click("#reviews");
  await click("#onlyClip");
  assert.equal(await $(".reviewLoad").count(), 0);
  assert.equal(await $("#copyNotes").isDisabled(), true);
  await click("#onlyClip");
  await $("#findNote").fill("缓冲");
  assert.equal(await $(".reviewLoad").count(), 1);
  await click("#copyNotes");
  const one = await page.evaluate(() => window.copied);
  assert.match(one, /落地缓冲二次修订/);
  assert.doesNotMatch(one, /Check landing/);
  await click("#reviews");
  await click("#copyNotes");
  assert.match(
    await page.evaluate(() => window.copied),
    /Check landing[\s\S]*落地缓冲二次修订/,
  );
  await click("#reviews");
  await $(".reviewLoad").first().click();
  await at(0, 0.6, 0, 0);
  assert.equal(await $("#letter").textContent(), "B");
  assert.equal(await $("#note").inputValue(), "Check landing 1 in/out");
  await click("#copy");
  assert.match(await page.evaluate(() => window.copied), /Studio-1.glb.*V1/);
  await click("#reviews");
  await $(".deleteNote").last().click();
  assert.equal((await notes()).length, 2);
  await click(".deleteNote.confirm");
  assert.equal((await notes()).length, 1);
  await click("#closeReviews");
  await click("#newNote");
  await $("#note").fill("不要丢掉它");
  await page.evaluate(() => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) {
      if (k.startsWith("review/"))
        throw new DOMException("Full", "QuotaExceededError");
      return set.call(this, k, v);
    };
  });
  await click("#saveNote");
  assert.match(await $("#toast").textContent(), /保存失败/);
  assert.equal(await $("#note").inputValue(), "不要丢掉它");
  assert.equal((await notes()).length, 1);
  await key("/");
  assert.equal(
    await $("#search").evaluate((e) => e === document.activeElement),
    true,
  );
  await $("#search").fill("Wave");
  assert.equal(await $(".librow").count(), 1);
  await key("Escape");
  assert.equal(await $(".librow").count(), 6);
  assert.deepEqual(errors, []);
  await page.close();
  console.log(
    "Passed: skinned 6-clip GLB, local scrubbing, range, pinned feedback, compare, recovery, edit, delete, storage failure",
  );
}
