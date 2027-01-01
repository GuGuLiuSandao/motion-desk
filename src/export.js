import { invoke, isTauri } from "@tauri-apps/api/core";
import { WebGLRenderer } from "three";
import { rectangles, replace } from "./panes.js";
import { bounds, markedRange } from "./transport.js";

const $ = (id) => document.getElementById(id);
const even = (n) => Math.max(2, Math.round(n / 2) * 2);

// Sample each pane's own clock (or its group's master clock) from the start
// of the range. An export is one pass, regardless of the preview loop setting.
export function planExport(snapshot, scope, full, longEdge, fps) {
  const { panes, focus, tree, width, height, gap } = snapshot;
  const items = panes.filter(
    (p) => scope === "all" || (scope === "focus" ? p.id === focus : p.chosen),
  );
  const single = items.length === 1;
  const w = single ? items[0].rect[2] : width;
  const h = single ? items[0].rect[3] : height;
  const scale = longEdge / Math.max(w, h);
  const outW = even(w * scale),
    outH = even(h * scale);
  let layout = tree;
  for (const pane of panes)
    if (!items.includes(pane)) layout = replace(layout, pane.id, null);
  const cells = rectangles(layout, w, h, gap).cells;
  let duration = 0;
  const tracks = items.map((p) => {
    const { clock, item, mode } = p;
    const [start, end] = full ? [0, clock.d] : bounds(clock);
    if (item.d) duration = Math.max(duration, (end - start) / clock.rate);
    const rect = cells.get(p.id);
    const x = Math.round((rect.x * outW) / w),
      y = Math.round((rect.y * outH) / h);
    return {
      item,
      x,
      y,
      w: Math.round(((rect.x + rect.w) * outW) / w) - x,
      h: Math.round(((rect.y + rect.h) * outH) / h) - y,
      originalHeight: p.rect[3],
      at(t) {
        if (!item.d) return 0;
        const time = Math.min(end, start + t * clock.rate);
        return mode === "progress"
          ? time / clock.d
          : Math.min(1, time / item.d);
      },
    };
  });
  return {
    width: outW,
    height: outH,
    fps,
    tracks,
    duration,
    frames: duration > 0 ? Math.max(1, Math.ceil(duration * fps - 0.0001)) : 0,
    marked: items.some((p) => p.item.d && markedRange(p.clock)),
  };
}

function frameRenderer(plan, renderOne, gif) {
  const { width, height, tracks } = plan;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", {
    alpha: false,
    willReadFrequently: gif,
  });
  const gl = new WebGLRenderer({ alpha: true, antialias: true });
  gl.autoClear = false;
  gl.setClearColor(0, 0);
  gl.setSize(width, height, false);
  const backgrounds = tracks.map(({ x, y, w, h }) => {
    const gradient = ctx.createRadialGradient(
      x + w / 2,
      y + h * 0.59,
      0,
      x + w / 2,
      y + h * 0.59,
      Math.max(w, h) * 0.75,
    );
    gradient.addColorStop(0, "#3c4859");
    gradient.addColorStop(0.62, "#2b3340");
    gradient.addColorStop(1, "#252b36");
    return gradient;
  });
  return {
    canvas,
    ctx,
    paint(t) {
      if (gl.getContext().isContextLost())
        throw Error("显卡资源不足，请降低分辨率重试");
      ctx.fillStyle = "#101318";
      ctx.fillRect(0, 0, width, height);
      gl.setScissorTest(false);
      gl.clear();
      gl.setScissorTest(true);
      tracks.forEach(({ item, x, y, w, h, at, originalHeight }, i) => {
        ctx.fillStyle = backgrounds[i];
        ctx.fillRect(x, y, w, h);
        renderOne(
          item,
          at(t),
          x,
          height - y - h,
          w,
          h,
          false,
          gl,
          originalHeight,
        );
      });
      ctx.drawImage(gl.domElement, 0, 0);
    },
    dispose() {
      gl.dispose();
      gl.forceContextLoss();
    },
  };
}

async function mp4Encoder({ canvas }, { width, height, fps }) {
  const {
    Output,
    BufferTarget,
    Mp4OutputFormat,
    CanvasSource,
    canEncodeVideo,
  } = await import("mediabunny");
  const bitrate = Math.max(1_500_000, Math.round(width * height * fps * 0.17));
  if (
    !(await canEncodeVideo("avc", { width, height, bitrate, frameRate: fps }))
  )
    throw Error(
      "当前系统无法以此尺寸编码 H.264。请降低尺寸或使用支持 WebCodecs 的新版浏览器。",
    );
  const target = new BufferTarget();
  const output = new Output({ format: new Mp4OutputFormat(), target });
  const video = new CanvasSource(canvas, { codec: "avc", bitrate });
  output.addVideoTrack(video, { frameRate: fps });
  await output.start();
  return {
    add: (i) => video.add(i / fps, 1 / fps),
    async finish() {
      await output.finalize();
      return new Uint8Array(target.buffer);
    },
    async abort() {
      if (output.state === "started") await output.cancel();
    },
  };
}

