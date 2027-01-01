// Compiled only into the opt-in Windows test harness. Exercise the same
// controls as the browser suite while the external driver uses motionctl.
(async () => {
  const $ = (selector) => document.querySelector(selector);
  const all = (selector) => [...document.querySelectorAll(selector)];
  const check = (ok, why) => {
    if (!ok) throw Error(why);
  };
  const until = async (test, why) => {
    const deadline = Date.now() + 30000;
    while (!test()) {
      if (Date.now() >= deadline)
        throw Error(why + " · " + $("#toast")?.textContent);
      await new Promise((r) => setTimeout(r, 50));
    }
  };
  const checkpoint = (step, result) =>
    window.__TAURI_INTERNALS__.invoke("checkpoint", { step, result });
  const click = (selector) => $(selector).click();
  const change = (selector, value, event = "change") => {
    const field = $(selector);
    field.value = String(value);
    field.dispatchEvent(new Event(event, { bubbles: true }));
  };
  const seek = (value) => change("#bar", value, "input");
  const times = () => all(".readout").map((e) => parseFloat(e.textContent));
  const expectTime = (...expected) =>
    check(
      JSON.stringify(times()) === JSON.stringify(expected),
      "Unexpected positions: " + times(),
    );
  const text = "起跳时检查右膝，调整摆臂幅度";
  try {
    await until(() => $(".cell"), "workbench not mounted");
    check(
      all(".cell.empty").length === 1 && !$(".librow"),
      "expected empty launch",
    );
    await checkpoint("ready", { empty: true });
    await until(() => all(".cellPlay").length === 4, "motionctl show");
    check(!$("#bones").disabled, "missing rig");
    check(
      $("#cv").width > 0 && $("#cv").getContext("webgl2"),
      "missing drawing buffer",
    );
    if ($("#reviews b").textContent === "1") {
      click("#reviews");
      click(".reviewLoad");
      check(
        $("#note").value === text && $("#side").classList.contains("active"),
        "SQLite pose recovery",
      );
      check($("#letter").textContent === "B", "restored wrong clip");
      expectTime(0, 0.6, 0, 0);
      const restored = {
        restored: true,
        times: times(),
        frame: $("#frame").value,
        angle: "side",
      };
      await checkpoint("restored", restored);
      await until(
        () => $(".bottom .cut").textContent.endsWith("V2"),
        "watch did not update",
      );
      check(
        all(".bottom .cut").every((e) => e.textContent.endsWith("V2")),
        "partial update",
      );
      check($("#reviews b").textContent === "0", "watch inherited stale notes");
      expectTime(0, 0.75, 0, 0);
      click("#switchVersion");
      check($("#reviews b").textContent === "1", "watch lost stored note");
      await checkpoint("done", { ...restored, watched: true });
      return;
    }
    click('[data-slot="1"] .cellPlay');
    await until(() => times()[1] > 0, "single clock did not advance");
    click("#play");
    check(
      times()[0] === 0 && times()[2] === 0,
      "independent playback advanced neighbors",
    );
    change("#sync", "time");
    seek(4200);
    expectTime(0.8, 1.6, 1.68, 1.68);
    check(all(".holding").length === 2, "short clip did not hold");
    change("#sync", "progress");
    seek(2500);
    click("#markIn");
    seek(5000);
    click("#markOut");
    click("#next");
    expectTime(0.2, 0.4, 0.6, 1);
    click("#prev");
    expectTime(0.4, 0.8, 1.2, 2);
    click("#play");
    await until(() => times()[3] > 1 && times()[3] < 2, "loop did not wrap");
    click("#play");
    click("#clearRange");
    seek(3750);
    expectTime(0.3, 0.6, 0.9, 1.5);
    click("#detail");
    check($("#ticks").textContent.startsWith("F"), "missing frame ticks");
    click("#next");
    check($("#frame").value === "46", "frame ruler stepping");
    click("#prev");
    click("#detail");
    expectTime(0.3, 0.6, 0.9, 1.5);
    click("#side");
    click("#trail");
    check(!$(".selected .trailLegend").hidden, "missing adjacent poses");
    click("#trail");
    $("#note").focus();
    change("#note", text, "input");
    click("#saveNote");
    await until(() => $("#reviews b").textContent === "1", "save note");
    $("#note").blur();
    click("#reviews");
    await checkpoint("linked", {
      times: times(),
      frameRuler: true,
      noteFrame: $("#pin").textContent,
      scope: $("#scope").textContent,
    });
    await new Promise((r) => setTimeout(r, 2700));
    click("#closeReviews");
    await until(
      () => all(".revision").length === 2,
      "motionctl refresh --compare",
    );
    expectTime(0.6, 0.75);
    check(
      $("#reviews b").textContent === "0",
      "new asset inherited previous notes",
    );
    click("#compare");
    check(all(".cell").length === 4, "comparison replaced workspace");
    click("#switchVersion");
    check($("#reviews b").textContent === "1", "previous note missing");
    await checkpoint("returned", {
      slots: all(".bottom .cut").map((e) => e.textContent),
    });
    await until(() => all(".cell").length === 6, "show six");
    check(all(".cellPlay").length === 6, "show did not reset comparison");
    await checkpoint("done", { returned: true, restored: false });
  } catch (e) {
    await checkpoint("failure", {
      message: String(e),
      stack: e.stack,
      times: times(),
    });
  }
})();
