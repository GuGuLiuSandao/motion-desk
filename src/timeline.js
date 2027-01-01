import {
  bounds,
  clamp,
  frame,
  frameRates,
  frameTicks,
  frameWindow,
  markedRange,
  nearestFrame,
  notePosition,
  setMark,
  stepTime,
  ticks,
} from "./transport.js";

const $ = (id) => document.getElementById(id);
const fmt = (t) => t.toFixed(2);
const percent = (p) => p * 100 + "%";

export function createTimeline({
  state,
  seek,
  pause,
  setFps,
  openNote,
  toast,
  el,
}) {
  const bar = $("bar"),
    tip = $("seekHint"),
    rail = $("rail"),
    overview = $("overview"),
    detail = $("detail"),
    input = $("frame");
  let lastAxis = "",
    page = null,
    zoomed = false;
  const local = (time, d) =>
    page ? (time - page.start) / (page.end - page.start) : time / d;
  const visible = (p) => p >= -1e-6 && p <= 1 + 1e-6;
  const seconds = (p, d, snap = true) => {
    if (!page) return p * d;
    const t = page.start + clamp(p, 0, 1) * (page.end - page.start);
    return snap ? nearestFrame(t, page.fps, d) : t;
  };
  function position(c) {
    if (!c?.d) return 0;
    if (page && !visible(local(c.time, c.d))) update();
    if (page) {
      overview.value = (c.time / c.d) * Number(overview.max);
      overview.setAttribute(
        "aria-valuetext",
        fmt(c.time) + " / " + fmt(c.d) + " 秒",
      );
    }
    return clamp(local(c.time, c.d), 0, 1);
  }
  detail.onclick = () => {
    const { c } = state();
    if (!c?.d) return;
    zoomed = !zoomed;
    update();
    pause();
  };
  overview.onpointerdown = pause;
  overview.oninput = () => {
    const { c, fps } = state();
    if (!c?.d) return;
    const t = (Number(overview.value) / Number(overview.max)) * c.d;
    seek(nearestFrame(t, fps, c.d) / c.d);
  };
  function hint(p, text) {
    tip.hidden = false;
    tip.textContent = text;
    const half = tip.offsetWidth / 2;
    tip.style.left =
      clamp(p * rail.clientWidth + 6.5, half, bar.clientWidth - half) + "px";
  }
  function showHint(ev) {
    const { c, active, mode, fps } = state();
    if (!c?.d) return;
    const box = rail.getBoundingClientRect();
    const p = clamp((ev.clientX - box.left) / box.width, 0, 1);
    const time = seconds(p, c.d);
    const itemTime =
      mode === "time"
        ? Math.min(time, active?.d || 0)
        : (time / c.d) * active?.d;
    hint(
      p,
      fmt(time) +
        " s · " +
        Math.round((100 * time) / c.d) +
        "% · F" +
        frame(time, fps, c.d) +
        (mode !== "single" && active?.d
          ? "　" +
            state().letter +
            " 格 " +
            fmt(itemTime) +
            " s · F" +
            frame(itemTime, fps, active.d)
          : ""),
    );
  }
  bar.onpointerdown = (ev) => {
    if (ev.button !== 0) return;
    pause();
    showHint(ev);
  };
  bar.oninput = () => {
    const { c } = state();
    if (c?.d) seek(seconds(Number(bar.value) / Number(bar.max), c.d) / c.d);
  };
  bar.onpointermove = showHint;
  bar.onpointerleave = bar.onpointercancel = () => (tip.hidden = true);
  bar.onpointerup = (ev) => {
    if (ev.pointerType !== "mouse") tip.hidden = true;
  };

  function step(count) {
    const { c, fps } = state();
    if (c?.d) seek(null, (item) => stepTime(item, count, fps, !!page));
  }
  $("prev").onclick = () => step(-1);
  $("next").onclick = () => step(1);
  $("fps").replaceChildren(
    ...frameRates.map((f) => new Option(f + " fps", String(f))),
  );
  $("fps").onchange = () => {
    setFps(Number($("fps").value));
    $("fps").blur();
    update();
  };
  input.onfocus = () => {
    pause();
    input.select();
  };
  input.onkeydown = (ev) => {
    const { c, fps } = state();
    if (ev.isComposing) return;
    if (ev.key === "Enter") {
      ev.preventDefault();
      if (!/^\d+$/.test(input.value.trim())) {
        input.select();
        return toast("请输入从 0 开始的帧号");
      }
      seek(null, (item) => Math.min(item.d, Number(input.value) / fps));
      input.blur();
    } else if (ev.key === "Escape") input.blur();
    else if (["ArrowDown", "ArrowUp"].includes(ev.key)) {
      ev.preventDefault();
      step((ev.key === "ArrowUp" ? 1 : -1) * (ev.shiftKey ? 10 : 1));
      input.value = frame(c.time, fps, c.d);
      input.select();
    }
  };
  input.onblur = () => {
    const { c, fps } = state();
    input.value = frame(c?.time || 0, fps, c?.d);
  };
  function mark(which) {
    const { c } = state();
    if (!c?.d) return;
    pause();
    const clocks = state().clocks;
    if (clocks.some((item) => !setMark({ ...item }, which)))
      return toast(which === "start" ? "入点必须早于出点" : "出点必须晚于入点");
    for (const item of clocks) setMark(item, which);
    update();
  }
  $("markIn").onclick = () => mark("start");
  $("markOut").onclick = () => mark("end");
  $("clearRange").onclick = () => mark("clear");

  function jumpToMark(which) {
    const { c } = state();
    if (c?.d) seek(null, (item) => bounds(item)[which === "start" ? 0 : 1]);
  }
  // Handles stay mounted while dragging so pointer capture survives redraw.
  for (const [id, which] of [
    ["trimStart", "start"],
    ["trimEnd", "end"],
  ]) {
    const handle = $(id);
    const isStart = which === "start";
    const adjust = (time) => {
      const { c, fps } = state();
      if (!c?.d) return;
      for (const item of state().clocks) {
        const [a, b] = bounds(item);
        const gap = Math.min(b - a, 1 / fps);
        const target = (time / c.d) * item.d;
        item[which] = isStart
          ? clamp(target, 0, b - gap)
          : clamp(target, a + gap, item.d);
      }
      jumpToMark(which);
      update();
      hint(
        local(c[which], c.d),
        (isStart ? "入点 " : "出点 ") +
          fmt(c[which]) +
          " s · F" +
          frame(c[which], fps, c.d),
      );
    };
    handle.onpointerdown = (e) => {
      if (e.button !== 0) return;
      handle.setPointerCapture(e.pointerId);
      jumpToMark(which);
    };
    handle.onpointermove = (e) => {
      if (!handle.hasPointerCapture(e.pointerId)) return;
      const box = rail.getBoundingClientRect();
      const { c, fps } = state();
      if (!c?.d) return;
      const t = seconds(
        clamp((e.clientX - box.left) / box.width, 0, 1),
        c.d,
        false,
      );
      adjust(e.altKey ? t : nearestFrame(t, fps, c.d));
    };
    handle.onlostpointercapture = () => {
      tip.hidden = true;
      handle.blur();
    };
    handle.onblur = () => (tip.hidden = true);
    handle.onkeydown = (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        jumpToMark(which);
      }
      if (!["ArrowLeft", "ArrowRight"].includes(e.key)) return;
      e.preventDefault();
      e.stopPropagation();
      const { c, fps } = state();
      adjust(
        bounds(c)[isStart ? 0 : 1] +
          ((e.key === "ArrowLeft" ? -1 : 1) * (e.shiftKey ? 10 : 1)) / fps,
      );
    };
  }

  function update() {
    const { c, active, mode, fps, items } = state();
    const d = c?.d || 0;
    const w = rail.clientWidth;
    detail.disabled = !d;
    page = d && zoomed ? frameWindow(c, fps, w, page) : null;
    detail.setAttribute("aria-pressed", String(!!page));
    detail.querySelector("span").textContent = page ? "返回全轴" : "帧刻度";
    overview.hidden = !page || (page.start === 0 && page.end === d);
    if (page) {
      overview.style.setProperty("--from", percent(page.start / d));
      overview.style.setProperty("--to", percent(page.end / d));
    }
    const key = [d, w, page?.first, page?.span, page?.fps].join("/");
    if (lastAxis !== key) {
      lastAxis = key;
      const labels = page ? frameTicks(page, w) : ticks(d, w);
      const spacing = page
        ? 1 / (fps * (page.end - page.start))
        : (labels[1]?.p ?? 1) / 5;
      $("ticks").style.setProperty("--spacing", percent(spacing));
      $("ticks").replaceChildren(
        ...labels.map(({ p, text }) => {
          const tick = el("span", "", text);
          tick.style.left = percent(p);
          return tick;
        }),
      );
    }
    tip.hidden = true;
    $("fps").value = String(fps);
    $("prev").title = "前一帧 · 1/" + fps + " 秒（←）";
    $("next").title = "后一帧 · 1/" + fps + " 秒（→）";
    input.title = d ? "输入帧号，回车跳转 · 0 – " + frame(d, fps, d) : "";
    $("rangeInfo").textContent = "";
    const range = $("window");
    range.hidden = $("clearRange").disabled = !markedRange(c);
    $("markIn").classList.toggle("active", c?.start != null);
    $("markOut").classList.toggle("active", c?.end != null);
    $("markIn").setAttribute("aria-pressed", String(c?.start != null));
    $("markOut").setAttribute("aria-pressed", String(c?.end != null));
    $("pins").replaceChildren();
    $("stops").replaceChildren();
    for (const tick of $("ticks").children) tick.hidden = false;
    if (!d) return;
    if (markedRange(c)) {
      const [a, b] = bounds(c);
      const start = local(a, d),
        end = local(b, d);
      range.hidden = end < 0 || start > 1;
      range.style.left = percent(clamp(start, 0, 1));
      range.style.width = percent(clamp(end, 0, 1) - clamp(start, 0, 1));
      range.classList.toggle("before", !visible(start));
      range.classList.toggle("after", !visible(end));
      for (const [id, time, min, max] of [
        ["trimStart", a, 0, b],
        ["trimEnd", b, a, d],
      ]) {
        const handle = $(id);
        handle.hidden = !visible(local(time, d));
        handle.setAttribute("aria-valuemin", min);
        handle.setAttribute("aria-valuemax", max);
        handle.setAttribute("aria-valuenow", time);
        handle.setAttribute(
          "aria-valuetext",
          fmt(time) + " 秒 · F" + frame(time, fps, d),
        );
      }
      $("rangeInfo").textContent = "区间 " + fmt(a) + " – " + fmt(b) + " s";
    }
    if (mode === "time") {
      const stops = new Map();
      for (const { duration, letter } of items) {
        if (duration && duration < d)
          stops.set(duration, (stops.get(duration) || "") + letter);
      }
      let right = -Infinity;
      for (const [t, label] of [...stops].sort((a, b) => a[0] - b[0])) {
        const p = local(t, d);
        if (!visible(p)) continue;
        const x = p * w;
        const b = el("button", "stop");
        b.style.left = percent(p);
        b.title = label + " 格尾帧 · " + fmt(t) + " s";
        b.setAttribute("aria-label", b.title);
        if (x > right + 12 && x < w - 15) {
          b.textContent = label;
          right = x + label.length * 8;
        }
        for (const tick of $("ticks").children) {
          const tx = (parseFloat(tick.style.left) / 100) * w;
          if (Math.abs(tx - x) < 30 && b.textContent) tick.hidden = true;
        }
        b.onpointerenter = () => hint(p, b.title);
        b.onpointerleave = () => (tip.hidden = true);
        b.onclick = () => seek(t / d);
        $("stops").append(b);
      }
    }
    range.classList.remove("withPins");
    if (!active?.d) return;
    const notes = active.s.notes.filter(
      (n) => n.clip === active.i && n.id !== active.draft?.id,
    );
    const pending = active.draft && !active.s.notes.includes(active.draft);
    if (active.draft) notes.push(active.draft);
    const points = notes
      .map((note) => {
        const time = notePosition(mode, active, c, note) * d;
        const current = note === active.draft;
        return {
          time,
          p: local(time, d),
          note,
          current,
          draft: !!pending && current,
        };
      })
      .filter((pt) => visible(pt.p))
      .sort(
        (a, b) =>
          a.p - b.p ||
          (a.note.updated ?? Infinity) - (b.note.updated ?? Infinity),
      );

    // Keep every nearby note accessible even on a short ruler. Frame zoom
    // separates neighbors again. Exact coincidences cycle in creation order.
    const groups = [];
    for (const point of points) {
      const last = groups.at(-1);
      if (last && (point.p - last[0].p) * w < 18) last.push(point);
      else groups.push([point]);
    }
    range.classList.toggle("withPins", groups.length > 0);
    for (const group of groups) {
      const b = el("button", "point");
      const index = group.findIndex((pt) => pt.current);
      const point = group[Math.max(0, index)];
      const p = group[0].p;
      const count = group.length;
      b.classList.toggle("draft", point.draft);
      b.classList.toggle("current", point.current);
      b.style.left = percent(p);
      if (count > 1) {
        b.classList.add("stacked");
        b.textContent = count > 99 ? "99+" : String(count);
      }
      const getNote = (pt) => (pt.draft ? active.draft : pt.note);
      const caption = () => {
        const note = getNote(point);
        return (
          (count > 1 ? count + " 条 · 点击轮换　" : "") +
          "F" +
          frame(note.time, note.fps, note.duration) +
          " · " +
          fmt(note.time) +
          " s · " +
          note.note
        );
      };
      b.title = caption();
      b.setAttribute("aria-label", "回到意见 " + b.title);
      b.onpointerenter = () => hint(p, caption());
      b.onpointerleave = () => (tip.hidden = true);
      b.onclick = () => {
        const next =
          point.current && Math.abs(point.time - c.time) < 1e-6
            ? group[(index + 1) % count]
            : point;
        openNote(getNote(next));
      };
      $("pins").append(b);
    }
  }
  return { update, position, step, jumpToMark };
}