async function gifEncoder({ ctx }, { width, height, fps }) {
  const { GIFEncoder, applyPalette, quantize } = await import("gifenc");
  const gif = GIFEncoder();
  // GIF delays are centiseconds. Round cumulative time to avoid drift at 15 fps.
  const tick = (i) => Math.round((i * 100) / fps);
  return {
    add(i) {
      const { data } = ctx.getImageData(0, 0, width, height);
      const palette = quantize(data, 256);
      gif.writeFrame(applyPalette(data, palette), width, height, {
        palette,
        repeat: 0,
        delay: 10 * (tick(i + 1) - tick(i)),
      });
      if (gif.bytesView().byteLength > 128 * 1024 * 1024)
        throw Error("GIF 文件过大，请缩短区间、降低尺寸或改为 MP4");
    },
    finish() {
      gif.finish();
      return gif.bytes();
    },
  };
}

async function encode(plan, format, renderOne, signal, progress) {
  const gfx = frameRenderer(plan, renderOne, format === "gif");
  let encoder;
  try {
    encoder = await (format === "gif" ? gifEncoder : mp4Encoder)(gfx, plan);
    let last = performance.now();
    for (let i = 0; i < plan.frames; i++) {
      signal.throwIfAborted();
      gfx.paint(i / plan.fps);
      await encoder.add(i);
      if (performance.now() - last > 45 || i + 1 === plan.frames) {
        progress(i + 1);
        await new Promise((resolve) => setTimeout(resolve, 0));
        last = performance.now();
      }
    }
    signal.throwIfAborted();
    return await encoder.finish();
  } finally {
    gfx.dispose();
    await encoder?.abort?.();
  }
}

async function save(bytes, format) {
  if (isTauri()) return invoke("save_export", bytes);
  const url = URL.createObjectURL(
    new Blob([bytes], { type: format === "gif" ? "image/gif" : "video/mp4" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = "Motion-Desk-" + Date.now() + "." + format;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  return true;
}

export function setupExport({ snapshot, renderOne, pause, resume, toast }) {
  const dialog = $("exportDlg"),
    form = $("exportForm"),
    scope = $("exportScope"),
    size = $("exportSize"),
    fps = $("exportFps"),
    range = $("exportRange"),
    status = $("exportStatus"),
    progress = $("exportProgress"),
    cancel = $("cancelExport"),
    start = $("startExport"),
    settings = $("exportSettings");
  const format = () => form.elements.format.value;
  let session, task;
  function options() {
    const gif = format() === "gif";
    size.replaceChildren(
      ...(gif ? [480, 640, 960] : [720, 1280, 1920]).map(
        (n) => new Option(n + " px", n),
      ),
    );
    fps.replaceChildren(
      ...(gif ? [10, 15, 20, 25] : [24, 30, 60]).map(
        (n) => new Option(n + " fps", n),
      ),
    );
    size.selectedIndex = fps.selectedIndex = 1;
  }
  const plan = () =>
    planExport(
      session,
      scope.value,
      range.value === "full",
      +size.value,
      +fps.value,
    );
  function update(resetRange = false) {
    status.textContent = "";
    let p = plan();
    range.options[0].disabled = !p.marked;
    if (resetRange || !p.marked) {
      range.value = p.marked ? "marks" : "full";
      p = plan();
    }
    start.disabled = !p.frames;
    $("exportSummary").textContent = p.frames
      ? p.width +
        " × " +
        p.height +
        "　·　" +
        (p.frames / p.fps).toFixed(2) +
        " 秒　·　" +
        p.frames +
        " 帧"
      : "请选择包含动作的画面";
  }
  $("export").onclick = () => {
    if (task || dialog.open) return;
    session = snapshot();
    const selected = session.panes.filter((p) => p.chosen);
    scope.replaceChildren(new Option("当前格 · " + session.label, "focus"));
    if (selected.length > 1)
      scope.add(new Option("所选 " + selected.length + " 格", "selected"));
    if (session.panes.length > 1)
      scope.add(new Option("全部 " + session.panes.length + " 格", "all"));
    scope.value =
      selected.length > 1
        ? "selected"
        : session.panes.length > 1
          ? "all"
          : "focus";
    options();
    update(true);
    pause();
    dialog.showModal();
  };
  form.onchange = (e) => {
    if (e.target.name === "format") options();
    update(e.target === scope);
  };
  dialog.onclose = () => {
    session = null;
    resume();
  };
  cancel.onclick = () => (task ? task.abort() : dialog.close());
  dialog.oncancel = (e) => {
    if (task) {
      e.preventDefault();
      if (!cancel.disabled) task.abort();
    }
  };
  form.onsubmit = async (e) => {
    e.preventDefault();
    if (task || start.disabled) return;
    task = new AbortController();
    const p = plan(),
      type = format();
    progress.value = 0;
    progress.max = p.frames;
    progress.hidden = false;
    start.disabled = settings.disabled = true;
    status.textContent = "准备编码…";
    cancel.textContent = "停止导出";
    try {
      const bytes = await encode(p, type, renderOne, task.signal, (n) => {
        progress.value = n;
        status.textContent = "正在导出 " + n + " / " + p.frames + " 帧";
      });
      task.signal.throwIfAborted();
      status.textContent = "选择保存位置…";
      cancel.disabled = true;
      if (await save(bytes, type)) {
        dialog.close();
        toast(
          type.toUpperCase() + (isTauri() ? " 已保存" : " 已生成，已请求下载"),
        );
      } else status.textContent = "已取消保存";
    } catch (error) {
      status.textContent = task.signal.aborted
        ? "已停止导出"
        : "导出失败 · " + (error.message || String(error));
    } finally {
      task = null;
      progress.hidden = true;
      cancel.textContent = "取消";
      cancel.disabled = start.disabled = settings.disabled = false;
    }
  };
}
